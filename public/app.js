'use strict'
const $=id=>document.getElementById(id)
const demo=location.protocol==='file:' || new URLSearchParams(location.search).has('demo')
const api='../plugins/signalk-trip-computer/'
$('count').value=new URLSearchParams(location.search).has('twin')?'2':'1'
$('count').hidden=!demo
$('count').onchange=()=>{data=sample();render()}
let no=localStorage.tcLanguage?localStorage.tcLanguage==='no':demo||/^(nb|no|nn)/.test(navigator.language)
let summary=false,data,offline=false,busy=false,command='',pending=false,error=''
const tr=(en,nb)=>no?nb:en
const fmt=(v,p=1)=>Number.isFinite(v)?v.toFixed(p).replace('.',no?',':'.'):'—'
const stamp=v=>v?new Date(v).toLocaleString(no?'nb-NO':'en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—'
const names=()=>({active:tr('Underway','På tur'),held:tr('Auto-stop off','Autostopp av'),paused:tr('Temporary stop','Midlertidig stopp'),ready:tr('Ready','Klar til avgang'),idle:tr('Idle','Venter på tur'),finished:tr('Trip complete','Tur avsluttet')})
const icon=d=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="'+d+'"/></svg>'
function gauge(title,value,unit,color,base,fixed=false) {
  let max=base
  if(fixed && value>max) color='var(--red)'
  while(!fixed && value>max) max*=2
  const point=(f,r)=>{
    const angle=(f*260-130)*Math.PI/180
    return [160+Math.sin(angle)*r,152-Math.cos(angle)*r]
  }
  const arc=f=>'M'+point(0,132)+'A132 132 0 '+(f*260>180?1:0)+' 1 '+point(f,132)
  const progress=Math.min(1,value/max)
  let ticks=''
  for(let i=0;i<=40;i++) {
    const f=i/40,major=i%(max>99||max%8?10:5)===0,[x,y]=point(f,91)
    ticks+='<path d="M'+point(f,119)+'L'+point(f,major?105:112)+'" stroke="var(--muted)" stroke-width="'+(major?2.5:1.2)+'"/>'
    if(major) ticks+='<text x="'+x+'" y="'+(y+5)+'" font-size="14" fill="var(--muted)">'+fmt(max*f,Number.isInteger(max*f)?0:max<1?2:1)+'</text>'
  }
  return `<div class="gauge"><svg viewBox="0 0 320 267" text-anchor="middle" role="img" aria-label="${title} ${fmt(value)} ${unit}">
   <path d="${arc(1)}" fill="none" stroke="var(--line)" stroke-linecap="round" stroke-width="11"/>
   ${value>0?'<path d="'+arc(progress)+'" stroke="'+color+'" fill="none" stroke-linecap="round" stroke-width="11"/>':''}
   ${ticks}
   ${value!=null?'<path d="M151 12L169 12L160 37Z" transform="rotate('+(progress*260-130)+' 160 152)" fill="var(--ink)"/>':''}
   <text x="160" y="123" font-size="15" font-weight="600" letter-spacing="1" fill="${color}">${title.toUpperCase()}</text>
   <text x="160" y="181" font-size="${value>=100?46:59}" font-weight="650" letter-spacing="-2" fill="var(--ink)">${fmt(value)}</text>
   <text x="160" y="211" font-size="20" fill="${color}">${unit}</text>
  </svg></div>`
}
let graphs=false,details=false,asTime=false
const compact=matchMedia('(max-width: 600px)')
compact.onchange=()=>render()
function duration(seconds) {
  const s=Math.round(seconds)
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).join(':')
}
function engineName(id,twin) {
  if(!twin) return tr('Engine','Motor')
  return id==='port'?tr('Port','Babord'):id==='starboard'?tr('Starboard','Styrbord'):id
}
let trend=true,cursor=null
function timeline(r,mini=false) {
  const engines=Object.keys(r.engines)
  const offset=mini?Math.max(0,r.tripTime-1800):0
  const start=r.startTime/1000+offset
  const rows=(r.samples||[]).filter(row=>row[0]>=start-.001)
  const span=Math.max(1,r.tripTime-offset)
  const at=row=>Math.min(1,Math.max(0,(row[0]-start)/span))
  const selected=mini||cursor==null?rows.at(-1):rows.reduce((a,b)=>!a||Math.abs(b[0]-cursor)<Math.abs(a[0]-cursor)?b:a,null)
  const metrics=[
    [tr('Engine load','Belastning'),'%',100,100,'var(--blue)',0],
    [tr('Fuel flow','Forbruk'),no?'l/t':'L/h',3600000,10,'var(--gold)',1],
    [tr('Engine speed','Turtall'),'RPM',60,1000,'var(--violet)',0]
  ]
  const html=metrics.map(([title,unit,factor,min,color,precision],k)=>{
    const value=(row,i)=>row?.[1+i*3+k]==null?null:row[1+i*3+k]*factor
    const reference=k===0?100:Math.max(...engines.map(id=>r.engines[id][k===1?'maxLPH':'maxRPM']||min))
    const max=Math.max(0,...rows.map(row=>Math.max(...engines.map((_,i)=>value(row,i)||0))))
    const ceiling=max<=reference*1.000001?reference:Math.ceil(max/(min/2))*min/2
    const series=engines.map((id,i)=>{
      let line='',area='',prev=null,lastX=0
      for(const row of rows) {
        const v=value(row,i)
        const gap=prev && row[0]-prev[0]>(r.step||10)*1.6
        if(prev && (v==null || gap)) { area+='L'+lastX+' 100Z';prev=null }
        if(v==null) continue
        const x=(at(row)*1000).toFixed(2), y=(100-v/ceiling*100).toFixed(2)
        const point=x+' '+y
        line+=(prev?'L':'M')+point
        area+=(prev?'L':'M'+x+' 100L')+point
        prev=row;lastX=x
      }
      if(prev) area+='L'+lastX+' 100Z'
      const c=engines.length===1?color:i?'var(--green)':'var(--red)'
      const d=r.engines[id].display
      const v=mini && !r.endTime?[d.currentLoadPercent,d.currentLitresPerHour,d.currentRPM][k]:value(selected,i)
      const marker=mini||v==null?'':`<i class="dot" style="background:${c};left:${100*at(selected)}%;top:${100-v/ceiling*100}%"></i>`
      return {text:`<b style="color:${c}">${engines.length>1?engineName(id,true)+' ':''}${fmt(v,precision)} ${unit}</b>`,
        path:`<path d="${area}" fill="${c}" opacity=".09"/><path d="${line}" fill="none" stroke="${c}" stroke-width="${mini?1.8:2.4}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`,marker}
    })
    const missing=!rows.some(row=>engines.some((_,i)=>value(row,i)!=null))
    if(mini) return `<div class="spark"><div><span>${title}</span>${series.map(s=>s.text).join('')}</div>
      <svg viewBox="0 -4 1000 108" preserveAspectRatio="none">${series.map(s=>s.path).join('')}</svg></div>`
    return `<div class="trendrow"><div class="serieslabel"><strong>${title}</strong>${series.map(s=>s.text).join('')}</div>
      <div class="scale"><span>${ceiling}</span><span>${fmt(ceiling/2,ceiling%2?1:0)}</span><span>0</span></div>
      <div class="trace"><svg viewBox="0 0 1000 100" preserveAspectRatio="none">
      ${series.map(s=>s.path).join('')}</svg>${missing?'<span class="missing">'+tr('No readings','Ingen målinger')+'</span>':''}
      ${selected?'<div class="cross" style="left:'+100*at(selected)+'%"></div>':''}
      ${series.map(s=>s.marker).join('')}</div></div>`
  }).join('')
  if(mini) {
    const windowLabel=offset?tr('Last 30 min','Siste 30 min'):tr('Since departure','Siden avgang')
    $('mini').innerHTML='<small>'+windowLabel+' · '+(r.endTime?tr('Final sample','Siste måling'):tr('Now','Nå'))+'</small>'+html
    return
  }
  $('charts').innerHTML=`<div class="trends">${html}<div class="axis">${[0,.25,.5,.75,1].map(f=>'<span>'+duration(span*f)+'</span>').join('')}</div></div>`
  $('explanation').textContent=tr('Elapsed time','Tid fra start')+' · '+(selected?duration(selected[0]-start):'—')+' · '+tr('Tap a curve to inspect. Double tap to reset.','Trykk på en kurve for å lese av. Dobbelttrykk for å nullstille.')
}
function inspect(e) {
  const trace=e.target.closest('.trace')
  if(!trace) return
  const box=trace.getBoundingClientRect(),r=summary?data.last:data.live
  cursor=r.startTime/1000+r.tripTime*Math.max(0,Math.min(1,(e.clientX-box.left)/box.width))
  timeline(r)
}
$('charts').onpointerdown=inspect
$('charts').onpointermove=e=>{if(e.buttons===1)inspect(e)}
$('charts').ondblclick=()=>{cursor=null;render()}
$('timeline').onclick=()=>{trend=true;cursor=null;render()}
$('histogram').onclick=()=>{trend=false;render()}

function plot(r) {
  const periods=!!data?.last && !!data?.live?.active
  $('period').hidden=!periods
  $('period').textContent=summary?tr('Show current trip','Vis pågående tur'):tr('Show last trip','Vis siste tur')
  $('units').textContent=asTime?tr('Show %','Vis %'):tr('Show time','Vis tid')
  $('charttitle').textContent=summary||r?.endTime?tr('Last trip','Siste tur'):tr('Current trip','Pågående tur')
  $('timeline').textContent=tr('Over time','Over tid')
  $('histogram').textContent=tr('Distribution','Fordeling')
  $('timeline').setAttribute('aria-pressed',trend)
  $('histogram').setAttribute('aria-pressed',!trend)
  $('units').hidden=trend
  if(trend) return timeline(r)
  $('explanation').textContent=tr('Each bar shows the share of recorded engine time in that range. Stopped engines and missing readings are excluded.','Søylene viser andelen av målt motortid i hvert område. Motorstopp og manglende målinger er utelatt.')
  const engines=Object.entries(r.engines)
  const types=[
    ['load',tr('Engine load','Belastning'),'%','var(--blue)'],
    ['fuel',tr('Fuel flow','Forbruk'),no?'l/t':'L/h','var(--gold)'],
    ['rpm',tr('Engine speed','Turtall'),'RPM','var(--violet)']
  ]
  $('charts').innerHTML=engines.map(([id,engine])=>{
    const title=engineName(id,engines.length>1)
    const cards=types.map(([key,label,unit,color])=>{
      const limits=r.bands?.[key]||[]
      const values=engine.bins?.[key]||[]
      const total=values.reduce((sum,v)=>sum+v,0)
      const peak=Math.max(...values)
      const rows=values.map((sec,i)=>{
        const pct=100*sec/total
        const range=i===limits.length?(key==='load'?'80–100':limits[i-1]+'+'):
          (limits[i-1]||0)+'–'+limits[i]
        const percent=sec>0&&pct<0.05?'&lt;0.1 %':fmt(pct,1)+' %'
        return `<div class="band ${sec===peak?'peak':''}" title="${duration(sec)}">
          <span>${range}</span><div class="track"><div style="width:${pct}%"></div></div>
          <strong>${asTime?duration(sec):percent}</strong></div>`
      }).join('')
      return `<article style="--accent:${color}">
        <h3>${label}<span>${unit}</span></h3>
        ${total>0?'<div class="rows">'+rows+'</div>':'<p class="empty">'+tr('No readings yet','Ingen målinger ennå')+'</p>'}
        <div class="measured">${tr('Measured','Målt tid')} <b>${duration(total)}</b></div></article>`
    }).join('')
    return `<div class="chartname"><div class="ename ${engines.length===1?'':id}">${title}</div>
      <span>${tr('Running time','Motortid')} <b>${engine.display.runningTime}</b></span>
      <span>${tr('Fuel used','Diesel brukt')} <b>${fmt(engine.display.fuelUsedLitres)} L</b></span></div>
      <div class="cards">${cards}</div>`
  }).join('')
}

function sample() {
  const engine=(rpm,load,rate,used)=>({maxRPM:3800,maxLPH:65,display:{currentRPM:rpm,currentLoadPercent:load,currentLitresPerHour:rate,
    currentLitresPerNM:rate/12.4,fuelUsedLitres:used,runningTime:'02:12:40',averageRPM:rpm-270,averageLoadPercent:load-9,
    averageLitresPerHour:used/2.25,averageLitresPerNM:used/24.8}})
  const live={state:'active',active:true,startTime:Date.now()-8100000,tripTime:8100,fuelCoverage:1,
    display:{socChangePercentagePoints:12.8,currentSpeedKnots:12.4,currentLitresPerHour:22.6,currentLitresPerNM:22.6/12.4,distanceNM:24.8,tripTime:'02:15:00',
      averageSpeedKnots:11.02,averageLitresPerHour:19.2,averageLitresPerNM:1.74,maximumSpeedKnots:21.5,
      fuelUsedLitres:43.2,runningTime:'02:12:40',fuelCoveragePercent:100},
    engines:{port:engine(2160,54,11.1,21.2),starboard:engine(2200,56,11.5,22)}}
  live.step=10
  live.samples=Array.from({length:811},(_,i)=>{
    const t=i/810
    const cruise=t<0.08?0.15+6*t:t<0.35?0.68:t<0.45?0.24:t<0.68?0.85:t<0.77?0.06:t<0.85?0.56:t<0.88?0.23:t<0.95?0.81:0.56
    const load=Math.max(0,cruise+0.04*Math.sin(i/9)+0.06*Math.sin(i/31)+0.012*Math.sin(i*3))
    const values=a=>[a,(1+18*a)/3600000,(600+2800*a)/60]
    return [live.startTime/1000+i*10,...values(load),...values(load*0.92+0.065*Math.cos(i/21)+0.07)]
  })
  live.samples[810]=[live.startTime/1000+8100,.54,11.1/3600000,36,.56,11.5/3600000,2200/60]
  live.bands={load:[20,40,60,80],fuel:[5,10,15,20,30,50],rpm:[800,1200,1600,2000,2400,3000]}
  live.engines.port.bins={load:[850,1800,4310,860,140],fuel:[1050,3980,2370,430,90,40,0],
    rpm:[460,540,950,2480,2750,650,130]}
  live.engines.starboard.bins={load:[740,1720,4240,1050,210],fuel:[930,3770,2450,620,150,40,0],
    rpm:[410,510,900,2340,2970,670,160]}
  if($('count').value==='1') {
    delete live.engines.starboard
    Object.assign(live.display,{currentLitresPerHour:11.1,currentLitresPerNM:11.1/12.4,
      fuelUsedLitres:21.2,averageLitresPerHour:21.2/2.25,averageLitresPerNM:21.2/24.8})
  }
  live.display.fallbackDistanceNM=0
  const twin=!!live.engines.starboard
  const cost=live.display.fuelUsedLitres*18.9
  live.details={limits:{planingKnots:12,rpm:300,idleRPM:900,dieselPrice:18.9},cost,costPerNM:cost/24.8,
    socStart:62,socLatest:74.8,peakLPH:twin?36.4:18.5,idleTime:765,planingTime:5652,speedCoverage:100,rpmCoverage:100}
  for(const m of Object.values(live.engines))
    Object.assign(m,{peakRPM:3330,peakLoadPercent:97,peakLPH:18.5})
  return {live,last:{...live,active:false,state:'finished',samples:live.samples.map(([t,...rest])=>[t-86400,...rest]),startTime:live.startTime-86400000,endTime:Date.now()-86400000}}
}
function render() {
  const day=document.documentElement.classList.contains('day')
  $('count').ariaLabel=tr('Number of engines','Antall motorer')
  $('count').options[0].textContent=tr('1 engine','1 motor')
  $('count').options[1].textContent=tr('2 engines','2 motorer')
  $('live').textContent=tr('Overview','Oversikt')
  $('summary').textContent=tr('Last trip','Siste tur')
  $('details').textContent=tr('Trip data','Turdata')
  $('details').setAttribute('aria-pressed',details)
  $('graphs').textContent=tr('Charts','Grafer')
  $('graphs').setAttribute('aria-pressed',graphs)
  $('live').setAttribute('aria-pressed',!summary&&!graphs&&!details)
  $('summary').setAttribute('aria-pressed',summary&&!graphs&&!details)
  $('lang').textContent=no?'EN':'NO'
  document.documentElement.lang=no?'nb':'en'
  $('theme').innerHTML=icon(day?'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z':'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0')
  $('theme').ariaLabel=tr('Day or night','Dag eller natt')
  $('full').innerHTML=icon('M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6')
  $('full').ariaLabel=tr('Fullscreen','Fullskjerm')
  $('full').hidden=!document.fullscreenEnabled
  const r=summary?data?.last:data?.live
  const avg=summary||r?.endTime!=null
  $('mode').textContent=demo?'DEMO':data?.parallel?tr('Parallel test','Parallelltest'):''
  $('state').className=r?.active?'':'idle'
  $('state').textContent=offline?tr('Disconnected','Frakoblet'):!data?tr('Connecting…','Kobler til…'):
    !r?tr('No completed trip','Ingen avsluttet tur'):names()[r.state]
  $('clock').textContent=r?.startTime?stamp(r.startTime)+(r.endTime?' – '+stamp(r.endTime):''):''
  const warn=error||(!offline && r?.tripTime>10 && r.fuelCoverage<0.999?
    tr('Incomplete fuel data','Ufullstendige drivstoffdata')+' · '+fmt(r.display.fuelCoveragePercent,1)+' %':'')
  $('warning').hidden=!warn
  $('warning').textContent=warn
  $('distribution').hidden=!graphs||!r
  $('report').hidden=!details||!r
  $('panel').hidden=graphs||details||!r
  $('engines').hidden=$('panel').hidden||compact.matches
  $('mini').hidden=$('panel').hidden||!compact.matches
  if(!$('mini').hidden) timeline(r,true)
  if(details && r) tripTables(r)
  if(graphs && r) plot(r)
  $('hold').hidden=summary||!r?.active||demo
  $('action').hidden=summary||!r||demo
  $('note').textContent=demo?tr('Sample data · no connection to the boat','Eksempeldata · ingen forbindelse til båten'):''
  if(!r) return
  const d=r.display, lph=no?'l/t':'L/h', per=no?'l/nm':'L/nm'
  const soc=d.socChangePercentagePoints
  const battery=soc==null?'':`<div class="metric battery"><span>${tr('SOC change','Endring i SOC')}</span><b style="color:${soc<0?'var(--gold)':'var(--green)'}">${soc>0?'+':''}${fmt(soc)} pp</b></div>`
  const rate=avg?'averageLitresPerHour':'currentLitresPerHour'
  const economy=avg?'averageLitresPerNM':'currentLitresPerNM'
  const label=avg?tr('Average','Snitt'):tr('Now','Nå')
  $('panel').innerHTML=gauge(avg?tr('Avg speed','Snittfart'):tr('Speed','Fart'),avg?d.averageSpeedKnots:d.currentSpeedKnots,'kn','var(--blue)',24)+
    `<div class="readout"><div><small>${tr('Distance','Distanse')}</small><div class="distance">${fmt(d.distanceNM,2)} <em>nm</em></div></div>
    <div><small>${tr('Trip time','Turtid')}</small><div class="elapsed">${d.tripTime}</div></div>
    <div class="metric"><span>${tr('Fuel used','Diesel brukt')}</span><b>${fmt(d.fuelUsedLitres)} L</b></div>
    <div class="metric"><span>${tr('Economy','Forbruk')}</span><b>${fmt(d[economy],2)} ${per}</b></div>${battery}</div>`+
    gauge(avg?tr('Avg fuel','Snitt totalt'):tr('Fuel flow','Diesel'),d[rate],lph,'var(--gold)',Object.values(r.engines).reduce((sum,m)=>sum+(m.maxLPH||65),0),true)
  const cell=(title,v,cls='')=>`<div><small>${title}</small><b class="${cls}">${v}</b></div>`
  const meter=(label,value,limit,digits,cls='')=>{
    const percent=value==null?0:Math.min(100,100*value/limit)
    return cell(label,fmt(value,digits)+'<span class="meter"><span style="width:'+percent+'%"></span></span>',value>limit?'exceeded':cls)
  }
  $('engines').innerHTML=Object.entries(r.engines).map(([id,m])=>{
    const x=m.display
    const name=engineName(id,Object.keys(r.engines).length>1)
    return `<div class="engine"><div><div class="ename ${Object.keys(r.engines).length===1?'':id}">${name}</div><div class="runtime">${x.runningTime}</div></div>`+
      meter(label+' · RPM',avg?x.averageRPM:x.currentRPM,m.maxRPM||3800,0)+
      cell(tr('Load','Belastning'),fmt(avg?x.averageLoadPercent:x.currentLoadPercent,0)+' %')+
      meter(lph,x[rate],m.maxLPH||65,1,'fuel')+cell(per,fmt(x[economy],2))+cell(tr('Used · L','Brukt · L'),fmt(x.fuelUsedLitres))+'</div>'
  }).join('')
  $('note').textContent+=(demo?' · ':'')+tr('Avg','Snitt')+' '+fmt(d.averageSpeedKnots)+' kn · '+tr('Max','Maks')+' '+fmt(d.maximumSpeedKnots)+' kn · '+tr('Engine','Motor')+' '+d.runningTime
  const held=r.state==='held'
  $('hold').textContent=held?tr('Resume auto-stop','Aktiver autostopp'):tr('Keep trip open','Hold tur aktiv')
  $('hold').classList.toggle('selected',held)
  $('action').textContent=r.active?tr('End trip','Avslutt tur'):tr('Start trip','Start tur')
  $('action').classList.toggle('start',!r.active)
  $('action').disabled=$('hold').disabled=busy||offline
}
async function load() {
  if(demo||busy||pending) return
  pending=true
  try {
    const res=await fetch(api+'dashboard',{cache:'no-store',signal:AbortSignal.timeout?.(4000)})
    if(!res.ok) throw Error(res.status)
    const next=await res.json()
    if(busy) return
    if(!next.live?.display) throw Error()
    data=next
    offline=false
    if(!command) error=''
  } catch {
    if(busy) return
    data=null
    offline=true
    error=tr('Check Signal K login and plugin status. Retrying…','Sjekk Signal K-innlogging og pluginstatus. Prøver igjen…')
  } finally {pending=false;render()}
}
async function send(action) {
  if(demo||busy||offline) return
  busy=true
  render()
  try {
    const res=await fetch(api+'control/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout?.(5000)})
    if(!res.ok) throw Error()
    data.live=await res.json()
    command=''
    error=''
  } catch {
    command='failed'
    error=tr('Command not confirmed. Check trip status.','Kommando ikke bekreftet. Sjekk turstatus.')
  } finally {busy=false;render();load()}
}
$('details').onclick=()=>{graphs=false;details=true;if(!data?.last)summary=false;render()}
$('switchTrip').onclick=()=>{summary=!summary;cursor=null;render()}
$('summary').onclick=()=>{details=false;graphs=false;summary=true;render()}
$('live').onclick=()=>{details=false;graphs=false;summary=false;render()}
$('graphs').onclick=()=>{details=false;cursor=null;graphs=true;if(!data?.last)summary=false;render()}
$('period').onclick=()=>{cursor=null;summary=!summary;render()}
$('units').onclick=()=>{asTime=!asTime;render()}
$('lang').onclick=()=>{no=!no;localStorage.tcLanguage=no?'no':'en';render()}
$('theme').onclick=()=>{localStorage.tcDay=document.documentElement.classList.toggle('day');render()}
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
$('hold').onclick=()=>send(data.live.state==='held'?'resume':'hold')
const dialog=document.querySelector('dialog')
$('action').onclick=()=>{
  command=data.live.active?'stop':'start'
  dialog.querySelector('h2').textContent=$('action').textContent+'?'
  dialog.querySelector('p').textContent=command==='stop'?tr('This saves the trip and sends inactive status to Signal K.','Turen lagres og Signal K får beskjed om at turen er avsluttet.'):tr('Start a trip now, regardless of speed.','Start en ny tur nå, uavhengig av fart.')
  $('cancel').textContent=tr('Cancel','Avbryt')
  $('ok').textContent=$('action').textContent
  dialog.returnValue=''
  dialog.showModal()
}
dialog.onclose=()=>{if(dialog.returnValue==='ok')send(command);else command=''}
document.documentElement.classList.toggle('day',localStorage.tcDay==='true')
if(demo) data=sample()
render()
load()
if(!demo) setInterval(load,2000)

function tripTables(r) {
  const d=r.display,x=r.details||{},limits=x.limits||{}
  const finished=summary||r.endTime!=null
  $('reportTitle').textContent=finished?tr('Last trip','Siste tur'):names()[r.state]
  $('switchTrip').hidden=!data.last||!data.live.active
  $('switchTrip').textContent=summary?tr('Current trip','Pågående tur'):tr('Last trip','Siste tur')
  if(r.startTime==null && !r.active) {
    $('tables').textContent=tr('No trip recorded yet','Ingen tur registrert ennå')
    return
  }
  const number=(v,u='',p=1)=>Number.isFinite(v)?fmt(v,p)+(u?' '+u:''):'—'
  const time=v=>v==null?'—':duration(v)
  const lph=no?'L/t':'L/h'
  const table=(title,rows,columns=[])=>`<table><caption>${title}</caption>
    ${columns.length?'<thead><tr>'+columns.map(v=>'<th scope="col">'+v+'</th>').join('')+'</tr></thead>':''}
    <tbody>${rows.map(([k,...values])=>'<tr><th scope="row">'+k+'</th>'+values.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table>`
  const trip=table(tr('Passage','Seilas'),[
    [tr('Departure','Avgang'),stamp(r.startTime)],
    ...(finished?[[tr('Arrival','Ankomst'),stamp(r.endTime)]]:[]),
    [tr('Distance','Distanse'),number(d.distanceNM,'nm',2)],
    [tr('Trip time','Turtid'),d.tripTime],
    [tr('Engine time','Motortid'),d.runningTime],
    [tr('Top speed','Toppfart'),number(d.maximumSpeedKnots,'kn')],
    [tr('Without GPS','Beregnet uten GPS'),number(d.fallbackDistanceNM,'nm',2)]
  ])
  const mode=table(tr('Estimated operating time','Anslått kjøretid'),[
    [tr('On plane','I plan')+(limits.planingKnots?' ≥ '+number(limits.planingKnots,'kn'):''),time(x.planingTime)],
    [tr('Share of trip on plane','Andel av turen i plan'),number(x.planingTime!=null&&r.tripTime?100*x.planingTime/r.tripTime:null,'%')],
    [tr('Idle','Tomgang')+(limits.idleRPM?' ≤ '+limits.idleRPM+' rpm':''),time(x.idleTime)],
    [tr('Speed coverage','Dekning av fartsdata'),number(x.speedCoverage,'%')],
    [tr('RPM coverage','Dekning av turtallsdata'),number(x.rpmCoverage,'%')]
  ])
  const battery=table(tr('Battery','Batteri'),[
    [tr('SOC at departure','SOC ved avgang'),number(x.socStart,'%')],
    [finished?tr('Last SOC','Siste målte SOC'):tr('SOC now','SOC nå'),number(x.socLatest,'%')],
    [tr('Net SOC change','Endring i SOC'),(d.socChangePercentagePoints>0?'+':'')+number(d.socChangePercentagePoints,'pp')]
  ])
  const costs=table(tr('Diesel and cost','Diesel og kostnader'),[
    [tr('Diesel used','Diesel brukt'),number(d.fuelUsedLitres,'L',2)],
    [tr('Peak total flow','Maks totalt'),number(x.peakLPH,lph)],
    [tr('Fuel data coverage','Dekning av forbruksdata'),number(d.fuelCoveragePercent,'%')],
    [tr('Diesel price','Dieselpris'),number(limits.dieselPrice||null,'kr/L',2)],
    [tr('Estimated cost','Anslått kostnad'),number(x.cost,'kr',2)],
    [tr('Cost per mile','Kostnad per nm'),number(x.costPerNM,'kr/nm',2)]
  ])
  const columns=[tr('Measurement','Måling'),...(finished?[]:[tr('Now','Nå')]),tr('Avg','Snitt'),tr('Peak','Maks')]
  const metric=(label,now,avg,max,p=1)=>[label,...(finished?[]:[number(now,'',p)]),number(avg,'',p),number(max,'',p)]
  const flow=table(tr('Speed and fuel','Fart og forbruk'),[
    metric(tr('Speed','Fart')+' · kn',d.currentSpeedKnots,d.averageSpeedKnots,d.maximumSpeedKnots),
    metric(lph,d.currentLitresPerHour,d.averageLitresPerHour,x.peakLPH),
    metric('L/nm',d.currentLitresPerNM,d.averageLitresPerNM,null,2)
  ],columns)
  const motors=Object.entries(r.engines)
  const engines=motors.map(([id,m])=>{
    const v=m.display
    return table(engineName(id,motors.length>1)+' · '+v.runningTime+' · '+number(v.fuelUsedLitres,'L'),[
      metric('RPM',v.currentRPM,v.averageRPM,m.peakRPM,0),
      metric(tr('Load','Belastning')+' · %',v.currentLoadPercent,v.averageLoadPercent,m.peakLoadPercent,0),
      metric(lph,v.currentLitresPerHour,v.averageLitresPerHour,m.peakLPH),
      metric('L/nm',v.currentLitresPerNM,v.averageLitresPerNM,null,2)
    ],columns)
  }).join('')
  $('tables').innerHTML='<div>'+trip+mode+battery+'</div><div>'+flow+engines+costs+'</div>'
}
