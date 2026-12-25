'use strict'
let electricPage=false,showChange=false
const overviewArc={mode:'angle',band:null}
let mapDialSize=localStorage.tcMapDialSize||'normal'
let mapRpmMiddle=localStorage.tcMapMiddle==='rpm'
let density=localStorage.tcSoundings||'light'
function mapAllowed(){return marine.mapEnabled&&localStorage.tcMapNotice==='1'}
function mapNotice(start=false){
 const box=$('mapAbout')
 $('mapTitle').textContent=tr('Map · for orientation only','Kart · kun til orientering')
 $('mapTerms').innerHTML='<p><strong>'+tr('Not for navigation.','Ikke til navigasjon.')+'</strong> '+tr('Depths are chart data, not live readings. Coverage may be incomplete or outdated.','Dybdene er kartdata. De er ikke målinger fra ekkoloddet. Kartet kan være ufullstendig eller utdatert.')+'</p><p>'+
 tr('Map and Buddy map requests reveal the approximate area and server IP to Kartverket. Optional speed zones also contact Kystverket. Local files can reveal areas visited.','Kart og kartbakgrunn i Buddy deler omtrentlig område og serverens offentlige IP-adresse med Kartverket. Valgfrie fartsgrenser kontakter også Kystverket. Lokale filer kan vise hvilke områder du har besøkt.')+'</p><p>'+
 tr('Signal K stores up to 512 MiB, removing oldest files first. Refresh after 30 days when online. Speed zones expire after 24 hours.','Signal K lagrer inntil 512 MiB og fjerner de eldste filene først. Kart oppdateres etter 30 dager når området brukes med nett. Fartssoner utløper etter 24 timer.')+'</p><p>'+
 tr('Indicative speed zones for leisure boats under 24 m. Check signs and regulations. A dash means unknown, including unresolved coastal buffers.','Veiledende fartssoner for fritidsbåter under 24 m. Kontroller skilt og forskrifter. Strek betyr ukjent, også når avstandsregler er uavklart.')+'</p><p>'+
 tr('Amber means uncertain. Advance distances assume a straight course over ground for up to 500 m. The shore check in Arendal may miss small rocks.', 'Gult betyr usikker grense. Forvarsel viser omtrentlig avstand ved uendret kurs over grunn, inntil 500 m. Kystkontrollen i Arendal kan overse små skjær.')+'</p><p>'+
 '<a href="https://data.norge.no/nb/data-services/df6a0e9b-6363-39cd-a86a-81f574267c9f/sjokart-dybdedata-wfs">© Kartverket · Sjøkart – Dybdedata WFS</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · '+tr('clipped, projected and styled','beskåret, projisert og fargelagt')+'</p><p>'+
 '<a href="https://www.kartverket.no/en/api-and-data/terms-of-use">© Kartverket · Topografisk norgeskart WMS</a> · <a href="https://ws.geonorge.no/stedsnavn/v1/">SSR</a> · '+tr('N50 and hillshade, recoloured. Land is optional and uses the same local cache.','N50 og fjellskygge med tilpassede farger. Land er valgfritt og bruker samme lokale lager.')+'</p><p>'+
 '<a href="https://kartkatalog.geonorge.no/metadata/c228a752-f1ca-4ab3-8cae-867a4a5cb434">© Kystverket · For fritidsfartøy – alle fartsgrenser på sjøen</a> · <a href="https://data.norge.no/nlod/no/2.0">NLOD</a> · '+tr('speed zones filtered by date and location','fartssoner filtrert etter dato og posisjon')+'</p>'
 $('mapCancel').hidden=!start
 $('mapCancel').textContent=tr('Cancel','Avbryt')
 $('mapAccept').textContent=start?tr('Enable map','Aktiver kart'):tr('Close','Lukk')
 box.returnValue=''
 box.onclose=()=>{
   if(!start)return
   if(box.returnValue==='ok')localStorage.tcMapNotice='1'
   else{marine.mapEnabled=false;localStorage['marine.mapEnabled']='false'}
   render()
 }
 box.showModal()
}
const marine={topo:false,mapTrail:false,mapAIS:false,mapP2P:false,mapVector:false,mapEnabled:false,limits:false,autoRpm:true,single:false,arc:true,extra:true,sogGraph:true,fuelGraph:true,twoTanks:true,classic:false,autoSplit:true}
const splitView=matchMedia('(max-width: 560px)')
let screenPreset=localStorage.tcPreset||'auto'
const centerWidths={'60':'60 %','70':'70 %','75':'75 %','85':'85 %','100':'100 %'}
function applyPreset(){
 const width=Number(localStorage.tcCenterWidth)
 document.documentElement.style.setProperty('--center-width',((width in centerWidths?width:100)*.95/2.95)+'%')
 document.documentElement.dataset.preset=screenPreset
}
applyPreset()
const singleGauge=()=>marine.single||(marine.autoSplit&&splitView.matches)
splitView.onchange=()=>render()
for(const k in marine)if(localStorage['marine.'+k]!=null)marine[k]=localStorage['marine.'+k]==='true'
const slots={left:'fuel',right:'soc',bottom:marine.arc?'auto':'off',diesel:marine.extra?'average':'off'}
for(const k in slots)slots[k]=localStorage['slot.'+k]||slots[k]
function fuelCount(){
 return data?.profile?.fuel?.count||(marine.twoTanks?2:1)
}
function marineForm(){
 const layoutField=$('layout').parentElement
 const boatFields=$('boatFields')
 const driveField=$('dockDrive').parentElement

 const fuel=data?.profile?.fuel
 const two=fuelCount()===2
 const field=(id,title,items,value)=>`<label><span>${title}</span><select id="opt-${id}">${Object.entries(items).map(([k,v])=>`<option value="${k}" ${k===value?'selected':''}>${v}</option>`).join('')}</select></label>`
 const check=(id,title)=>`<label><span>${title}</span><input type="checkbox" id="opt-${id}" ${marine[id]?'checked':''}></label>`
 const choices={fuel:tr('Fuel flow','Diesel L/t'),soc:'SOC',load:tr('Load','Belastning'),rpm:'RPM',speed:'SOG',bb:two?'Diesel BB':'Diesel',...(two?{sb:'Diesel SB'}:{})}
 const off={off:tr('Off','Av')}
 const select=(k,title,items)=>field(k,title,items,!two&&slots[k]==='sb'?'bb':slots[k])
 const presets={auto:tr('Automatic','Automatisk'),tablet:tr('Full tablet','Helt nettbrett'),split:tr('Split tablet','Delt nettbrett'),phone:tr('Phone','Mobil')}
 const modes={auto:tr('Adaptive','Tilpass automatisk'),one:tr('One','Én'),two:tr('Two','To')}
 $('marineSettings').innerHTML='<details open><summary>'+tr('This screen','Denne skjermen')+'</summary>'+
 field('preset',tr('Display profile','Skjermprofil'),presets,screenPreset)+
 '<div id="dialPreview"></div><details><summary>'+tr('Customize overview','Tilpass oversikt')+'</summary>'+
 field('screen',tr('Gauge count','Antall klokker'),modes,marine.single?'one':marine.autoSplit?'auto':'two')+
 field('centerWidth',tr('Centre width · two gauges','Midtfelt · to klokker'),centerWidths,localStorage.tcCenterWidth||'100')+
 '<div id="layoutSlot"></div></details></details><details><summary>'+tr('Instruments','Instrumenter')+'</summary><div id="driveSlot"></div>'+
 '<details><summary>'+tr('Gauge fields','Instrumentfelt')+'</summary>'+
 select('bottom',tr('Lower arc','Nedre bue'),{auto:tr('Auto · rudder / load','Auto · ror / belastning'),angle:tr('Rudder / IPS','Ror / IPS'),...choices,...off})+
 select('left',tr('Left · single gauge','Venstre · én klokke'),choices)+select('right',tr('Right · single gauge','Høyre · én klokke'),choices)+
 select('diesel',tr('Fuel arc','Dieselbue'),{average:tr('Trip average','Tursnitt'),...choices,...off})+'</details>'+
 '<details><summary>'+tr('Graphs and scales','Grafer og skalaer')+'</summary>'+
 check('sogGraph',tr('Speed / RPM graph','Farts- / RPM-graf'))+check('fuelGraph',tr('Fuel graph','Forbruksgraf'))+
 check('autoRpm',tr('Automatic RPM scale','Automatisk RPM-skala'))+
 check('classic',tr('Use server speed scale','Følg Signal K for fartsskala'))+'<p id="scalePreview"></p></details></details>'+
 '<details><summary>'+tr('Map and traffic','Kart og trafikk')+'</summary>'+
 check('mapEnabled',tr('Map tab and Buddy map on this device','Kart-fane og kartbakgrunn i Buddy på denne enheten'))+
 '<p>'+tr('Downloads areas near your GPS position to Signal K while the map is open. Up to 512 MiB.','Laster ned områder rundt GPS-posisjonen til Signal K mens kartet er åpent. Inntil 512 MiB.')+'</p>'+
 check('topo',tr('Land · download and cache topographic layers','Land · last ned og lagre topografiske kartlag'))+
 field('mapDialSize',tr('Gauge size','Klokkestørrelse'),{small:tr('Small','Liten'),normal:'Normal',large:tr('Large','Stor'),max:tr('Maximum','Maksimal')},mapDialSize)+
 field('density',tr('Depth labels','Dybdetall'),{off:tr('Off','Av'),light:tr('Sparse','Få'),normal:tr('Normal','Normal'),dense:tr('Dense','Mange')},density)+
 check('mapAIS',tr('AIS vessels','AIS-båter'))+check('mapP2P',tr('P2P vessels','P2P-båter'))+
 check('mapTrail',tr('Show current trip track','Vis slepespor for gjeldende tur'))+
 '<p>'+tr('GPS points are stored on Signal K until the trip ends, even when hidden.','GPS-punkter lagres på Signal K til turen avsluttes, også når sporet er skjult.')+'</p>'+
 check('mapVector',tr('10 min vector · constant COG and speed','10 min vektor · uendret kurs og fart over grunn'))+
 check('limits',tr('Indicative speed limits · experimental','Veiledende fartsgrenser · eksperimentelt'))+
 '<button id="mapPolicy" type="button">'+tr('Sources and privacy','Kilder og personvern')+'</button></details>'+
 '<details><summary>'+tr('Boat and sensors','Båt og sensorer')+'</summary><p id="sensorSource"></p>'+
 '<p>'+tr('Set sensor paths and trip detection in Signal K. Edit linked profiles in Loggbok.','Angi sensorstier og turdeteksjon i Signal K. Rediger tilknyttet båtprofil i Loggbok.')+'</p>'+
 (fuel?.count?'<p>'+tr('Diesel tanks','Dieseltanker')+' · '+fuel.count+' · '+(fuel.source==='Loggbok'?'Loggbok':'Signal K')+'</p>':
 field('tankCount',tr('Diesel tanks','Antall dieseltanker'),{'1':'1','2':'2'},String(fuelCount())))+
 '<p>'+tr('Set names, capacities and level paths in Signal K → Trip Computer → Fuel.','Angi navn, kapasitet og nivåstier i Signal K → Trip Computer → Fuel.')+'</p><div id="boatSlot"></div></details>'
 $('boatSlot').append(boatFields)
 $('layoutSlot').append(layoutField)
 $('driveSlot').append(driveField)
 const profile=data?.profile||{}
 $('sensorSource').textContent=[profile.imported?'Loggbok':tr('Manual','Manuelt'),profile.boatName,
   tr('Engines','Motorer')+' '+(profile.engineCount||Object.keys(data?.live?.engines||{}).length),tr('Tanks','Tanker')+' '+fuelCount()].filter(Boolean).join(' · ')
 const preview=()=>{
   const single=$('opt-screen').value==='one'||($('opt-screen').value==='auto'&&splitView.matches)
   for(const id of ['left','right'])$('opt-'+id).parentElement.hidden=!single
   for(const id of ['centerWidth','diesel','fuelGraph'])$('opt-'+id).parentElement.hidden=single
   const icon='<i></i>'
   $('dialPreview').innerHTML=single?icon+'<span>'+tr('One gauge','Én klokke')+'</span>':icon+'<span>'+tr('Trip','Tur')+' · '+$('opt-centerWidth').value+' %</span>'+icon
   const server=$('opt-classic').checked
   const speed=data?.telemetry?.speed
   const high=highSpeedLimit()
   let max=server?speedScale(profile,speed,true)[0]:(speed>12||(!marine.classic&&highScale&&(speed==null||speed>10.5))?high:12)
   if(server&&profile.scale==='Dynamic')while(max>0&&speed>max)max*=2
   const limits=server?(profile.scale==='Automatic'?profile.lowKnots+' / '+profile.gaugeKnots+' kn':''):'12 / '+high+' kn'
   $('scalePreview').textContent=tr('Overview and map','Oversikt og kart')+' · '+(server?'Signal K':'Trip Computer')+' '+limits+
     (max?tr(' · Preview 0–',' · Forhåndsvisning 0–')+max+' kn':'')+
     tr('. Orange 5 kn is a fixed reference.','. Oransje 5 kn er en fast referanse.')
 }
 for(const id of ['screen','centerWidth','classic'])$('opt-'+id).onchange=preview
 preview()
 $('mapPolicy').onclick=()=>mapNotice()
 const updateMapFields=()=>{
   for(const id of ['opt-topo','opt-density','opt-mapTrail','opt-mapAIS','opt-mapP2P','opt-mapVector','opt-limits','opt-mapDialSize'])$(id).disabled=!$('opt-mapEnabled').checked
 }
 $('opt-mapEnabled').onchange=updateMapFields
 updateMapFields()
 $('opt-preset').onchange=()=>{
   const preset=$('opt-preset').value
   $('opt-screen').value=({auto:'auto',tablet:'two',split:'one',phone:'one'})[preset]
   $('layout').value=({auto:'auto',tablet:'full',split:'focus',phone:'focus'})[preset]
   preview()
 }

}
function saveMarine(){
 mapDialSize=localStorage.tcMapDialSize=$('opt-mapDialSize').value
 density=localStorage.tcSoundings=$('opt-density').value
 screenPreset=$('opt-preset').value
 localStorage.tcCenterWidth=$('opt-centerWidth').value
 localStorage.tcPreset=screenPreset
 applyPreset()
 if($('opt-tankCount'))marine.twoTanks=$('opt-tankCount').value==='2'
 for(const k in slots)localStorage['slot.'+k]=slots[k]=(!marine.twoTanks&&!data?.profile?.fuel?.count&&$('opt-'+k).value==='sb')?'bb':$('opt-'+k).value
 marine.single=$('opt-screen').value==='one'
 marine.autoSplit=$('opt-screen').value==='auto'
 marine.arc=slots.bottom!=='off'
 marine.extra=slots.diesel!=='off'
 for(const k in marine){
   if($('opt-'+k))marine[k]=$('opt-'+k).checked
   localStorage['marine.'+k]=marine[k]
 }
 if(!marine.mapEnabled)localStorage.removeItem('tcMapNotice')
 overviewArc.band=null
}
function metricSlot(d,key){
 if(key==='sb'&&fuelCount()===1)key='bb'
 const revs=d.motors.map(m=>m.value)
 const rpm=revs.length&&revs.every(Number.isFinite)?revs.reduce((a,b)=>a+b,0)/revs.length:null
 const percent=v=>v==null?null:v*100
 const options={
   rpm:[rpm,d.rpmMax,'var(--violet)',d.twin?'Ø RPM':'RPM','',0],
   speed:[d.speed,d.speedMax,'var(--blue)','SOG',' kn',1],
   fuel:[d.rate,d.total,'var(--gold)',tr('FUEL','DIESEL'),tr(' L/h',' L/t'),1],
   soc:[d.soc,100,'var(--green)','SOC',' %',0],
   load:[d.load,100,'var(--blue)',d.twin?'Ø LOAD':'LOAD',' %',0],
   bb:[percent(d.bb),100,'var(--gold)',fuelCount()===1?'Diesel':'BB',' %',0],
   sb:[percent(d.sb),100,'var(--gold)','SB',' %',0]
 }
 return options[key]||options.load
}
function marineDemo(d){
 const speed=12.4,rate=d.currentLitresPerHour
 return {aftCabin:19.4,cockpit:23.2,cabin:21.1,refrigerator:4.2,coolBox:6.8,speed,rate,angle:12,load:47,soc:74.8,bb:.68,sb:.52,amps:32.2,victron:true,chargerStage:'Bulk',chargerCurrent:18,chargerVoltage:13.74,
 shorePower:328,shoreVoltage:230,shoreCurrent:1.5,solarSources:['fixed','mobile'],
 powerSources:['chargerCurrent','chargerVoltage','chargerStage','shorePower','shoreVoltage','shoreCurrent'],
 packs:[{number:1,soc:75.2},{number:2,soc:74.6},{number:3,soc:73.8}],alt:0,loads:6.4,start:12.68,voltage:13.62,
 fixedpower:186,mobilepower:95,fixedcurrent:13.65,mobilecurrent:6.98,fixedenergyToday:4536000,mobileenergyToday:2088000,
 t:3600,rows:Array.from({length:201},(_,i)=>{const k=Math.sin((i-200)/10);return [3000+i*3,speed+k,rate+2*k,(rate+2*k)/(speed+k),2000+150*k,2020+125*k]}),
 sun:Array.from({length:181},(_,i)=>{
   const t=i-180,clouds=1-.45*Math.exp(-(((t+60)/9)**2))-.25*Math.exp(-(((t+126)/19)**2))
   return [i*20,(186+t*.28+5*Math.sin(t/6)+2*Math.sin(t*3))*clouds,(95+t*.2+6*Math.sin(t/9)+3*Math.sin(t*.93))*clouds]
 })}
}
function historyLine(d,solar,col,color){
 const rows=solar?d.sun:d.rows
 const seconds=solar?3600:Math.max(0,Math.min(600,d.t-(rows[0]?.[0]??d.t)))
 const period=seconds<60?fmt(seconds,0)+' s':fmt(seconds/60,seconds<597?1:0)+' min'
 const span=Math.max(3,seconds)
 const width=solar?136:120
 const vals=rows.map(r=>r[col]).filter(Number.isFinite)
 if(!vals.length)return {svg:'',avg:null,period}
 const avg=vals.reduce((a,b)=>a+b,0)/vals.length
 const twin=col>=4&&d.twin
 const all=twin?rows.flatMap(r=>r.slice(4,6)).filter(Number.isFinite):vals
 const center=twin?(Math.min(...all)+Math.max(...all))/2:avg
 const range=Math.max(.05,...all.map(v=>Math.abs(v-center)))
 const yFor=v=>177-12*(v-center)/range
 let path='',last=null,point=''
 for(const row of rows){
   const v=row[col]
   if(!Number.isFinite(v)){last=null;continue}
   const x=150+width*(.5+(row[0]-d.t)/span),y=yFor(v)
   path+=(last!=null&&row[0]-last<=(solar?40:6)?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)
   point=`<circle cx="${x}" cy="${y}" r="1.9" fill="${color}"/>`
   last=row[0]
 }
 return {avg,period,svg:`<path d="M${150-width/2} ${yFor(avg)}h${width}" stroke="var(--muted)" stroke-width=".65" stroke-dasharray="2 2"/><path d="${path}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round"/>${point}`}
}
function face(d,sog,value,max,unit,sub,graph,mapInstrument){
 const rpmMode=unit==='RPM'
const gold='var(--gold)',muted='var(--muted)',color=sog?(rpmMode?'var(--violet)':'var(--blue)'):gold
const pt=(a,r)=>[150+r*Math.sin(a*Math.PI/180),150-r*Math.cos(a*Math.PI/180)]
const curve=(a,b,c,w,r=130)=>b<=a?'':'<path d="M'+pt(a,r)+' A'+r+' '+r+' 0 '+ +(b-a>180)+' 1 '+pt(b,r)+'" stroke="'+c+'" stroke-width="'+w+'" fill="none" stroke-linecap="round"/>'
function line(a,r,s,c,w){let [x,y]=pt(a,r),[u,v]=pt(a,s);return '<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round"/>'}
const txt=(y,t,size,c='var(--ink)',x=150)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" font-size="'+size+'" font-weight="650" fill="'+c+'">'+t+'</text>'
 const rpm=sog&&rpmMode,speed=sog&&!rpm
 const pair=rpm&&d.motors.length===2
 const digits=rpm?0:!sog&&distanceMode?2:1
 const title=rpm?tr('REVS','TURTALL'):sog?'SOG':tr('FUEL','DIESEL')
 const angle=v=>-120+240*Math.max(0,Math.min(1,(v??0)/max))
 let svg=''
 const tracks=pair?d.motors:[{value,color}]
 tracks.forEach((m,i)=>{
   const r=pair?135-10*i:130,w=pair?7:9
   svg+=curve(-120,120,'var(--line)',w,r)+'<g class="scaleFill">'+curve(-120,angle(m.value),m.value>max?'var(--red)':m.color,w,r)+'</g>'
 })
 svg+='<g class="scaleTicks">'
 const interval=max<=12?2:max<=20?3:max<=30?4:max<=50?5:Math.ceil(max/80)*10
 const zoomed=rpm&&max<d.rpmMax
 const labels=speed?[0]:Array.from({length:rpm?5:6},(_,i)=>max*i/(rpm?4:5))
 if(zoomed&&d.baltic){
   labels.splice(0,labels.length,0,250,500,750,1000,1250,1500,max)
 }else if(rpm&&max>2000){
   labels.length=0
   const step=max<=4500?500:Math.ceil(max/4000)*500
   for(let n=0;n<=max-step*.75;n+=step)labels.push(n)
   labels.push(max)
 }
 if(speed){
   const gap=max/13
   for(let n=max===26?2:interval;n<max-gap*.75;n+=max===26?2:interval)
     if(max<5||Math.abs(n-5)>=gap)labels.push(n)
   if(max>=5){
     if(max>65)labels.shift()
     labels.push(5)
   }
   if(max<5||max-5>=gap)labels.push(max)
   labels.sort((a,b)=>a-b)
 }
 const steps=rpm?Math.ceil(max/100):speed&&max<=35&&Number.isInteger(max)?max*(max<=12?4:2):50
 for(let j=0;j<=steps;j++){
   const n=max*j/steps
   if(!labels.some(v=>Math.abs(v-n)<(rpm?0.01:max/100)))svg+=line(angle(n),119,115,muted,1)
 }
 for(const n of labels){
   const mark=speed&&n===5,a=angle(n),[x,y]=pt(a,rpm?91:96)
   svg+=line(a,119,mark?104:109,mark?gold:'var(--ink)',mark?3:2)
   const continuation=zoomed&&n===max
   const tick=fmt(n,Number.isInteger(n)?0:1)+(continuation?'+':'')
   svg+=txt(y+4,tick,mark?15:rpm?10.5:12,continuation?color:mark?gold:'var(--ink)',x)
   if(mark)svg+=line(a,138,143,gold,3)
 }
 if(rpm&&d.baltic&&max>=1600){
   const label=tr('Economical cruising · 1600 RPM','Økonomisk marsjfart · 1600 RPM')
   svg+='<g aria-label="'+label+'"><title>'+label+'</title>'+line(angle(1600),139,145,'var(--sea,#3398ef)',3)+'</g>'
 }
 svg+='</g>'
 if(!pair&&Number.isFinite(value))svg+='<g class="scaleNeedle">'+line(angle(value),106,135,'var(--ink)',4)+'</g>'
 const showBuddy=!sog&&!mapInstrument&&buddyDial
 if(showBuddy)svg+=miniBuddy()
 else if(pair){
   svg+=txt(graph?82:98,'RPM',12,muted)
   d.motors.forEach((m,i)=>{
     const y=(graph?114:143)+i*(graph?32:40)
     svg+=txt(y,m.label,13,m.color,107)+txt(y,fmt(m.value,0),27,'var(--ink)',165)
   })
 }else{
   svg+=txt(graph?83:103,title,12,muted)+txt(graph?131:164,fmt(value,digits),rpm?(graph?38:45):(graph?45:54))+txt(graph?152:194,unit,15,color)
 }
 if(graph&&!showBuddy){
   const h=historyLine(d,false,rpm?4:sog?1:distanceMode?3:2,tracks[0].color)
   let label=fmt(h.avg,digits)+' '+unit
   svg+=h.svg
   if(pair){
     const second=historyLine(d,false,5,tracks[1].color)
     svg+=second.svg
     label=fmt(h.avg,0)+' / '+fmt(second.avg,0)
   }
   svg+=txt(206,'Ø '+label+' · '+h.period,10,muted)
 }
 const speedSlot=slots.bottom==='auto'?overviewArc.mode:slots.bottom
 const slot=mapInstrument==='rpm'?(speedSlot==='load'?'angle':'load'):sog?slots.bottom:slots.diesel
 if(mapInstrument==='fuel'){
   const twin=fuelCount()===2
   const levels=twin?[d.bb,d.sb]:[d.bb]
   levels.forEach((level,i)=>{
     const valid=Number.isFinite(level)&&level>=0&&level<=1
     const tint=!valid?muted:level<.15?'var(--red)':gold
     const text=valid?fmt(level*100,0)+'%':'—'
     // Mirrored fills from the centre seam, port on the left.
     const start=twin?(i?138:184):138,end=twin?(i?176:222):222
     const span=valid?(end-start)*level:0
     const x=twin?(i?190:110):150
     const label=twin?(i?tr('STBD','SB'):tr('PORT','BB')):'TANK'
     svg+=txt(228,label,12,muted,x)+txt(248,text,19,tint,x)
     svg+=curve(start,end,'var(--line)',8)
     if(span)svg+=twin&&i?curve(end-span,end,tint,8):curve(start,start+span,tint,8)
   })
 }else if(sub&&!['auto','angle','average'].includes(slot)){
   const [n,limit,c,label,u,precision]=metricSlot(d,slot)
   svg+=txt(232,label,10,muted)+txt(252,(slot==='load'&&d.loadEstimated&&n!=null?'≈ ':'')+fmt(n,precision)+u,15,c)+curve(140,220,'var(--line)',6)
   if(n!=null)svg+=curve(220-80*Math.min(1,n/limit),220,c,6)
 }else if(sub&&sog){
   const arc=dockArc(d,dockSelection(data.profile,prefs),slot==='angle'?'angle':overviewArc.mode,tr,fmt)
   svg+=arc.svg.replace('<svg ','<svg x="28" y="225" width="244" height="70" ')
 }else if(sub){
   const avg=data.live.display[distanceMode?'averageLitresPerNM':'averageLitresPerHour']
   svg+=txt(231,tr('TRIP AVG','TURSNITT'),10,muted)+txt(249,fmt(avg,digits)+' '+unit,13,gold)+curve(140,220,'var(--line)',6)
   if(avg!=null)svg+=curve(220-80*Math.min(1,avg/max),220,gold,6)
 }
 const single=!mapInstrument&&sog&&singleGauge()
 if(single){
   for(const [x,a,b,key] of [[15,-114,-61,slots.left],[285,61,114,slots.right]]){
     const [n,limit,c,label,u,precision]=metricSlot(d,key)
     const len=(b-a)*Math.max(0,Math.min(1,(n??0)/limit))
     svg+=curve(a,b,'var(--line)',9,155)+curve(x===15?a:b-len,x===15?a+len:b,c,9,155)+txt(237,label,10,muted,x)+txt(253,(key==='load'&&d.loadEstimated&&n!=null?'≈ ':'')+fmt(n,precision)+u,12,c,x)
   }
 }
 return '<svg text-anchor="middle" viewBox="'+(single?'-22 4 344 ':'0 4 300 ')+(sub?284:single?258:237)+'">'+svg+'</svg>'
}
let fullRpmScale=false
function rpmScale(motors,limit,low=2000){
 if(!marine.autoRpm||limit<=low){
   fullRpmScale=false
   return limit
 }
 const readings=motors.map(m=>m.value).filter(Number.isFinite)
 if(readings.length){
   const peak=Math.max(...readings)
   // Small deadband keeps the scale stable when the engine hovers around the threshold.
   if(peak>low)fullRpmScale=true
   else if(peak<low-50)fullRpmScale=false
 }
 return fullRpmScale?limit:low
}
let previousScale
function easeScale(node,max,values){
 const previous=previousScale
 previousScale={max,rpmMode}
 if(!previous||previous.rpmMode!==rpmMode||previous.max===max||!node.animate||
    matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const timing={duration:340,easing:'cubic-bezier(.22,.65,.28,1)'}
 node.querySelector('.scaleTicks').animate([{opacity:.28},{opacity:1}],timing)
 values.forEach((value,i)=>{
   if(!Number.isFinite(value)||value<=0)return
   const before=Math.min(1,value/previous.max),after=Math.min(1,value/max)
   const needle=node.querySelector('.scaleNeedle')
   if(needle){
     needle.style.transformOrigin='150px 150px'
     needle.animate([{transform:'rotate('+240*(before-after)+'deg)'},{transform:'rotate(0deg)'}],timing)
   }
   const path=node.querySelectorAll('.scaleFill')[i]?.firstElementChild
   if(!path)return
   const radius=values.length===1?130:135-10*i
   const length=radius*4*Math.PI/3
   const finalPath=path.getAttribute('d')
   const startX=150-radius*Math.sin(2*Math.PI/3)
   path.setAttribute('d','M'+startX+' '+(150+radius/2)+' A'+radius+' '+radius+' 0 1 1 '+(300-startX)+' '+(150+radius/2))
   const animation=path.animate([before,after].map(f=>({strokeDasharray:(length*f)+'px '+length+'px'})),timing)
   animation.onfinish=()=>path.setAttribute('d',finalPath)
 })
}
function highSpeedLimit(){return (prefs.hull||data?.profile?.hull)==='Planing'?35:26}
function marineGauges(r,unit,cockpit=false){
 const t=data.telemetry||{rows:[],speed:r.display.currentSpeedKnots,rate:r.display.currentLitresPerHour,per:r.display.currentLitresPerNM,soc:r.details?.currentSoc}
 const single=singleGauge()
 if(!cockpit){
   $('panel').classList.toggle('one',single)
   $('diesel').hidden=single
 }
 const entries=Object.entries(r.engines)
 const total=entries.reduce((s,[,m])=>s+(m.maxLPH||65),0)||65
 const motors=entries.map(([id,m],i)=>{
   const port=id==='port'||(id!=='starboard'&&!i)
   return {value:m.display.currentRPM,label:id==='port'?tr('P','BB'):id==='starboard'?tr('S','SB'):String(i+1),color:port?'var(--red)':'var(--green)'}
 })
 const d={...t,total,motors,twin:motors.length===2}
 dockMode(overviewArc,d.speed)
 let max=12
 if(marine.classic){
   const [limit,fixed]=speedScale(data.profile,d.speed,false)
   max=limit||max
   if(!fixed)while(d.speed>max)max*=2
 }
 else [max]=speedScale({scale:'Automatic',lowKnots:12,gaugeKnots:highSpeedLimit(),hysteresis:1.5},d.speed,false)
 d.speedMax=max
 d.rpmMax=Math.max(1,...entries.map(([,m])=>m.maxRPM||3800))
 const profile=data.profile||{}
 d.baltic=/\bbaltic\b/i.test(profile.boatModel||'')||/^fomle$/i.test(profile.boatName||'')
 const rpmLimit=rpmScale(motors,d.rpmMax,d.baltic?1800:2000)
 if(cockpit){
   const fuelMax=distanceMode?Math.max(5,Math.ceil((d.per||0)/5)*5):total
   if(splitView.matches)return {speed:face(d,true,d.speed,max,'kn',marine.arc,false,'speed'),rpm:'',fuel:''}
   return {
     rpm:face(d,true,motors[0]?.value,rpmLimit,'RPM',marine.arc,marine.sogGraph,'rpm'),
     speed:face(d,true,d.speed,max,'kn',marine.arc,marine.sogGraph,'speed'),
     fuel:face(d,false,distanceMode?d.per:d.rate,fuelMax,unit,true,marine.fuelGraph,'fuel')
   }
 }
 if(rpmMode)max=rpmLimit
 const motion=$('motion'),diesel=$('diesel')
 motion.classList.add('custom')
 diesel.classList.add('custom')
 motion.title=tr('Switch to ','Bytt til ')+(rpmMode?'SOG':'RPM')
 diesel.title=distanceMode&&(demo||data?.radar?.boats?.length)?'Buddy Radar':buddyDial?tr('L/h','L/t'):tr('Switch to ','Bytt til ')+(distanceMode?tr('L/h','L/t'):'L/nm')
 motion.innerHTML=face(d,true,rpmMode?motors[0]?.value:d.speed,max,rpmMode?'RPM':'kn',marine.arc,marine.sogGraph)
 easeScale(motion,max,rpmMode?motors.map(m=>m.value):[d.speed])
 if(!single)diesel.innerHTML=face(d,false,distanceMode?d.per:d.rate,distanceMode?Math.max(5,Math.ceil((d.per||0)/5)*5):total,unit,marine.extra,marine.fuelGraph)
 if(marine.arc&&slots.bottom==='auto'){
   const arc=$('motion').querySelector('svg svg')
   arc.insertAdjacentHTML('afterbegin','<rect x="90" width="200" height="64" fill="transparent"/>')
   arc.style.pointerEvents='all'
   arc.onclick=e=>{e.stopPropagation();overviewArc.mode=overviewArc.mode==='angle'?'load':'angle';render()}
 }
}
function marineReadout(level,change,start,latest){
 const el=$('readout').querySelector('.overview-soc')
 el.tabIndex=0
 el.setAttribute('role','button')
 el.querySelector('.soc-change')?.remove()
 function switchSoc(){
   el.firstElementChild.textContent=showChange?tr('SOC · Trip','SOC · Tur'):'SOC ⇄'
   const hasChange=showChange&&[change,start,latest].every(Number.isFinite)
   const base=el.querySelector('.soc-base'), delta=el.querySelector('.soc-delta')
   const clamp=v=>Math.max(0,Math.min(100,v))
   base.style.width=(hasChange?clamp(Math.min(start,latest)):clamp(level??0))+'%'
   delta.hidden=!hasChange||change===0
   delta.style.width=(hasChange?Math.abs(clamp(latest)-clamp(start)):0)+'%'
   delta.classList.toggle('loss',change<0)
   el.setAttribute('aria-label',hasChange?
     tr('Battery','Batteri')+' '+fmt(start,1)+' % → '+fmt(latest,1)+' %, '+(change>0?'+':'')+fmt(change)+' pp':
     tr('Battery SOC','Batterinivå')+' '+fmt(level,0)+' %')
   const reading=el.querySelector('b')
   const unit=document.createElement('small')
   unit.textContent=showChange?' pp':' %'
   reading.textContent=showChange?(hasChange?(change>0?'+':'')+fmt(change):'—'):fmt(level,0)
   reading.append(unit)
   el.classList.toggle('soc-gain',hasChange&&change>0)
   el.classList.toggle('soc-loss',hasChange&&change<0)
 }
 switchSoc()
 el.onclick=()=>{showChange=!showChange;switchSoc()}
 el.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();el.click()}}
 const count=fuelCount()
 $('panel').classList.toggle('one-tank',count===1)
 for(let i=0;i<count;i++){
   const n=data.telemetry?.[i?'sb':'bb']
   const tank=data.profile?.fuel?.tanks[i]
   const row=document.createElement('div')
   row.className='metric tank'
   const title=document.createElement('span'),bar=document.createElement('progress'),value=document.createElement('b')
   title.textContent=tank?.name||(count===1?'Diesel':i?'Diesel SB':'Diesel BB')
   title.title=title.textContent
   bar.max=1
   bar.value=n??0
   bar.setAttribute('aria-label',title.textContent)
   value.textContent=n==null?'—':fmt(100*n,0)+' %'
   if(n!=null&&tank?.capacityLitres){
     const litres=document.createElement('small')
     litres.textContent=' · '+fmt(n*tank.capacityLitres,0)+' L'
     value.append(litres)
   }
   row.append(title,bar,value)
   el.before(row)
 }
}
function drawElectric(){
 const d=data?.telemetry
 const host=$('energy')
 if(!d){host.textContent=tr('Waiting for Signal K','Venter på Signal K');return}
 const value=(x,u,p=1)=>Number.isFinite(x)?fmt(x,p)+' '+u:'—'
 const signed=(v,u)=>(v>0?'+':'')+value(v,u)
 const missing=tr('No data','Mangler data')
 const row=(label,text)=>`<div class="erow"><span>${label}</span><b>${text}</b></div>`
 const meter=(v,color)=>`<div class="energyMeter" style="--charge:${color}"><i style="width:${Number.isFinite(v)?Math.min(100,Math.max(0,v)):0}%"></i></div>`
 const net=d.amps,delta=data.live?.display?.socChangePercentagePoints
 const packs=d.packs||[],readings=packs.map(p=>p.soc).filter(Number.isFinite)
 const spread=readings.length===packs.length&&readings.length>1?value(Math.max(...readings)-Math.min(...readings),'pp'):''
 const active=k=>d.powerSources?.includes(k)||d[k]!=null
 const source=(key,title,product,main,fields)=> {
   const keys=[main,...fields].filter(([id])=>active(key+id))
   if(!keys.length)return ''
   const [[id,unit,precision],...rest]=keys
   const format=([field,u,p])=>field==='Stage'?'<span id="chargePhase"></span>':value(d[key+field],u,p)
   const empty=d[key+id]==null
   return `<article class="supply ${key}"><h3>${title}<small>${d.victron?product:key==='shore'?'AC':'DC'}</small></h3>
    <strong class="${empty?'missing':''}">${empty?missing:format([id,unit,precision])}</strong>
    <div class="supplyMeta">${rest.map(format).join(' · ')}</div></article>`
 }
 const solar=d.solarSources||['fixed','mobile']
 const total=field=>solar.every(k=>Number.isFinite(d[k+field]))?solar.reduce((a,k)=>a+d[k+field],0):null
 const kwh=j=>value(j==null?null:j/3600000,'kWh',2)
 const panel=k=>{
   const fixed=k==='fixed',color=fixed?'var(--gold)':'var(--blue)'
   const label=fixed?tr('Roof','Tak'):tr('Mobile','Mobilt')
   return `<article class="sunPanel" style="--accent:${color}"><h3>${d.victron?'SmartSolar':tr('Solar','Solcelle')} · ${label}<small>60 min</small></h3>
    <div class="sunRead"><strong>${d[k+'power']==null?missing:value(d[k+'power'],'W',0)}</strong>
    <span>${value(d[k+'current'],'A')}</span></div>
    <svg preserveAspectRatio="none" viewBox="78 158 144 38">${historyLine(d,true,fixed?1:2,color).svg}</svg>
    ${row(tr('Today','I dag'),kwh(d[k+'energyToday']))}</article>`
 }
 const bank=`<article class="bank"><h3>${tr('House bank','Forbruksbank')}<small>${d.victron?'BMV-712':'SOC'}</small></h3>
 <div class="balance"><strong>${value(d.soc,'%',1)}</strong>
 <b style="color:var(--${net<0?'gold':'green'})">${signed(net,'A')}<small>${net==null?missing:net>0?tr('Charging','Lading'):net<0?tr('Discharging','Utlading'):tr('Balanced','I balanse')}</small></b></div>
 ${meter(d.soc,'var(--green)')}
 ${row(tr('This trip','På turen'),signed(delta,'pp'))}
 ${row(tr('House voltage','Bankspenning'),value(d.voltage,'V',2))}
 <div id="electricVoltages"></div>
 ${d.alt==null?'':row(tr('Alternator','Dynamo'),value(d.alt,'A'))}
 ${d.loads==null?'':row(tr('Loads','Forbrukere'),value(d.loads,'A'))}</article>`
 const individual=packs.length?`<article class="packs"><h3>${tr('Individual batteries','Enkeltbatterier')}<small>ESP32</small></h3>
 ${packs.map(p=>`<div class="pack"><span>${tr('Battery','Batteri')} ${p.number}</span>${meter(p.soc,'var(--blue)')}<b>${p.soc==null?missing:value(p.soc,'%',1)}</b></div>`).join('')}
 ${spread?row(tr('Highest − lowest','Høyeste − laveste'),spread):''}</article>`:''
 const inputs=source('shore',tr('Shore power','Landstrøm'),'Shelly EM',['Power','W',0],[['Voltage','V',0],['Current','A']])+
   source('charger',tr('Charger','Lader'),'Phoenix IP43 12/50',['Current','A'],[['Voltage','V',2],['Stage']])
 const sun=solar.length?`<div class="solarSum"><b>${tr('Solar','Solkraft')}</b><b>${value(total('power'),'W',0)}</b><span>${value(total('current'),'A')}</span><span>${tr('Today','I dag')} · ${kwh(total('energyToday'))}</span></div>${solar.map(panel).join('')}`:''
 host.innerHTML=`<div class="powerTitle">${d.victron?'Victron · Cerbo GX':'Signal K'} ${demo?' · DEMO':''}</div>
 <div class="powerCol">${bank}${individual}</div>
 ${inputs||sun?`<div class="generation">${inputs}${sun}</div>`:''}`
 if($('chargePhase'))$('chargePhase').textContent=d.chargerStage||'—'
 const voltages=d.voltageMeasurements??[{name:tr('Starter','Startbatteri'),value:d.start}]
 for(const reading of voltages){
   const item=document.createElement('div')
   item.className='erow'
   const label=document.createElement('span')
   label.textContent=reading.name||(reading.side==='port'?tr('Alternator · port','Dynamo · babord'):tr('Alternator · starboard','Dynamo · styrbord'))
   const number=document.createElement('b')
   number.textContent=value(reading.value,'V',2)
   item.append(label,number)
   $('electricVoltages').append(item)
 }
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
 const brand=$('brandMenu'),menu=$('pageMenu')
 const paths=[
   'M3 17a10 10 0 1 1 18 0M12 13l5-6M7 19h10',
   'M12 8v14M3 13c0 11 18 11 18 0M2 15l1-3 3 2M18 14l3-2 1 3M8 10h8M12 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6',
   'M5 3h14v18H5ZM9 8h6M9 12h6M9 16h3',
   'M3 3v17h18M6 15l5-6 4 3 6-8',
   'M14 2L5 14h6l-1 8 9-12h-6Z',
   'M12 12l7-7M12 2a10 10 0 1 0 10 10M12 7a5 5 0 1 0 5 5',
   'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3ZM9 3v15M15 6v15'
 ]
 pages.forEach((page,i)=>page.style.setProperty('--symbol',`url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.7' stroke-linejoin='round' stroke-linecap='round'><path d='${paths[i]}'/></svg>")`))
 function reveal(open){
   menu.hidden=!open
   brand.setAttribute('aria-expanded',String(open))
 }
 brand.onclick=()=>reveal(menu.hidden)
 document.addEventListener('pointerdown',e=>{
   if(!menu.hidden&&!brand.contains(e.target)&&!menu.contains(e.target))reveal(false)
 })
 toolbar.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!menu.hidden){reveal(false);brand.focus()}
 })
 document.addEventListener('focusin',e=>{
   if(!menu.hidden&&!brand.contains(e.target)&&!menu.contains(e.target))reveal(false)
 })
 let start=null,blockUntil=0
 function show(open){
   if(!open)reveal(false)
   toolbar.hidden=!open
   handle.setAttribute('aria-expanded',String(open))
   handle.innerHTML='<svg width="28" height="10" viewBox="0 0 28 10" aria-hidden="true"><path d="'+(open?'M4 8L14 2L24 8':'M4 2L14 8L24 2')+'" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>'
 }
 show(localStorage.tcToolbar!=='false')
 handle.onclick=()=>{show(toolbar.hidden);localStorage.tcToolbar=String(!toolbar.hidden)}
 for(const page of pages)page.addEventListener('click',()=>{
   if(menu.contains(document.activeElement)&&!mapPage)brand.focus({preventScroll:true})
   reveal(false)
   window.scrollTo(0,0)
 })
 document.addEventListener('touchstart',e=>{
   start=null
   if(e.touches.length!==1||document.querySelector('dialog[open]')||e.target.closest('#pageMenu,#seaMap,#dials,dialog,input,select,textarea,.trace,[contenteditable]'))return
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
     const visible=pages.filter(b=>!b.hidden)
     const current=visible.findIndex(b=>b.getAttribute('aria-pressed')==='true')
     if(current<0)return
     visible[(current+(dx<0?1:-1)+visible.length)%visible.length].click()
   }else return
   if(e.cancelable)e.preventDefault()
   blockUntil=performance.now()+350
 },{passive:false})
 document.addEventListener('click',e=>{
   if(e.isTrusted&&e.detail&&performance.now()<blockUntil){e.preventDefault();e.stopImmediatePropagation()}
 },true)
}

const dayDepth={'#844755':'#f7b9a3','#68556c':'#b4e3d8','#23646e':'#83cee2','#185073':'#addff4','#103451':'#d4edfa','#092339':'#f2faff'}
function tripTrail(m,k,rotation){
 if(!marine.mapTrail||!data.trail?.length)return ''
 const [lat,lon]=m.key.split('_').map(Number)
 const east=111195*Math.cos(lat*Math.PI/180)
 let path=''
 for(const [,y,x,gap] of data.trail){
   path+=(gap||!path?'M':'L')+Math.round((x-lon)*east)+','+Math.round((lat-y)*111195)
 }
 return '<g transform="rotate('+(-rotation)+') scale('+k+') translate('+(-m.x)+' '+(-m.y)+')" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'" stroke="var(--water)" stroke-width="'+5/k+'"/><path class="tripTrail" d="'+path+'" stroke="var(--trail)" stroke-width="'+2.6/k+'"/></g>'
}
let selectedTraffic=null,returnFromRadar=false
function showTraffic(id){
 selectedTraffic=id
 const panel=$('trafficPanel')
 const b=id&&data?.traffic?.find(item=>item.id===id)
 panel.hidden=!b||!(b.peer?marine.mapP2P:marine.mapAIS)
 if(panel.hidden){selectedTraffic=null;return}
 const radar=demo?demoRadar:data.radar
 const source=b.both?'P2P + AIS':b.peer?'P2P':'AIS'
 $('trafficName').textContent=b.name||b.id.split(':').pop()
 $('trafficSource').textContent=source+' · '+Math.max(0,Math.round(b.age))+' s'
 $('trafficDistance').textContent=fmt(b.distance,0)+' m'
 $('trafficSpeed').textContent=Number.isFinite(b.speed)?fmt(b.speed,1)+' kn':'—'
 $('trafficCourse').textContent=Number.isFinite(b.course)?Math.round(b.course)%360+'°':'—'
 const linked=radar?.boats?.find(item=>item.id===b.buddyId)
 const line=$('trafficTrend')
 line.innerHTML=rangeRows(radar,linked||b)
 const buddy=$('trafficBuddy')
 buddy.hidden=!b.buddyId||!radar?.boats?.some(item=>item.id===b.buddyId)
 buddy.onclick=()=>{returnFromRadar=true;chosenBuddy=b.buddyId;showTraffic(null);$('buddy').click()}
 $('trafficClose').onclick=()=>showTraffic(null)
}
function trafficLayer(targets,k,rotation,bx,by,w,h){
 const labels=[]
 return (targets||[]).map(b=>{
   const bearing=((b.bearing??0)-rotation)*Math.PI/180
   const x=bx+k*b.distance*Math.sin(bearing),y=by-k*b.distance*Math.cos(bearing)
   const type=b.both?'P2P + AIS':b.peer?'P2P':'AIS'
   const name=String(b.name||'').slice(0,16).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
   const label=type+(name?' · '+name:'')+(Number.isFinite(b.speed)?' · '+fmt(b.speed,1)+' kn':'')+' · '+Math.max(0,Math.round(b.age))+' s'
   const show=!splitView.matches&&x>=125-w*.59&&x<=w*.41-125&&y>45-h*.5&&!labels.some(([a,c])=>Math.abs(a-x)<218&&Math.abs(c-y)<30)&&Math.hypot(x-bx,y-by)>60
   if(show)labels.push([x,y])
   const artwork=b.model==='NordWest'||/^fredli$/i.test(b.name)?'nordwest-exterior.svg':
     b.model==='Scand'||/^fomle$/i.test(b.name)?'fomle-exterior.svg':null
   const moving=Number.isFinite(b.course)&&b.speed>.5
   const direction=Number.isFinite(b.heading)?b.heading:moving?b.course:null
   const angle=direction==null?0:direction-rotation
   const marker=artwork?
     '<circle r="24" fill="none" stroke="currentColor" stroke-dasharray="'+(direction==null?'3 5':'none')+'"/>'+
     '<image href="'+artwork+'" x="-9" y="-21" width="18" height="42" transform="rotate('+angle+')" style="filter:drop-shadow(0 1px 2px #001320)"/>'+
     (direction==null?'<text x="19" y="-13" fill="currentColor" paint-order="stroke">?</text>':''):
     moving?'<path transform="rotate('+(b.course-rotation)+')" d="M0 -14L9 10L0 6L-9 10Z"/>':'<circle r="7"/>'
   return '<g tabindex="0" role="button" class="mapTarget" style="color:'+(b.peer||b.both?'var(--peer)':'var(--ais)')+'" transform="translate('+x+' '+y+')" fill="'+(b.peer||b.both?'var(--peer)':'var(--ais)')+'" stroke="var(--water)" stroke-width="2"><title>'+label+'</title><circle r="23" fill="transparent" stroke="none"/>'+marker+
     (show?'<text y="'+(artwork?-32:-21)+'" font-size="12" font-weight="700" stroke-width="4" paint-order="stroke" text-anchor="middle">'+label+'</text>':'')+'</g>'
 }).join('')
}
function mapPrediction(r,rotation,k,x,y,w,h){
 if(!marine.mapVector||!Number.isFinite(r?.course)||!Number.isFinite(r.speed)||r.speed<=0.5)return ''
 const angle=(r.course-rotation)*Math.PI/180
 const u=Math.sin(angle),v=-Math.cos(angle)
 const distance=r.speed*1852/6*k
 const edge=Math.min(u>0?(w-x)/u:u<0?-x/u:Infinity,v>0?(h-y)/v:v<0?-y/v:Infinity)
 const outside=distance>edge-12
 const length=outside?edge-15:distance
 if(length<1)return ''
 const end=outside?'<path d="M-6 7L0 0L6 7" fill="none" stroke="var(--course)" stroke-width="3"/>':
   '<circle r="5" fill="var(--course)" stroke="white" stroke-width="2"/>'
 return '<g class="mapPrediction" pointer-events="none" transform="rotate('+(r.course-rotation)+')">'+
   '<path d="M0 0V-'+length+'" fill="none" stroke="var(--course)" stroke-width="2" stroke-dasharray="8 6"/>'+
   '<g transform="translate(0 -'+length+')">'+end+'</g></g>'
}
function mapVessel(course,rotation){
 const art=vesselArtwork(data?.profile||{})
 if(!Number.isFinite(course))return '<circle r="7" fill="#008aa8" stroke="white" stroke-width="3"/>'
 const marker=art?'<image href="'+art+'" x="-15" y="-36" width="30" height="72" style="filter:drop-shadow(0 1px 2px #001320)"/>':
   '<path d="M0 -20L13 15L0 9L-13 15Z" fill="#009fb9" stroke="#fff" stroke-width="2"/>'
 return '<g transform="rotate('+(course-rotation)+')"><path d="M0 -38V-53" stroke="var(--course)" stroke-width="3" stroke-linecap="round"/>'+marker+'</g>'
}
let mapKey='',mapLand='',mapHeading=false,mapWidth=1400
let mapRevision='',mapDetails={}
function mapSoundings(m,k,angle,w,h,bx=0,by=0){
 if(!m.soundings||density==='off')return ''
 const [gapX,gapY,font]=density==='dense'?[48,29,13]:density==='normal'?[70,42,12]:[100,62,11]
 const rad=angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad)
 const shown=[...(m.layers?.shoals||[]),...(m.layers?.rocks||[])].map(([x,y])=>[k*(c*(x-m.x)+s*(y-m.y)),k*(c*(y-m.y)-s*(x-m.x))])
 let labels=''
 for(const [east,south,depth] of m.soundings){
   if(depth>20)continue
   const dx=(east-m.x)*k,dy=(south-m.y)*k
   const x=c*dx+s*dy,y=c*dy-s*dx
   if(x<-.59*w||x>.41*w||Math.abs(y)>h/2||Math.hypot(x-bx,y-by)<43)continue
   if(shown.some(([a,b])=>Math.abs(a-x)<gapX&&Math.abs(b-y)<gapY))continue
   shown.push([x,y])
   labels+='<text x="'+x+'" y="'+y+'" fill="'+(depth<5?'var(--shallow)':'var(--depth)')+'">'+fmt(Math.floor(depth*10)/10,depth<10?1:0)+'</text>'
 }
 return '<g font-size="'+font+'" text-anchor="middle" dominant-baseline="middle" paint-order="stroke" stroke="var(--water)" stroke-width="3">'+labels+'</g>'
}
function topographic(land,k,mode){
 const img=(name,cls)=>{
   const version=land.dates[name]
   if(!version)return ''
   const src=api+'land/'+encodeURIComponent(land.key)+'/'+name+'?v='+encodeURIComponent(version)
   return `<image class="${cls}" x="-6000" y="-6000" width="12000" height="12000" href="${src}"/>`
 }
 if(mode==='coast')return '<rect id="coastGround" visibility="hidden" x="-6000" y="-6000" width="12000" height="12000" fill="var(--land)"/>'+img('water','seaTint')
 const base=img('base','terrain')
 const ground=base+(base&&land.dates.water?img('shade','hills')+img('water','seaTint'):'')+img('detail','roofs')
 const group=body=>`<g transform="scale(${k})">${body}</g>`
 if(mode==='outside')return base?group(ground+'<rect x="-2000" y="-2000" width="4000" height="4000" fill="var(--water)"/>'):''
 if(mode==='all')return group(ground)
 return group(`<defs><clipPath id="shoreClip">${mapLand.replaceAll('<path ','<path clip-rule="evenodd" ')}</clipPath></defs><g clip-path="url(#shoreClip)">${ground}</g>`)
}

let wideCache
function needWide(){
 if(!chartFrame)return false
 const {x,y,w,h,ox,oy,offset}=chartFrame
 return [0,w].some(u=>[0,h].some(v=>{
   const [a,b]=offset(u-ox,v-oy)
   return Math.max(Math.abs(x+a),Math.abs(y+b))>1999
 }))
}
function coastBackground(m,k,water){
 const area=(x,y,r)=>`<rect x="${x-r}" y="${y-r}" width="${2*r}" height="${2*r}" fill="var(--water)"/>`
 const extra=!water&&wideCache?.key===m.key?wideCache.tiles:[]
 return `<g transform="scale(${k})"><rect x="-6000" y="-6000" width="12000" height="12000" fill="url(#unknownWater)"/>`+
 (water?topographic(water,k,'coast'):'')+
 extra.map(t=>`<g transform="translate(${t.x} ${t.y}) scale(${t.scale} 1)">${area(0,0,2000)}<g fill="var(--land)" fill-rule="evenodd">${t.paths.map(d=>'<path d="'+d+'"/>').join('')}</g></g>`).join('')+
 (water&&chartFrame.width>4100?'':area(0,0,2000))+'</g>'
}
let chartFrame,chartCenter,chartGesture,clearPointers
function followBoat(){
 clearPointers?.()
 chartCenter=chartGesture=null
 if(mapPage)drawCockpit()
}
function panChart(from,to){
 if(!from){
   if(chartGesture){chartGesture=null;drawCockpit()}
   return
 }
 if(!chartFrame||!data?.coast||!$('mapScene'))return
 chartGesture??=chartFrame
 chartFrame=moveChart(chartFrame,from,to)
 chartCenter={x:chartFrame.x,y:chartFrame.y,key:data.coast.key}
 mapWidth=chartFrame.width
 // Transform the existing scene while dragging. Rebuild labels only on release.
 const [px,py]=chartFrame.pixels(chartGesture.x-chartFrame.x,chartGesture.y-chartFrame.y)
 $('mapScene').setAttribute('transform','translate('+(chartFrame.ox+px)+' '+(chartFrame.oy+py)+') scale('+chartFrame.k/chartGesture.k+')')
 $('mapScale').setAttribute('visibility','hidden')
 $('recenterMap').hidden=false
}
function drawCockpit(){
 let m=data?.coast
 const wide=data?.surroundings
 if(wide?.tiles&&wide.key===m?.key)wideCache=wide
 if(m?.revision){
   if(m.layers){
     if(mapRevision.split(':')[0]!==m.key)mapDetails={}
     mapRevision=m.revision
     mapDetails={layers:{...mapDetails.layers,...m.layers},soundings:m.soundings??mapDetails.soundings}
   }
   if(m.revision===mapRevision)m={...m,...mapDetails}
 }
 const r=demo?demoRadar:data?.radar,t=data?.telemetry||{}
 const course=r?.heading??r?.course
 const rotation=mapHeading&&Number.isFinite(course)?course:0
 const w=$('cockpit').clientWidth,h=$('cockpit').clientHeight
 const ready=m&&w>0&&h>0&&Number.isFinite(m.x)&&Number.isFinite(m.y)
 if(!clearPointers)clearPointers=chartPointers($('seaMap'),panChart,showTraffic)
 if(chartGesture&&ready&&chartCenter?.key===m.key&&chartGesture.w===w&&chartGesture.h===h)return drawMapDials()
 if((ready&&chartCenter&&chartCenter.key!==m.key)||chartGesture){
   clearPointers()
   chartGesture=chartCenter=null
 }
 const boat=m
 let boatX=0,boatY=0
 chartFrame=null
 if(ready){
   const centre=chartCenter||m
   chartFrame=chartView(centre.x,centre.y,w,h,mapWidth,rotation,5800)
   m={...m,x:chartFrame.x,y:chartFrame.y}
   ;[boatX,boatY]=chartFrame.pixels(boat.x-m.x,boat.y-m.y)
 }
 const k=chartFrame?.k||Math.max(w,h)/mapWidth
 const scale=[10,20,50,100,200,500,1000].find(n=>n*k>=60)||1000
 const toggle=$('topo')
 toggle.setAttribute('aria-pressed',String(marine.topo))
 toggle.onclick=()=>{
   marine.topo=!marine.topo
   localStorage['marine.topo']=String(marine.topo)
   drawCockpit()
   if(!demo)load()
 }
 const water=!marine.topo&&ready&&needWide()&&data.land?.key===m.key&&data.land.dates.water?data.land:null
 $('landCredit').hidden=!marine.topo&&!water
 const land=marine.topo&&ready&&data.land?.key===m.key?data.land:null
 const overview=!!(water||land?.dates.base)&&chartFrame.width>4100
 const trailButton=$('mapTrailToggle')
 trailButton.textContent=tr('Track','Spor')
 trailButton.setAttribute('aria-pressed',String(marine.mapTrail))
 trailButton.onclick=()=>{
   marine.mapTrail=!marine.mapTrail
   localStorage['marine.mapTrail']=marine.mapTrail
   drawCockpit()
   if(!demo&&marine.mapTrail)load()
 }
 $('mapTheme').innerHTML=$('theme').innerHTML
 $('mapTheme').ariaLabel=tr('Day or night','Dag eller natt')
 $('mapTheme').onclick=()=>$('theme').click()
 $('mapOut').disabled=!ready||chartFrame.width>=chartFrame.maxWidth
 $('mapZoom').disabled=!ready||chartFrame.width<=350
 $('recenterMap').hidden=!chartCenter
 $('recenterMap').textContent=tr('Follow boat','Følg båt')
 $('recenterMap').onclick=followBoat
 if(m?.paths&&mapKey!==(m.version||m.key)){
   mapKey=m.version||m.key
   mapLand=m.paths.map(d=>'<path fill-rule="evenodd" d="'+d+'"/>').join('')
 }
 $('aboutMap').onclick=()=>mapNotice()
 $('backMap').textContent=tr('‹ Overview','‹ Oversikt')
 $('orientMap').textContent=mapHeading&&Number.isFinite(course)?(r.heading!=null?'HDG ↑':'COG ↑'):'N ↑'
 $('orientMap').onclick=()=>{mapHeading=!mapHeading;drawCockpit()}
 $('mapZoom').onclick=()=>{mapWidth=Math.max(350,chartFrame.width/1.5);drawCockpit()}
 $('mapOut').onclick=()=>{mapWidth=Math.min(chartFrame.maxWidth,chartFrame.width*1.5);drawCockpit()}
 const targets=data?.traffic?.filter(b=>b.peer?marine.mapP2P:marine.mapAIS)||[]
 const host=$('seaMap')
 if(!ready||mapKey!==(m.version||m.key)){
   host.textContent=tr('Map unavailable · check GPS and coverage','Kart mangler · sjekk GPS og dekning')
 }else{
   const baseKey=[water?.dates.water,JSON.stringify(land?.dates),needWide(),overview,mapKey,wideCache?.version,m.revision,k,w,h,no,document.documentElement.classList.contains('day')].join('|')
   if(!$('mapScene')||host.dataset.base!==baseKey){
     // Geometry stays in tile coordinates. Only the parent transform moves with GPS.
     const origin={...m,x:0,y:0}
     host.innerHTML=`<svg width="100%" height="100%"><defs><pattern id="unknownWater" width="160" height="160" patternUnits="userSpaceOnUse"><rect width="160" height="160" fill="#404952"/><path d="M0 160L160 0" stroke="#788693" stroke-width="18"/></pattern></defs><g id="mapScene">
       <g id="mapBase">${coastBackground(m,k,water)}${land&&!overview&&needWide()?topographic(land,k,'outside'):''}${overview?'':seaLayers(origin,k,0,false)}
        <g fill="var(--land)" stroke="var(--coast)" stroke-width="${1/k}" transform="scale(${k})">${water&&overview?'':mapLand}</g>
        ${land?topographic(land,k,overview?'all':'local'):''}
       </g>
       <g id="mapTrack"></g><g id="mapDepthLabels"></g>
       <g id="mapNames"></g><g id="mapFeatures"></g><g id="mapMoving"></g>
       </g><g id="mapScale"><path d="M${w-20-scale*k} 85v6h${scale*k}v-6" fill="none" stroke="var(--ink)"/><text x="${w-20-scale*k}" y="81" fill="var(--ink)" font-size="12">${scale} m</text></g></svg>`
     if(water){
       const ground=$('coastGround')
       ground.nextElementSibling.addEventListener('load',()=>ground.setAttribute('visibility','visible'),{once:true})
     }
     host.dataset.base=baseKey
   }
   $('mapScene').setAttribute('transform',`translate(${w*.59} ${h*.5})`)
   $('mapScale').removeAttribute('visibility')
   $('mapBase').setAttribute('transform',`rotate(${-rotation}) translate(${-m.x*k} ${-m.y*k})`)
   const features=$('mapFeatures')
   features.style.display=overview?'none':''
   if(features.dataset.angle!==String(rotation)){
     features.innerHTML=seaLayers({...m,x:0,y:0},k,rotation,true)
     features.dataset.angle=rotation
   }
   const [tx,ty]=chartFrame.pixels(-m.x,-m.y)
   features.setAttribute('transform',`translate(${tx} ${ty})`)
   const track=$('mapTrack')
   const points=marine.mapTrail?data.trail:null
   if(track.points!==points||track.count!==points?.length){
     track.innerHTML=tripTrail({...m,x:0,y:0},k,0)
     track.points=points
     track.count=points?.length
   }
   track.setAttribute('transform',$('mapBase').getAttribute('transform'))
   const labels=$('mapDepthLabels')
   labels.style.display=overview?'none':''
   const labelKey=[density,m.x,m.y,rotation,boatX,boatY].join('|')
   if(labels.dataset.key!==labelKey){
     labels.innerHTML=mapSoundings(m,k,rotation,w,h,boatX,boatY)
     labels.dataset.key=labelKey
   }
   $('mapNames').innerHTML=vectorNames(land,m,w,h,boatX,boatY,overview)
   $('mapMoving').innerHTML=waypointLine(boatX,boatY,k,rotation,1e8)+chartMarks(boatX,boatY)+trafficLayer(targets,k,rotation,boatX,boatY,w,h)+
     `<g transform="translate(${boatX} ${boatY})"><circle r="26" fill="#39dcff22" stroke="#6cf2ff88"/>
     ${mapPrediction(r,rotation,k,boatX+w*.59,boatY+h*.5,w,h)}
     ${mapVessel(course,rotation)}</g>`
 }
 $('seaMap').querySelectorAll('.mapTarget').forEach((el,i)=>{
   el.targetKey=targets[i].id
   el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showTraffic(el.targetKey)}}
 })
 showTraffic(ready?selectedTraffic:null)
 $('mapInfo').textContent=(demo?'DEMO · ':'')+(ready&&m.soundings?tr('Chart depths (m)','Kartdybder (m)'):tr('Coastline','Kystlinje'))+tr(' · Not for navigation',' · Ikke til navigasjon')
 if(marine.mapVector&&ready&&Number.isFinite(r?.course)&&Number.isFinite(r.speed)&&r.speed>.5)
   $('mapInfo').textContent+=' · COG +10 min ≈ '+fmt(r.speed/6,2)+' nm'
 if(overview)$('mapInfo').textContent=(demo?'DEMO · ':'')+(water?tr('Coastline · No depths · Not for navigation','Kystlinje · Uten dybder · Ikke til navigasjon'):tr('Topographic overview · No depths · Not for navigation','Topografisk oversikt · Uten dybder · Ikke til navigasjon'))
 if(ready&&marine.topo){
   if(land?.failed)$('mapInfo').textContent+=tr(' · Land layer unavailable',' · Landlag utilgjengelig')
   else if(!land?.complete)$('mapInfo').textContent+=tr(' · Loading land',' · Henter landkart')
   if(land?.stale)$('mapInfo').textContent+=tr(' · Older land data',' · Eldre landdata')
 }
 if(water?.stale)$('mapInfo').textContent+=tr(' · Old coastline',' · Eldre kystlinje')
 if(ready&&!overview&&needWide()){
   $('mapInfo').textContent+=tr(' · Depths near boat only',' · Dybder kun nær båten')
   if(!water&&!land?.dates.base&&(wideCache?.key!==m.key||wideCache.tiles.length<8))$('mapInfo').textContent+=tr(' · Hatched = no coverage',' · Skravur = mangler kart')
   if(wideCache?.key===m.key&&wideCache.stale)$('mapInfo').textContent+=tr(' · Old coastline',' · Eldre kystlinje')
 }
 if(m?.oldest)$('mapInfo').textContent+=' · '+tr('Oldest download ','Eldste nedlasting ')+new Date(m.oldest).toLocaleDateString(no?'nb-NO':'en-GB')
 if(marine.limits&&!Number.isFinite(data?.limit?.speed))$('mapInfo').textContent+=' · '+tr('Speed limit unknown','Ukjent fartsgrense')
 if(m?.stale)$('mapInfo').textContent+=' · '+tr('Outdated','Utdatert')
 if(m?.revision&&!m.complete)$('mapInfo').textContent+=' · '+tr('Partial coverage','Delvis dekning')
 drawMapDials()
}
function drawMapDials(){
 const host=$('dials')
 host.hidden=!data?.live
 const hint=$('mapAdvisory'),ahead=data?.limit?.ahead,uncertain=data?.limit?.uncertain
 hint.hidden=host.hidden||!marine.limits||(!uncertain&&!ahead)
 hint.classList.toggle('caution',!!uncertain)
 hint.textContent=hint.hidden?'':uncertain?tr('Uncertain limit · check zone','Usikker grense · sjekk sonen'):
   ahead.speed+tr(' kn in ≈ ',' kn om ca. ')+ahead.metres+' m · COG'
 if(host.hidden)return
 host.dataset.size=mapDialSize
 const faces=marineGauges(data.live,distanceMode?'L/nm':no?'L/t':'L/h',true)
 const sign=$('mapLimit'),limit=data.limit?.speed,known=Number.isFinite(limit)
 const rpmMiddle=!splitView.matches&&mapRpmMiddle
 const speedDial=$(rpmMiddle?'mapTop':'mapMiddle').parentElement
 if(sign.parentElement!==speedDial)speedDial.append(sign)
 sign.hidden=!marine.limits
 sign.className='mapSign'+(!known?' unknown':data.telemetry?.speed>limit?' over':'')
 sign.classList.toggle('caution',!!uncertain)
 sign.title=uncertain?tr('Uncertain limit','Usikker grense'):tr('Indicative limit','Veiledende grense')
 sign.textContent=known?limit:'—'
 sign.setAttribute('aria-label',sign.title+' · '+sign.textContent)
 sign.onclick=()=>{zoneInfo();$('zoneBox').showModal()}
 const swap=()=>{
   mapRpmMiddle=!mapRpmMiddle
   localStorage.tcMapMiddle=mapRpmMiddle?'rpm':'speed'
   drawMapDials()
 }
 const swapArc=()=>{
   overviewArc.mode=overviewArc.mode==='angle'?'load':'angle'
   drawMapDials()
 }
 for(const [id,rpm] of [['mapTop',!rpmMiddle],['mapMiddle',rpmMiddle]]){
   const button=$(id),arc=$(id+'Arc')
   button.innerHTML=rpm?faces.rpm:faces.speed
   button.title=tr('Switch to ','Bytt til ')+(rpm?'SOG':'RPM')
   if(splitView.matches)button.title=tr('Speed over ground','Fart over grunn')
   button.onclick=splitView.matches?null:swap
   button.disabled=splitView.matches
   arc.hidden=!marine.arc||slots.bottom!=='auto'
   arc.title=tr('Switch rudder / load','Veksle ror / belastning')
   arc.setAttribute('aria-label',arc.title)
   arc.onclick=swapArc
 }
 const fuel=$('mapFuel')
 fuel.innerHTML=faces.fuel
 fuel.title=tr('Switch to ','Bytt til ')+(distanceMode?tr('L/h','L/t'):'L/nm')
 fuel.onclick=()=>{
   distanceMode=!distanceMode
   localStorage.tcDiesel=distanceMode?'distance':'hour'
   drawMapDials()
 }
}
window.addEventListener('resize',()=>{if(mapPage)drawCockpit()})

function seaLayers(m,k,angle,aboveLand){
 const l=m.layers
 if(!l)return ''
 const geo='rotate('+(-angle)+') scale('+k+') translate('+(-m.x)+' '+(-m.y)+')'
 if(!aboveLand){
   const daylight=document.documentElement.classList.contains('day')
   const areas=(l.areas||[]).map(([color,d])=>'<path fill="'+(daylight?dayDepth[color]||color:color)+'" d="'+d+'"/>').join('')
   const curves=(l.lines||[]).map(([depth,d])=>'<path fill="none" stroke="'+(depth<=5?'var(--contourNear)':'var(--contour)')+'" stroke-opacity=".58" stroke-width="'+((depth<=5?1.25:.8)/k)+'" d="'+d+'"/>').join('')
   return '<g transform="'+geo+'" fill-rule="evenodd">'+areas+curves+'</g>'
 }
 const docks='<path stroke="#13232e" stroke-width="'+(5/k)+'" d="'+(l.piers||[]).join('')+'"/><path stroke="#ffe4b3" stroke-width="'+(2.6/k)+'" d="'+(l.piers||[]).join('')+'"/>'
 const marker=rock=>([x,y,d])=>{
   const symbol=rock?'<path d="M-6 0H6M0 -6V6M-4 -4L4 4M-4 4L4 -4" stroke="white" stroke-width="2"/>':'<path d="M0 -5L5 0L0 5L-5 0Z" fill="#ffbd6d"/>'
   return '<g transform="translate('+x+' '+y+') scale('+(1/k)+') rotate('+angle+')"><title>'+(rock?tr('Rock','Skjær'):tr('Shoal','Grunne')+' '+fmt(d,1)+' m')+'</title><circle r="7" fill="#061623"/>'+symbol+'</g>'
 }
 return '<g transform="'+geo+'" fill="none" stroke-linecap="round">'+docks+(l.shoals||[]).map(marker(false)).join('')+(l.rocks||[]).map(marker(true)).join('')+'</g>'
}

// Both views use the same aligned history and the same radial projection.
function rangeRows(own,b){
 const row=(label,rate)=>{
   const steady=Math.abs(rate)<5
   const tone=rate==null||steady?'':rate<0?'closing':'opening'
   const change=rate==null?'—':(steady?'≈ ':rate<0?'↘ ':'↗ ')+(rate<-.5?'−':rate>=.5?'+':'')+fmt(Math.abs(rate),0)+' m/min'
   return `<div class="rangeLine ${tone}"><span>${label}</span><b>${change}</b></div>`
 }
 const measured=Number.isFinite(b.rate)&&b.span>=10&&b.age<=30
 return row(tr('Estimated now','Beregnet nå'),rangeRate(own,b))+
   (measured?row(tr('Measured · last ','Målt siste ')+Math.round(b.span)+' s',b.rate):'')
}

function zoneInfo(){
 const health=$('zoneHealth'),s=data?.limitStatus||{state:'idle'}
 health.hidden=!marine.limits||!mapAllowed()||s.state==='idle'
 if(health.hidden&&!$('zoneBox').open)return
 const labels={
   idle:tr('No recent check','Ingen fersk kontroll'),loading:tr('Fetching zones','Henter soner'),
   gps:tr('No fresh GPS fix','Mangler fersk GPS-posisjon'),outside:tr('Outside coverage','Utenfor dekningsområdet'),
   uncovered:tr('No verified zone','Ingen bekreftet sone'),rule:tr('Unresolved rule','Uavklart regel'),
   coast:tr('Shore rule unresolved','Uavklart avstandsregel'),boundary:tr('Uncertain zone boundary','Usikker sonegrense'),
   network:tr('Service unavailable','Tjenesten er utilgjengelig'),timeout:tr('Request timed out','Tidsavbrudd'),
   invalid:tr('Incomplete or invalid response','Ufullstendig eller ugyldig svar'),storage:tr('Local storage failed','Lagring mislyktes'),
   ok:tr('Zone found','Sone funnet')
 }
 const stamp=ms=>new Date(ms).toLocaleString(no?'nb-NO':'en-GB',{dateStyle:'short',timeStyle:'short'})
 const day=n=>String(n%100).padStart(2,'0')+'.'+String(Math.floor(n/100)).padStart(2,'0')
 const status=[(labels[s.state]||labels.idle)+(s.http>=400?' · HTTP '+s.http:''),
   s.expired?tr('Cached zones expired','Lagrede soner utløpt'):'',
   s.synced?tr('Downloaded ','Lastet ned ')+stamp(s.synced):'',
   s.next?tr('Retry on map from ','Nytt forsøk i Kart fra ')+stamp(s.next):''].filter(Boolean)
 health.textContent='Kystverket · '+status.join(' · ')
 const limit=data?.limit
 $('zoneTitle').textContent=(demo?'DEMO · ':'')+(Number.isFinite(limit?.speed)?limit.speed+' kn':tr('Unknown limit','Ukjent fartsgrense'))
 $('zoneDetails').textContent=[...status,'Kystverket · '+tr('Leisure boats under 24 m','Fritidsbåter under 24 m'),
   s.from&&s.to?day(s.from)+' – '+day(s.to):'',
   s.buffer?tr('Zone buffer ','Avstandssone ')+s.buffer+' m':'',
   Number.isFinite(s.shore)?tr('Mapped shore ≈ ','Kartlagt land ≈ ')+s.shore+' m':'',
   limit?.source||'',
   tr('Indicative only. Check signs and regulations. Unknown does not imply unrestricted speed.','Veiledende. Kontroller skilt og forskrifter. Ukjent betyr ikke fri fart.')].filter(Boolean).join('\n')
}

const xmlLabel=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
let nameCache={}
function vectorNames(land,m,w,h,bx,by,overview){
 if(!land?.dates.names)return ''
 const id=land.key+'?v='+land.dates.names
 if(nameCache.id!==id||nameCache.retry<Date.now()){
   const cache=nameCache={id}
   if(demo)cache.rows=data.places
   else fetch(api+'land/'+encodeURIComponent(land.key)+'/names?v='+land.dates.names)
    .then(r=>{if(!r.ok)throw Error();return r.json()})
    .then(rows=>{cache.rows=rows;if(mapPage&&nameCache===cache)drawCockpit()})
    .catch(()=>{cache.retry=Date.now()+30000})
 }
 if(!nameCache.rows)return ''
 const pix=(x,y)=>chartFrame.pixels(x-m.x,y-m.y)
 const boxes=[[bx,by,45,32]]
 if(!overview){
   for(const [x,y] of [...(m.layers?.rocks||[]),...(m.layers?.shoals||[])])boxes.push([...pix(x,y),10,10])
   for(const el of $('mapDepthLabels').querySelectorAll('text'))boxes.push([+el.getAttribute('x'),+el.getAttribute('y'),15,8])
 }
 for(const [x,y] of data.marks||[]){const [u,v]=chartFrame.pixels(x,y);boxes.push([bx+u,by+v,12,15])}
 let html=''
 for(const [name,e,s,rank] of nameCache.rows){
   if(rank===1&&chartFrame.width>1800||rank===2&&chartFrame.width>5500)continue
   const [x,y]=pix(e,s),size=rank+10,half=name.length*size*.32+5
   if(x-half<-.59*w||x+half>.41*w||Math.abs(y)>h/2-15)continue
   for(const dy of [0,-17,17]){
    if(boxes.some(([u,v,a,b])=>Math.abs(u-x)<half+a&&Math.abs(v-y-dy)<10+b))continue
    boxes.push([x,y+dy,half+4,12])
    html+='<text x="'+x+'" y="'+(y+dy)+'" font-size="'+size+'" font-weight="'+(rank===3?700:550)+'">'+xmlLabel(name)+'</text>'
    break
   }
 }
 return '<g class="ssrLabels" text-anchor="middle" dominant-baseline="central">'+html+'</g>'
}
function waypointLine(x,y,k,angle,limit){
 if(!data?.waypoint)return ''
 const [east,south]=data.waypoint,d=Math.hypot(east,south)
 if(!(d>0))return ''
 const a=Math.atan2(south,east)-angle*Math.PI/180,r=Math.min(limit,k*d)
 const u=x+r*Math.cos(a),v=y+r*Math.sin(a)
 return '<g stroke="var(--violet)" stroke-width="2.5" fill="none"><path stroke-dasharray="7 5" d="M'+x+' '+y+'L'+u+' '+v+'"/>'+(k*d<=limit?'<path fill="var(--inner)" d="M'+u+' '+(v-7)+'l7 7-7 7-7-7Z"/><text x="'+(u+11)+'" y="'+(v-8)+'" stroke="var(--inner)" paint-order="stroke" font-size="12" fill="var(--violet)">WPT</text>':(limit===126?'<text x="'+(x+103*Math.cos(a))+'" y="'+(y+103*Math.sin(a))+'" font-size="10" stroke="var(--inner)" paint-order="stroke" fill="var(--violet)">WPT</text>':''))+'</g>'
}
function chartMarks(bx,by){
 return (data.marks||[]).map(([x,y],i)=>{
  const [u,v]=chartFrame.pixels(x,y)
  let fan=''
  if(demo&&i===0){
   for(const [a,color] of [[-42,'#ed536b'],[-14,'#fff'],[14,'#00b984']]){
    fan+='<path transform="rotate('+(a-chartFrame.angle)+')" d="M0 0L0 -95 A95 95 0 0 1 44.6 -83.9Z" fill="'+color+'" fill-opacity=".22" stroke="'+color+'"/>'
   }
   fan+='<text y="23" font-size="11" text-anchor="middle" stroke="var(--inner)" stroke-width="3" paint-order="stroke" fill="var(--ink)">DEMO</text>'
  }
  return '<g transform="translate('+(bx+u)+' '+(by+v)+')">'+fan+'<path d="M0 -10L7 2H-7Z M0 2V9M-6 9H6" stroke="#11263b" stroke-width="2" fill="#fdd348"><title>AIS AtoN</title></path></g>'
 }).join('')
}
function miniBuddy(){
 const r=demo?demoRadar:data?.radar
 const boats=(r?.boats||[]).filter(b=>Number.isFinite(b.distance)&&Number.isFinite(b.bearing))
 const focus=boats.find(b=>b.id===chosenBuddy)||boats[0]
 const ref=headingUp?(r?.heading??r?.course??0):0
 const scale=Math.max(100,...boats.map(b=>Math.ceil(b.distance/100)*100))
 let out='<g transform="translate(150 141) scale(.88)" fill="var(--ink)"><circle r="72" fill="var(--blue)" opacity=".055"/><g fill="none" stroke="var(--muted)" stroke-width=".7" opacity=".46"><circle r="72"/><circle r="48"/><circle r="24"/><path d="M0 -72V72M-72 0H72"/></g>'
 for(const b of boats){
   const a=(b.bearing-ref)*Math.PI/180,x=Math.sin(a)*64*b.distance/scale,y=-Math.cos(a)*64*b.distance/scale
   out+='<path d="M0 0L'+x+' '+y+'" stroke="var(--blue)" stroke-dasharray="2 3"/><g transform="translate('+x+' '+y+') rotate('+((b.course??ref)-ref)+')" fill="var(--blue)">'+(Number.isFinite(b.course)?'<path d="M0 -8L5 6L0 4L-5 6Z"/>':'<circle r="4"/>')+(b===focus?'<circle r="10" fill="none" stroke="var(--blue)"/>':'')+'</g>'
 }
 const title=focus?xmlLabel((focus.name||'Buddy').slice(0,9))+' · '+fmt(focus.distance,0)+' m':'Buddy · —'
 return out+'<path transform="rotate('+((r?.heading??r?.course??0)-ref)+')" d="M0 -9L6 7L0 4L-6 7Z"/><text y="-77" font-size="11" font-weight="700">'+title+'</text><text y="84" font-size="10" fill="var(--muted)">'+(!headingUp?'N':r?.heading!=null?'HDG':r?.course!=null?'COG':'N')+' ↑ · '+scale+' m</text></g>'
}
function initChartMenu(){
 const button=$('chartMenu'),tools=button.parentElement
 let timer
 function expand(open){
   clearTimeout(timer)
   tools.classList.toggle('folded',!open)
   button.setAttribute('aria-expanded',String(open))
   button.textContent=open?'×':'☰'
   if(open)timer=setTimeout(()=>expand(false),5500)
 }
 button.onclick=()=>expand(tools.classList.contains('folded'))
 tools.addEventListener('click',e=>{if(!button.contains(e.target))expand(true)})
 tools.addEventListener('keydown',e=>{if(e.key==='Escape'){expand(false);button.focus()}else expand(true)})
 tools.addEventListener('pointermove',()=>{if(!tools.classList.contains('folded')){clearTimeout(timer);timer=setTimeout(()=>expand(false),5500)}})
 expand(false)
}
