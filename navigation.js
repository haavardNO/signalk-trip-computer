'use strict'
const {schedule,backoff}=require('./map-storage')
function priority(type){
 if(/^(By|Tettsted|Bydel|Fjord|Øy|Havn)( i sjø)?$/i.test(type))return 3
 if(/^(Holme|Sund|Vik|Nes|Bukt|Fyr|Fyrlykt|Bygd|Grend|Ankringsplass|Fiskevær|Kanal|Havområde|Halvøy|Os|Småbåthavn|Fjell)( i sjø)?$/i.test(type))return 2
 return /^(Skjær|Båe|Grunne|Brygge|Molo|Strand|Kai|Odde|Berg|Poll)( i sjø)?$/i.test(type)?1:0
}
const point=p=>Number.isFinite(p?.latitude)&&Math.abs(p.latitude)<=90&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180
async function places(key,signal){
 const [lat,lon]=key.split('_').map(Number)
 const seen=new Set(),rows=[]
 let total
 for(let page=1;page<=20;page++){
  const query=new URLSearchParams({nord:lat,ost:lon,koordsys:4258,radius:5000,treffPerSide:500,side:page})
  const r=await schedule(signal,()=>fetch('https://ws.geonorge.no/stedsnavn/v1/punkt?'+query,{signal}))
  backoff(r)
  if(!r.ok)throw Error('SSR unavailable')
  const {metadata:m,navn}=await r.json()
  total??=m.totaltAntallTreff
  if(!Number.isInteger(total)||total!==m.totaltAntallTreff||m.side!==page||navn.length!==Math.min(500,total-500*(page-1)))throw Error('Incomplete SSR')
  for(const item of navn){
   const rank=priority(item.navneobjekttype)
   if(!rank||item.stedstatus!=='aktiv'||seen.has(item.stedsnummer))continue
   const p=item.representasjonspunkt
   const names=item.stedsnavn.filter(n=>n.navnestatus==='hovednavn'&&/^(vedtatt|godkjent|internasjonalt)/i.test(n.skrivemåtestatus))
   const name=(names.find(n=>/prioritert/.test(n.skrivemåtestatus))||names[0])?.skrivemåte
   if(!name||!point({latitude:p.nord,longitude:p.øst}))continue
   seen.add(item.stedsnummer)
   rows.push([name,Math.round((p.øst-lon)*111195*Math.cos(lat*Math.PI/180)),Math.round((lat-p.nord)*111195),rank])
  }
  if(page*500>=total)return Buffer.from(JSON.stringify(rows.sort((a,b)=>b[3]-a[3])))
 }
 throw Error('SSR limit')
}
function navigation(app,own,t,chart){
 if(!own||t-own.at>3||!point(own.value))return {}
 const relative=p=>[(p.longitude-own.value.longitude)*111195*Math.cos(own.value.latitude*Math.PI/180),(own.value.latitude-p.latitude)*111195]
 const fresh=(v,max)=>{const age=t-Date.parse(v?.timestamp)/1000;return age>=-3&&age<=max&&point(v?.value)}
 let waypoint
 for(const branch of ['course','courseGreatCircle','courseRhumbline']){
  const v=app.getSelfPath?.('navigation.'+branch+'.nextPoint.position')
  if(fresh(v,120)){waypoint=relative(v.value);break}
 }
 const marks=[]
 if(chart)for(const obj of Object.values(app.getPath?.('atons')||{})){
  const pos=obj?.navigation?.position
  if(!fresh(pos,600))continue
  const xy=relative(pos.value)
  if(Math.hypot(...xy)<15000)marks.push(xy)
 }
 return {waypoint,marks}
}
module.exports={places,navigation,priority}
