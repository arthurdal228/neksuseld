'use strict';
(() => {
  const L=DealerLog, F=DealerSample;
  const params=new URLSearchParams(location.search);
  const key='dealer-eld:view';
  const topDay=d=>ui.sample?F.end:driverCurrentDate(d);
  const canWrite=()=>!ui.sample&&Boolean(CURRENT_WEB_USER)&&CURRENT_WEB_USER.role!=='viewer';
  const E=esc, I=icon;
  const names={logs:'Driver HOS',alerts:'Errors & Warnings',violations:'Violations',drivers:'Drivers',companies:'Companies',fleet:'Vehicles',dashboard:'Fleet overview',reports:'Reports',settings:'Settings',transfer:'FMCSA Transfer',contacts:'Driver contacts',connectivity:'ELD connectivity',documents:'Trip documents'};
  const ui={sample:false,view:'logs',company:'all',driverFilter:'all',error:'all',warning:'all',severity:'all',duty:'all',q:'',sort:'queue',page:1,size:50,span:7,date:'',driver:'',route:'',fold:new Set(),tables:new Set(),noteFocus:'',nav:null,mobileNav:false,refreshing:false,queue:new Map(),errors:new Map(),searchIndex:0};
  try{const pref=JSON.parse(localStorage.getItem(key)||'{}');if(typeof pref.nav==='boolean')ui.nav=pref.nav;if([10,25,50].includes(pref.size))ui.size=pref.size;}catch{}
  function preferences(){try{localStorage.setItem(key,JSON.stringify({nav:ui.nav,size:ui.size}));}catch{}}
  Object.assign(ICONS,{
    firstPage:'<path d="M6 5v14m11-13-6 6 6 6"/>',
    lastPage:'<path d="M18 5v14M7 6l6 6-6 6"/>',
    logo:'<path d="M5 4h9c7 0 10 4 8 10-2 5-6 7-12 7H4l2-4h5c4 0 6-1 7-4 1-3-1-5-5-5H3zM4 10h10l-2 4H2z" fill="currentColor" stroke="none"/>',
    panel:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    building:'<path d="M3 21h18M6 20V5l9-2v17m0-12h4v12M9 8h2m-2 4h2m-2 4h2"/>',
    list:'<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.1M3 12h.1M3 18h.1" stroke-width="3"/>',
    graph:'<path d="M2 15h5V9h5v8h5V6h5"/>',
    trailer:'<rect x="2" y="5" width="18" height="11" rx="1.5"/><path d="M20 14h2"/><circle cx="6" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/>',
    road:'<path d="m5 21 4-18m6 0 4 18m-7-16v3m0 4v3m0 4v2"/>',
    signal:'<path d="M4 18v-3m5 3v-6m5 6V9m5 9V5" stroke-width="2.6"/>',
    phone:'<path d="M7 3 4 4c-2 2 0 7 4 11s9 6 11 4l1-3-5-2-2 2-5-5 2-2z"/>',
    chevrons:'<path d="m7 10 5-5 5 5m-10 4 5 5 5-5"/>',
    flag:'<path d="M5 21V4m0 1c4-3 8 3 14 0v9c-6 3-10-3-14 0"/>',
    original:'<path d="M3 7v5h5"/><path d="M4 11a8 8 0 1 1 2 7M12 7v5l3 2"/>',
    logIn:'<path d="M14 4h6v16h-6M3 12h12m-5-5 5 5-5 5"/>',
    sliders:'<path d="M3 6h10m4 0h4M3 12h3m4 0h11M3 18h10m4 0h4"/><circle cx="15" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="15" cy="18" r="2"/>'
  });
  const btn=(act,content,extra='',cls='dl-btn')=>'<button type="button" class="'+cls+'" data-dl="'+act+'" '+extra+'>'+content+'</button>';
  function ib(act,ic,title,extra=''){return btn(act,I(ic),'title="'+E(title)+'" aria-label="'+E(title)+'" '+extra,'dl-icon');}
  const badge=s=>'<span class="duty-badge s-'+E(s)+'">'+E(s||'—')+'</span>';
  const empty=(text,action='')=>'<div class="dl-empty">'+I('list')+'<p>'+E(text)+'</p>'+action+'</div>';
  const formatNum=n=>Number.isFinite(n)?n.toLocaleString('en-US'):'—';
  const sampleLogin='<a class="dl-btn" href="?mode=live">'+I('logIn')+' Sign in</a>';
  function scopeDrivers(){return db.drivers.filter(d=>ui.company==='all'||d.companyId===ui.company);}
  function routeUrl(page,id,date,view) {
    let hash='#'+page;
    if(page==='logs'&&id)hash+='/'+encodeURIComponent(id)+(date?'/'+date:'');
    if(page==='logs'&&view&&view!=='logs')hash+='?view='+encodeURIComponent(view);
    if(page==='alerts'||page==='violations'){
      const query=new URLSearchParams();
      if(ui.company!=='all')query.set('company',ui.company);
      for(const filter of ['driverFilter','error','warning'])if(ui[filter]!=='all')query.set(filter,ui[filter]);
      if(ui.page>1)query.set('page',ui.page);
      if(ui.sort!=='queue')query.set('sort',ui.sort);
      if(query.size)hash+='?'+query;
    }
    return hash;
  }
  function clearDayState(){ui.fold.clear();ui.tables.clear();ui.noteFocus='';window.dealerEditor.clear();}
  function setRoute(page,opts={},replace=false){
    if(!Object.hasOwn(names,page))page=page==='editor'?'logs':'dashboard';
    const prior=state.page,oldId=ui.driver,oldDate=ui.date,oldView=ui.view;
    if(page==='logs'){
      const roster=scopeDrivers(),id=opts.driverId||ui.driver||state.driverId,d=roster.find(a=>a.id===id)||roster[0];
      ui.driver=d?.id||(!db.drivers.length?id:'')||'';state.driverId=ui.driver;
      const max=d?topDay(d):(ui.sample?F.end:driverCurrentDate(null)),min=dateMinus(max,29);
      let date=opts.date||(oldId===ui.driver&&ui.date?ui.date:max);
      if(!L.dateKey(date)||date>max)date=max;
      if(date<min)date=min;
      ui.date=date;state.date=date;
      ui.view=['logs','events','original'].includes(opts.view)?opts.view:(oldId===ui.driver?ui.view:'logs');
      if(oldId!==ui.driver||oldDate!==ui.date||prior!=='logs'||(opts.view&&opts.view!==oldView))clearDayState();
    }
    else if(prior==='logs')clearDayState();
    if(prior!==page){
      ui.page=1;ui.q='';ui.duty='all';
      if(['alerts','violations'].includes(prior)&&['alerts','violations'].includes(page)){
        ui.error='all';ui.warning='all';
      }
    }
    if(opts.queue){
      for(const field of ['company','driverFilter','error','warning'])ui[field]=opts.queue.get(field)||'all';
      ui.page=Math.max(1,parseInt(opts.queue.get('page'),10)||1);
      ui.sort=opts.queue.get('sort')||'queue';
    }
    ui.mobileNav=false;state.page=page;state.company=ui.company==='all'?'all':liveCompanies.find(c=>c.id===ui.company)?.name||'all';
    const hash=routeUrl(page,ui.driver,ui.date,ui.view);ui.route=hash;
    if(location.hash!==hash)history[replace?'replaceState':'pushState'](null,'',hash);
    titlePage();render();if(prior!==page||oldId!==ui.driver||oldDate!==ui.date)window.scrollTo(0,0);
  }
  go=function(page,opts={}){if(page==='alerts'&&state.alertMode==='violations')page='violations';setRoute(page,opts);};
  readRoute=function(){
    const [path,query='']=location.hash.slice(1).split('?'),[p,id='',date='']=path.split('/');
    let did='';try{did=decodeURIComponent(id);}catch{}
    const d=driverById(did);if(d&&ui.company!=='all'&&d.companyId!==ui.company)ui.company='all';
    const page=Object.hasOwn(names,p)?p:'alerts',search=new URLSearchParams(query);
    setRoute(page,{driverId:did,date,view:search.get('view')||'logs',queue:['alerts','violations'].includes(page)?search:null},true);
  };
  function titlePage(){document.title=(names[state.page]||'Driver HOS')+' · Dealer ELD';}
  function navLink(page,ic,label){
    const active=state.page===page;
    return '<a class="dnav '+(active?'is-active':'')+'" href="'+E(routeUrl(page,ui.driver,ui.date,ui.view))+'" data-dl="nav" data-page="'+page+'" title="'+E(label)+'" '+(active?'aria-current="page"':'')+'>'+I(ic)+'<span>'+E(label)+'</span></a>';
  }
  function navSection(group,label,items){
    const open=state.navGroups[group]!==false;
    return '<div class="navsection">'+btn('group',E(label)+I(open?'down':'chevron'),'data-group="'+group+'" aria-expanded="'+open+'"','nav-group-button')+'<div class="naventries '+(open?'':'is-hidden')+'">'+items+'</div></div>';
  }
  function renderNavigation(){
    const wide=ui.nav??(state.page!=='logs');
    document.body.classList.toggle('logs-view',state.page==='logs');document.body.classList.toggle('nav-wide',wide);document.body.classList.toggle('nav-open',ui.mobileNav);
    const operator=ui.sample?'Sample fleet':currentOperatorName();
    document.getElementById('sidebar').innerHTML='<a href="#alerts" class="dl-brand" data-dl="nav" data-page="alerts" aria-label="Dealer ELD home"><img src="./dealer-mark.svg" alt="" width="33" height="33"><b>DEALER <strong>ELD</strong></b></a>'+
      '<nav class="dnav-list">'+navSection('overview','Overview',navLink('dashboard','grid','Fleet overview')+navLink('companies','building','Companies')+navLink('drivers','users','Drivers')+navLink('fleet','truck','Vehicles'))+
      navSection('compliance','Compliance',navLink('logs','graph','Driver HOS')+navLink('violations','shield','Violations')+navLink('alerts','alert','Errors & Warnings')+navLink('transfer','file','FMCSA Transfer'))+
      navSection('safety','Safety',navLink('contacts','phone','Driver contacts'))+
      navSection('maintenance','Maintenance',navLink('connectivity','signal','ELD connectivity'))+
      navSection('documents','Documents',navLink('documents','trailer','Trip documents')+navLink('reports','file','Reports'))+'</nav>'+
      '<div class="dnav-bottom">'+navLink('settings','settings','Settings')+btn('account','<span class="operator-avatar">'+(ui.sample?I('user'):E(initials(operator)))+'</span><span>'+E(operator)+'</span>','title="'+E(operator)+'"','dnav account-link')+'</div>';
    const co=liveCompanies.find(c=>c.id===ui.company);
    const title=co?.name||'Select company';
    document.getElementById('topbar').innerHTML='<div class="dl-nav-head">'+ib('navigation','panel','Toggle navigation')+'<b class="top-brand">DEALER <span>ELD</span></b><i class="dv"></i><span class="route-title"'+(['alerts','violations'].includes(state.page)?' role="heading" aria-level="1"':'')+'>'+E(names[state.page]||'Driver HOS')+'</span></div>'+
      btn('search',I('search')+'<span>Search driver</span><kbd>Ctrl K</kbd>','aria-label="Search driver"','search-open')+
      '<div class="top-right">'+btn('company',I('building')+'<span>'+E(title)+'</span>'+I('chevrons'),'aria-label="Select company"','company-open')+(ui.sample?sampleLogin:ib('account','user','Account'))+'</div>';
    const storage=document.getElementById('storage-message');
    const failed=!ui.sample&&LiveAPI.status==='offline',stale=db.drivers.length>0;
    storage.innerHTML=failed?'<div class="connection-error">'+I('wifiOff')+(stale?'Connection interrupted. Showing the last received records.':'Fleet connection unavailable.')+btn('refresh','Retry')+'</div>':'';
    document.documentElement.dataset.theme=db.settings.theme;
    if(db.settings.customAccentEnabled){document.documentElement.style.setProperty('--green',db.settings.customAccent);document.documentElement.style.setProperty('--green2',db.settings.customAccent2);}
    else{document.documentElement.style.removeProperty('--green');document.documentElement.style.removeProperty('--green2');}
  }
  renderChrome=renderNavigation;
  function renderWorkspace() {
    if(!appBooted&&!ui.sample)return;
    const main=document.getElementById('main');
    const focus=document.activeElement;
    if(main.contains(focus)&&focus.matches('input[type="search"]')){ui.restoreQuery=[focus.selectionStart,focus.selectionEnd];}
    if(window.NEKSUS_LOG_DRAFT_ACTIVE&&main.querySelector('.stack-editor form')&&state.page==='logs')return;
    renderNavigation();titlePage();
    const pageFns={logs:logsPage,alerts:issuesPage,violations:issuesPage,drivers:directoryPage,companies:directoryPage,fleet:directoryPage,dashboard:overviewPage,reports:reportsPage,settings:settingsPage,transfer:transferPage,contacts:directoryPage,connectivity:directoryPage,documents:directoryPage};
    main.innerHTML=(pageFns[state.page]||logsPage)();
    if(['alerts','violations'].includes(state.page)){
      const hash=routeUrl(state.page);
      if(location.hash!==hash)history.replaceState(null,'',hash);
    }
    if(ui.restoreQuery){const q=main.querySelector('input[type="search"]');if(q){q.focus({preventScroll:true});q.setSelectionRange(...ui.restoreQuery);}ui.restoreQuery=null;}
  }
  render=renderWorkspace;
  function ensureDays(d,dates){
    if(ui.sample){for(const date of dates){const k=d.id+':'+date;if(!liveLogs.has(k))liveLogs.set(k,F.log(d,date,liveAlerts));}return;}
    if(ui.refreshing||!LiveAPI.isEnabled()||!LiveAPI.config.adminToken)return;
    for(const date of dates){
      const k=d.id+':'+date,exists=liveLogs.has(k),fresh=Date.now()-(liveFetchStamp.get('log:'+k)||0)<30000;
      if((exists&&(date!==topDay(d)||fresh))||ui.queue.has(k)||ui.errors.has(k))continue;
      const run=Promise.resolve().then(()=>LiveAPI.loadLog(d.id,date)).catch(()=>{ui.errors.set(k,'Could not load this day.');})
        .finally(()=>{ui.queue.delete(k);if(state.page==='logs'&&ui.driver===d.id&&!window.NEKSUS_LOG_DRAFT_ACTIVE)render();});
      ui.queue.set(k,run);
    }
  }
  // Realtime subscription and the visible day loader share the same request cache.
  LiveAPI.ensureVisibleData=async function(){if(ui.sample||!appBooted||state.page!=='logs'||!this.isEnabled()||!state.driverId)return;
    this.subscribeDriver(state.driverId);const d=driverById(state.driverId);if(d&&!window.NEKSUS_LOG_DRAFT_ACTIVE)ensureDays(d,visibleDates(d));};
  const oldDriverLoad=LiveAPI.loadDrivers.bind(LiveAPI);
  LiveAPI.loadDrivers=async function(){await oldDriverLoad();if(ui.driver&&driverById(ui.driver))state.driverId=ui.driver;};
  function visibleDates(d){
    const min=dateMinus(topDay(d),29),width=ui.view==='logs'?ui.span:1;
    return Array.from({length:width},(_,i)=>dateMinus(ui.date,i)).filter(day=>day>=min);
  }
  const getDay=(d,date)=>liveLogs.get(d.id+':'+date);
  function clocks(d){
    if(!ui.sample)return hos(d,topDay(d));
    // Saved counter snapshot at the sample's last dispatch update.
    if(!d.index)return {break:349,drive:244,shift:285,cycle:2438};
    return {break:406-d.index*11,drive:530-d.index*13,shift:637-d.index*18,cycle:3030-d.index*56};
  }
  function renderClocks(d){
    const h=clocks(d);
    return '<div class="dl-clocks" aria-label="Remaining hours of service">'+[['break','Break',480],['drive','Drive',660],['shift','Shift',840],['cycle','Cycle',4200]].map(([k,label,max])=>{
      const missing=h.onlinePending||h[k]==null,amount=missing?0:Math.max(0,Math.min(100,h[k]/max*100));
      return '<div class="dl-clock clock-'+k+'" aria-label="'+label+' remaining '+(missing?'unavailable':hhmm(h[k]))+'"><svg viewBox="0 0 70 70" aria-hidden="true"><circle class="clock-track" cx="35" cy="35" r="30"/><circle class="clock-progress" cx="35" cy="35" r="30" pathLength="100" stroke-dasharray="'+amount+' 100"/></svg><div><strong>'+(missing?'—':hhmm(h[k]))+'</strong><span>'+label+'</span></div></div>';
    }).join('')+'</div>';
  }
  function driverSummary(d){
    const contact=canWrite()?'<button class="dl-btn" data-action="send-driver-alarm" data-id="'+E(d.id)+'">'+I('bell')+' Alarm</button>':'';
    return '<header class="driver-summary"><div class="driver-identity"><div class="driver-headline">'+
      btn('search','<h1>'+E(d.name)+'</h1>'+I('down'),'aria-label="Change driver, '+E(d.name)+'"','driver-pick')+badge(d.status)+'</div>'+
      '<div class="driver-sub">'+I('truck')+'<span>Unit <b>'+E(d.truck||'—')+'</b></span><i></i>'+I('location')+'<span>'+E(d.liveLocation||'Location unavailable')+'</span></div>'+
      '<div class="connection-status '+(d.connected?'connected':'')+'">'+I(d.connected?'signal':'wifiOff')+(d.connected?'ELD connected':'ELD disconnected')+'</div></div>'+
      renderClocks(d)+'<div class="trip-info"><div><span>Trailer</span><b>'+E(d.trailer||'—')+'</b></div><div><span>Shipping docs</span><b>'+E(d.bol||'—')+'</b></div>'+
      (canWrite()?'<button class="trip-edit" title="Edit trip information" aria-label="Edit trip information" data-action="driver-trip-info" data-id="'+E(d.id)+'">'+I('edit')+'</button>':'')+
      '</div><div class="driver-actions">'+contact+btn('profile',I('user')+'<span>Profile</span>','title="Driver profile"')+'</div></header>';
  }
  function dateBar(d){
    const days=visibleDates(d),first=days.at(-1),end=ui.date,label=first===end?L.dateText(end,{year:'numeric'}):L.dateText(first)+' – '+L.dateText(end,{year:'numeric'});
    const tabs=[['logs','graph','Daily logs'],['events','list','Event list'],['original','original','Original events']];
    return '<div class="log-toolbar"><div class="dl-tabs" role="group" aria-label="Log view">'+tabs.map(([v,ic,t])=>btn('view',I(ic)+t,'data-view="'+v+'" aria-pressed="'+(v===ui.view)+'"','dl-tab '+(v===ui.view?'selected':''))).join('')+'</div>'+
      '<div class="log-tools">'+(canWrite()&&ui.view==='logs'?'<button class="dl-btn" data-action="stack-swap">'+I('refresh')+' Swap</button><button class="dl-icon hidden" data-action="stack-swap-cancel" aria-label="Cancel swap">'+I('close')+'</button>':'')+
      ib('refresh','refresh','Refresh logs',ui.refreshing?'disabled':'')+
      '<div class="date-nav">'+ib('prev','left','Previous '+(ui.view==='logs'?'period':'day'),ui.date<=dateMinus(topDay(d),29)?'disabled':'')+btn('calendar',I('calendar')+'<span>'+E(label)+'</span>','aria-label="Choose log dates"','date-button')+ib('next','chevron','Next '+(ui.view==='logs'?'period':'day'),ui.date>=topDay(d)?'disabled':'')+'</div>'+
      ib('export','download','Export displayed records')+'</div></div>';
  }
  function dayIssues(d,date,log){
    const list=activeAlerts().filter(a=>a.driverId===d.id&&(a.date===date||(!a.date&&a.eventId&&log.events.some(e=>e.id===a.eventId))));
    const linked=new Set(list.map(a=>a.eventId));
    for(const e of log.events) if(e.flag&&!linked.has(e.id))list.push({id:e.id,title:e.note||e.type,level:'Error',driverId:d.id,date,eventId:e.id,detail:e.location});
    return list;
  }
  function actualDay(d,date){
    const log=getDay(d,date);if(!log)return null;
    if(ui.sample)return log;
    return {...log,segments:logSegments(d,date)};
  }
  function plot(d,date,log,issues) {
    const startSecond=s=>s.startSecond??s.start*60,endSecond=s=>s.endSecond??s.end*60;
    const rows={OFF:16,SB:48,DR:80,ON:112},xs=log.segments.filter(s=>L.statuses.includes(s.status));
    const stats=L.dayStats(log),interactive=canWrite();
    const pts=xs.map((s,i)=>{
      const from=startSecond(s)/60,to=endSecond(s)/60,y=rows[s.status],prior=xs[i-1];
      return 'M'+from+' '+(prior&&endSecond(prior)===startSecond(s)?rows[prior.status]:y)+'V'+y+'H'+to;
    }).join(' ');
    const read=L.events(log);
    const points=read.filter(e=>L.kind(e.type).includes('intermediate'));
    const alertPoints=issues.map(a=>read.find(e=>a.eventId&&e.id===a.eventId)).filter(Boolean);
    const mark=(e,isAlert)=>{
      const s=xs.find(s=>e.second>=startSecond(s)&&e.second<endSecond(s));
      const y=rows[s?.status]||rows.DR;
      return '<button class="graph-point '+(isAlert?'alert-point':'')+(isAlert&&ui.noteFocus===e.id?' linked-point':'')+'" style="left:'+Math.min(100,e.second/864)+'%;top:'+(y/128*100)+'%" data-dl="event" data-date="'+date+'" data-id="'+E(e.id)+'" title="'+E(L.time(e.second,true)+' · '+(e.note||e.label))+'" aria-label="'+E((e.note||e.label)+' at '+L.time(e.second,true))+'"></button>';
    };
    const hits=xs.map((s,i)=>{
      const from=startSecond(s)/60,to=endSecond(s)/60,label=L.labels[s.special]||L.labels[s.status],size=Math.max(0,to-from);
      const tip=label+' · '+L.time(startSecond(s),true)+' – '+L.time(endSecond(s),true);
      const attrs='data-stack-seg="'+i+'" data-stack-id="'+E(s.id)+'" data-stack-label="'+E(label)+'" data-stack-time="'+E(L.time(startSecond(s),true)+' – '+L.time(endSecond(s),true))+'" data-stack-duration="'+L.hms(endSecond(s)-startSecond(s))+'"';
      return '<rect class="'+(interactive?'stack-segment-hit':'read-hit')+'" '+(interactive?attrs:'data-dl="segment" data-index="'+i+'" data-date="'+date+'" tabindex="0" role="button" aria-label="'+E(tip)+'"')+' x="'+from+'" width="'+size+'" y="0" height="128" fill="transparent"><title>'+E(tip)+'</title></rect>';
    }).join('');
    const boundaries=interactive?xs.slice(1).map((s,i)=>'<rect class="stack-boundary-hit" data-stack-boundary="'+(i+1)+'" x="'+(s.start-4)+'" y="0" width="8" height="128"><title>Adjust transition</title></rect>').join(''):'';
    const labels=Array.from({length:25},(_,h)=>'<span class="'+(h%2?'odd':'')+'" style="left:'+(h/24*100)+'%">'+(h===0||h===24?'M':h===12?'N':h%12)+'</span>').join('');
    const keyPoints=xs.filter(s=>s.note==='PTI'||/fuel/i.test(s.note||'')).slice(0,5);
    const symbols=keyPoints.map(s=>'<span class="plot-note" style="left:'+s.start/14.4+'%" title="'+E(s.note+' · '+L.time(startSecond(s),true))+'">'+I(s.note==='PTI'?'shield':'flag')+'</span>').join('');
    const last=xs.at(-1),today=date===topDay(d),cursor=today&&last&&endSecond(last)<86400?endSecond(last)/864:null;
    const ticks='<pattern id="ticks-'+date+'" width="60" height="32" patternUnits="userSpaceOnUse"><path d="M0 0V32" class="hour-line"/><path d="M15 25v7m15-11v11m15-7v7M5 29v3m5-3v3m10-3v3m5-3v3m10-3v3m5-3v3m10-3v3m5-3v3" class="tick-line"/></pattern>';
    return '<div class="chart-block"><div class="axis-times">'+labels+'</div><div class="axis-tags">'+symbols+'</div><div class="chart-grid">'+
      '<div class="row-labels">'+L.statuses.map(s=>'<span class="axis-label axis-'+s+'">'+s+'</span>').join('')+'</div>'+
      '<div class="plot-field stack-graph-wrap"><svg '+(interactive?'class="stack-log-svg'+(window.dealerEditor.isSwapping()?' swap-mode':'')+'"':'class="read-log-svg"')+' data-driver="'+E(d.id)+'" data-date="'+date+'" viewBox="0 0 1440 128" preserveAspectRatio="none" role="group" aria-label="Duty status graph for '+date+'"><defs>'+ticks+'</defs>'+
      L.statuses.map((s,i)=>'<rect class="band band-'+s+'" x="0" y="'+i*32+'" width="1440" height="32"/>').join('')+
      '<rect width="1440" height="128" fill="url(#ticks-'+date+')"/><path class="horizon" d="M0 .5h1440M0 32h1440M0 64h1440M0 96h1440M0 127.5h1440"/>'+
      (cursor!=null?'<rect x="'+cursor*14.4+'" y="0" width="'+(1440-cursor*14.4)+'" height="128" class="remaining-day"/>':'')+
      '<path class="duty-trace" d="'+pts+'"/>'+hits+boundaries+'<line class="stack-drag-guide" y1="0" y2="128"/></svg>'+
      points.map(e=>mark(e,false)).join('')+alertPoints.map(e=>mark(e,true)).join('')+
      (cursor!=null?'<span class="asof-line" style="left:'+cursor+'%"><span>'+L.time(endSecond(last),true)+'</span></span>':'')+
      '<div class="stack-duration-tooltip" hidden></div></div><div class="row-totals">'+L.statuses.map(s=>'<span>'+hhmm(stats.totals[s]/60)+'</span>').join('')+'</div></div></div>';
  }
  function tableOfEvents(d,date,log,original=false) {
    const rows=L.events(log,original);
    const heads=['No.','Event','Start ('+zone(d,date)+')','Duration','Location','Vehicle','Odometer','Eng. hours','Notes','Trailer','Document','Seq. ID'];
    const fmt=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:1}):'—';
    return '<div class="dl-table-scroll event-scroll" tabindex="0" aria-label="Events for '+date+'"><table class="dl-table events"><thead><tr>'+heads.map(h=>'<th scope="col">'+E(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map((e,i)=>{
      const rowId=E(e.id),label=e.label||e.type;
      return '<tr '+(ui.noteFocus===e.id?'class="focused-row"':'')+'><td class="muted">'+(i+1)+'</td><td><button class="ev-label '+(e.flag?'ev-error':'ev-'+E(e.status))+'" data-dl="event" data-date="'+date+'" data-id="'+rowId+'" data-original="'+original+'">'+E(label)+'</button><small class="ev-source">'+E(e.source||'—')+'</small></td>'+
        '<td class="num">'+L.time(e.second)+'</td><td class="num">'+(e.duration==null?'—':L.hms(e.duration*60))+'</td><td>'+E(e.location||'—')+'</td><td>'+E(e.vehicle||d.truck||'—')+'</td>'+
        '<td class="num '+(e.flag?'hot-value':'')+'">'+fmt(e.odo)+'</td><td class="num">'+fmt(e.engineHours)+'</td><td>'+E(e.note||'—')+'</td><td>'+E(e.trailer||'—')+'</td><td>'+E(e.bol||'—')+'</td><td>'+E(e.sequence??'—')+'</td></tr>';
    }).join('')+'</tbody></table>'+(rows.length?'':empty('No events recorded for this day.'))+'</div>';
  }
  function zone(d,date){
    try{return new Intl.DateTimeFormat('en-US',{timeZone:d.timezone,timeZoneName:'short'}).formatToParts(new Date(date+'T12:00Z')).find(x=>x.type==='timeZoneName')?.value||d.timezone;}catch{return d.timezone||'Local';}
  }
  function dayCard(d,date){
    const log=actualDay(d,date),fold=ui.fold.has(date)&&ui.view==='logs',open=ui.tables.has(date),original=ui.view==='original';
    const label=L.dateText(date,{weekday:'short',month:'short',day:'numeric',year:'numeric'});
    const head='<span class="day-date">'+I('calendar')+'<strong>'+E(label)+'</strong></span>';
    if(!log){
      const err=ui.errors.has(d.id+':'+date);
      return '<section class="log-day stack-day" data-date="'+date+'"><header class="day-head">'+head+'</header><div class="dl-empty">'+(err?'Could not load this day. '+btn('retry-day','Retry','data-date="'+date+'"'):'Loading records…')+'</div></section>';
    }
    const stats=L.dayStats(log),issues=dayIssues(d,date,log),n=L.events(log,original).length,metaSeg=log.segments.at(-1);
    let cert=log.certified;
    if(cert==null&&date===dateMinus(topDay(d),1)&&typeof d.certified==='boolean')cert=d.certified;
    const certLabel=cert===true?'Certified':cert===false?'Uncertified':'';
    const meta=(ic,text,title)=>'<span class="day-meta" title="'+E(title)+'">'+I(ic)+E(text)+'</span>';
    const graph=log.segments.length?plot(d,date,log,issues):empty('No duty segments recorded.');
    const issuesBtn=issues.length?btn('day-issues',I('alert')+'<b>'+issues.length+' '+(issues.length===1?'issue':'issues')+'</b><span>'+E(issues.slice(0,2).map(a=>a.title).join(' · '))+'</span>','data-date="'+date+'"','day-issues'):'<span class="no-issues">'+I('checkCircle')+' No flagged events</span>';
    return '<section class="log-day stack-day" data-date="'+date+'"><header class="day-head">'+head+
      (certLabel?'<span class="cert '+(cert?'yes':'no')+'">'+I(cert?'checkCircle':'edit')+certLabel+'</span>':'')+
      '<div class="day-details">'+meta('trailer',metaSeg?.trailer||'—','Trailer')+meta('file',metaSeg?.bol||'—','Shipping document')+meta('road',stats.miles==null?'— mi':stats.miles+' mi','Recorded odometer difference')+meta('clock',hhmm(stats.work/60),'On-duty and driving time')+'</div><div class="day-end">'+
      (canWrite()&&log.editHistory?.some(x=>!x.undoneAt)?'<button class="dl-btn" data-action="stack-undo" data-date="'+date+'">'+I('original')+' Undo</button>':'')+
      (ui.view==='logs'?ib('fold',fold?'chevron':'down',(fold?'Expand ':'Collapse ')+label,'data-date="'+date+'" aria-expanded="'+!fold+'"'):'')+'</div></header>'+
      (fold?'':(ui.view==='logs'?graph:'')+'<div class="stack-editor-slot">'+(canWrite()?window.dealerEditor.editor(d,date,log.segments):'')+'</div>'+
      '<div class="day-foot">'+issuesBtn+'<div class="event-count">'+(ui.view==='logs'?btn('events-day',I('list')+n+' events '+I(open?'down':'chevron'),'data-date="'+date+'" aria-expanded="'+open+'"','events-toggle'):'<span>'+n+' '+(original?'original records':'events')+'</span>')+'</div></div>'+
      ((ui.view!=='logs'||open)?tableOfEvents(d,date,log,original):'')+(canWrite()?window.dealerEditor.history(log):''))+'</section>';
  }
  function logsPage(){
    const roster=scopeDrivers(),d=roster.find(x=>x.id===ui.driver)||roster[0];
    if(!d)return '<div class="page-pad">'+empty(LiveAPI.status==='connecting'?'Loading your drivers…':'No drivers in this company.',btn('company','Choose company'))+'</div>';
    if(d.id!==ui.driver){ui.driver=d.id;state.driverId=d.id;ui.date=topDay(d);state.date=ui.date;history.replaceState(null,'',routeUrl('logs',d.id,ui.date,ui.view));}
    const dates=visibleDates(d);ensureDays(d,dates);
    return driverSummary(d)+dateBar(d)+'<div class="days-list">'+dates.map(date=>dayCard(d,date)).join('')+'</div>';
  }
  function options(list,value){return list.map(([v,t])=>'<option value="'+E(v)+'" '+(v===value?'selected':'')+'>'+E(t)+'</option>').join('');}
  function select(label,id,list,value){
    return '<label class="filter-field"><span>'+E(label)+'</span><select data-filter="'+id+'">'+options(list,value)+'</select></label>';
  }
  function companyOptions(){return [['all','All companies'],...liveCompanies.map(c=>[c.id,c.name])];}
  function pager(data,unit='records'){
    const {current,last,total,start,rows}=data;
    return '<div class="dl-pager"><span>'+(total?(start+1)+'–'+(start+rows.length)+' of '+total+' '+unit:'0 '+unit)+'</span><div><label>Rows per page <select data-filter="size">'+options([10,25,50].map(x=>[String(x),String(x)]),String(ui.size))+'</select></label>'+
      '<b>Page '+current+' of '+last+'</b>'+ib('page-first','firstPage','First page',current===1?'disabled':'')+ib('page-prev','left','Previous page',current===1?'disabled':'')+ib('page-next','chevron','Next page',current===last?'disabled':'')+ib('page-last','lastPage','Last page',current===last?'disabled':'')+'</div></div>';
  }
  function pageTitle(name,actions=''){return '<header class="page-title"><h1>'+E(name)+'</h1><div>'+actions+'</div></header>';}
  function listTable(heads,rows,fallback){return '<div class="dl-table-scroll"><table class="dl-table fleet-table"><thead><tr>'+heads.map(h=>'<th scope="col">'+E(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>'+(rows.length?'':empty(fallback||'No matching records.',btn('reset','Reset filters')))+'</div>';}
  function driverLink(d,other=''){
    const date=other.match(/data-date="([0-9-]+)"/)?.[1]||topDay(d);
    return '<a class="person-link" data-dl="open-driver" data-id="'+E(d.id)+'" '+other+' href="'+E(routeUrl('logs',d.id,date,'logs'))+'">'+E(d.name)+'</a>';
  }
  const queueSorts={company:'carrier',driver:'name',status:'status'};
  function issueGroups(){
    const roster=new Map(scopeDrivers().map(d=>[d.id,d]));
    const alerts=activeAlerts().filter(a=>roster.has(a.driverId)
      &&(state.page!=='violations'||/hos|violation/i.test(a.kind))
      &&(ui.driverFilter==='all'||a.driverId===ui.driverFilter));
    const groups=new Map();
    for(const alert of alerts){
      const severity=L.issueClass(alert);
      if((ui.error!=='all'||ui.warning!=='all')&&alert.title!==(severity==='Error'?ui.error:ui.warning))continue;
      if(!groups.has(alert.driverId))groups.set(alert.driverId,{driver:roster.get(alert.driverId),alerts:[]});
      groups.get(alert.driverId).alerts.push(alert);
    }
    const rows=Array.from(groups.values());
    for(const row of rows)row.alerts.sort((a,b)=>Number(L.issueClass(a)!=='Error')-Number(L.issueClass(b)!=='Error')||String(b.date).localeCompare(String(a.date)));
    const [field,dir]=ui.sort.split('-');
    if(Object.hasOwn(queueSorts,field)){
      const key=queueSorts[field];
      rows.sort((a,b)=>String(a.driver[key]||'').localeCompare(String(b.driver[key]||''))*(dir==='desc'?-1:1));
    }
    return {alerts,rows};
  }
  function issueButton(a){
    const severity=L.issueClass(a);
    return btn('issue',E(a.title),'aria-label="'+E(severity+': '+a.title)+'" data-id="'+E(a.id)+'"','issue-chip '+severity.toLowerCase());
  }
  function issuePicker(driverId){
    const group=issueGroups().rows.find(row=>row.driver.id===driverId);
    if(!group)return;
    const rows=group.alerts.map(a=>`<li><div>${issueButton(a)}<time>${L.dateKey(a.date)?L.dateText(a.date,{year:'numeric'}):'Date unavailable'}</time></div>${ib('issue-log','graph','Open log for '+a.title,'data-id="'+E(a.id)+'"')}</li>`);
    showModal(group.driver.name,'<ul class="group-issues">'+rows.join('')+'</ul>');
  }
  function issuesPage(){
    const viol=state.page==='violations',drivers=scopeDrivers(),{alerts,rows}=issueGroups();
    const choices=severity=>[...new Set(alerts.filter(a=>L.issueClass(a)===severity).map(a=>a.title))].sort().map(x=>[x,x]);
    const pg=L.page(rows,ui.page,ui.size);ui.page=pg.current;
    const records=pg.rows.map(({driver:d,alerts:matches},i)=>{
      const a=matches[0],more=matches.length-1;
      const others=more?btn('driver-issues','+'+more,'data-id="'+E(d.id)+'" aria-label="'+E('Show all '+matches.length+' issues for '+d.name)+'"','issue-more'):'';
      const day=L.dateKey(a.date)?'data-date="'+a.date+'"':'';
      return `<tr><td class="muted">${pg.start+i+1}</td><td>${E(d.carrier)}</td><td>${driverLink(d,day)}</td><td>${badge(d.status)}</td><td><div class="issue-cell">${issueButton(a)}${others}</div></td><td class="last">${ib('issue-log','graph','Open '+d.name+' log','data-id="'+E(a.id)+'"')}</td></tr>`;
    });
    const heads=['No.','Company','Driver','Status',viol?'Violation':'Error & Warning','Action'].map(label=>{
      const field=label.toLowerCase();
      if(!Object.hasOwn(queueSorts,field))return '<th scope="col">'+E(label)+'</th>';
      const current=ui.sort.startsWith(field+'-'),descending=current&&ui.sort.endsWith('-desc');
      return '<th scope="col" aria-sort="'+(current?(descending?'descending':'ascending'):'none')+'">'+btn('sort',label+I(current?'down':'chevrons'),'data-field="'+field+'" aria-label="Sort by '+field+'"','sort-header '+(current?'sorted ':'')+(descending?'desc':''))+'</th>';
    });
    const table='<div class="dl-table-scroll"><table class="dl-table fleet-table issue-table"><thead><tr>'+heads.join('')+'</tr></thead><tbody>'+records.join('')+'</tbody></table>'+
      (records.length?'':empty(viol?'No matching violations.':'No matching issues.',btn('reset','Reset filters')))+'</div>';
    const filters=select('Company','company',companyOptions(),ui.company)+select('Driver','driverFilter',[['all','All drivers'],...drivers.map(d=>[d.id,d.name])],ui.driverFilter)+
      select('Error type','error',[['all','Select error'],...choices('Error')],ui.error)+select('Warning type','warning',[['all','Select warning'],...choices('Warning')],ui.warning);
    const notice=ui.sample?'':LiveAPI.alertLoadError?'<div class="queue-notice" role="status">Issue refresh failed.'+(liveFetchStamp.has('alerts')?' Showing the last received issues.':'')+'</div>':'';
    const loading=!ui.sample&&!liveFetchStamp.has('alerts')&&!LiveAPI.alertLoadError;
    const body=loading?empty('Loading issues…'):(LiveAPI.alertLoadError&&!liveFetchStamp.has('alerts')?'':table+pager(pg,'drivers'));
    return '<div class="page-pad queue-page">'+notice+'<div class="dl-filters queue-filters">'+filters+btn('reset',I('close')+' Reset','','reset-btn')+ib('refresh','refresh','Refresh issues',ui.refreshing?'disabled':'')+'</div>'+body+'</div>';
  }
  const textFilter=()=>'<label class="list-search">'+I('search')+'<input type="search" data-fleet-query placeholder="Search '+E(names[state.page].toLowerCase())+'" aria-label="Search '+E(names[state.page].toLowerCase())+'" value="'+E(ui.q)+'"></label>';
  function directoryPage(){
    const page=state.page,drivers=scopeDrivers(),q=ui.q.trim().toLowerCase(),find=(...xs)=>xs.join(' ').toLowerCase().includes(q);
    let all,heads,row,add;
    if(page==='companies'){
      all=liveCompanies.filter(c=>(ui.company==='all'||ui.company===c.id)&&find(c.name,c.usdot));heads=['Company','USDOT','Drivers','Vehicles',''];add='company';
      row=c=>'<tr><td>'+btn('company-drivers',E(c.name),'data-id="'+E(c.id)+'"','person-link')+'</td><td class="num">'+E(c.usdot)+'</td><td>'+db.drivers.filter(d=>d.companyId===c.id).length+'</td><td>'+liveVehicles.filter(v=>v.companyId===c.id).length+'</td><td class="last">'+ib('company-drivers','users','View company drivers','data-id="'+E(c.id)+'"')+'</td></tr>';
    }else if(['contacts','connectivity','documents'].includes(page)){
      all=drivers.filter(d=>find(d.name,d.carrier,d.truck,d.bol,d.trailer,d.liveLocation,d.phone,d.email));
      const fields={
        contacts:['Unit','Phone','Email'],
        connectivity:['Unit','Last location','ELD connection'],
        documents:['Unit','Trailer','Shipping documents']
      };
      heads=['Driver','Company',...fields[page],'Action'];
      row=d=>{
        const phone=d.phone?'<a class="person-link" href="tel:'+E(d.phone.replace(/[^0-9+]/g,''))+'">'+E(d.phone)+'</a>':'—';
        const email=d.email?'<a class="person-link" href="mailto:'+E(d.email)+'">'+E(d.email)+'</a>':'—';
        const cells=page==='contacts'?[phone,email]:page==='connectivity'?[E(d.liveLocation||'—'),d.connected?'Connected':'Disconnected']:[E(d.trailer||'—'),E(d.bol||'—')];
        return '<tr><td>'+driverLink(d)+'</td><td>'+E(d.carrier)+'</td><td>'+E(d.truck||'—')+'</td>'+cells.map(c=>'<td>'+c+'</td>').join('')+'<td class="last">'+ib('profile-for','user','View '+d.name+' profile','data-id="'+E(d.id)+'"')+'</td></tr>';
      };
    }else if(page==='fleet'){
      all=liveVehicles.filter(v=>(ui.company==='all'||ui.company===v.companyId)&&find(v.unitNumber,v.companyName,v.driverName,v.vin));heads=['Unit','Company','Assigned driver','Vehicle type','VIN',''];add='vehicle';
      row=v=>{const d=driverById(v.driverId);return '<tr><td class="cell-strong">'+I('truck')+' '+E(v.unitNumber)+'</td><td>'+E(v.companyName||'—')+'</td><td>'+(d?driverLink(d):'—')+'</td><td>'+E(v.vehicleType||'—')+'</td><td>'+E(v.vin||'—')+'</td><td class="last">'+(canWrite()?'<button class="dl-icon" data-action="edit-vehicle" data-id="'+E(v.id)+'" aria-label="Edit vehicle">'+I('edit')+'</button>':'')+'</td></tr>';};
    }else{
      all=drivers.filter(d=>(ui.duty==='all'||d.status===ui.duty)&&find(d.name,d.truck,d.id,d.carrier,d.bol));heads=['Driver','Company','Status','Unit','Trailer','Last location','ELD',''];add='driver';
      row=d=>'<tr><td>'+driverLink(d)+'</td><td>'+E(d.carrier)+'</td><td>'+badge(d.status)+'</td><td class="num">'+E(d.truck||'—')+'</td><td>'+E(d.trailer||'—')+'</td><td>'+E(d.liveLocation||'—')+'</td><td><span class="device '+(d.connected?'ok':'')+'">'+I(d.connected?'signal':'wifiOff')+(d.connected?'Connected':'Offline')+'</span></td><td class="last">'+ib('open-driver','graph','View log','data-id="'+E(d.id)+'"')+'</td></tr>';
    }
    const pg=L.page(all,ui.page,ui.size);ui.page=pg.current;
    const actions=add&&canWrite()?'<button class="dl-btn accent" data-action="add-'+add+'">'+I('plus')+' Add '+add+'</button>':'';
    return '<div class="page-pad">'+pageTitle(names[page],actions)+'<div class="dl-filters">'+textFilter()+select('Company','company',companyOptions(),ui.company)+(page==='drivers'?select('Duty status','duty',[['all','All statuses'],...L.statuses.map(s=>[s,L.labels[s]])],ui.duty):'')+btn('reset',I('close')+' Reset','','reset-btn')+'</div>'+listTable(heads,pg.rows.map(row))+pager(pg)+'</div>';
  }
  function overviewPage(){
    const ds=scopeDrivers(),ids=new Set(ds.map(d=>d.id)),alerts=activeAlerts().filter(a=>ids.has(a.driverId));
    const numbers=[['users','Drivers',ds.length,'drivers'],['truck','Vehicles',liveVehicles.filter(v=>ui.company==='all'||v.companyId===ui.company).length,'fleet'],['graph','Driving',ds.filter(d=>d.status==='DR').length,'driving'],['alert','Open issues',alerts.length,'alerts']];
    return '<div class="page-pad">'+pageTitle('Fleet overview',btn('company',I('building')+' Select company'))+'<div class="summary-metrics">'+numbers.map(([ic,t,n,p])=>btn('overview-link',I(ic)+'<span>'+t+'</span><b>'+n+'</b>','data-page="'+p+'"','metric')).join('')+'</div><div class="section-title"><h2>Drivers</h2>'+btn('nav','View all','data-page="drivers"','person-link')+'</div>'+
      listTable(['Driver','Unit','Status','Last location','Company'],ds.slice(0,10).map(d=>'<tr><td>'+driverLink(d)+'</td><td>'+E(d.truck||'—')+'</td><td>'+badge(d.status)+'</td><td>'+E(d.liveLocation||'—')+'</td><td>'+E(d.carrier)+'</td></tr>'),'No assigned drivers.')+'</div>';
  }
  function transferPage(){
    const roster=scopeDrivers();
    if(!roster.length)return '<div class="page-pad">'+empty('No drivers in this company.',btn('company','Choose company'))+'</div>';
    return '<div class="page-pad">'+pageTitle('FMCSA Transfer')+
      '<form class="transfer-form" id="transfer-review"><h2>Review driver logs</h2><p>This workspace supports log review and CSV export. Use your registered ELD for an official transfer.</p>'+
      '<label class="filter-field"><span>Driver</span><select name="driver">'+options(roster.map(d=>[d.id,d.name]),ui.driver||roster[0].id)+'</select></label>'+
      '<button type="submit" class="dl-btn accent">'+I('graph')+' Review 8 days</button></form></div>';
  }
  document.addEventListener('submit',ev=>{
    if(ev.target.id!=='transfer-review')return;
    ev.preventDefault();
    const d=scopeDrivers().find(d=>d.id===ev.target.elements.driver.value);
    if(d){ui.span=8;setRoute('logs',{driverId:d.id,date:topDay(d),view:'logs'});}
  });
  function reportsPage(){
    const reports=[['book','Driver log events','logs'],['users','Driver roster','drivers'],['truck','Vehicle register','vehicles'],['alert','Open issues','issues']];
    return '<div class="page-pad">'+pageTitle('Reports')+'<div class="report-list">'+reports.map(([ic,t,k])=>'<div>'+I(ic)+'<b>'+t+'</b>'+btn('report',I('download')+(k==='logs'?' Select dates':' Export CSV'),'data-kind="'+k+'"')+'</div>').join('')+'</div>';
  }
  function settingsPage(){
    const opts=[['dark','Graphite'],['light','Light'],['purple','Violet'],['orange','Amber'],['green','Forest'],['lime','Lime']];
    return '<div class="page-pad">'+pageTitle('Settings')+'<section class="dl-settings"><h2>Appearance</h2>'+select('Color theme','theme',opts,db.settings.theme)+
      '<div class="settings-row"><label><input type="checkbox" data-accent-enabled '+(db.settings.customAccentEnabled?'checked':'')+'> Use custom accents</label><label>Primary <input type="color" data-color="customAccent" value="'+E(db.settings.customAccent)+'"></label><label>Secondary <input type="color" data-color="customAccent2" value="'+E(db.settings.customAccent2)+'"></label></div>'+
      '<h2>Account</h2><div class="settings-row"><span>'+E(ui.sample?'Sample fleet':currentOperatorName())+'</span>'+(ui.sample?sampleLogin:'<button class="dl-btn" data-action="eld-logout">Sign out</button>')+'</div>'+
      (!ui.sample?'<h2>Connection</h2><div class="settings-row"><span>'+E(LiveAPI.status)+'</span><button class="dl-btn" data-action="live-api-config">Connection settings</button></div>':'')+'</section></div>';
  }
  function closeModal(){if(document.querySelector('#dialog-root .overlay'))closeDialog();}
  const definition=items=>'<dl class="detail-list">'+items.map(([k,v])=>'<div><dt>'+E(k)+'</dt><dd>'+E(v==null||v===''?'—':v)+'</dd></div>').join('')+'</dl>';
  function choose(kind){
    const driver=kind==='search',rows=driver?scopeDrivers():liveCompanies;
    showModal(driver?'Search driver':'Select company','<div class="picker"><label class="picker-field">'+I('search')+'<input id="dealer-picker" type="search" autocomplete="off" aria-label="'+(driver?'Driver name or unit':'Company name or USDOT')+'" placeholder="'+(driver?'Driver name, unit or ID':'Company name or USDOT')+'"></label><div class="picks" id="dealer-options"></div></div>');
    const input=document.getElementById('dealer-picker'),out=document.getElementById('dealer-options');
    const populate=()=>{
      const q=input.value.trim().toLowerCase();
      const data=rows.filter(x=>(driver?[x.name,x.truck,x.id,x.carrier]:[x.name,x.usdot]).join(' ').toLowerCase().includes(q));
      const all=!driver&&!q?[{id:'all',name:'All companies',usdot:''},...data]:data;
      out.innerHTML=all.map(x=>btn(driver?'open-driver':'set-company',
        '<span class="pick-icon">'+I(driver?'user':'building')+'</span><span class="pick-text"><b>'+E(x.name)+'</b><small>'+E(driver?('Unit '+(x.truck||'—')+' · '+x.carrier):(x.usdot?'USDOT '+x.usdot:''))+'</small></span>'+(driver?badge(x.status):(ui.company===x.id?I('check'):'')),
        'data-id="'+E(x.id)+'"','pick-row')).join('')||empty(driver?'No matching drivers.':'No matching companies.');
      ui.searchIndex=0;out.querySelector('button')?.classList.add('key-active');
    };
    populate();input.addEventListener('input',populate);requestAnimationFrame(()=>input.focus());
    input.addEventListener('keydown',ev=>{
      const list=[...out.querySelectorAll('.pick-row')];if(!list.length)return;
      if(ev.key==='Enter'){ev.preventDefault();list[ui.searchIndex]?.click();return;}
      if(!['ArrowDown','ArrowUp'].includes(ev.key))return;ev.preventDefault();
      ui.searchIndex=(ui.searchIndex+(ev.key==='ArrowDown'?1:-1)+list.length)%list.length;
      list.forEach((el,i)=>el.classList.toggle('key-active',i===ui.searchIndex));list[ui.searchIndex].scrollIntoView({block:'nearest'});
    });
  }
  function chooseDates(){
    const d=driverById(ui.driver),max=topDay(d),min=dateMinus(max,29);
    showModal('Log dates','<form id="date-range-form"><label class="filter-field"><span>'+(ui.view==='logs'?'Period ending':'Log date')+'</span><input type="date" name="date" required min="'+min+'" max="'+max+'" value="'+ui.date+'"></label>'+
      (ui.view==='logs'?'<label class="filter-field"><span>Show</span><select name="days">'+options([[1,'1 day'],[3,'3 days'],[7,'7 days'],[8,'8 days'],[14,'14 days'],[30,'30 days']].map(([n,t])=>[String(n),t]),String(ui.span))+'</select></label>':'')+
      '<div class="form-end">'+btn('dismiss','Cancel')+'<button class="dl-btn accent" type="submit">Apply dates</button></div></form>');
    document.getElementById('date-range-form').addEventListener('submit',e=>{e.preventDefault();const f=e.currentTarget;if(!f.reportValidity())return;ui.span=Number(f.elements.days?.value||ui.span);closeDialog();setRoute('logs',{date:f.elements.date.value});});
  }
  function showProfile(d){
    let actions='';
    if(canWrite())actions='<button class="dl-btn" data-action="edit-driver" data-id="'+E(d.id)+'">'+I('edit')+' Edit profile</button><button class="dl-btn" data-action="driver-trip-info" data-id="'+E(d.id)+'">'+I('trailer')+' Edit trip</button>';
    if(d.phone)actions+='<a class="dl-btn" href="tel:'+E(d.phone.replace(/[^0-9+]/g,''))+'">'+I('phone')+' Call driver</a>';
    showModal(d.name,definition([['Driver ID',d.id],['Company',d.carrier],['USDOT',d.usdot],['Unit',d.truck],['Trailer',d.trailer],['Shipping documents',d.bol],['Co-driver',d.coDriver||'Unassigned'],['Home terminal time zone',d.timezone],['Last location',d.liveLocation],['ELD connection',d.connected?'Connected':'Disconnected']]),actions);
  }
  function showEvent(d,date,eventId,original=false,segmentIndex=null){
    const log=actualDay(d,date);if(!log)return;
    const records=L.events(log,original);const e=segmentIndex==null?records.find(e=>e.id===eventId):records.find(e=>e.segmentIndex===segmentIndex);if(!e)return;
    let actions='';
    if(canWrite()&&e.segmentIndex!=null&&ui.view==='logs')actions+=btn('edit-event',I('edit')+' Edit range','data-date="'+date+'" data-index="'+e.segmentIndex+'"');
    if(e.location||e.latitude||e.longitude)actions+='<button class="dl-btn" data-action="stack-location-map" data-lat="'+E(e.latitude||'')+'" data-lon="'+E(e.longitude||'')+'" data-location="'+E(e.location||'')+'">'+I('location')+' Open map</button>';
    if(e.latitude||e.longitude)actions+='<button class="dl-btn" data-action="stack-copy-coordinates" data-lat="'+E(e.latitude||0)+'" data-lon="'+E(e.longitude||0)+'">'+I('copy')+' Coordinates</button>';
    showModal(e.label||e.type,definition([['Driver',d.name],['Start',L.dateText(date,{year:'numeric'})+' · '+L.time(e.second)+' '+zone(d,date)],['Duration',e.duration==null?'—':L.hms(e.duration*60)],['Origin',e.source],['Location',e.location],['Odometer',e.odo==null?'—':formatNum(e.odo)+' mi'],['Engine hours',e.engineHours],['Event ID',e.id],['Notes',e.note]]),actions);
  }
  function issueInfo(a){
    const d=driverById(a.driverId);
    showModal(a.title,definition([['Driver',d?.name],['Company',d?.carrier],['Severity',L.issueClass(a)],['Log date',L.dateKey(a.date)?L.dateText(a.date,{year:'numeric'}):'Unavailable'],['Details',a.detail]]),d?btn('issue-log',I('graph')+' Open log','data-id="'+E(a.id)+'"','dl-btn accent'):'');
  }
  function openIssue(a){
    closeModal();const d=driverById(a.driverId);if(!d)return;
    if(ui.company!=='all'&&ui.company!==d.companyId)ui.company='all';
    let date=L.dateKey(a.date)?a.date:null;
    if(!date&&a.eventId){for(const [k,log] of liveLogs)if(k.startsWith(d.id+':')&&log.events.some(e=>e.id===a.eventId)){date=k.slice(-10);break;}}
    const oldest=dateMinus(topDay(d),29);
    if(date&&(date<oldest||date>topDay(d))){toast('This issue is outside the available 30-day log history.',true);return;}
    setRoute('logs',{driverId:d.id,date:date||topDay(d),view:'logs'});
    ui.noteFocus=a.eventId||'';render();
    if(!date)toast('No log date was supplied for this issue. Showing the latest day.');
  }
  function resetFilters(){ui.sort='queue';ui.company='all';ui.driverFilter='all';ui.error='all';ui.warning='all';ui.duty='all';ui.q='';ui.page=1;state.company='all';render();}
  function selectCompany(id){
    ui.company=id;ui.driverFilter='all';ui.error='all';ui.warning='all';ui.page=1;
    state.company=id==='all'?'all':liveCompanies.find(c=>c.id===id)?.name||'all';
    if(state.page==='logs'){const roster=scopeDrivers(),d=roster.find(x=>x.id===ui.driver)||roster[0];ui.driver=d?.id||'';setRoute('logs',{driverId:ui.driver,date:d?topDay(d):'',view:ui.view});}else render();
  }
  function exportFile(name,heads,rows){downloadText((ui.sample?'Sample_':'')+'Dealer_ELD_'+name+'.csv','\ufeff'+[heads,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');}
  async function exportLogsHere(){
    const d=driverById(ui.driver);if(!d)return;
    const dates=visibleDates(d);ensureDays(d,dates);await Promise.allSettled(dates.map(dt=>ui.queue.get(d.id+':'+dt)).filter(Boolean));
    if(!dates.every(dt=>getDay(d,dt)&&!ui.errors.has(d.id+':'+dt))){toast('Some dates could not be loaded. Retry before exporting.',true);return;}
    const data=dates.slice().reverse().flatMap(date=>L.events(actualDay(d,date),ui.view==='original').map(e=>[d.id,d.name,date,zone(d,date),L.time(e.second),e.label,e.duration==null?'':L.hms(e.duration*60),e.location,e.vehicle||d.truck,e.odo,e.engineHours,e.note,e.trailer,e.bol,e.sequence??'',e.id,e.source]));
    exportFile('Logs_'+d.id+'_'+dates.at(-1)+'_'+dates[0],['Driver ID','Driver','Log date','Zone','Time','Event','Duration','Location','Unit','Odometer','Engine hours','Notes','Trailer','Document','Sequence','Event ID','Origin'],data);
    toast(data.length+' events exported.');
  }
  function exportReport(kind){
    if(kind==='logs'){setRoute('logs');chooseDates();return;}
    const drivers=scopeDrivers(),ids=new Set(drivers.map(x=>x.id));
    if(kind==='drivers')exportFile('Drivers',['ID','Name','Company','Status','Unit','Trailer','Document','Last location'],drivers.map(d=>[d.id,d.name,d.carrier,d.status,d.truck,d.trailer,d.bol,d.liveLocation]));
    if(kind==='vehicles')exportFile('Vehicles',['Unit','Company','Driver','Vehicle type','VIN'],liveVehicles.filter(v=>ui.company==='all'||v.companyId===ui.company).map(v=>[v.unitNumber,v.companyName,v.driverName,v.vehicleType,v.vin]));
    if(kind==='issues')exportFile('Issues',['ID','Driver','Company','Date','Severity','Issue','Details'],activeAlerts().filter(a=>ids.has(a.driverId)).map(a=>[a.id,driverById(a.driverId)?.name,driverById(a.driverId)?.carrier,a.date,L.issueClass(a),a.title,a.detail]));
  }
  async function refresh(){
    if(ui.refreshing)return;
    if(ui.sample){liveLogs.clear();render();toast('Sample records refreshed.');return;}
    ui.refreshing=true;render();
    try{
      const d=driverById(ui.driver);
      if(state.page==='logs'&&d){const dates=visibleDates(d);await Promise.allSettled([...ui.queue.values()]);for(const dt of dates){ui.errors.delete(d.id+':'+dt);liveFetchStamp.delete('log:'+d.id+':'+dt);}
        await Promise.all([LiveAPI.loadHos(d.id),LiveAPI.loadAlerts(),...dates.map(dt=>LiveAPI.loadLog(d.id,dt))]);}
      else{await LiveAPI.refreshCore();if(LiveAPI.status==='offline'||(['alerts','violations'].includes(state.page)&&LiveAPI.alertLoadError))throw new Error('Connection unavailable');}
      toast('Records refreshed.');
    }catch{toast('Refresh failed. Check the connection and retry.',true);}finally{ui.refreshing=false;render();}
  }
  function showAccount(){showModal(ui.sample?'Sample fleet':currentOperatorName(),ui.sample?'<p class="modal-message">You are viewing read-only sample records. Sign in to open your fleet.</p>':definition([['Role',CURRENT_WEB_USER?.role],['Username',CURRENT_WEB_USER?.username]]),ui.sample?sampleLogin:'<button class="dl-btn" data-action="eld-logout">Sign out</button>');}
  document.addEventListener('click',async ev=>{
    const b=ev.target.closest?.('[data-dl]');if(!b||b.disabled)return;
    if(b.tagName==='A'&&(ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey))return;
    ev.preventDefault();const act=b.dataset.dl,id=b.dataset.id,dt=b.dataset.date,d=driverById(ui.driver);
    switch(act){
      case 'nav':state.alertMode=b.dataset.page==='violations'?'violations':'errors';closeModal();setRoute(b.dataset.page);break;
      case 'navigation':if(innerWidth<780)ui.mobileNav=!ui.mobileNav;else{ui.nav=!(ui.nav??(state.page!=='logs'));preferences();}renderNavigation();break;
      case 'group':if(!document.body.classList.contains('nav-wide')&&innerWidth>=780){ui.nav=true;preferences();}state.navGroups[b.dataset.group]=state.navGroups[b.dataset.group]===false;renderNavigation();break;
      case 'search':case 'company':choose(act);break;
      case 'account':showAccount();break;
      case 'profile':if(d)showProfile(d);break;
      case 'profile-for':{const person=driverById(id);if(person)showProfile(person);break;}
      case 'open-driver':closeModal();setRoute('logs',{driverId:id,date:dt||topDay(driverById(id)),view:'logs'});break;
      case 'set-company':closeModal();selectCompany(id);break;
      case 'company-drivers':selectCompany(id);setRoute('drivers');break;
      case 'view':setRoute('logs',{view:b.dataset.view});break;
      case 'prev':case 'next':{const step=ui.view==='logs'?ui.span:1;setRoute('logs',{date:dateMinus(ui.date,act==='next'?-step:step)});break;}
      case 'calendar':chooseDates();break;
      case 'fold':if(ui.fold.has(dt))ui.fold.delete(dt);else ui.fold.add(dt);render();break;
      case 'events-day':if(ui.tables.has(dt))ui.tables.delete(dt);else ui.tables.add(dt);render();break;
      case 'event':if(d)showEvent(d,dt,id,b.dataset.original==='true');break;
      case 'segment':if(d)showEvent(d,dt,null,false,Number(b.dataset.index));break;
      case 'edit-event':closeModal();if(d&&canWrite())window.dealerEditor.select(d,dt,Number(b.dataset.index));break;
      case 'day-issues':{const log=actualDay(d,dt);if(!log)break;
        const day=dayIssues(d,dt,log);showModal('Log issues',definition([['Driver',d.name],['Log date',L.dateText(dt,{year:'numeric'})]])+'<div class="issue-list">'+day.map(a=>'<div>'+I('alert')+'<span><b>'+E(a.title)+'</b><small>'+E(a.detail||'')+'</small></span></div>').join('')+'</div>',btn('day-events','View events','data-date="'+dt+'"','dl-btn accent'));break;}
      case 'day-events':closeModal();setRoute('logs',{date:dt,view:'events'});break;
      case 'sort':{const field=b.dataset.field;ui.sort=field+(ui.sort===field+'-asc'?'-desc': '-asc');ui.page=1;render();break;}
      case 'driver-issues':issuePicker(id);break;
      case 'page-first':ui.page=1;render();break;
      case 'page-last':ui.page=Number.MAX_SAFE_INTEGER;render();break;
      case 'issue':case 'issue-log':{const a=activeAlerts().find(a=>a.id===id);if(a){if(act==='issue')issueInfo(a);else openIssue(a);}break;}
      case 'overview-link':setRoute(b.dataset.page==='driving'?'drivers':b.dataset.page);if(b.dataset.page==='driving'){ui.duty='DR';render();}break;
      case 'refresh':await refresh();break;
      case 'retry-day':ui.errors.delete(d.id+':'+dt);liveFetchStamp.delete('log:'+d.id+':'+dt);render();break;
      case 'export':await exportLogsHere();break;
      case 'report':exportReport(b.dataset.kind);break;
      case 'page-prev':ui.page=Math.max(1,ui.page-1);render();break;
      case 'page-next':ui.page++;render();break;
      case 'reset':resetFilters();break;
      case 'dismiss':closeModal();break;
    }
  });
  document.addEventListener('change',ev=>{
    const el=ev.target,f=el.dataset.filter;
    if(el.hasAttribute('data-accent-enabled')){db.settings.customAccentEnabled=el.checked;persist();render();return;}
    if(el.dataset.color){db.settings[el.dataset.color]=el.value;persist();renderNavigation();return;}
    if(!f)return;
    if(f==='company'){selectCompany(el.value);return;}
    if(f==='theme'){db.settings.theme=el.value;persist();render();return;}
    if(f==='size'){ui.size=Number(el.value);preferences();}else{ui[f]=el.value;if(f==='driverFilter'){ui.error='all';ui.warning='all';}}
    ui.page=1;render();
  });
  document.addEventListener('input',ev=>{if(ev.target.hasAttribute('data-fleet-query')){ui.q=ev.target.value;ui.page=1;render();}});
  document.addEventListener('keydown',ev=>{
    if(ev.key==='Escape'&&ui.mobileNav){ui.mobileNav=false;renderNavigation();}
    if((ev.key.toLowerCase()==='k'&&(ev.ctrlKey||ev.metaKey)||ev.key==='/'&&!ev.target.closest('input,textarea,select,[contenteditable]'))&&(ui.sample||appBooted)){
      ev.preventDefault();ev.stopImmediatePropagation();choose('search');return;
    }
    if(['Enter',' '].includes(ev.key)&&ev.target.matches?.('rect.read-hit')){ev.preventDefault();ev.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}
  },true);
  document.addEventListener('click',ev=>{if(ui.mobileNav&&!ev.target.closest('#sidebar,[data-dl="navigation"]')){ui.mobileNav=false;renderNavigation();}},true);
  // Only the hosted walkthrough or an explicit sample link opens fictional records.
  let session='';try{session=sessionStorage.getItem(AUTH_SESSION_KEY)||'';}catch{}
  const sample=params.get('mode')==='sample'||(!session&&params.get('mode')!=='live'&&document.documentElement.dataset.entry==='sample');
  if(sample){
    ui.sample=true;const data=F.roster();
    db.drivers=data.drivers;liveCompanies=data.companies;liveVehicles=data.vehicles;liveAlerts=data.alerts;CARRIERS.splice(0,CARRIERS.length,...liveCompanies.map(c=>c.name));
    LiveAPI.config.enabled=false;LiveAPI.config.adminToken='';LiveAPI.config.token='';
    document.body.classList.remove('auth-locked');document.getElementById('auth-root').innerHTML='';
    window.addEventListener('hashchange',readRoute);readRoute();
  }else AuthGate.start();
})();
