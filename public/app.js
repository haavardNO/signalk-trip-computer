'use strict'
const $=id=>document.getElementById(id)
const demo=location.protocol==='file:' || new URLSearchParams(location.search).has('demo')
const api='../plugins/signalk-trip-computer/'
let no=localStorage.tcLanguage?localStorage.tcLanguage==='no':demo||/^(nb|no|nn)/.test(navigator.language)
let summary=false,data,offline=false,busy=false,command='',pending=false,error=''
const tr=(en,nb)=>no?nb:en
const fmt=(v,p=1)=>Number.isFinite(v)?v.toFixed(p).replace('.',no?',':'.'):'—'
const stamp=v=>v?new Date(v).toLocaleString(no?'nb-NO':'en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—'
const names=()=>({active:tr('Underway','På tur'),held:tr('Auto-stop off','Autostopp av'),paused:tr('Temporary stop','Midlertidig stopp'),ready:tr('Ready','Klar til avgang'),idle:tr('Idle','Venter på tur'),finished:tr('Trip complete','Tur avsluttet')})
const icon=d=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="'+d+'"/></svg>'
const query=new URLSearchParams(location.search)
const storageKey=demo?'tcDemoSettings':'tcDisplaySettings'
let prefs={},initialHull
try {prefs=JSON.parse(localStorage.getItem(storageKey))||{}} catch {}
if(demo) {
  if(query.has('boat')) {
    prefs.boat=query.get('boat')
    prefs.hull??=prefs.boat==='Scand'?'Semi-displacement':'Planing'
  }
  if(query.has('twin')) prefs.count='2'
}
const models=['Unspecified','Yanmar 6LPA-STP2','Volvo Penta D4','Volvo Penta D6']
const fields=['layout','dockDrive','boat','hull','count','model','secondModel']
function engineModel(id,snapshot) {
  // Profile text may come from a free-text field in Loggbok.
  const safe=value=>!value||value==='Unspecified'?'':String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  if(snapshot!=null) return safe(snapshot)
  const p=data?.profile||{}
  if(p.sync) return safe(id===p.secondEngine && p.secondEngineModel!=='Same as first'?p.secondEngineModel:p.engineModel)
  const first=prefs.model||p.engineModel
  const second=prefs.secondModel||p.secondEngineModel
  const model=id===p.secondEngine && second && second!=='Same as first'?second:first
  return models.slice(1).includes(model)?model:''
}
function prefLabels() {
  const twin=$('count').value==='2'
  $('secondRow').hidden=!twin
  $('modelLabel').textContent=twin?tr('Engine 1','Motor 1'):tr('Engine model','Motortype')
  $('secondLabel').textContent=tr('Engine 2','Motor 2')
}
function sourceText(p) {
  const s=p?.sync
  if(!s) return ''
  const states={
    auth:tr('Access denied','Tilgang avvist'),
    offline:tr('Unavailable','Ikke tilgjengelig'),
    unsupported:tr('Profile API unavailable','Profil-API mangler eller er ugyldig'),
    waiting:tr('Connecting','Kobler til'),
    none:tr('No boat profile','Ingen båtprofil'),
    empty:tr('No engines registered in Loggbok','Ingen motorer registrert i Loggbok'),
    confirm:tr('Confirm engine mapping in settings','Bekreft motorkobling i innstillingene'),
    count:tr('Only one or two engines supported','Kun én eller to motorer støttes'),
    mapping:tr('Check engine mapping','Kontroller motorkobling'),
    boat:tr('Check boat ID','Kontroller båt-ID'),
    ok:s.pending?tr('Next trip','Fra neste tur'):tr('Connected','Tilkoblet')
  }
  return [tr('From Loggbok','Fra Loggbok'),states[s.state],p.imported?p.boatName:tr('Manual fallback','Manuelt oppsett'),
    p.boatModel,s.syncedAt?tr('Synced ','Synkronisert ')+stamp(s.syncedAt):''].filter(Boolean).join(' · ')
}
function configure(values) {
  const profile=data?.profile||{}
  const server=tr('Use Signal K','Følg Signal K')
  const options=(id,items,value)=>{
    const field=$(id)
    field.replaceChildren(...items.map(([key,label])=>new Option(label||key,key)))
    if(items.some(([key])=>key===value)) field.value=value
  }
  $('layoutLabel').textContent=tr('Screen layout · this device','Skjermvisning · denne enheten')
  options('layout',[['auto',tr('Automatic','Automatisk')],['full',tr('Always show engine data','Vis alltid motordata')],['focus',tr('Focus · gauges and trip','Fokus · instrumenter og tur')]],values.layout||layout)
  const inherit=key=>demo?[]:[['',server+' · '+(profile[key]==='Nord West'?'NordWest':profile[key]||'—')]]
  const types=models.map(m=>[m,m==='Unspecified'?tr('Unspecified','Ikke angitt'):m])
  options('boat',[...inherit('logo'),['Trip Computer'],['Scand'],['Nord West','NordWest'],['None',tr('No logo','Uten logo')]],values.boat)
  $('dockDriveLabel').textContent=tr('Dock · steering','Dock · styring')
  const auto=['Auto',tr('Automatic','Automatisk')]
  options('dockDrive',[...inherit('dockDrive'),auto,['Rudder',tr('Rudder','Ror')],['Twin IPS','2 × Volvo Penta IPS']],values.dockDrive)
  options('hull',[...(profile.hull==='Unknown'?[['Unknown',tr('Unknown','Ukjent')]]:[]),['Planing',tr('Planing','Planende')],['Semi-displacement',tr('Semi-displacement','Halvplaner')],['Displacement',tr('Displacement','Deplasement')]],values.hull)
  options('count',[['1',tr('1 engine','1 motor')],['2',tr('2 engines','2 motorer')]],demo?values.count:String(profile.engineCount))
  $('count').disabled=!demo
  $('hull').disabled=!demo && !profile.canSetHull
  options('model',[...inherit('engineModel'),...types],values.model)
  options('secondModel',[...inherit('secondEngineModel'),['Same as first',tr('Same as first','Samme som motor 1')],...types],values.secondModel)
  for(const id of ['boat','model','secondModel']) {
    $(id).disabled=!!profile.sync
    if(profile.sync) $(id).value=''
  }
  $('prefTitle').textContent=tr('Settings','Innstillinger')
  $('boatTitle').textContent=tr('Boat and engines','Båt og motorer')
  $('boatFields').hidden=!!profile.sync
  $('logoLabel').textContent=tr('Logo','Logo')
  $('hullLabel').textContent=tr('Hull type','Båttype')
  $('countLabel').textContent=tr('Number of engines','Antall motorer')
  $('dismiss').textContent=tr('Cancel','Avbryt')
  $('savePrefs').textContent=tr('Save','Lagre')
  $('shareBox').hidden=demo||!profile.canShare
  $('shareLabel').textContent=tr('Share name, logo and engine models via Signal K','Del navn, logo og motortyper via Signal K')
  $('nameLabel').textContent=tr('Boat name','Båtnavn')
  $('makeLabel').textContent=tr('Boat make and model','Båtmerke og modell')
  $('identity').hidden=!$('share').checked
  $('prefHint').textContent=demo?tr('Demo settings only.','Valgene gjelder bare demoen.'):
    profile.canSetHull?tr('Hull type is saved in Signal K for all displays from the next trip. Requires admin access. Change engine count in Plugin Config.',
      'Båttype lagres i Signal K for alle skjermer fra neste tur. Krever administratortilgang. Endre antall motorer i Plugin Config.'):
    tr('Change hull type and engine count in Signal K → Plugin Config.',
      'Endre båttype og antall motorer i Signal K → Plugin Config.')
  const proposal=profile.sync?.proposal
  $('mappingBox').hidden=!proposal
  if(proposal){
    $('mappingText').textContent=[proposal.boatName,proposal.boatModel,proposal.boatId,
      ...proposal.mapping.map(m=>m.id+' ('+m.position+') → propulsion.'+m.path)].filter(Boolean).join('\n')
    const button=$('confirmMapping')
    button.disabled=!profile.canConfirm
    button.textContent=profile.canConfirm?tr('Confirm engine mapping','Bekreft motorkobling'):
      tr('Wait until the trip has ended','Vent til turen er avsluttet')
    button.onclick=async()=>{
      button.disabled=true
      try{
        const res=await fetch(api+'confirm-mapping',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(proposal)})
        if(!res.ok) throw Error()
        $('preferences').close()
        if(docking) leaveDock()
        await load()
        render()
      }catch{
        $('prefError').hidden=false
        $('prefError').textContent=tr('Reopen settings between trips with admin access.','Åpne innstillingene på nytt mellom turer med administratortilgang.')
        button.disabled=false
      }
    }
  }
  if(profile.sync) $('prefHint').textContent=sourceText(profile)+' · '+tr('Change source in Plugin Config.','Bytt kilde i Plugin Config.')
  if($('share').checked) $('prefHint').textContent+=tr(
    ' Shared settings require admin access and are visible to Signal K clients.',
    ' Deling krever administratortilgang og gjør valgene synlige for Signal K-klienter.')
  prefLabels()
}
$('share').onchange=()=>configure(formValues())
async function readLogStatus(){
  const target=$('logStatus')
  try{
    const res=await fetch('../plugins/signalk-loggbok/status',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout?.(4500)})
    if(!res.ok) throw Error(String(res.status))
    const status=await res.json()
    const values=[typeof status.version==='string'?'Loggbok '+status.version:'Loggbok',
      status.configured===false?tr('Not configured','Ikke konfigurert'):status.running===false?tr('Stopped','Stoppet'):'',
      status.tripsEnabled===true?tr('Trip recording enabled','Turregistrering på'):status.tripsEnabled===false?tr('Trip recording off','Turregistrering av'):'',
      status.trip?tr('Recording','Registrerer tur'):'',
      Number.isFinite(status.queued)?tr('Queued ','I kø ')+status.queued:'',
      status.lastSent?tr('Last sent ','Sist sendt ')+stamp(status.lastSent):'']
    target.textContent=values.filter(Boolean).join(' · ')
  }catch(e){
    target.textContent=['401','403'].includes(e.message)?tr('Loggbok status access denied','Tilgang til Loggbok-status avvist'):tr('Loggbok status unavailable','Loggbok-status utilgjengelig')
  }
  target.hidden=false
}
const formValues=()=>Object.fromEntries(fields.map(id=>[id,$(id).value]))
$('count').onchange=prefLabels
$('settings').onclick=()=>{
  marineForm()
  $('share').checked=false
  $('prefError').hidden=true
  $('boatName').value=data?.profile?.boatName||''
  $('boatModel').value=data?.profile?.boatModel||''
  initialHull=demo?prefs.hull:data?.profile?.hull
  configure({...prefs,hull:initialHull})
  $('preferences').returnValue=''
  $('preferences').showModal()
  $('logStatus').hidden=true
  if(data?.profile?.sync) readLogStatus()

}
$('prefs').onsubmit=async e=>{
  if(e.submitter?.value!=='save') return
  const selected=formValues()
  const share=!demo && $('share').checked
  const changeHull=!demo && !$('hull').disabled && selected.hull!==initialHull
  if(share || changeHull) {
    e.preventDefault()
    if($('savePrefs').disabled) return
    const patch=changeHull?{hull:selected.hull}:{}
    if(share) {
      patch.boatName=$('boatName').value.trim()
      patch.boatModel=$('boatModel').value.trim()
      if(selected.boat) patch.logo=selected.boat
      if(selected.model) patch.engineModel=selected.model
      if(selected.count==='2' && selected.secondModel) patch.secondEngineModel=selected.secondModel
    }
    $('savePrefs').disabled=$('dismiss').disabled=true
    try {
      const response=await fetch(api+'profile',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(patch),signal:AbortSignal.timeout?.(6000)})
      if(!response.ok) throw Error()
      const saved=await response.json()
      if(changeHull && saved.hull!==selected.hull) throw Error()
      if(data) Object.assign(data.profile,patch)
      $('preferences').close()
    } catch {
      $('prefError').hidden=false
      $('prefError').textContent=tr('Save not confirmed. Check Signal K and admin access.','Lagring ikke bekreftet. Sjekk Signal K og administratortilgang.')
      return
    } finally { $('savePrefs').disabled=$('dismiss').disabled=false }
  }
  if(!data?.profile?.sync) prefs=share?{}:selected
  // Dock presentation overrides stay on this device even with a shared boat profile.
  prefs.dockDrive=selected.dockDrive
  if(!demo) delete prefs.hull
  saveMarine()
  if(marine.mapEnabled&&!mapAllowed()){
    if($('preferences').open)$('preferences').close('save')
    mapNotice(true)
  }
  layout=selected.layout
  localStorage.tcLayout=layout
  delete prefs.layout
  localStorage.setItem(storageKey,JSON.stringify(prefs))
  if(demo) data=data?.coast?{...data,profile:{...data.profile,...sample().profile}}:sample()
  render()
}
function showLogo(name) {
  const logo=$('logo')
  const src=name==='Scand'?'logos/scand.png':name==='Nord West'?'logos/nordwest.png':'icon.png'
  logo.hidden=name==='None'
  if(logo.getAttribute('src')!==src) logo.src=src
  logo.alt=src==='icon.png'?'':name==='Nord West'?'NordWest':name
  logo.className=src==='icon.png'?'':'maker'
}
let highScale=false,scaleKey=''
function speedScale(profile={},value,average) {
  const {scale,lowKnots,gaugeKnots,hysteresis}=profile
  if(scale==='Fixed') return [gaugeKnots,true]
  if(scale!=='Automatic') return [24,false]
  // Reviewing a completed trip must not change the live scale.
  if(average) return [value>lowKnots?gaugeKnots:lowKnots,true]
  const key=[lowKnots,gaugeKnots,hysteresis,data?.live?.startTime].join('/')
  if(key!==scaleKey) {highScale=false;scaleKey=key}
  if(value!=null) {
    if(value>lowKnots) highScale=true
    else if(value<=lowKnots-hysteresis) highScale=false
  }
  return [highScale?gaugeKnots:lowKnots,true]
}
// Keep the button nodes stable across the two-second dashboard refresh.
let rpmMode=localStorage.tcMotion==='rpm'
initChartMenu()
let buddyDial=localStorage.tcDiesel==='buddy'
let distanceMode=localStorage.tcDiesel==='distance'
let layout=localStorage.tcLayout||'auto'
$('motion').onclick=()=>{
  rpmMode=!rpmMode
  localStorage.tcMotion=rpmMode?'rpm':'speed'
  render()
}
$('diesel').onclick=()=>{
  const next=distanceMode&&!buddyDial&&((demo?demoRadar:data?.radar)?.boats?.length>0)
  distanceMode=!distanceMode&&!buddyDial
  buddyDial=!!next
  localStorage.tcDiesel=buddyDial?'buddy':distanceMode?'distance':'hour'
  render()
}
let docking=false,graphs=false,details=false,asTime=false
const compact=matchMedia('(max-width: 740px), (orientation: portrait) and (max-width: 900px)')
const shortPanel=matchMedia('(max-width: 740px) and (max-height: 680px)')
shortPanel.onchange=()=>render()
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
  if(prefs.count!=='2') {
    delete live.engines.starboard
    Object.assign(live.display,{currentLitresPerHour:11.1,currentLitresPerNM:11.1/12.4,
      fuelUsedLitres:21.2,averageLitresPerHour:21.2/2.25,averageLitresPerNM:21.2/24.8})
  }
  live.display.fallbackDistanceNM=0
  const twin=!!live.engines.starboard
  const cost=live.display.fuelUsedLitres*18.9
  live.details={limits:{planingKnots:12,rpm:300,idleRPM:900,dieselPrice:18.9},cost,costPerNM:cost/24.8,
    currentSoc:74.8,socStart:62,socLatest:74.8,peakLPH:twin?36.4:18.5,idleTime:765,planingTime:5652,speedCoverage:100,rpmCoverage:100}
  for(const m of Object.values(live.engines))
    Object.assign(m,{peakRPM:3330,peakLoadPercent:97,peakLPH:18.5})
  const logo=prefs.boat||'Trip Computer'
  const profile={logo,boatModel:logo==='Nord West'?'NordWest 375':'Scand Baltic',scale:'Dynamic',secondEngine:'starboard'}
  if(logo==='Scand'||logo==='Nord West') {
    const scand=logo==='Scand'
    Object.assign(profile,{scale:'Automatic',lowKnots:scand?10:15,gaugeKnots:scand?30:35,hysteresis:2})
  }
  if(prefs.hull && prefs.hull!=='Planing') {
      Object.assign(live.details.limits,{hull:prefs.hull,planingKnots:0,speedBands:[3,6,9,15,23]})
      live.details.planingTime=null
      live.details.ranges=[[900,.25,.03],[900,1.2,.05],[1800,3.8,.12],[1800,6,.2],[2700,13.55,.6],[0,0,0]]
        .map(([seconds,nm,share])=>({seconds,nm,litres:share*live.display.fuelUsedLitres,complete:true}))
  }
  return {telemetry:marineDemo(live.display),profile,live,last:{...live,active:false,state:'finished',samples:live.samples.map(([t,...rest])=>[t-86400,...rest]),startTime:live.startTime-86400000,endTime:Date.now()-86400000}}
}
let mapPage=false
function render() {
  $('mapTab').hidden=!mapAllowed()
  if(!mapAllowed())mapPage=false
  $('mapTab').textContent=tr('Map','Kart')
  $('mapTab').setAttribute('aria-pressed',mapPage)
  $('cockpit').hidden=!mapPage
  document.body.classList.toggle('mapping',mapPage)
  if(mapPage)drawCockpit()
  else if(!radarPage&&(chartCenter||chartGesture))followBoat()
  if(!radarPage)returnFromRadar=false
  zoneInfo()
  const day=document.documentElement.classList.contains('day')
  showLogo(data?.profile?.sync?data.profile.logo:prefs.boat||data?.profile?.logo)
  $('menuHandle').ariaLabel=tr('Toggle menu','Vis eller skjul meny')
  $('settings').ariaLabel=tr('Settings','Innstillinger')
  $('settings').title=$('settings').ariaLabel
  $('settings').innerHTML=icon('M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0')
  $('live').textContent=tr('Overview','Oversikt')
  $('summary').textContent=tr('Electrical','Elektrisk')
  $('health').ariaLabel='Status'
  $('health').innerHTML=icon('M1 12h5l4-9 4 18 4-9h5')
  $('diagnosticTitle').textContent=tr('Performance and storage','Ytelse og lagring')
  $('diagnosticRefresh').textContent=tr('Refresh','Oppdater')
  $('health').onclick=()=>{
    $('statusBox').showModal()
    if($('diagnosticPanel').open)readDiagnostics()
  }
  $('buddy').setAttribute('aria-pressed',radarPage)
  $('radarPage').hidden=!radarPage
  if(radarPage)drawRadar()
  $('energy').hidden=!electricPage
  if(electricPage)drawElectric()
  $('details').textContent=tr('Trip data','Turdata')
  $('details').setAttribute('aria-pressed',details)
  $('graphs').textContent=tr('Charts','Grafer')
  $('graphs').setAttribute('aria-pressed',graphs)
  $('dock').setAttribute('aria-pressed',docking)
  $('fdock').hidden=!docking
  document.querySelector('footer').hidden=mapPage||radarPage||docking||electricPage
  $('live').setAttribute('aria-pressed',!mapPage&&!radarPage&&!electricPage&&!docking&&!summary&&!graphs&&!details)
  $('summary').setAttribute('aria-pressed',electricPage)
  const currentPage=$('pageMenu').querySelector('[aria-pressed=true]')?.textContent||'Trip Computer'
  $('pageName').textContent=currentPage
  $('brandMenu').ariaLabel=tr('Pages','Visninger')+' · '+currentPage
  $('pageMenu').ariaLabel=tr('Pages','Visninger')
  $('lang').textContent=no?'EN':'NO'
  document.documentElement.lang=no?'nb':'en'
  $('theme').innerHTML=icon(day?'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z':'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0')
  if(mapPage)$('mapTheme').innerHTML=$('theme').innerHTML
  $('theme').ariaLabel=tr('Day or night','Dag eller natt')
  $('full').innerHTML=icon('M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6')
  $('full').ariaLabel=tr('Fullscreen','Fullskjerm')
  $('full').hidden=!document.fullscreenEnabled
  const r=summary?data?.last:data?.live
  const avg=summary
  $('mode').textContent=demo?'DEMO':data?.parallel?tr('Parallel test','Parallelltest'):''
  $('state').className=r?.active?'':'idle'
  $('state').textContent=offline?tr('Disconnected','Frakoblet'):!data?tr('Connecting…','Kobler til…'):
    !r?tr('No completed trip','Ingen avsluttet tur'):names()[r.state]
  const warn=error||(!offline && r?.tripTime>10 && r.fuelCoverage<0.999?
    tr('Incomplete fuel data','Ufullstendige drivstoffdata')+' · '+fmt(r.display.fuelCoveragePercent,1)+' %':'')
  const sync=data?.profile?.sync
  const issue=sync && sync.state!=='ok'?sourceText(data.profile):''
  $('warning').hidden=!warn
  $('warning').textContent=warn
  logHealth(docking?(dockError?null:dockProfile||data?.profile):data?.profile)
  $('health').className=offline||warn||issue||docking&&dockError||sync?.pending?'alert':r?.active?'active':''
  $('distribution').hidden=!graphs||!r
  $('report').hidden=!details||!r
  $('panel').hidden=mapPage||radarPage||electricPage||docking||graphs||details||!r
  if(docking) {
    $('warning').hidden=true
    $('state').textContent=dockError?tr('Disconnected','Frakoblet'):demo?tr('Simulated','Simulert'):'Dock'
    $('state').className=dockError?'idle':''
    $('engines').hidden=true
    $('mini').hidden=true
    $('weatherTitle').textContent=tr('Weather forecast','Værvarsel')
    drawDock()
    return
  }
  const focus=layout==='focus'||(layout==='auto'&&(shortPanel.matches||splitView.matches))
  document.body.classList.toggle('focus',focus)
  $('engines').hidden=$('panel').hidden||focus||compact.matches
  $('mini').hidden=$('panel').hidden||focus||!compact.matches
  if(!$('mini').hidden) timeline(r,true)
  if(details && r) tripTables(r)
  if(graphs && r) plot(r)
  $('hold').hidden=summary||!r?.active||demo
  $('action').hidden=summary||!r||demo
  $('note').textContent=demo?tr('Sample data · no connection to the boat','Eksempeldata · ingen forbindelse til båten'):''
  if(!r) return
  const d=r.display, lph=no?'L/t':'L/h', per='L/nm'
  const soc=d.socChangePercentagePoints
  const level=summary?r.details?.socLatest:r.details?.currentSoc
  const fill=Number.isFinite(level)?Math.min(100,Math.max(0,level)):0
  const battery=`<div class="metric battery overview-soc">
    <span>${summary?tr('SOC at trip end','SOC ved turslutt'):tr('Battery SOC','Batterinivå')}</span>
    <span class="soc-reading">
      <span class="soc-battery" aria-hidden="true"><i class="soc-base" style="width:${fill}%"></i><i class="soc-delta" hidden></i></span>
      <b>${fmt(level,0)}${Number.isFinite(level)?' %':''}</b>
    </span>
    ${soc==null?'':`<span class="soc-change">${soc>0?'+':''}${fmt(soc)} pp · ${tr('this trip','på turen')}</span>`}
  </div>`
  const rate=avg?'averageLitresPerHour':'currentLitresPerHour'
  const economy=avg?'averageLitresPerNM':'currentLitresPerNM'
  const label=avg?tr('Average','Snitt'):tr('Now','Nå')
  if(!$('panel').hidden) marineGauges(r,distanceMode?per:lph)
  const alternate=singleGauge()?fmt(d[economy],2)+' '+per:distanceMode?fmt(d[rate])+' '+lph:fmt(d[economy],2)+' '+per
  $('readout').innerHTML=`<div><small>${tr('Distance','Distanse')}</small><div class="distance">${fmt(d.distanceNM,2)} <em>nm</em></div></div>
    <div><small>${tr('Trip time','Turtid')}</small><div class="elapsed">${d.tripTime}</div></div>
    <div class="metric"><span>${tr('Fuel used','Diesel brukt')}</span><b>${fmt(d.fuelUsedLitres)} L</b></div>
    <div class="metric"><span>${tr('Economy','Forbruk')}</span><b>${alternate}</b></div>${battery}`
  marineReadout(level,soc,r.details?.socStart,r.details?.socLatest)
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
      cell(tr('Load','Belastning'),((avg?m.averageLoadEstimated:m.loadEstimated)?'≈ ':'')+fmt(avg?x.averageLoadPercent:x.currentLoadPercent,0)+' %')+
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
let trailCache=null
function receiveTrail(next){
  if(!next.track){trailCache=null;return}
  if(next.offset){
    if(trailCache?.id!==next.track||trailCache.points.length!==next.offset){
      trailCache=null
      delete next.trail
      return
    }
    trailCache.points.push(...next.trail)
  }else trailCache={id:next.track,points:next.trail}
  next.trail=trailCache.points
}
async function load() {
  if(docking||demo||busy||pending) return
  pending=true
  try {
    const res=await fetch(api+'dashboard'+(mapPage?'?coast='+encodeURIComponent(mapKey)+"&chart="+encodeURIComponent(mapRevision)+(marine.topo?'&land=1':needWide()?'&land=water':'')+(needWide()&&!marine.topo&&data?.land?.failed&&!data.land.dates.water?"&wide=1&wideVersion="+encodeURIComponent(wideCache?.version||""):"")+(marine.mapTrail?'&trail=1'+(trailCache?'&track='+encodeURIComponent(trailCache.id)+'&after='+trailCache.points.length:''):'')+(marine.limits?'&limits=1':'')+(marine.mapAIS||marine.mapP2P?'&traffic='+(marine.mapAIS&&marine.mapP2P?'both':marine.mapAIS?'ais':'p2p'):''):radarPage&&mapAllowed()&&showCoast?'?coast='+encodeURIComponent(landKey):''),{cache:'no-store',signal:AbortSignal.timeout?.(4000)})
    if(!res.ok) throw Error(res.status)
    const next=await res.json()
    if(busy) return
    if(!next.live?.display) throw Error()
    receiveTrail(next)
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
$('details').onclick=()=>{leaveDock();graphs=false;details=true;if(!data?.last)summary=false;render()}
$('switchTrip').onclick=()=>{summary=!summary;cursor=null;render()}
$('buddy').onclick=()=>{leaveDock();details=graphs=summary=false;radarPage=true;render()}
$('summary').onclick=()=>{leaveDock();details=graphs=summary=false;electricPage=true;render()}
$('live').onclick=()=>{leaveDock();details=false;graphs=false;summary=false;render()}
$('graphs').onclick=()=>{leaveDock();details=false;cursor=null;graphs=true;if(!data?.last)summary=false;render()}
$('period').onclick=()=>{cursor=null;summary=!summary;render()}
$('units').onclick=()=>{asTime=!asTime;render()}
$('lang').onclick=()=>{no=!no;localStorage.tcLanguage=no?'no':'en';configure(formValues());render()}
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
const dockDisplay={mode:'angle',band:null}
let dockProfile=null,dockData=null,dockError=false,dockTimer,dockRequest,scenario=1
function leaveDock(){
  mapPage=radarPage=electricPage=false
  if(!docking)return
  docking=false
  clearTimeout(dockTimer)
  dockRequest?.abort()
  dockData=null
  if(!demo){data=null;load()}
}
async function pollDock(){
  const controller=dockRequest=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),1800)
  try {
    const result=await fetch(api+'dock',{cache:'no-store',signal:controller.signal})
    if(!result.ok) throw Error()
    const payload=await result.json()
    if(dockRequest!==controller||!docking)return
    dockProfile=payload.profile
    if(data?.profile) Object.assign(data.profile,dockProfile)
    dockData=payload
    dockError=false
  } catch {
    if(dockRequest!==controller||!docking)return
    dockData=null
    dockError=true
  } finally {clearTimeout(timeout)}
  render()
  dockTimer=setTimeout(pollDock,500)
}
$('dock').onclick=()=>{
  mapPage=radarPage=electricPage=false
  if(docking)return
  docking=true
  summary=graphs=details=dockError=false
  render()
  if(!demo)pollDock()
}
document.documentElement.classList.toggle('day',localStorage.tcDay==='true')
installNavigation()
$('mapTab').onclick=()=>{if(!mapAllowed())return;leaveDock();details=graphs=summary=false;mapPage=true;render();if(!demo)load()}
$('backMap').onclick=()=>$('live').click()
if(mapAllowed()&&location.hash==='#map')mapPage=true
if(location.hash==='#buddy')radarPage=true
if(demo) data=sample()
render()
load()
if(!demo) setInterval(load,2000)

function tripTables(r) {
  drawTemperatures(data.profile,data.telemetry)
  const d=r.display,x=r.details||{},limits=x.limits||{}
  const finished=summary||r.endTime!=null
  $('reportTitle').textContent=finished?tr('Last trip','Siste tur'):names()[r.state]
  $('switchTrip').hidden=!data.last||!data.live.active
  $('switchTrip').textContent=summary?tr('Show current trip','Vis pågående tur'):tr('Show last trip','Vis siste tur')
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
    ...(limits.planingKnots?[[tr('On plane','I plan')+(limits.planingKnots?' ≥ '+number(limits.planingKnots,'kn'):''),time(x.planingTime)],
    [tr('Share of trip on plane','Andel av turen i plan'),number(x.planingTime!=null&&r.tripTime?100*x.planingTime/r.tripTime:null,'%')]]:[]),
    [tr('Idle','Tomgang')+(limits.idleRPM?' ≤ '+limits.idleRPM+' rpm':''),time(x.idleTime)],
  ])
  const coverage=table(tr('Data coverage','Datadekning'),[
    [tr('Fuel data coverage','Dekning av forbruksdata'),number(d.fuelCoveragePercent,'%')],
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
    [tr('Diesel price','Dieselpris'),number(limits.dieselPrice||null,'kr/L',2)],
    [tr('Estimated cost','Anslått kostnad'),number(x.cost,'kr',2)],
    [tr('Cost per mile','Kostnad per nm'),number(x.costPerNM,'kr/nm',2)]
  ])
  const columns=[tr('Measurement','Måling'),...(finished?[]:[tr('Now','Nå')]),tr('Avg','Snitt'),tr('Peak','Maks')]
  const loadValue=(value,estimated)=>(estimated&&Number.isFinite(value)?'≈ ':'')+number(value,'',0)
  const metric=(label,now,avg,max,p=1)=>[label,...(finished?[]:[number(now,'',p)]),number(avg,'',p),number(max,'',p)]
  const flow=table(tr('Speed and fuel','Fart og forbruk'),[
    metric(tr('Speed','Fart')+' · kn',d.currentSpeedKnots,d.averageSpeedKnots,d.maximumSpeedKnots),
    metric(lph,d.currentLitresPerHour,d.averageLitresPerHour,x.peakLPH),
    metric('L/nm',d.currentLitresPerNM,d.averageLitresPerNM,null,2)
  ],columns)
  const motors=Object.entries(r.engines)
  const engines=motors.map(([id,m])=>{
    const v=m.display
    return table([engineName(id,motors.length>1),engineModel(id,m.profileModel),v.runningTime].filter(Boolean).join(' · ')+' · '+number(v.fuelUsedLitres,'L'),[
      metric('RPM',v.currentRPM,v.averageRPM,m.peakRPM,0),
      [tr('Load','Belastning')+' · %',...(finished?[]:[loadValue(v.currentLoadPercent,m.loadEstimated)]),loadValue(v.averageLoadPercent,m.averageLoadEstimated),loadValue(m.peakLoadPercent,m.peakLoadEstimated)],
      metric(lph,v.currentLitresPerHour,v.averageLitresPerHour,m.peakLPH),
      metric('L/nm',v.currentLitresPerNM,v.averageLitresPerNM,null,2)
    ],columns)
  }).join('')
  const estimated=Object.values(r.engines).some(m=>(!finished&&m.loadEstimated)||m.averageLoadEstimated||m.peakLoadEstimated)
  const legend=estimated?'<p>'+tr('≈ Load estimated from fuel flow','≈ Belastning anslått fra drivstofforbruk')+'</p>':''
  const opened=$('tables').querySelector('details')?.open
  const more='<details'+(opened?' open':'')+'><summary>'+tr('Data coverage','Datadekning')+'</summary>'+coverage+'</details>'
  $('tables').innerHTML='<div>'+trip+mode+battery+more+'</div><div>'+flow+engines+legend+costs+'</div>'
}

function dockDemo(){
const data=[
[6.4,-16,72,1050,[14.1,14.14,14.08,13.96,13.94,13.9,13.82,13.92,13.86,13.87,13.8],[9.2,8.6,8.5,8.3,7.5,7.1,6.9,6,5.4,5.2,4.8]],
[0.8,12,58,780,[13.97,13.94,13.89,13.91,13.8,13.73,13.52,13.27,13.38,13.58,13.62],[5.7,5.3,5.2,4.5,4.2,3.5,3.4,3.2,3.1,2.9,2.8]],
[0,0,-6,0,[13.58,13.62,13.59,13.55,13.62,13.56,13.57,12.97,12.86,12.81,12.78],[3.2,3,2.8,2.7,2.6,2.7,2.6,2.5,2.5,2.5,2.5]]]

  const [speed,angle,current,,v,d]=data[scenario]
  return {speed,angle,current,load:[46,17,0][scenario],volt:v.at(-1),depth:d.at(-1),rows:v.map((x,i)=>[9*i-90,x,d[i]])}
}
function drawDock(){
  if(Date.now()-windUpdated>300000)refreshWind(true)
  if(Date.now()-rainUpdated>=60000)refreshRain()
  const host=$('fdock'),q=s=>host.querySelector(s),out=k=>q('[data-out="'+k+'"]')
  const d=demo?dockDemo():dockData||{rows:[]}
  q('.fd-set').hidden=!demo
  host.querySelectorAll('.fd-set button').forEach((b,i)=>{
    b.textContent=(no?['Inn mot kai','Finmanøver','Fortøyd']:['Approach','Manoeuvre','Moored'])[i]
    b.setAttribute('aria-pressed',i===scenario)
    b.onclick=()=>{scenario=i;drawDock()}
  })
  const profile={...data?.profile,...dockProfile}
  if(demo&&profile.logo==='Trip Computer') profile.logo='Scand'
  const selection=dockSelection(profile,prefs)
  $('dockInstrument').innerHTML=dockInstrumentSvg(d,selection,document.documentElement.classList.contains('day'),tr,fmt)
  dockMode(dockDisplay,d.speed)
  const button=$('dockArc')
  const arc=dockArc(d,selection,dockDisplay.mode,tr,fmt)
  button.innerHTML=arc.svg
  const motorLoads=$('dockMotorLoads')
  motorLoads.hidden=dockDisplay.mode!=='load'||d.motorLoads?.length!==2
  motorLoads.textContent=motorLoads.hidden?'':d.motorLoads.map((sample,i)=>
    (i?tr('S','SB'):tr('P','BB'))+' '+(sample.percent==null?'—':(sample.estimated?'≈ ':'')+fmt(sample.percent,0)+' %')
  ).join(' · ')
  button.setAttribute('aria-label',arc.label+'. '+tr('Switch steering or engine load','Bytt mellom styrevinkel og motorbelastning'))
  button.onclick=()=>{
    dockDisplay.mode=dockDisplay.mode==='angle'?'load':'angle'
    drawDock()
  }
  drawTrack(d)
  drawBuddyDock(d.buddies)
  const voltageLabel=side=>side==='port'?tr('Alternator · port','Dynamo · babord'):
    side==='starboard'?tr('Alternator · starboard','Dynamo · styrbord'):tr('Start battery','Startbatteri')
  q('[data-out="charge"]').previousElementSibling.textContent=tr('DC current','DC-strøm')
  out('depthNote').previousElementSibling.textContent=tr('Depth below transducer','Dybde under giver')
  const voltageColors=['var(--amber)','var(--sea)','var(--aqua)','var(--ink)','var(--green)','var(--violet)']
  const readings=d.voltageMeasurements||[
    {name:voltageLabel(d.voltageSide),value:d.volt},
    ...(d.dualVoltage?[{name:voltageLabel('starboard'),value:d.volt2}]:[])
  ]
  $('fd-volt').parentElement.hidden=d.voltageConfigured===false
  q('.fd-dock').classList.toggle('fd-many-voltages',readings.length>2)
  const extra=$('fd-extraVoltages')
  extra.replaceChildren()
  const picker=$('voltagePriority')
  picker.hidden=readings.length<2
  const names=readings.map(r=>r.name)
  const signature=JSON.stringify(names)
  if(picker.dataset.names!==signature){
    picker.dataset.names=signature
    picker.replaceChildren(...names.map((name,i)=>new Option(name,String(i))))
    picker.value=String(Math.max(0,names.indexOf(localStorage.tcMainVoltage)))
    picker.onchange=()=>{
      localStorage.tcMainVoltage=names[Number(picker.value)]
      drawDock()
    }
  }
  picker.setAttribute('aria-label',tr('Primary voltage','Hovedmåling'))
  const primary=Number(picker.value)
  const order=readings.map((_,i)=>i).filter(i=>i!==primary)
  order.unshift(primary)
  const voltages=order.map((source,index)=>{
    const {name,value}=readings[source]
    let note=out('voltNote'),number=out('volt')
    const color=voltageColors[index]
    if(index){
      const row=document.createElement('div')
      row.className='fd-line'
      row.innerHTML='<div><div class="fd-label"></div><div class="fd-sub"></div></div><div class="fd-value"><span></span> <span class="fd-unit">V</span></div>'
      note=row.querySelector('.fd-sub')
      number=row.querySelector('.fd-value span')
      extra.append(row)
    }
    note.previousElementSibling.textContent=name
    note.previousElementSibling.hidden=index===0&&!picker.hidden
    number.style.color=color
    return {column:source===0?1:source+2,value,note,number,color,dashed:index%2===1}
  })
  out('current').textContent=(d.current>0?'+':'')+fmt(d.current,0)
  out('charge').textContent=d.current==null?'—':d.current>0?tr('Charging','Lading'):d.current<0?tr('Discharging','Utlading'):tr('Balanced','Balanse')
  const text=(x,y,t,c='var(--dim)',align='middle',n=13)=>'<text x="'+x+'" y="'+y+'" text-anchor="'+align+'" font-size="'+n+'" fill="'+c+'">'+t+'</text>'
const line=(x,y,x2,y2,c,w=1)=>'<path d="M'+x+' '+y+'L'+x2+' '+y2+'" stroke="'+c+'" stroke-width="'+w+'"/>'
  for(const [key,col,unit,dec] of [['volt',1,'V',2],['depth',2,'m',1]]){
    const rows=[...d.rows,[0,readings[0].value,d.depth,...readings.slice(1).map(r=>r.value)]]
    const series=key==='volt'?voltages:[{column:col,value:d.depth,note:out('depthNote'),number:out('depth'),color:'currentColor'}]
    const allValues=series.flatMap(({column})=>rows.map(row=>row[column]).filter(Number.isFinite))
    const low=Math.min(...allValues),high=Math.max(...allValues)
    const span=Math.max(high-low,key==='volt'?.2:.5)
    const bottom=Math.max(0,(low+high-span)/2)
    const traces=series.map(({column,value,note,number,color,dashed})=>{
      const vals=rows.map(row=>row[column]).filter(Number.isFinite)
      number.textContent=fmt(value,dec)
      note.textContent=vals.length?'Min · 90 s   '+fmt(Math.min(...vals),dec)+' '+unit:tr('No readings','Ingen målinger')
      let path='',prev=null
      for(const row of rows){
        if(!Number.isFinite(row[column])){prev=null;continue}
        const x=8+354*(1+row[0]/90),y=56-48*(row[column]-bottom)/span
        path+=(prev!=null&&row[0]-prev<=(demo?10:2.5)?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)+'l0.01 0'
        prev=row[0]
      }
      return '<path stroke="'+color+'" '+(dashed?'stroke-dasharray="5 4" ':'')+'stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none" d="'+path+'"/>'
    }).join('')
    const svg=$('fd-'+key)
    svg.setAttribute('aria-label',series.map(({note})=>note.previousElementSibling.textContent+' · '+note.textContent).join(' / '))
    svg.innerHTML=[8,32,56].map(y=>line(8,y,362,y,'var(--edge)')).join('')+traces+
      text(8,80,'−90 s','var(--dim)','start')+text(185,80,'−45 s')+text(362,80,tr('Now','Nå'),'var(--dim)','end')
  }
}

const windPanel=$('dockWind')
let manualWindHeading=null
let windFrames=[],windFrame=0,windPlaying=false,windRequest=0,windUpdated=0
function drawWind(){
  const frame=windFrames[windFrame]
  const compass=demo?35:dockData?.heading
  const heading=manualWindHeading??compass
  const hasHeading=Number.isFinite(heading)
  const from=frame?((frame.from-(hasHeading?heading:0)+540)%360)-180:0
  const side=Math.abs(from)<22.5?tr('ahead','forfra'):Math.abs(from)>157.5?tr('astern','akterfra'):
    from>0?tr('from starboard','fra styrbord'):tr('from port','fra babord')
  const points=no?['N','NØ','Ø','SØ','S','SV','V','NV']:['N','NE','E','SE','S','SW','W','NW']
  const headingText=hasHeading?points[Math.round(heading/45)%8]+' '+Math.round(heading)%360+'°':''
  const label=hasHeading?tr('Bow','Baug')+' · '+headingText:tr('North up · heading unknown','Nord opp · kurs ukjent')
  const profile={...data?.profile,...dockProfile}
  const art=vesselArtwork(profile)
  const boat=art?
    '<image href="./'+art+'" x="117" y="15" width="106" height="280"/>':
    '<path d="M170 27Q218 69 209 264Q170 291 131 264Q122 69 170 27Z" fill="var(--panel)" stroke="var(--ink)" stroke-width="2"/>'
  const wind=frame?[-92,-62,-31,0,31,62,92].map((x,i)=>{
    const start=-125+(i%3)*9
    return '<path d="M'+x+' '+start+'v'+(i===3?79:45+Math.min(36,frame.speed*3))+'" opacity="'+(i===3?1:.45+i%2*.15)+'" marker-end="url(#windArrow)"/>'
  }).join(''):''
  $('windDiagram').innerHTML=`<svg viewBox="0 0 340 310" role="img" aria-label="${label}">
    <defs><marker id="windArrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="none" stroke="var(--blue)"/></marker></defs>
    <circle cx="170" cy="155" r="132" fill="var(--inner)" stroke="var(--line)"/>
    <circle cx="170" cy="155" r="102" fill="none" stroke="var(--line)" stroke-dasharray="3 6"/>
    <g opacity="${hasHeading?1:.55}">${boat}</g>
    <g transform="translate(170 155) rotate(${from})" fill="none" stroke="var(--blue)" stroke-width="2">${wind}</g>
  </svg><small>${label}</small>`
  $('windAuto').setAttribute('aria-pressed',manualWindHeading==null)
  $('windManual').setAttribute('aria-pressed',manualWindHeading!=null)
  $('windHeadingControl').hidden=manualWindHeading==null
  $('windHeading').value=manualWindHeading??0
  $('windHeadingValue').textContent=(manualWindHeading==null?tr('Compass','Kompass'):tr('Planned bow','Planlagt baug'))+' · '+(headingText||'—')
  if(!$('rainForecast').hidden){
    $('rainTitle').textContent=tr('Hourly precipitation','Nedbør per time')
    $('windRain').textContent=Number.isFinite(frame?.rain)?fmt(frame.rain)+' mm':'—'
    Array.from($('rainBars').children).forEach((bar,i)=>bar.classList.toggle('selected',i===windFrame))
  }
  $('windTime').textContent=frame?new Date(frame.at*1000).toLocaleString(no?'nb-NO':undefined,{weekday:'short',hour:'2-digit',minute:'2-digit'}):''
  $('windValue').textContent=frame?fmt(frame.speed)+' m/s'+(Number.isFinite(frame.gust)?' · '+tr('gusts','kast')+' '+fmt(frame.gust)+' m/s':''):''
  $('windDirection').textContent=frame?(hasHeading?side+' · ':'')+Math.round(frame.from)%360+'° '+tr('true','sann'):''
  $('windPlay').disabled=windFrames.length<2
  $('windPlay').textContent=windPlaying?tr('Pause','Pause'):tr('Play 24 h','Spill av 24 t')
  $('windSeek').max=Math.max(0,windFrames.length-1)
  $('windSeek').value=windFrame
  $('windSeek').disabled=windFrames.length<2
}
function buildRainForecast(){
  const max=Math.max(0,...windFrames.map(frame=>frame.rain||0))
  $('rainForecast').hidden=max<=0
  $('rainBars').replaceChildren()
  $('rainHours').replaceChildren()
  if(max<=0)return
  windFrames.forEach((frame,i)=>{
    const bar=document.createElement('span')
    const amount=document.createElement('i')
    if(!Number.isFinite(frame.rain))bar.className='missing'
    else if(frame.rain>0)amount.style.height=Math.max(4,100*frame.rain/max)+'%'
    bar.append(amount)
    $('rainBars').append(bar)
    if(i%6===0||i===windFrames.length-1){
      const hour=document.createElement('span')
      hour.textContent=String(new Date(frame.at*1000).getHours()).padStart(2,'0')
      hour.style.left=(i+.5)*100/windFrames.length+'%'
      $('rainHours').append(hour)
    }
  })
}
async function refreshWind(keepSelection=false){
  const request=++windRequest
  windUpdated=Date.now()
  $('windStatus').textContent=tr('Loading forecast…','Henter vindvarsel …')
  let result
  try{
    if(demo){
      const start=Math.floor(Date.now()/3600000)*3600
      result={status:'ok',rows:Array.from({length:25},(_,i)=>({at:start+i*3600,from:(35+i*11)%360,speed:5+i/4,gust:8+i/3,rain:i<5?1.4-i/4:i>=13&&i<=19?2.4-Math.abs(i-16)*.65:0}))}
    }else{
      const response=await fetch(api+'dock-weather',{cache:'no-store',signal:AbortSignal.timeout(10000)})
      if(!response.ok)throw Error()
      result=await response.json()
    }
  }catch{result={status:'unavailable'}}
  if(request!==windRequest)return
  const previousTime=windFrames[windFrame]?.at
  windFrames=result.rows||[]
  buildRainForecast()
  const previousIndex=keepSelection?windFrames.findIndex(frame=>frame.at===previousTime):-1
  windFrame=Math.max(0,previousIndex)
  windPlaying=windPanel.open&&windFrames.length>1&&(!keepSelection||windPlaying)
  $('windStatus').textContent=result.status==='ok'?(demo?'Simulert · DEMO':tr('Forecast from MET Norway','Varsel fra Meteorologisk institutt')):
    result.status==='position'?tr('Waiting for fresh GPS','Venter på fersk GPS-posisjon'):tr('Forecast unavailable','Værvarsel utilgjengelig')
  drawWindBrief()
  if(windPanel.open)drawWind()
}
windPanel.addEventListener('toggle',()=>{
  if(windPanel.open){
    windFrame=0
    windPlaying=windFrames.length>1
    if(Date.now()-windUpdated>300000)refreshWind()
    else drawWind()
  }else windPlaying=false
})
$('windManual').onclick=()=>{
  if(manualWindHeading==null)manualWindHeading=(Math.round((demo?35:dockData?.heading)??0)+360)%360
  drawWind()
}
$('windAuto').onclick=()=>{manualWindHeading=null;drawWind()}
$('windHeading').oninput=event=>{manualWindHeading=Number(event.target.value);drawWind()}
$('windPlay').onclick=()=>{windPlaying=!windPlaying;drawWind()}
$('windSeek').oninput=event=>{windPlaying=false;windFrame=Number(event.target.value);drawWind()}
setInterval(()=>{
  if(!docking)return
  drawWindBrief()
  if(!windPanel.open)return
  if(windPlaying&&windFrames.length)windFrame=(windFrame+1)%windFrames.length
  drawWind()
},1000)

function drawWindBrief(){
  const brief=$('dockWindBrief')
  const now=Date.now()/1000
  const current=windFrames.filter(frame=>frame.at<=now).at(-1)
  brief.hidden=!current||now-current.at>=3600
  if(brief.hidden){brief.textContent='';return}
  const directions=no?['nord','nordøst','øst','sørøst','sør','sørvest','vest','nordvest']:
    ['north','northeast','east','southeast','south','southwest','west','northwest']
  const gust=Number.isFinite(current.gust)?'/'+fmt(current.gust,0):''
  brief.textContent=fmt(current.speed,0)+gust+' m/s · '+directions[Math.round(current.from/45)%8]
  brief.title=tr('Wind / gusts, direction from','Middelvind / kast, retning fra')
}

const rainDrop='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3C9 8 6 11 6 15a6 6 0 0012 0c0-4-3-7-6-12Z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>'
let rainUpdated=0
async function refreshRain(){
  rainUpdated=Date.now()
  let result
  try{
    if(demo){
      result={status:'ok',rate:1.2}
    }else{
      const response=await fetch(api+'rain-now',{cache:'no-store',signal:AbortSignal.timeout(10000)})
      if(!response.ok)throw Error()
      result=await response.json()
    }
  }catch{result={status:'unavailable'}}
  const dock=$('dockRain')
  const raining=result.status==='ok'&&Number.isFinite(result.rate)&&result.rate>0
  const value=fmt(result.rate)+(no?' mm/t':' mm/h')
  const card=rainDrop+'<span>'+tr('Precipitation now','Nedbør nå')+' · '+value+'</span>'
  dock.hidden=!raining
  dock.innerHTML=raining?card:''
}

async function readDiagnostics(){
 const out=$('diagnosticRows')
 if(demo){out.textContent=tr('Demo · no server connected','Demo · ingen server tilkoblet');return}
 out.textContent=tr('Reading…','Henter …')
 try{
   const response=await fetch(api+'diagnostics',{cache:'no-store',signal:AbortSignal.timeout?.(5000)})
   if(!response.ok)throw Error()
   const m=await response.json()
   const bytes=n=>Number.isFinite(n)?fmt(n/1048576,2)+' MiB':'—'
   const rows=[
     [tr('Signal K process · RAM','Signal K-prosess · RAM'),bytes(m.rss)],
     [tr('JS heap used','JS-minne i bruk'),bytes(m.heap)],
     [tr('Chart cache','Kartlager'),bytes(m.cacheBytes)],
     [tr('Track points','Sporpunkter'),m.points],
     [tr('Trip saves','Turlagringer'),m.writes+' · '+bytes(m.written)],
     [tr('Dashboard requests','Dashboard-kall'),m.requests],
     [tr('Response data','Sendt fra dashboard'),bytes(m.bytes)],
     [tr('Processing · last / avg','Behandling · sist / snitt'),fmt(m.lastMs,2)+' / '+fmt(m.totalMs/m.requests,2)+' ms']
   ]
   out.replaceChildren()
   for(const [name,value] of rows){
     const el=document.createElement('div'),v=document.createElement('strong')
     v.textContent=value
     el.append(name,v)
     out.append(el)
   }
   const note=document.createElement('p')
   note.textContent=tr('Memory covers the whole Signal K process. Counters since plugin start. Traffic covers dashboard responses only.',
     'Minne gjelder hele Signal K-prosessen. Tellere siden pluginstart. Trafikk gjelder bare svar fra dashboardet.')
   out.append(note)
 }catch{out.textContent=tr('Diagnostics unavailable','Diagnostikk utilgjengelig')}
}
$('diagnosticPanel').ontoggle=()=>{if($('diagnosticPanel').open)readDiagnostics()}
$('diagnosticRefresh').onclick=readDiagnostics
