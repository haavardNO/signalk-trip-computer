'use strict'
let radarPage=false,chosenBuddy=''
let lastMarkers=new Map()
const demoRadar={own:true,course:28,boats:[
 {id:'1',model:'NordWest',name:'Fredli',distance:368,speed:10.7,course:56,bearing:42,trend:'closer',age:3},
 {id:'2',model:'Scand',name:'Havbris',distance:215,speed:6.8,course:322,bearing:249,trend:'away',age:6}]}
function drawRadar(){
 const host=$('radarPage')
 const radar=demo?demoRadar:data?.radar
 const boats=radar?.boats||[]
 const selected=boats.find(b=>b.id===chosenBuddy)||boats[0]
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
 const nextMarkers=new Map()
 let markers=''
 boats.forEach((b,i)=>{
   if(!Number.isFinite(b.distance))return
   const r=126*b.distance/scale,a=b.bearing*Math.PI/180,x=170+r*Math.sin(a),y=170-r*Math.cos(a)
   const prev=lastMarkers.get(b.id)
   nextMarkers.set(b.id,{x,y,scale,time:Date.now()})
   const smooth=prev&&prev.scale===scale&&Date.now()-prev.time<3500&&Math.hypot(prev.x-x,prev.y-y)<24&&!matchMedia('(prefers-reduced-motion: reduce)').matches
   if(b.fix){
     const f=126*b.fix.distance/scale,dir=b.fix.bearing*Math.PI/180
     const fx=170+f*Math.sin(dir),fy=170-f*Math.cos(dir)
     grid+='<g stroke="'+color(i)+'" fill="none" opacity=".75"><circle cx="'+fx+'" cy="'+fy+'" r="3"/><path d="M'+fx+' '+fy+'L'+x+' '+y+'" stroke-dasharray="2 3"/></g>'
   }
   markers+='<g>'+(smooth?'<animateTransform attributeName="transform" type="translate" from="'+(prev.x-x)+' '+(prev.y-y)+'" to="0 0" dur="1.8s"/>':'')
   if(b===selected)markers+=`<path d="M170 170L${x} ${y}" stroke="${color(i)}" stroke-dasharray="3 4"/><circle cx="${x}" cy="${y}" r="17" fill="none" stroke="${color(i)}" opacity=".6"/>`
   markers+=vessel(x,y,b.course,b.model,color(i))+text(x+16,y-11,i+1,color(i))+'</g>'
 })
 lastMarkers=nextMarkers
 const message=!radar?tr('Waiting for Signal K','Venter på Signal K'):!boats.length?tr('Add a vessel ID under Plugin Config → Buddy Radar.','Legg inn båtens Signal K-ID under Plugin Config → Buddy Radar.'):!radar.own?tr('Own GPS missing','Mangler egen GPS-posisjon'):''
 const title=tr('North up · course over ground','Nord opp · kurs over grunn')
 host.innerHTML=`<div class="scope"><h2>Buddy Radar ${demo||data?.preview?'· DEMO':''}</h2><svg viewBox="0 0 340 340">${grid}${markers}${radar?.own?vessel(170,170,radar.course,data?.profile?.logo,'var(--ink)'):''}</svg><small>${title}</small></div><div class="contacts"></div>`
 const list=host.lastElementChild
 if(message)list.textContent=message
 boats.forEach((b,i)=>{
   const button=document.createElement('button')
   button.setAttribute('aria-pressed',b===selected)
   button.style.setProperty('--boat',color(i))
   const trend={closer:tr('Closing','Avstanden minker'),away:tr('Opening','Avstanden øker'),steady:tr('Stable','Stabil avstand')}[b.trend]
   const age=b.age==null?tr('Waiting for P2P','Venter på P2P'):b.age+' s'
   const status=b.held?tr('Frozen','Fryst'):b.estimated?tr('Estimated','Beregnet'):tr('Reported','Målt')
   const valid=Number.isFinite(b.distance)
   button.innerHTML=`<span></span><strong>${valid?(b.estimated?'≈ ':'')+fmt(b.distance,0)+' m':'—'}</strong><div>${valid?fmt(b.speed)+' kn · '+tr('Bearing','Peiling')+' '+(b.bearing==null?'—':fmt(b.bearing%360,0)+'°'):tr('No fresh fix','Ingen fersk posisjon')}</div><div>${valid?status+(trend?' · '+trend:''):tr('Waiting','Venter')} · ${age}</div>`
   button.firstChild.textContent=(i+1)+' · '+b.name+(b.model&&b.model!=='Generic'?' · '+b.model:'')
   button.onclick=()=>{chosenBuddy=b.id;drawRadar()}
   list.append(button)
 })
 const hint=document.createElement('p')
 hint.textContent=tr('P2P positions may be delayed. Not for collision avoidance.','P2P-posisjoner kan være forsinket. Skal ikke brukes til å unngå kollisjon.')
 list.append(hint)
}
