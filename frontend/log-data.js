'use strict';
const DealerLog = (() => {
  const statuses = ['OFF', 'SB', 'DR', 'ON'];
  const labels = {OFF:'Off duty', SB:'Sleeper berth', DR:'Driving', ON:'On duty', PC:'Personal conveyance', YM:'Yard move'};
  const pad = n => String(n).padStart(2,'0');
  function dateKey(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
    const d = new Date(value + 'T12:00:00Z');
    return Number.isFinite(+d) && d.toISOString().slice(0,10) === value;
  }
  function dateText(value, opts={}) {
    if (!dateKey(value)) return '—';
    return new Intl.DateTimeFormat('en-US',{timeZone:'UTC', month:'short',day:'numeric',...opts}).format(new Date(value+'T12:00:00Z'));
  }
  function hms(seconds) {
    const n=Math.max(0,Math.floor(seconds));
    return pad(Math.floor(n/3600))+':'+pad(Math.floor(n/60)%60)+':'+pad(n%60);
  }
  function time(seconds, short=false) {
    const n=Math.floor(Math.max(0,seconds)),h=Math.floor(n/3600)%24;
    return (h%12||12)+':'+pad(Math.floor(n/60)%60)+(short?'':':'+pad(n%60))+' '+(h<12?'AM':'PM');
  }
  const kind = text => String(text||'').toLowerCase().replace(/[_-]+/g,' ').trim();
  const isDuty = e => ['duty status','dutystatus','status change'].includes(kind(e.type));
  function eventSecond(e) {
    if(e.second!=null && Number.isFinite(Number(e.second))) return Number(e.second);
    const t=e.timestamp && new Date(e.timestamp);
    return Math.round(Number(e.minute||0)*60)+(t && Number.isFinite(+t)?t.getUTCSeconds():0);
  }
  function events(log, original=false) {
    const raw=log.events||[], seg=log.segments||[];
    const row=e=>({...e,second:eventSecond(e),label:isDuty(e)?(labels[e.status]||e.type):e.type});
    if(original) return raw.map(row).sort((a,b)=>a.second-b.second);
    const matched=new Set();
    const projected=seg.map((s,ix)=>{
      const second=s.startSecond??s.start*60;
      const at=raw.findIndex((e,i)=>!matched.has(i)&&isDuty(e)&&e.status===s.status&&eventSecond(e)===second);
      if(at>=0) matched.add(at);
      const e=at>=0?raw[at]:{};
      const end=s.endSecond??s.end*60;
      return {...e,id:e.id||s.id,segmentIndex:ix,minute:s.start,second,status:s.status,type:'Duty status',
        label:labels[s.special]||labels[s.status]||s.status,source:s.source||e.source||'',note:s.note||e.note||'',
        duration:Math.max(0,end-second)/60,location:s.location||e.location||'',odo:s.odoStart??e.odo,
        engineHours:s.engineHours??e.engineHours,trailer:s.trailer||e.trailer||'',bol:s.bol||e.bol||'',edited:s.edited};
    });
    const extra=raw.filter((e,i)=>!matched.has(i)&&(!isDuty(e)||!seg.length)).map(row);
    return [...projected,...extra].sort((a,b)=>a.second-b.second);
  }
  function dayStats(log) {
    const totals={OFF:0,SB:0,DR:0,ON:0};
    for(const s of log.segments||[]) if(totals[s.status]!==undefined)
      totals[s.status]+=Math.max(0,(s.endSecond??s.end*60)-(s.startSecond??s.start*60));
    const readings=events(log).filter(e=>Number.isFinite(e.odo)&&e.odo>0);
    const delta=readings.length>=2?readings.at(-1).odo-readings[0].odo:null;
    return {totals,miles:delta!=null && delta>=0?Math.round(delta):null,work:totals.DR+totals.ON};
  }
  function page(items,page,size) {
    const last=Math.max(1,Math.ceil(items.length/size));
    const current=Math.max(1,Math.min(last,Number(page)||1)),start=(current-1)*size;
    return {rows:items.slice(start,start+size),current,last,start,total:items.length};
  }
  function issueClass(a) {
    if(a.level) return a.level;
    return /critical|error/i.test(a.priority)||/odometer|malfunction|missing.power|engine.hours/i.test(a.kind+' '+a.title)?'Error':'Warning';
  }
  return {statuses,labels,pad,dateKey,dateText,hms,time,kind,isDuty,events,dayStats,page,issueClass};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=DealerLog;
