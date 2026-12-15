package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Exercise the actual handlers using a private schema in a disposable test DB.
// Does not start the application, load production credentials or bootstrap users.
func TestDirectoryAndLease(t *testing.T) {
	url := os.Getenv("NEKSUS_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set NEKSUS_TEST_DATABASE_URL for a disposable PostgreSQL test database")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil { t.Fatal(err) }
	defer pool.Close()
	var dbName string
	if err := pool.QueryRow(ctx,"SELECT current_database()").Scan(&dbName); err != nil || !strings.HasSuffix(dbName, "_test") {
		t.Fatal("use a disposable database with a name ending in _test")
	}
	schema := "nx_test_" + time.Now().UTC().Format("20060102150405000000")
	if _, err = pool.Exec(ctx, "CREATE SCHEMA "+schema); err != nil { t.Fatal(err) }
	defer pool.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE")
	config, err := pgxpool.ParseConfig(url)
	if err != nil { t.Fatal(err) }
	config.ConnConfig.RuntimeParams["search_path"] = schema
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil { t.Fatal(err) }
	defer db.Close()
	for i:=0;i<2;i++ {
		if err = runMigrations(ctx,db); err != nil { t.Fatal(err) }
	}
	s := &Server{db:db}
	today := time.Now().UTC().Format("2006-01-02")
	yesterday := time.Now().UTC().AddDate(0,0,-1).Format("2006-01-02")
	user := &WebIdentity{Role:"manager",Username:"demo",AllCompanies:true}
	request := func(fn http.HandlerFunc, method, tab, body, day string, expected int) string {
		t.Helper()
		r:=httptest.NewRequest(method, "/?from="+yesterday+"&to="+today,strings.NewReader(body))
		r.SetPathValue("id","sample")
		r.SetPathValue("date",day)
		r.Header.Set("X-Edit-Session",tab)
		w:=httptest.NewRecorder()
		fn(w,r.WithContext(context.WithValue(ctx,webIdentityContextKey,user)))
		if w.Code!=expected { t.Fatalf("got %d, expected %d, response %s",w.Code,expected,w.Body.String()) }
		return w.Body.String()
	}
	request(s.handleAdminCompany,"POST","",`{"name":"Test carrier","usdot":"12345","address":"1 Main Street","timezone":"America/Chicago","phone":"+1 555 010 1234"}`,today,201)
	if !strings.Contains(request(s.handleCompanies,"GET","","",today,200),"1 Main Street") { t.Fatal("company metadata missing") }
	_, err = db.Exec(ctx,`INSERT INTO drivers(id,full_name,home_terminal_timezone) VALUES('sample','Test driver','UTC')`)
	if err!=nil {t.Fatal(err)}
	var id string
	if err=db.QueryRow(ctx,`INSERT INTO duty_segments(driver_id,log_date,start_minute,duty_status) VALUES('sample',$1,0,'OFF') RETURNING id::text`,today).Scan(&id);err!=nil {t.Fatal(err)}
	request(s.directoryDays,"GET","","",today,200)
	a,b:=strings.Repeat("a",32),strings.Repeat("b",32)
	request(s.directoryLease,"PUT",a,"",today,200)
	request(s.directoryLease,"PUT",b,"",today,409)
	note:=`{"ids":["`+id+`"],"note":"Checked"}`
	request(s.directoryNotes,"POST",b,note,today,409)
	request(s.directoryNotes,"POST",a,note,yesterday,409)
	request(s.directoryNotes,"POST",a,note,today,200)
	request(s.directoryLease,"DELETE",a,"",today,204)
	request(s.directoryLease,"PUT",b,"",today,200)
	request(s.handleDriverLog,"GET","","",yesterday,200)
	var n int
	if err=db.QueryRow(ctx,"SELECT count(*) FROM duty_segments WHERE log_date=$1",yesterday).Scan(&n);err!=nil||n!=0 {t.Fatal("historical read wrote data",err)}
}
