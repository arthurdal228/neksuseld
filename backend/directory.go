package main

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"time"
	_ "time/tzdata"

	"github.com/jackc/pgx/v5"
)

func (s *Server) directoryStatus(w http.ResponseWriter, r *http.Request) {
	i, id := identityFromContext(r.Context()), r.PathValue("id")
	if !i.canManageCompanies() || !i.companyAllowed(id) {
		writeError(w, 403, "manager access to this company required")
		return
	}
	var v struct { Active *bool `json:"active"` }
	if json.NewDecoder(http.MaxBytesReader(w,r.Body,1024)).Decode(&v)!=nil || v.Active==nil {
		writeError(w,400,"active flag required")
		return
	}
	tag, err := s.db.Exec(r.Context(), "UPDATE companies SET active=$2,updated_at=now() WHERE id::text=$1",id,*v.Active)
	if err!=nil || tag.RowsAffected()!=1 { writeError(w,409,"company could not be updated"); return }
	writeJSON(w,200,v)
}

// A read-only index. Missing days are shown explicitly, never backfilled here.
func (s *Server) directoryDays(w http.ResponseWriter, r *http.Request) {
	ctx, id := r.Context(), r.PathValue("id")
	q := r.URL.Query()
	start, a := time.Parse("2006-01-02",q.Get("from"))
	end, b := time.Parse("2006-01-02",q.Get("to"))
	if a!=nil || b!=nil || start.After(end) || end.Sub(start)>90*24*time.Hour {
		writeError(w,400,"choose a range of up to 91 days")
		return
	}
	if _,_,_,err := s.driverDayLimit(ctx,id,q.Get("to")); err!=nil {
		writeError(w,400,"invalid last day")
		return
	}
	rows, err := s.db.Query(ctx,`
WITH days AS (
 SELECT $2::date+n AS day, now() AT TIME ZONE d.home_terminal_timezone AS local_now
 FROM drivers d CROSS JOIN generate_series(0, $3::date-$2::date) n WHERE d.id=$1
)
SELECT to_char(day,'YYYY-MM-DD'), t.entries, t.worked, t.driven, e.distance, e.violations
FROM days
LEFT JOIN LATERAL (
 SELECT count(*)::int entries,coalesce(sum(span) FILTER(WHERE duty_status IN ('ON','DR')),0)::int worked,
 coalesce(sum(span) FILTER(WHERE duty_status='DR'),0)::int driven FROM (
 SELECT duty_status,greatest(0,coalesce(end_second,end_minute*60,
 CASE WHEN day=local_now::date THEN extract(epoch FROM local_now::time)::int ELSE 86400 END)
 -coalesce(start_second,start_minute*60)) AS span FROM duty_segments WHERE driver_id=$1 AND log_date=day
 ) z
) t ON true
LEFT JOIN LATERAL (
 SELECT CASE WHEN count(*) FILTER(WHERE odometer_miles>0)>1 THEN max(odometer_miles)-min(odometer_miles) FILTER(WHERE odometer_miles>0) END distance,
 count(*) FILTER(WHERE violation)::int violations FROM eld_events WHERE driver_id=$1 AND log_date=day
) e ON true ORDER BY day DESC`,id,start,end)
	if err!=nil {writeError(w,500,"daily summary unavailable");return}
	defer rows.Close()
	out:=[]map[string]any{}
	for rows.Next(){
		var day string
		var entries, worked, driven, violations int
		var distance *float64
		if rows.Scan(&day,&entries,&worked,&driven,&distance,&violations)!=nil {writeError(w,500,"daily summary unavailable");return}
		out=append(out,map[string]any{"date":day,"entries":entries,"worked":worked,"driven":driven,"distance":distance,"violations":violations})
	}
	if rows.Err()!=nil {writeError(w,500,"daily summary incomplete");return}
	writeJSON(w,200,map[string]any{"days":out})
}

var tabPattern=regexp.MustCompile(`^[a-f0-9-]{32,40}$`)

func (s *Server) directoryLease(w http.ResponseWriter, r *http.Request) {
	id, owner, tab := r.PathValue("id"), identityFromContext(r.Context()).Username, r.Header.Get("X-Edit-Session")
	if !tabPattern.MatchString(tab) {writeError(w,400,"session key required");return}
	if r.Method==http.MethodDelete {
		_,err:=s.db.Exec(r.Context(),"DELETE FROM web_edit_sessions WHERE driver_id=$1 AND owner_name=$2 AND tab_id=$3",id,owner,tab)
		if err!=nil {writeError(w,500,"session release failed");return}
		w.WriteHeader(204)
		return
	}
	tag,err:=s.db.Exec(r.Context(),`
INSERT INTO web_edit_sessions AS l(driver_id,owner_name,tab_id,expires_at)
VALUES($1,$2,$3,clock_timestamp()+interval '90 seconds')
ON CONFLICT(driver_id) DO UPDATE SET owner_name=$2,tab_id=$3,expires_at=excluded.expires_at
WHERE l.expires_at<=clock_timestamp() OR (l.owner_name=$2 AND l.tab_id=$3)`,id,owner,tab)
	if err!=nil {writeError(w,500,"session unavailable");return}
	if tag.RowsAffected()==0 {writeError(w,409,"another editor holds this driver");return}
	writeJSON(w,200,map[string]bool{"ok":true})
}

// Lock the session row in the same transaction as each editor write.
func checkEditSession(w http.ResponseWriter,r *http.Request,tx pgx.Tx) bool {
	var ok bool
	err:=tx.QueryRow(r.Context(),`
SELECT l.expires_at>clock_timestamp() AND d.active AND
 (clock_timestamp() AT TIME ZONE d.home_terminal_timezone)::date=$4::text::date
FROM web_edit_sessions l JOIN drivers d ON d.id=l.driver_id
WHERE driver_id=$1 AND owner_name=$2 AND tab_id=$3 FOR UPDATE OF l`,
	r.PathValue("id"),identityFromContext(r.Context()).Username,r.Header.Get("X-Edit-Session"),r.PathValue("date")).Scan(&ok)
	if err!=nil || !ok {writeError(w,409,"open an editing session for today first");return false}
	return true
}

func (s *Server) directoryNotes(w http.ResponseWriter,r *http.Request) {
	ctx, id, date:=r.Context(),r.PathValue("id"),r.PathValue("date")
	var in struct { IDs []string `json:"ids"`; Note string `json:"note"` }
	if json.NewDecoder(http.MaxBytesReader(w,r.Body,32768)).Decode(&in)!=nil || len(in.IDs)==0 || len(in.IDs)>500 || strings.TrimSpace(in.Note)=="" || len(in.Note)>500 {
		writeError(w,400,"select events and enter a short annotation");return
	}
	tx,err:=s.db.Begin(ctx)
	if err!=nil {writeError(w,500,"cannot open transaction");return}
	defer tx.Rollback(ctx)
	if !checkEditSession(w,r,tx){return}
	before,err:=s.scanSegmentsTx(ctx,tx,id,date)
	if err!=nil {writeError(w,500,"cannot read day");return}
	tag,err:=tx.Exec(ctx,`UPDATE duty_segments SET note=concat_ws(' · ',nullif(note,''),$4::text), edited=true, revision=revision+1,updated_at=now()
	 WHERE driver_id=$1 AND log_date=$2 AND id::text=ANY($3::text[])`,id,date,in.IDs,strings.TrimSpace(in.Note))
	if err!=nil || int(tag.RowsAffected())!=len(in.IDs){writeError(w,409,"selection changed, refresh before editing");return}
	after,err:=s.scanSegmentsTx(ctx,tx,id,date)
	if err!=nil {writeError(w,500,"cannot verify day");return}
	a,ea:=json.Marshal(before)
	b,eb:=json.Marshal(after)
	if ea!=nil || eb!=nil {writeError(w,500,"cannot record history");return}
	_,err=tx.Exec(ctx,`INSERT INTO log_edit_batches(driver_id,log_date,action,reason,operator_name,before_segments,after_segments)
	VALUES($1,$2,'annotation','Append event notes',$3,$4::jsonb,$5::jsonb)`,id,date,identityFromContext(ctx).Username,string(a),string(b))
	if err!=nil || tx.Commit(ctx)!=nil {writeError(w,500,"annotation failed");return}
	writeJSON(w,200,map[string]int{"updated":len(in.IDs)})
}
