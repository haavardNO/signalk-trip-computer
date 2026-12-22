'use strict'
let radarPage=false,chosenBuddy=''
let headingUp=localStorage.tcRadarOrientation!=='north'
let lastMarkers=new Map()
const demoRadar={own:true,speed:10.4,course:28,heading:30,boats:[
 {id:'1',model:'NordWest',name:'Fredli',distance:368,speed:10.5,course:39,bearing:42,speedDiff:.1,courseDiff:11,rpm:[{id:'port',value:2210},{id:'starboard',value:2230}],rangeHistory:[[-119,344],[-95,348],[-71,353],[-47,352],[-23,361],[-3,367]],rate:12,span:60,trend:'away',age:3},
 {id:'2',model:'Scand',name:'Havbris',distance:215,speed:6.8,course:322,bearing:249,speedDiff:-3.6,courseDiff:-66,rate:-41,span:60,trend:'closer',age:6}]}
function drawRadar(){
 const host=$('radarPage')
 const radar=demo?demoRadar:data?.radar
 const reference=headingUp?(radar?.heading??radar?.course):null
 const rotation=reference??0
 const boats=radar?.boats||[]
 const selected=boats.find(b=>b.id===chosenBuddy)||boats.find(b=>Number.isFinite(b.distance))||boats[0]
 const colors=['var(--blue)','var(--gold)','var(--green)','var(--violet)']
 const color=i=>colors[i%4]
 const scale=Math.max(100,Math.ceil(Math.max(0,...boats.map(b=>Math.max(b.distance||0,b.fix?.distance||0)))/100)*100)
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
   const r=126*b.distance/scale,a=((b.bearing??0)-rotation)*Math.PI/180,x=170+r*Math.sin(a),y=170-r*Math.cos(a)
   const prev=lastMarkers.get(b.id)
   nextMarkers.set(b.id,{x,y,scale,time:Date.now()})
   const smooth=prev&&prev.scale===scale&&Date.now()-prev.time<3500&&Math.hypot(prev.x-x,prev.y-y)<24&&!matchMedia('(prefers-reduced-motion: reduce)').matches
   if(b.fix){
     const f=126*b.fix.distance/scale,dir=((b.fix.bearing??0)-rotation)*Math.PI/180
     const fx=170+f*Math.sin(dir),fy=170-f*Math.cos(dir)
     grid+='<g stroke="'+color(i)+'" fill="none" opacity=".75"><circle cx="'+fx+'" cy="'+fy+'" r="3"/><path d="M'+fx+' '+fy+'L'+x+' '+y+'" stroke-dasharray="2 3"/></g>'
   }
   markers+='<g>'+(smooth?'<animateTransform attributeName="transform" type="translate" from="'+(prev.x-x)+' '+(prev.y-y)+'" to="0 0" dur="1.8s"/>':'')
   if(b===selected)markers+=`<path d="M170 170L${x} ${y}" stroke="${color(i)}" stroke-dasharray="3 4"/><circle cx="${x}" cy="${y}" r="17" fill="none" stroke="${color(i)}" opacity=".6"/>`
   markers+=vessel(x,y,b.course==null?null:b.course-rotation,b.model,color(i))+text(x+16,y-11,i+1,color(i))+'</g>'
 })
 lastMarkers=nextMarkers
 const message=!radar?tr('Waiting for Signal K','Venter på Signal K'):!boats.length?tr('Choose a boat or enter its MMSI under Plugin Config → Buddy Radar.','Velg båt eller skriv inn MMSI under Plugin Config → Buddy Radar.'):!radar.own?tr('Own GPS missing','Mangler egen GPS-posisjon'):''
 const title=reference==null?tr('North up','Nord opp'):radar.heading!=null?tr('Heading up','Heading opp'):tr('COG up','Kurs over grunn opp')
 host.innerHTML=`<div class="scope"><div class="radarTop"><h2>Buddy Radar ${demo||data?.preview?'· DEMO':''}</h2><button type="button" aria-pressed="${headingUp}" class="radarOrientation">${headingUp?tr('Heading ↑','Heading ↑'):tr('North ↑','Nord ↑')}</button></div><svg viewBox="0 0 340 340">${grid}${markers}${radar?.own?vessel(170,170,radar.course==null?null:radar.course-rotation,data?.profile?.logo,'var(--ink)'):''}</svg><small>${title} · ${tr('Vectors show COG','Piler viser kurs over grunn')}</small></div><div class="contacts"></div>`
 const orientation=host.querySelector('.radarOrientation')
 orientation.onclick=()=>{
   headingUp=!headingUp
   localStorage.tcRadarOrientation=headingUp?'heading':'north'
   lastMarkers.clear()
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
   const age=b.age==null?tr('Waiting for P2P','Venter på P2P'):b.age+' s'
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
