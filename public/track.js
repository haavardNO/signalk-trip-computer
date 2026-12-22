'use strict'

// A fixed, bow-up frame at the time the user sets the reference.
let trackOrigin=null
function trackOffset(origin,fix){
  const rad=Math.PI/180
  const north=6371000*(fix.latitude-origin.latitude)*rad
  const east=6371000*((fix.longitude-origin.longitude+540)%360-180)*rad*Math.cos((origin.latitude+fix.latitude)*rad/2)
  const angle=origin.heading*rad
  return {
    across:east*Math.cos(angle)-north*Math.sin(angle),
    ahead:north*Math.cos(angle)+east*Math.sin(angle),
    turn:(fix.heading-origin.heading+540)%360-180
  }
}
function vesselArtwork(profile){
  const model=String(profile.boatModel||'')
  if(/nord\s*west/i.test(model)||/^nord\s*west$/i.test(profile.logo))return 'nordwest-exterior.svg'
  if(/baltic|fomle/i.test(model+' '+profile.boatName)||profile.logo==='Scand'||demo)return 'fomle-exterior.svg'
  return null
}
function drawTrack(d){
  const panel=$('trackPanel')
  $('trackTitle').textContent=tr('Relative movement','Relativ bevegelse')+(trackOrigin?' · '+tr('Tracking','Sporer'):'')
  panel.ontoggle=()=>{if(panel.open)drawTrack(dockData||{})}
  if(!panel.open)return
  const hasPosition=Number.isFinite(d.position?.latitude)&&Number.isFinite(d.position?.longitude)
  const hasHeading=Number.isFinite(d.heading)&&Number.isFinite(d.headingAge)&&d.headingAge<=3
  const valid=hasPosition&&hasHeading
  const fix=valid?{...d.position,heading:d.heading}:null
  const start=$('trackStart')
  start.disabled=!valid
  start.textContent=trackOrigin?tr('Reset reference','Ny referanse'):tr('Track position','Spor posisjon')
  start.onclick=()=>{trackOrigin=fix;drawTrack(d)}
  $('trackStop').hidden=!trackOrigin
  $('trackStop').textContent=tr('Stop','Stopp')
  $('trackStop').onclick=()=>{trackOrigin=null;drawTrack(d)}
  const move=trackOrigin&&fix?trackOffset(trackOrigin,fix):null
  const span=Math.max(Math.abs(move?.across||0),Math.abs(move?.ahead||0))
  const step=[1,2,5,10,20,50,100,200,500,1000,2000,5000].find(n=>span<=n*2.45)||Math.ceil(span/2)
  const scale=40/step
  const art=vesselArtwork(dockProfile||data?.profile||{})
  const boat=art?'<image href="./'+art+'" x="-20" y="-53" width="40" height="106"/>':
    '<path d="M0 -50Q24 -25 16 44Q0 50 -16 44Q-24 -25 0 -50" fill="var(--ink)"/>'
  const x=(move?.across||0)*scale,y=-(move?.ahead||0)*scale
  $('trackMap').innerHTML=`<svg viewBox="-160 -160 320 320" aria-hidden="true">
    <defs><pattern id="trackGrid" width="40" height="40" patternUnits="userSpaceOnUse">
    <path d="M0 40V0H40" fill="none" stroke="var(--line)" stroke-width="1.5"/></pattern></defs>
    <rect x="-160" y="-160" width="320" height="320" fill="url(#trackGrid)"/>
    <path d="M-155 0H155M0 -155V155" stroke="var(--muted)" opacity=".55" stroke-dasharray="3 5"/>
    ${trackOrigin?'<g opacity=".35" style="filter:grayscale(1)">'+boat+'</g>':''}
    ${valid?`<path d="M0 0L${x} ${y}" stroke="var(--blue)" stroke-width="2"/>
    <g transform="translate(${x} ${y}) rotate(${move?.turn||0})">${boat}<circle r="3" fill="var(--blue)" stroke="#081521"/></g>`:''}
    <path d="M-149 140v5h40v-5" fill="none" stroke="var(--ink)"/>
    <text x="-129" y="136" text-anchor="middle" fill="var(--ink)" font-size="11">${step} m</text></svg>`
  const missing=[!hasPosition&&tr('GPS position','GPS-posisjon'),!hasHeading&&tr('true heading','sann kompasskurs')].filter(Boolean)
  $('trackState').textContent=!valid?tr('Waiting for ','Venter på ')+missing.join(tr(' and ',' og ')):
    trackOrigin?tr('Initial bow','Baug ved start')+' · '+fmt(trackOrigin.heading,0)+'°':tr('Ready · bow up','Klar · baug opp')
  const rows=$('trackNumbers')
  rows.replaceChildren()
  if(move){
    for(const [label,v,positive,negative,unit] of [
      [tr('Lateral','Sideveis'),move.across,tr('starboard','styrbord'),tr('port','babord'),' m'],
      [tr('Longitudinal','Langskips'),move.ahead,tr('ahead','forover'),tr('astern','akterover'),' m'],
      [tr('Rotation','Dreining'),move.turn,tr('starboard','styrbord'),tr('port','babord'),'°']
    ]){
      const row=document.createElement('div')
      row.className='erow'
      const digits=unit==='°'?0:1
      const direction=Math.abs(v)<.5*10**-digits?'':v>0?positive:negative
      row.innerHTML='<span>'+label+'</span><b>'+fmt(Math.abs(v),digits)+unit+' '+direction+'</b>'
      rows.append(row)
    }
  }
  $('trackInfo').textContent=tr('GPS displacement may include position error. Boat icon is symbolic.','GPS-avvik kan gi utslag. Båtikonet er ikke i målestokk.')
}
