'use strict'
let radarPage=false,chosenBuddy=''
let headingUp=localStorage.tcRadarOrientation!=='north'
let lastMarkers=new Map()
let radarScale=100
let showCoast=localStorage.tcCoast==='on',landKey='',landPaths=''
function drawCoast(host,rotation,scale){
 if(typeof api==='undefined'||typeof mapAllowed!=='function'||!mapAllowed())return
 const top=host.querySelector('.radarTop')
 const toggle=document.createElement('button')
 toggle.textContent=tr('Map','Kart')
 toggle.setAttribute('aria-pressed',showCoast)
 toggle.onclick=()=>{
   showCoast=!showCoast
   localStorage.tcCoast=showCoast?'on':'off'
   drawRadar()
   if(showCoast&&!demo)load()
 }
 top.insertBefore(toggle,top.lastElementChild)
 if(!showCoast)return
 const scope=host.querySelector('.scope')
 const m=data?.coast
 if(m?.paths){
   landKey=m.version||m.key
   landPaths=m.paths.map(d=>'<path fill-rule="evenodd" d="'+d+'"/>').join('')
 }
 const note=document.createElement('div')
 note.className='coastNote'
 scope.append(note)
 if(!m||(m.version||m.key)!==landKey||scale+Math.max(Math.abs(m.x),Math.abs(m.y))>2000){
   note.textContent=demo?tr('Map requires live GPS','Kart krever aktiv GPS'):
     tr('Map unavailable at this range or position','Kart mangler for dette utsnittet')
   return
 }
 scope.querySelector('svg').insertAdjacentHTML('afterbegin',`<defs><clipPath id="coastDisc"><circle cx="170" cy="170" r="126"/></clipPath></defs>
 <g clip-path="url(#coastDisc)"><g fill="#608b83" fill-opacity=".52" transform="translate(170 170) rotate(${-rotation}) scale(${126/scale}) translate(${-m.x} ${-m.y})">${landPaths}</g></g>`)
 note.innerHTML=tr('Processed land areas','Bearbeidet landareal')+' © <a href="https://kartverket.no/">Kartverket</a> · Sjøkart – Dybdedata · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>'
}
function rangeScale(distance,previous){
  // Expand immediately, but require 15 m of clearance before zooming back in.
  if(distance>previous)return Math.ceil(distance/100)*100
  return Math.max(100,Math.min(previous,Math.ceil((distance+15)/100)*100))
}
let radarFrame,radarSample,radarTime,filteredReference,referenceSource
function stableHeading(previous,next){
 if(previous==null||next==null)return next
 const delta=(next-previous+540)%360-180
 // Ignore compass noise, follow small turns progressively and large turns immediately.
 if(Math.abs(delta)<.6)return previous
 return (previous+delta*Math.min(1,.25+Math.abs(delta)/10)+360)%360
}
function radarVector(length,angle){
 const a=(angle??0)*Math.PI/180
 return {x:length*Math.sin(a),y:-length*Math.cos(a)}
}
function radarPoint(track,now){
 const age=Math.max(0,now-track.time)
 const dt=Math.min(age,track.limit)
 const u=Math.min(1,age/1.8),weight=1-u*u*(3-2*u)
 return {x:track.x+track.vx*dt+track.dx*weight,y:track.y+track.vy*dt+track.dy*weight,dt}
}
function radarTrack(b,own,time,prev,animate){
 const origin=radarVector(b.distance,b.bearing)
 const buddy=radarVector((b.speed??0)*1852/3600,b.course)
 const self=radarVector((own.speed??0)*1852/3600,own.course)
 const limit=animate&&b.motionSeconds>0?b.motionSeconds:0
 const track={...origin,time,limit,self,vx:buddy.x-self.x,vy:buddy.y-self.y,dx:0,dy:0}
 if(limit>=1.8&&prev?.limit&&time-prev.time<3.5){
   const last=radarPoint(prev,time)
   const dx=last.x-origin.x,dy=last.y-origin.y
   if(Math.hypot(dx,dy)<20)Object.assign(track,{dx,dy})
 }
 return track
}
const demoRadar={own:true,speed:10.4,course:28,heading:30,boats:[
 {id:'1',model:'NordWest',name:'Fredli',distance:368,speed:10.5,course:39,bearing:42,speedDiff:.1,courseDiff:11,rpm:[{id:'port',value:2210},{id:'starboard',value:2230}],rangeHistory:[[-119,344],[-95,348],[-71,353],[-47,352],[-23,361],[-3,367]],rate:12,span:60,trend:'away',age:1,positionInterval:2,positionHz:.5},
 {id:'2',model:'Scand',name:'Havbris',distance:215,speed:6.8,course:322,bearing:249,speedDiff:-3.6,courseDiff:-66,rate:-41,span:60,trend:'closer',age:6,positionInterval:14,positionHz:1/14}]}
function drawRadar(){
 const host=$('radarPage')
 const radar=demo?demoRadar:data?.radar
 cancelAnimationFrame(radarFrame)
 const now=performance.now()/1000
 const animate=!matchMedia('(prefers-reduced-motion: reduce)').matches
 const source=radar?.heading!=null?'compass':'course'
 if(radar!==radarSample||radarTime==null){
   const reset=radarTime==null||now-radarTime>3.5
   if(reset)lastMarkers.clear()
   filteredReference=stableHeading(reset||source!==referenceSource?null:filteredReference,radar?.heading??radar?.course)
   referenceSource=source
   radarTime=now
   radarSample=radar
 }
 const reference=headingUp?filteredReference:null
 const rotation=reference??0
 const boats=radar?.boats||[]
 const selected=boats.find(b=>b.id===chosenBuddy)||boats.find(b=>Number.isFinite(b.distance))||boats[0]
 const colors=['var(--blue)','var(--gold)','var(--green)','var(--violet)']
 const color=i=>colors[i%4]
 const farthest=Math.max(0,...boats.map(b=>Math.max(b.distance||0,b.fix?.distance||0)))
 const scale=rangeScale(farthest,radarScale)
 radarScale=scale
 const text=(x,y,t,c='var(--muted)')=>`<text x="${x}" y="${y}" font-size="11" fill="${c}" text-anchor="middle">${t}</text>`
 function vessel(x,y,course,model,c){
   if(!Number.isFinite(course))return `<circle cx="${x}" cy="${y}" r="6" fill="${c}" stroke="var(--inner)" stroke-width="2"/>`
   const hull=model==='NordWest'?'M0 -13Q11 -6 7 10H-7Q-11 -6 0 -13Z':model==='Scand'?'M0 -13Q10 -3 5 10H-5Q-10 -3 0 -13Z':'M0 -12L8 10L0 6L-8 10Z'
   return `<g transform="translate(${x} ${y}) rotate(${course})"><path d="M0 -14V-31M-4 -26L0 -31L4 -26" stroke="${c}" stroke-width="1.8" fill="none"/><path d="${hull}" fill="${c}" stroke="var(--inner)" stroke-width="1.5"/><rect x="-3" y="-4" width="6" height="9" rx="1.5" fill="var(--inner)"/></g>`
 }
 let grid='<path d="M42 170H298M170 42V298" stroke="var(--line)"/>'
 for(const r of [42,84,126])grid+='<circle cx="170" cy="170" r="'+r+'" stroke="var(--line)" fill="none"/>'
 grid+=text(170,22,'N','var(--blue)')+text(321,174,tr('E','Ø'))+text(170,327,'S')+text(19,174,tr('W','V'))+text(250,288,scale+' m')
 if(reference!=null){
   grid=grid.slice(0,grid.indexOf('<text'))
   for(const [direction,label] of [[0,'N'],[90,tr('E','Ø')],[180,'S'],[270,tr('W','V')]]){
     const angle=(direction-rotation)*Math.PI/180
     grid+=text(170+148*Math.sin(angle),174-148*Math.cos(angle),label,direction===0?'var(--blue)':undefined)
   }
   grid+=text(250,288,scale+' m')
 }
 const nextMarkers=new Map()
 let markers=''
 boats.forEach((b,i)=>{
   if(!Number.isFinite(b.distance))return
   const prev=lastMarkers.get(b.id)
   const track=prev?.time===radarTime?prev:radarTrack(b,radar,radarTime,prev,animate)
   nextMarkers.set(b.id,track)
   if(b.fix){
     track.fix=radarVector(b.fix.distance,b.fix.bearing)
     grid+=`<g stroke="${color(i)}" fill="none" opacity=".75"><circle id="fix${i}" r="3"/><path id="gap${i}" stroke-dasharray="2 3"/></g>`
   }
   if(b===selected)markers+=`<path id="ray${i}" stroke="${color(i)}" stroke-dasharray="3 4"/>`
   markers+=`<g id="target${i}">`
   if(b===selected)markers+=`<circle r="17" fill="none" stroke="${color(i)}" opacity=".6"/>`
   markers+=vessel(0,0,b.course==null?null:b.course-rotation,b.model,color(i))+text(16,-11,i+1,color(i))+'</g>'
 })
 lastMarkers=nextMarkers
 const message=!radar?tr('Waiting for Signal K','Venter på Signal K'):!boats.length?tr('Choose a boat or enter its MMSI under Plugin Config → Buddy Radar.','Velg båt eller skriv inn MMSI under Plugin Config → Buddy Radar.'):!radar.own?tr('Own GPS missing','Mangler egen GPS-posisjon'):''
 const title=reference==null?tr('North up','Nord opp'):radar.heading!=null?tr('Heading up','Heading opp'):tr('COG up','Kurs over grunn opp')
 host.innerHTML=`<div class="scope"><div class="radarTop"><h2>Buddy Radar ${demo||data?.preview?'· DEMO':''}</h2><button type="button" aria-pressed="${headingUp}" class="radarOrientation">${headingUp?tr('Heading ↑','Heading ↑'):tr('North ↑','Nord ↑')}</button></div><svg viewBox="0 0 340 340">${grid}${markers}${radar?.own?vessel(170,170,radar.course==null?null:radar.course-rotation,data?.profile?.logo,'var(--ink)'):''}</svg><small>${title} · ${tr('Vectors show COG','Piler viser kurs over grunn')}</small></div><div class="contacts"></div>`
 // Rotate earth-relative metres only at paint time. Keep the bearing line anchored.
 const cos=Math.cos(rotation*Math.PI/180)*126/scale,sin=Math.sin(rotation*Math.PI/180)*126/scale
 const screen=(x,y)=>[170+x*cos+y*sin,170+y*cos-x*sin]
 const layers=boats.map((b,i)=>({track:nextMarkers.get(b.id),target:$('target'+i),
   ray:$('ray'+i),fix:$('fix'+i),gap:$('gap'+i)})).filter(l=>l.track)
 function paint(){
   if(!radarPage||host.hidden)return
   const t=performance.now()/1000
   let moving=false
   for(const {track,target,ray,fix,gap} of layers){
     const p=radarPoint(track,t)
     const xy=screen(p.x,p.y).join(' ')
     target.setAttribute('transform','translate('+xy+')')
     ray?.setAttribute('d','M170 170L'+xy)
     if(fix){
       const f=screen(track.fix.x-track.self.x*p.dt,track.fix.y-track.self.y*p.dt).join(' ')
       fix.setAttribute('transform','translate('+f+')')
       gap.setAttribute('d','M'+f+'L'+xy)
     }
     if(t-track.time<Math.max(track.limit,track.dx||track.dy?1.8:0))moving=true
   }
   if(moving)radarFrame=requestAnimationFrame(paint)
 }
 paint()
 drawCoast(host,rotation,scale)
 const orientation=host.querySelector('.radarOrientation')
 orientation.onclick=()=>{
   headingUp=!headingUp
   localStorage.tcRadarOrientation=headingUp?'heading':'north'
   drawRadar()
   host.querySelector('.radarOrientation').focus()
 }
 const list=host.lastElementChild
 if(message)list.textContent=message
 boats.forEach((b,i)=>{
   const button=document.createElement('button')
   button.setAttribute('aria-pressed',b===selected)
   button.style.setProperty('--boat',color(i))
   const trend={closer:tr('↘ Closing','↘ Avstanden minker'),away:tr('↗ Opening','↗ Avstanden øker'),steady:tr('≈ Stable range','≈ Stabil avstand')}[b.trend]
   const age=b.age==null?tr('Waiting for P2P','Venter på P2P'):tr('Last fix ','Siste posisjon ')+b.age+' s'
   const interval=Number.isFinite(b.positionHz)?
     'P2P ≈ '+fmt(b.positionHz,2)+' Hz · '+fmt(1/b.positionHz,1)+' s':
     b.positionInterval!=null&&b.age<5?'P2P ≈ '+fmt(1/b.positionInterval,2)+' Hz':
     tr('Waiting for P2P updates','Venter på P2P-oppdateringer')
   const status=b.held?tr('Frozen','Fryst'):b.estimated?tr('Estimated','Beregnet'):tr('Reported','Målt')
   const valid=Number.isFinite(b.distance)
   const deg=v=>Number.isFinite(v)?Math.round(v)%360+'°':'—'
   const signed=(v,d,unit)=>Number.isFinite(v)?(v>=.5*10**-d?'+':v<=-.5*10**-d?'−':'')+fmt(Math.abs(v),d)+unit:'—'
   const name=(i+1)+' · '+b.name+(b.model&&b.model!=='Generic'?' · '+b.model:'')
   button.className='buddyCard'
   button.innerHTML='<span></span><strong>'+(valid?(b.estimated?'≈ ':'')+fmt(b.distance,0)+' m':'—')+'</strong>'
   button.firstChild.textContent=name
   if(valid){
     const rate=Number.isFinite(b.rate)&&b.trend!=='steady'?fmt(Math.abs(b.rate),0)+' m/min':''
     const sameSpeed=b.speedDiff!=null&&Math.abs(b.speedDiff)<=.200001
     const sameCourse=b.courseDiff!=null&&Math.abs(b.courseDiff)<=5.000001
     const tone=b.trend==='away'?'opening':b.trend==='closer'?'closing':''
     const row=(label,speed,course)=>`<small>${label}</small><b>${speed}</b><b>${course}</b>`
     button.insertAdjacentHTML('beforeend',`<div class="rangeLine ${tone}">${trend||tr('Measuring range change…','Måler avstandsendring …')} <b>${rate}</b></div>`)
     if(Number.isFinite(b.distanceInFiveMinutes)){
       const label=tr('In 5 min · steady course and speed','Om 5 min · samme kurs og fart')
       button.insertAdjacentHTML('beforeend','<div class="rangeLine"><span>'+label+'</span><b>≈ '+fmt(b.distanceInFiveMinutes,0)+' m</b></div>')
     }
     if(b===selected){
       button.insertAdjacentHTML('beforeend',`<div class="compare${sameSpeed?' sameSpeed':''}${sameCourse?' sameCourse':''}">
         <small>${tr('Over ground','Over grunn')}</small><small>SOG</small><small>COG</small>
         ${row(tr('You','Du'),fmt(radar.speed)+' kn',deg(radar.course))}
         ${row('Buddy',fmt(b.speed)+' kn',deg(b.course))}
         ${row(tr('Buddy − you','Buddy − deg'),signed(b.speedDiff,1,' kn'),signed(b.courseDiff,0,'°'))}
       </div>${sameSpeed||sameCourse?'<small class="inStep">'+[sameSpeed&&tr('Similar speed','Lik fart'),sameCourse&&tr('Similar course','Lik kurs')].filter(Boolean).join(' · ')+'</small>':''}`)
     }else button.insertAdjacentHTML('beforeend','<small>'+fmt(b.speed)+' kn · '+deg(b.course)+'</small>')
   }
   if(b===selected&&b.rpm?.length){
     const engines=document.createElement('small')
     engines.className='buddyRPM'
     engines.textContent='RPM · '+b.rpm.map(({id,value})=>engineName(id,b.rpm.length>1)+' '+fmt(value,0)).join(' · ')
     button.append(engines)
   }
   const foot=document.createElement('div')
   foot.className='fixAge'
   foot.textContent=valid?tr('Bearing ','Peiling ')+deg(b.bearing)+' · '+status+' · '+age:
     !radar.own?tr('Own GPS missing','Mangler egen GPS-posisjon'):b.age==null?age:tr('No fresh fix','Ingen fersk posisjon')+' · '+age
   if(b.age!=null)foot.textContent+=' · '+interval
   button.append(foot)
   button.onclick=()=>{chosenBuddy=b.id;drawRadar()}
   list.append(button)
   if(b===selected) drawRangeHistory(list,b.rangeHistory||[],color(i))
 })
 const hint=document.createElement('p')
 hint.textContent=tr('P2P positions may be delayed. Not for collision avoidance.','P2P-posisjoner kan være forsinket. Skal ikke brukes til å unngå kollisjon.')
 list.append(hint)
}


function drawRangeHistory(list,points,color){
 const chart=document.createElement('section')
 chart.className='buddyHistory'
 const title=tr('Distance · last 2 min','Avstand · siste 2 min')
 chart.innerHTML='<h3>'+title+'</h3>'
 list.append(chart)
 if(points.length<2){
   chart.insertAdjacentHTML('beforeend','<small>'+tr('Waiting for position samples','Venter på posisjonsmålinger')+'</small>')
   return
 }
 const distances=points.map(p=>p[1])
 const low=Math.floor(Math.min(...distances)/10)*10
 const high=Math.max(low+10,Math.ceil(Math.max(...distances)/10)*10)
 let path=''
 for(const [i,[seconds,metres]] of points.entries()){
   const command=i>0&&seconds-points[i-1][0]<=30?'L':'M'
   path+=command+(42+218*Math.max(0,Math.min(1,(seconds+120)/120))).toFixed(1)+' '+(65-54*(metres-low)/(high-low)).toFixed(1)
 }
 chart.insertAdjacentHTML('beforeend',`<svg viewBox="0 0 272 88" role="img" aria-label="${title}">
   <path d="M42 11H260M42 65H260" stroke="var(--line)"/>
   <path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
   <g fill="var(--muted)" font-size="9"><text x="0" y="14">${high} m</text><text x="0" y="68">${low} m</text>
   <text x="42" y="83">−2 min</text><text x="260" y="83" text-anchor="end">${tr('Now','Nå')}</text></g>
  </svg>`)
}

function demoDepth(last){
 return [5.8,5.6,5.1,4.3,3.6,3.1,3.4,4.2,4.7,last].map((m,i)=>[-90+i*10,m])
}
const dockExamples=[
 {id:'1',name:'Fredli',model:'NordWest',depth:{value:4.6,age:2},depths:demoDepth(4.6),windFrom:55,speed:{value:1.2},wind:{value:3.8},trueWind:true,water:{value:18.1+273.15},range:86,fixAge:2},
 {id:'2',name:'Fomle',model:'Scand',depth:{value:3.2,age:1},depths:demoDepth(3.2),speed:{value:0},stationary:true,range:54,fixAge:1}
]
function drawBuddyDock(boats){
 if(demo)boats=dockExamples
 const panel=$('buddyDock')
 panel.hidden=!boats?.length
 if(panel.hidden)return
 const choice=$('buddyChoice')
 const name=b=>b.name+(b.model&&b.model!=='Generic'?' · '+b.model:'')
 if(boats.length!==choice.length||boats.some((b,i)=>choice[i].value!==b.id||choice[i].text!==name(b)))
   choice.replaceChildren(...boats.map(b=>new Option(name(b),b.id)))
 const b=boats.find(item=>item.id===chosenBuddy)||boats[0]
 choice.value=b.id
 choice.hidden=boats.length===1
 choice.onchange=()=>{chosenBuddy=choice.value;drawBuddyDock(boats)}
 const datum=b.underKeel?tr('Below keel','Under kjøl'):tr('Below transducer','Under giver')
 const depth=b.depth?fmt(b.depth.value)+' m':'—'
 $('buddySummary').textContent=' · '+name(b)+(b.depth?' · '+depth+' '+datum.toLowerCase():'')
 panel.ontoggle=()=>{if(panel.open)drawBuddyDock(boats)}
 if(!panel.open)return
 const row=(label,value)=>'<div><span>'+label+'</span><strong>'+value+'</strong></div>'
 const age=a=>' · '+a+' s'
 const motion=b.stationary?tr('Stationary','Ligger stille'):
   b.speed?.value<=.3?tr('Low speed','Lav fart'):tr('Moving','I bevegelse')
 $('buddyReadings').innerHTML=
   (b.speed?row(tr('Motion','Bevegelse'),motion):'')+
   row(tr('Speed over ground','Fart over grunn'),b.speed?fmt(b.speed.value)+' kn':'—')+
   row(tr('Range','Avstand')+(b.range!=null?age(b.fixAge):''),b.range==null?'—':fmt(b.range,0)+' m')+
   (b.wind?row(b.trueWind?tr('True wind','Sann vind'):tr('Apparent wind','Relativ vind'),fmt(b.wind.value)+' m/s'):'')+
   (b.water?row(tr('Water','Sjøtemperatur'),fmt(b.water.value-273.15)+' °C'):'')
 const windArrow=Number.isFinite(b.windFrom)?`
   <g transform="translate(28 26) scale(.76)" stroke="var(--blue)" fill="none">
    <title>${tr('Wind from','Vind fra')} ${Math.round(b.windFrom)%360}° ${tr('relative to bow','relativt til baugen')}</title>
    <circle r="26" opacity=".4"/>
    <path d="M0 -10Q8 -4 5 9H-5Q-8 -4 0 -10" fill="var(--ink)" stroke="none"/>
    <path transform="rotate(${b.windFrom})" d="M0 -29V-13M-5 -19L0 -13L5 -19" stroke-width="2.5" stroke-linecap="round"/>
   </g>`:''
 const side=b.model==='NordWest'?'nordwest':b.model==='Scand'?'fomle':null
 const profile=side?`<image href="${side}-side-exterior.svg" x="10" y="1.6" width="300" height="120"/>`:
   '<path fill="#edf6fa" d="M48 65H100L120 46H160L183 65L284 56L229 88H63Z"/><path fill="#183548" d="M116 60L125 50H158L171 60Z"/>'
 const caption=b.depth?datum+age(b.depth.age):tr('Waiting for depth','Venter på dybde')
 $('buddySonar').innerHTML=`<svg viewBox="0 0 320 204" role="img" aria-label="${caption} · ${depth}">
 ${windArrow}<defs><linearGradient id="sounder" x2="0" y2="1"><stop stop-color="#31d7fb" stop-opacity=".38"/><stop offset="1" stop-color="#178edb" stop-opacity=".06"/></linearGradient></defs>
 <path fill="#248bda" opacity=".09" d="M0 87H320V204H0Z"/>
 ${profile}
 <path stroke="var(--sea,#49beff)" d="M12 88H308"/>
 ${b.depth?'<path fill="url(#sounder)" d="M160 102L70 196H250Z"/><path stroke="var(--blue)" opacity=".6" fill="none" d="M146 113Q160 122 174 113M139 119Q160 133 181 119M70 196H250"/>':''}
 <g text-anchor="middle" fill="var(--ink)"><text x="160" y="156" font-size="35" font-weight="700">${depth}</text><text x="160" y="178" font-size="12">${caption}</text></g></svg>`
 $('buddyTrend').innerHTML=buddyDepthTrend(b.depths||[],datum)
}

function buddyDepthTrend(points,datum){
 if(!points.length)return ''
 const values=points.map(p=>p[1])
 const low=Math.min(...values)
 const span=Math.max(.5,Math.max(...values)-low)
 const minimum=Math.min(...points.filter(p=>p[0]>=-60).map(p=>p[1]))
 let path=''
 let previous=-Infinity
 for(const [at,value] of points){
   const x=4+(at+90)*392/90
   const y=9+44*(value-low)/span
   path+=(at-previous>15?'M':'L')+x.toFixed(1)+' '+y.toFixed(1)
   previous=at
 }
 return `<div><span>${datum} · 90 s</span><b>Min · 60 s &nbsp; ${fmt(minimum)} m</b></div>
 <svg viewBox="0 0 400 64" aria-hidden="true">
 <path stroke="var(--line)" d="M4 9H396M4 31H396M4 53H396"/>
 <path d="${path}" stroke="var(--sea,#49beff)" fill="none" stroke-linecap="round" stroke-width="2.4"/>
 </svg><div><span>−90 s</span><span>−45 s</span><span>${tr('Now','Nå')}</span></div>`
}
