'use strict';
// Read-only training records. These records never participate in an authenticated session.
const DealerSample=(()=>{
  const end='2026-08-07', cutoff=14*60+32;
  const companies=[['c-1','Northline Freight','3910284'],['c-2','Summit Transport','4073126'],['c-3','Meridian Logistics','3827510'],['c-4','Harborline Carriers','4190628'],['c-5','Cedar Ridge Express','3500917']];
  const people=[
    ['Daniel Mercer','4821','DR','Columbus, OH',0],['Elena Brooks','4806','ON','Dayton, OH',0],
    ['Marcus Reed','4872','SB','Erie, PA',0],['Amelia Torres','2094','DR','Buffalo, NY',1],
    ['Jonas Miller','2116','OFF','Albany, NY',1],['Hannah Kim','7642','ON','Lancaster, PA',2],
    ['Elliot Park','7691','DR','Allentown, PA',2],['Maya Clarke','4813','OFF','Akron, OH',0],
    ['Owen Carter','2089','SB','Syracuse, NY',1],['Nora Bennett','7665','DR','York, PA',2],
    ['Isaac Grant','4890','ON','Toledo, OH',0],['Leah Morgan','7668','SB','Reading, PA',2],
    ['Sofia Hayes','3228','DR','Pittsburgh, PA',3],['Caleb Warren','6304','ON','Canton, OH',4],
    ['Adrian Cole','3251','OFF','Scranton, PA',3],['Tessa Lane','6320','DR','Columbus, OH',4],
    ['Miles Foster','3290','SB','Harrisburg, PA',3]
  ];
  const issues=[
    [0,0,'Odometer jump','Error','odometer',697],[0,0,'Missing power-up','Warning','engine',331],
    [0,2,'Missing shipping document','Warning','documents',597],[1,1,'Missing engine hours','Error','engine',373],
    [2,0,'Uncertified log','Warning','certify',null],[3,0,'Odometer jump','Error','odometer',697],
    [4,1,'ELD disconnected','Warning','disconnect',null],[5,0,'Odometer jump','Error','odometer',697],
    [6,2,'Missing engine hours','Error','engine',373],[7,1,'Missing shipping document','Warning','documents',null],
    [8,0,'Uncertified log','Warning','certify',null],[9,1,'Missing power-up','Warning','engine',331],
    [10,0,'Odometer jump','Error','odometer',697],[11,2,'Uncertified log','Warning','certify',null],
    [12,1,'Odometer jump','Error','odometer',697],[13,0,'Missing engine hours','Error','engine',373],
    [14,1,'Missing shipping document','Warning','documents',null],[15,0,'Odometer jump','Error','odometer',697],
    [16,2,'Uncertified log','Warning','certify',null],[6,0,'Missing shipping document','Warning','documents',null]
  ];
  function roster() {
    const cos=companies.map(([id,name,usdot])=>({id,name,usdot}));
    const drivers=people.map(([name,truck,status,location,ci],i)=>({
      id:'D-'+(1042+i),index:i,name,truck,status,firstName:name.split(' ')[0],lastName:name.split(' ')[1],
      carrier:cos[ci].name,companyId:cos[ci].id,usdot:cos[ci].usdot,vehicleId:'unit-'+truck,
      trailer:'TR-'+(7308+i*9),bol:'BL-'+(518264+i*41),liveLocation:location,timezone:'America/New_York',
      connected:i!==4,coDriver:'',certified:i%4!==2
    }));
    const vehicles=drivers.map(d=>({id:d.vehicleId,unitNumber:d.truck,companyId:d.companyId,companyName:d.carrier,driverId:d.id,driverName:d.name,vehicleType:'TRACTOR',active:true}));
    const alerts=issues.map(([i,age,title,level,kind,minute],j)=>({id:'review-'+j,driverId:drivers[i].id,date:dateMinus(end,age),title,level,kind,priority:level==='Error'?'critical':'warning',status:'open',eventMinute:minute,eventId:minute==null?'':'aux-'+minute,detail:({
      'Odometer jump':'The odometer reading changes abruptly between consecutive records.',
      'Missing power-up':'The first driving period has no preceding engine power-up record.',
      'Missing engine hours':'A recorded event is missing an engine-hour reading.',
      'Uncertified log':'The daily log has no recorded driver certification.',
      'ELD disconnected':'The vehicle stopped reporting its ELD connection.',
      'Missing shipping document':'The shipping document field is empty.'
    })[title]}));
    return {companies:cos,drivers,vehicles,alerts};
  }
  function log(d,date,alerts) {
    const age=Math.round((Date.parse(end)-Date.parse(date))/86400000),last=age===0?cutoff:1440;
    const shift=(d.index%3)*12;
    const dayStart=age===0?[[0,'SB'],[315+shift,'ON'],[331+shift,'DR'],[502+shift,'ON'],[533+shift,'DR'],[683+shift,'OFF'],[714+shift,'DR'],[795+shift,'ON'],[815+shift,d.status]]:
      (age%2?[[0,'OFF'],[53,'SB'],[361+shift,'ON'],[380+shift,'DR'],[543+shift,'ON'],[568+shift,'DR'],[760+shift,'OFF'],[793+shift,'DR'],[969+shift,'ON'],[1008+shift,'SB']]:
        [[0,'SB'],[269+shift,'ON'],[288+shift,'DR'],[493+shift,'OFF'],[530+shift,'DR'],[758+shift,'ON'],[794+shift,'DR'],[965+shift,'SB']]);
    const segs=[],records=[],road=['Cleveland, OH','Mansfield, OH',d.liveLocation], notes={ON:'Loading',SB:'',OFF:'',DR:''};
    let odo=614220-age*385+d.index*414,engine=16283-age*8+d.index*19;
    const increment=d.index*1000+age*70;
    const add=(at,type,values={})=>{records.push({id:'evt-'+increment+'-'+records.length,minute:Math.floor(at/60),second:at,type,status:'',source:'Automatic',location:d.liveLocation,odo:Math.round(odo),engineHours:+engine.toFixed(1),vehicle:d.truck,trailer:d.trailer,bol:d.bol,sequence:8021+increment+records.length,...values});};
    for(let i=0;i<dayStart.length;i++){
      const [start,status]=dayStart[i],stop=dayStart[i+1]?.[0]??last,loc=road[Math.min(2,Math.floor(i/3))];
      const note=i===1&&status==='ON'?'PTI':(status==='ON'&&i===3?'Fuel stop':notes[status]);
      const s={id:'seg-'+increment+'-'+i,start,end:stop,startSecond:start*60,endSecond:stop*60,status,special:'',note,location:loc,source:status==='DR'?'Automatic':'Driver',odoStart:Math.round(odo),engineHours:+engine.toFixed(1),trailer:d.trailer,bol:d.bol};
      segs.push(s);add(start*60,'Duty status',{status,location:loc,note,source:s.source,duration:stop-start});
      if(status==='DR'){
        for(let t=start+60;t<stop;t+=60)add(t*60,'Intermediate',{location:loc,odo:Math.round(odo+(t-start)*.88),engineHours:+(engine+(t-start)/60).toFixed(1)});
        odo+=(stop-start)*.88;
      }
      if(['DR','ON'].includes(status))engine+=(stop-start)/60;
    }
    const dayIssues=alerts.filter(a=>a.driverId===d.id&&a.date===date);
    for(const a of dayIssues.filter(a=>a.eventMinute!=null)){
      const at=a.eventMinute,s=segs.find(s=>at>=s.start&&at<s.end);
      add(at*60+13,'Diagnostic',{id:a.eventId,note:a.title,flag:true,status:s?.status||'',odo:s?.odoStart,engineHours:s?.engineHours,location:s?.location||d.liveLocation});
    }
    if(age>0)add(1439*60+45,'Engine shut-down',{location:road[2]});
    const certified=age>0&&!dayIssues.some(a=>a.kind==='certify');
    return {segments:segs,events:records.sort((a,b)=>a.second-b.second),timezone:d.timezone,certified,editHistory:[],loadedAt:0};
  }
  return {end,cutoff,roster,log};
})();
