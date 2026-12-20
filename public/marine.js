'use strict'
let electricPage=false,showChange=false
const overviewArc={mode:'angle',band:null}
const marine={single:false,arc:true,extra:true,sogGraph:true,fuelGraph:true,twoTanks:true,classic:false}
for(const k in marine)if(localStorage['marine.'+k]!=null)marine[k]=localStorage['marine.'+k]==='true'
function marineForm(){
 const labels=[tr('Single gauge','Én hovedklokke'),tr('Rudder / load arc','Bue for ror / belastning'),tr('Fuel average arc','Bue for snittforbruk'),tr('Speed graph','Fartsgraf'),tr('Fuel graph','Forbruksgraf'),tr('Two fuel tanks','To dieseltanker'),tr('Use server speed scale','Bruk serverens fartsskala')]
 $('marineSettings').innerHTML=Object.keys(marine).map((k,i)=>`<label><span>${labels[i]}</span><input type="checkbox" id="opt-${k}" ${marine[k]?'checked':''}></label>`).join('')
 const toggle=()=>{for(const k of ['extra','fuelGraph'])$('opt-'+k).disabled=$('opt-single').checked}
 $('opt-single').onchange=toggle
 toggle()
}
function saveMarine(){
 for(const k in marine)localStorage['marine.'+k]=marine[k]=$('opt-'+k).checked
}
function marineDemo(d){
 const speed=12.4,rate=d.currentLitresPerHour
 return {aftCabin:19.4,cockpit:23.2,cabin:21.1,refrigerator:4.2,coolBox:6.8,speed,rate,angle:12,load:47,soc:74.8,bb:.68,sb:.52,amps:14.2,alt:0,loads:6.4,start:12.68,voltage:13.62,
 fixedpower:186,mobilepower:95,fixedcurrent:13.65,mobilecurrent:6.98,fixedenergyToday:4536000,mobileenergyToday:2088000,
 t:3600,rows:Array.from({length:201},(_,i)=>{const k=Math.sin((i-200)/10);return [3000+i*3,speed+k,rate+2*k,(rate+2*k)/(speed+k)]}),
 sun:Array.from({length:181},(_,i)=>[i*20,186+10*Math.sin((i-180)/11),95+23*Math.sin((i-180)/8)])}
}
function historyLine(d,solar,col,color){
 const rows=solar?d.sun:d.rows,span=solar?3600:600
 const vals=rows.map(r=>r[col]).filter(Number.isFinite)
 if(!vals.length)return {svg:'',avg:null}
 const avg=vals.reduce((a,b)=>a+b,0)/vals.length
 const range=Math.max(.05,...vals.map(v=>Math.abs(v-avg)))
 let path='',last=null,point=''
 for(const row of rows){
   const v=row[col]
   if(!Number.isFinite(v)){last=null;continue}
   const x=82+136*(1+(row[0]-d.t)/span),y=177-13*(v-avg)/range
   path+=(last!=null&&row[0]-last<span/90?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)
   point=`<circle cx="${x}" cy="${y}" r="1.9" fill="${color}"/>`
   last=row[0]
 }
 return {avg,svg:`<path d="M82 177H218" stroke="var(--muted)" stroke-width=".65" stroke-dasharray="2 2"/><path d="${path}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round"/>${point}`}
}
function face(d,sog,value,max,unit,sub,graph){
const gold='var(--gold)',muted='var(--muted)',color=sog?'var(--blue)':gold
const pt=(a,r)=>[150+r*Math.sin(a*Math.PI/180),150-r*Math.cos(a*Math.PI/180)]
const curve=(a,b,c,w,r=130)=>b<=a?'':'<path d="M'+pt(a,r)+' A'+r+' '+r+' 0 '+ +(b-a>180)+' 1 '+pt(b,r)+'" stroke="'+c+'" stroke-width="'+w+'" fill="none" stroke-linecap="round"/>'
function line(a,r,s,c,w){let [x,y]=pt(a,r),[u,v]=pt(a,s);return '<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round"/>'}
const txt=(y,t,size,c='var(--ink)',x=150)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" font-size="'+size+'" font-weight="650" fill="'+c+'">'+t+'</text>'
let angle=-120+240*Math.min(1,(value??0)/max),svg=curve(-120,120,'var(--line)',9)+curve(-120,angle,color,9)
const steps=!sog?50:max===12?48:max*2
for(let j=0;j<=steps;j++){
 const a=-120+j*240/steps,n=max*j/steps,mark=sog&&n===5,major=!sog?j%10===0:max===12?mark||n%2===0:max===26?n%2===0:n%5===0||j===steps
 const [x,y]=pt(a,96)
 svg+=line(a,120,mark?105:major?109:116,mark?gold:major?'var(--ink)':muted,mark?3:major?2:1)
 if(major)svg+=txt(y+4,fmt(n,Number.isInteger(n)?0:1),mark?15:sog?11.5:14,mark?gold:'var(--ink)',x)
}
 const title=sog?'SOG':tr('FUEL','DIESEL'),digits=!sog&&distanceMode?2:1
 if(sog)svg+=line(-120+1200/max,137,143,gold,3)
 if(value!=null)svg+=line(angle,106,135,'var(--ink)',4)
 svg+=txt(graph?84:105,title,12,muted)+txt(graph?134:168,fmt(value,digits),graph?48:57)+txt(graph?153:197,unit,16,color)
 if(graph){
   const h=historyLine(d,false,sog?1:distanceMode?3:2,color)
   svg+=h.svg+txt(206,'Ø '+fmt(h.avg,digits)+' '+unit+' · 10 min',10,muted)
 }
 if(sub&&sog){
   const arc=dockArc(d,dockSelection(data.profile,prefs),overviewArc.mode,tr,fmt)
   svg+=arc.svg.replace('<svg ','<svg x="28" y="225" width="244" height="70" ')
 }else if(sub){
   const avg=data.live.display[distanceMode?'averageLitresPerNM':'averageLitresPerHour']
   svg+=txt(231,tr('TRIP AVG','TURSNITT'),10,muted)+txt(249,fmt(avg,digits)+' '+unit,13,gold)+curve(140,220,'var(--line)',6)
   if(avg!=null)svg+=curve(220-80*Math.min(1,avg/max),220,gold,6)
 }
 const single=sog&&marine.single
 if(single){
   for(const [x,a,b,n,limit,c,label,u] of [[15,-114,-61,d.rate,d.total,gold,tr('FUEL','DIESEL'),tr(' L/h',' L/t')],[285,61,114,d.soc,100,'var(--green)','SOC',' %']]){
     const len=(b-a)*Math.min(1,n/limit)
     svg+=curve(a,b,'var(--line)',9,155)+curve(x===15?a:b-len,x===15?a+len:b,c,9,155)+txt(237,label,10,muted,x)+txt(253,fmt(n,x===15?1:0)+u,12,c,x)
   }
 }
 return '<svg text-anchor="middle" viewBox="'+(single?'-22 4 344 ':'0 4 300 ')+(sub?284:single?258:237)+'">'+svg+'</svg>'
}
function marineGauges(r,unit){
 const t=data.telemetry
 $('panel').classList.toggle('one',marine.single)
 $('diesel').hidden=marine.single
 if(!t)return
 const total=Object.values(r.engines).reduce((s,m)=>s+(m.maxLPH||65),0)||65
 const d={...t,total,twin:Object.keys(r.engines).length===2}
 dockMode(overviewArc,d.speed)
 const max=d.speed>12?((prefs.hull||data.profile.hull)==='Planing'?35:26):12
 const custom=!rpmMode&&!marine.classic
 if(custom)$('motion').innerHTML=face(d,true,d.speed,max,'kn',marine.arc,marine.sogGraph)
 $('motion').classList.toggle('custom',custom)
 $('diesel').classList.add('custom')
 $('diesel').innerHTML=face(d,false,distanceMode?d.per:d.rate,distanceMode?Math.max(5,Math.ceil((d.per||0)/5)*5):total,unit,marine.extra,marine.fuelGraph)
 if(custom&&marine.arc){
   const arc=$('motion').querySelector('svg svg')
   arc.insertAdjacentHTML('afterbegin','<rect x="90" width="200" height="64" fill="transparent"/>')
   arc.style.pointerEvents='all'
   arc.onclick=e=>{e.stopPropagation();overviewArc.mode=overviewArc.mode==='angle'?'load':'angle';render()}
 }
}
function marineReadout(level,change){
 const el=$('readout').querySelector('.overview-soc')
 el.tabIndex=0
 el.setAttribute('role','button')
 el.querySelector('.soc-change')?.remove()
 function switchSoc(){
   el.firstElementChild.textContent=showChange?tr('SOC change','SOC på tur'):'SOC ⇄'
   el.querySelector('b').textContent=showChange?(change>0?'+':'')+fmt(change)+' pp':fmt(level,0)+' %'
 }
 switchSoc()
 el.onclick=()=>{showChange=!showChange;switchSoc()}
 el.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();el.click()}}
 for(const key of marine.twoTanks?['bb','sb']:['bb']){
   const n=data.telemetry?.[key]
   el.insertAdjacentHTML('beforebegin',`<div class="metric tank"><span>Diesel ${marine.twoTanks?key.toUpperCase():''}</span><progress max="1" value="${n??0}"></progress><b>${n==null?'—':fmt(100*n,0)+' %'}</b></div>`)
 }
}
function drawElectric(){
 const d=data?.telemetry
 const host=$('energy')
 if(!d){host.textContent=tr('Waiting for Signal K','Venter på Signal K');return}
 const gold='var(--gold)',blue='var(--blue)',muted='var(--muted)'
 const net=d.amps,tone=net==null?muted:net>=0?'var(--green)':gold
 const value=(x,u,p=1)=>Number.isFinite(x)?fmt(x,p)+' '+u:'—'
 const sum=(a,b)=>a==null||b==null?null:a+b
 const kwh=j=>value(j==null?null:j/3600000,'kWh',2)
 const fixed=d.fixedpower,mobile=d.mobilepower
 const netText=(net>0?'+':'')+value(net,'A')
 function wire(path,on,color){return `<path d="${path}" stroke="var(--line)" stroke-width="3" fill="none"/>`+(on?`<path class="pulse" d="${path}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="3 10"/>`:'')}
 function tile(x,y,label,val,c){return `<g transform="translate(${x} ${y})"><rect x="-53" width="106" height="48" rx="10" fill="var(--inner)" stroke="var(--line)"/><text y="17" fill="var(--muted)" font-size="11">${label}</text><text y="37" fill="${c}" font-size="16" font-weight="600">${val}</text></g>`}
 const drawing=`<svg viewBox="0 0 360 184" text-anchor="middle">
 ${wire('M58 50V56Q58 70 72 70H166Q180 70 180 84V90',d.alt>0,blue)}
 ${wire('M180 50V90',fixed>0,gold)}
 ${wire('M302 50V56Q302 70 288 70H194Q180 70 180 84V90',mobile,gold)}
 ${wire(net>=0?'M180 90H130Q103 90 103 116V134':'M103 134V116Q103 90 130 90H180',!!net,tone)}
 ${wire('M180 90H230Q257 90 257 116V134',d.loads>0,blue)}
 <circle cx="180" cy="90" r="5" fill="white"/>
 ${tile(58,2,tr('Alternator','Dynamo'),value(d.alt,'A'),d.alt?blue:muted)}
 ${tile(180,2,tr('Fixed solar','Fast solcelle'),value(fixed,'W',0),gold)}
 ${tile(302,2,tr('Mobile solar','Mobil solcelle'),value(mobile,'W',0),mobile?gold:muted)}
 ${tile(103,134,!net?tr('Bank','Bank'):net>0?tr('Charging','Lading'):tr('Discharging','Utlading'),netText,tone)}
 ${tile(257,134,tr('Loads','Forbruk'),value(d.loads,'A'),blue)}</svg>`
 const row=(label,text)=>`<div class="erow"><span>${label}</span><b>${text}</b></div>`
 const solar=(k,label,col)=>`<article><h3>☼ ${label}</h3><strong>${value(d[k+'power'],'W',0)}</strong>
 <svg viewBox="78 158 144 38">${historyLine(d,true,col,gold).svg}</svg>
 <small>${tr('Power · last hour','Effekt · siste time')}</small>
 ${row(tr('Charging','Ladestrøm'),value(d[k+'current'],'A'))}
 ${row(tr('Today','I dag'),kwh(d[k+'energyToday']))}</article>`
 const delta=data.live.display.socChangePercentagePoints
 host.innerHTML=`<article><h3>${tr('Energy flow','Energiflyt')}${demo?' · DEMO':''}</h3>${drawing}</article>
 <article><h3>${tr('House bank','Forbruksbank')}</h3><strong>${value(d.soc,'%',0)}</strong>
 <progress max="100" value="${d.soc??0}"></progress>
 ${row(tr('This trip','På turen'),(delta>0?'+':'')+value(delta,'pp'))}
 ${row(tr('Net current','Nettostrøm'),netText)}
 ${row(tr('House bank','Forbruksbank'),value(d.voltage,'V',2))}
 ${row(tr('Starter','Startbatteri'),value(d.start,'V',2))}</article>
 <article class="etotal">${row(tr('Solar','Solkraft'),value(sum(fixed,mobile),'W',0))}
 ${row(tr('Solar current','Solstrøm'),value(sum(d.fixedcurrent,d.mobilecurrent),'A'))}
 ${row(tr('Today','I dag'),kwh(sum(d.fixedenergyToday,d.mobileenergyToday)))}</article>
 ${solar('fixed',tr('Fixed solar','Fastmontert solcelle'),1)}
 ${solar('mobile',tr('Mobile solar','Mobil solcelle'),2)}`
}

function logHealth(p){
 const box=$('logHealth'),s=p?.sync,a=p?.activeProfile
 box.replaceChildren()
 function line(text,cls=''){
   const el=document.createElement('div')
   el.textContent=text
   el.className=cls
   box.append(el)
 }
 const ok=s?.state==='ok'
 line(ok?tr('Loggbok connected','Loggbok tilkoblet'):'Loggbok',ok?'connected':'')
 if(!p)return line(tr('No connection to Signal K','Ingen forbindelse til Signal K'))
 if(!s)return line(tr('Manual configuration','Manuelt oppsett'))
 if(!ok)line(sourceText({...p,boatModel:'',boatName:'',imported:true,sync:{...s,syncedAt:null}}),'attention')
 if(!a)line(tr('Using manual settings','Bruker manuelt oppsett'))
 const boat=a?p:s.proposal
 if(boat)line([boat.boatName,boat.boatModel].filter(Boolean).join(' · '))
 if(a?.mapping?.length){
   line(tr('Engine mapping confirmed','Motorkobling bekreftet'))
   a.mapping.forEach((m,i)=>line([i?p.secondEngineModel:p.engineModel,m.id+' → propulsion.'+m.path].filter(Boolean).join(' · ')))
 }
 if(s.proposal)for(const m of s.proposal.mapping)line(tr('Proposed','Foreslått')+' · '+m.id+' → propulsion.'+m.path)
 const profile=a||s
 if(profile.revision)line(tr('Profile revision ','Profilrevisjon ')+profile.revision)
 if(profile.syncedAt)line(tr('Last synced ','Sist synkronisert ')+stamp(profile.syncedAt))
 if(s.pending)line(tr('Change pending until trip ends','Endring venter til turen er ferdig')+(s.revision?' · '+s.revision:''),'attention')
}

function drawTemperatures(profile,d){
  const box=$('baltic')
  box.hidden=!/baltic/i.test(profile?.boatModel||'')
  if(box.hidden)return
  const zones=[
    ['aftCabin',tr('Aft cabin','Akterlugar')],['cockpit','Cockpit'],['cabin',tr('Cabin','Kabin')],
    ['refrigerator',tr('Fridge','Kjøleskap')],['coolBox',tr('Cool box','Kjøleboks')]
  ]
  box.innerHTML='<h3>'+tr('Live temperatures','Temperaturer nå')+(demo?' · DEMO':'')+'</h3><div class="zones">'+
    zones.map(([key,label])=>'<div><span>'+label+'</span><b>'+(Number.isFinite(d?.[key])?fmt(d[key])+' °C':'—')+'</b></div>').join('')+'</div>'
}

// Keep chart inspection, vertical scrolling, pinch zoom and modal forms independent.
function installNavigation(){
 const toolbar=$('toolbar'),handle=$('menuHandle')
 const pages=Array.from(toolbar.querySelectorAll('nav button'))
 const touch=matchMedia('(any-pointer: coarse)').matches
 let start=null,blockUntil=0
 function show(open){
   toolbar.hidden=!open
   handle.setAttribute('aria-expanded',String(open))
   handle.innerHTML='<svg width="28" height="10" viewBox="0 0 28 10" aria-hidden="true"><path d="'+(open?'M4 8L14 2L24 8':'M4 2L14 8L24 2')+'" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>'
 }
 show(localStorage.tcToolbar==null?!touch:localStorage.tcToolbar==='true')
 handle.onclick=()=>{show(toolbar.hidden);localStorage.tcToolbar=String(!toolbar.hidden)}
 for(const page of pages)page.addEventListener('click',()=>{
   if(touch&&localStorage.tcToolbar!=='true')show(false)
   window.scrollTo(0,0)
 })
 document.addEventListener('touchstart',e=>{
   start=null
   if(e.touches.length!==1||document.querySelector('dialog[open]')||e.target.closest('dialog,input,select,textarea,.trace,[contenteditable]'))return
   const p=e.touches[0]
   start={x:p.clientX,y:p.clientY,top:window.scrollY<=1,time:e.timeStamp}
 },{passive:true})
 document.addEventListener('touchmove',e=>{
   if(!start||e.touches.length!==1){start=null;return}
   const p=e.touches[0],dx=p.clientX-start.x,dy=p.clientY-start.y
   if(Math.max(Math.abs(dx),Math.abs(dy))<9)return
   if(Math.abs(dx)>1.6*Math.abs(dy)||start.top&&toolbar.hidden&&dy>1.6*Math.abs(dx)){
     if(e.cancelable)e.preventDefault()
   }else start=null
 },{passive:false})
 document.addEventListener('touchcancel',()=>{start=null})
 document.addEventListener('touchend',e=>{
   const s=start
   start=null
   if(!s||e.touches.length||e.timeStamp-s.time>1000)return
   const p=e.changedTouches[0],dx=p.clientX-s.x,dy=p.clientY-s.y
   if(s.top&&dy>50&&dy>1.6*Math.abs(dx))show(true)
   else if(Math.abs(dx)>55&&Math.abs(dx)>1.6*Math.abs(dy)){
     const current=pages.findIndex(b=>b.getAttribute('aria-pressed')==='true')
     if(current<0)return
     pages[(current+(dx<0?1:-1)+pages.length)%pages.length].click()
   }else return
   if(e.cancelable)e.preventDefault()
   blockUntil=performance.now()+350
 },{passive:false})
 document.addEventListener('click',e=>{
   if(e.isTrusted&&e.detail&&performance.now()<blockUntil){e.preventDefault();e.stopImmediatePropagation()}
 },true)
}
