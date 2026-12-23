const {test}=require('node:test')
const assert=require('node:assert/strict')
const {lookup,parse}=require('./speed-zones')
test('Seasonal overlap, Oslo midnight and polygon hole',()=>{
 const outer=[58,8,59,8,59,9,58,9,58,8]
 const all={south:58,north:59,west:8,east:9,rings:[outer],speed:30,from:101,to:1231}
 const summer={...all,speed:5,from:501,to:901,rings:[outer,[58.1,8.1,58.2,8.1,58.2,8.2,58.1,8.2,58.1,8.1]]}
 const read=(hour,x=8.5)=>lookup([all,summer],{latitude:58.15,longitude:x},new Date(Date.UTC(2026,3,30,hour)))?.speed
 assert.equal(read(21),30)
 assert.equal(read(22),5)
 assert.equal(read(22,8.15),30)
 assert.equal(read(22,10),undefined)
 assert.throws(()=>parse('<wfs:FeatureCollection>'))
})
test('Unresolved shore buffers never produce a numeric speed limit',()=>{
 const ring=[58,8,59,8,59,9,58,9,58,8]
 const zone={south:58,north:59,west:8,east:9,rings:[ring],speed:30,from:101,to:1231}
 for(const meters of [50,99,101,150]){
   const gps={latitude:58+meters/111195,longitude:8.5}
   assert.equal(lookup([zone,{...zone,speed:5,buffer:100}],gps),null)
 }
})

const position={latitude:58.43,longitude:8.8}
const lonAt=x=>position.longitude+x/(111195*Math.cos(position.latitude*Math.PI/180))
const sea={x:0,y:0,paths:[]}
const july=new Date('2026-07-01T10:00:00Z')
function strip(start,end,speed,extra={}){
 const west=lonAt(start),east=lonAt(end)
 return {south:58,north:59,west,east,from:101,to:1231,speed,
   rings:[[58,west,59,west,59,east,58,east,58,west]],...extra}
}
const rule={area:'Arendal',source:'https://lovdata.no/dokument/LF/forskrift/2022-01-27-146',buffer:100}
const base=strip(-600,600,30,rule)
const slow=strip(180,450,5,{...rule,from:501,to:831})
const land=x=>({x:0,y:0,paths:[`M${x},-90 ${x+25},-90 ${x+25},90 ${x},90Z`]})

test('Arendal uses local summer dates and preserves separate year-round zones',()=>{
 const read=(date,extra=[])=>lookup([base,{...slow,rings:base.rings,west:base.west},...extra],
   position,new Date(date),{coast:land(70)})?.speed
 assert.equal(read('2026-04-30T21:59Z'),30)
 assert.equal(read('2026-04-30T22:00Z'),5)
 assert.equal(read('2026-08-31T21:59Z'),5)
 assert.equal(read('2026-08-31T22:00Z'),30)
 assert.equal(read('2026-12-24T12:00Z',[{...base,speed:5}]),5)
})
test('Unverified rule, missing land data, land and conflicting shore distance fail closed',()=>{
 assert.equal(lookup([base],position,july),null)
 for(const change of [{area:'Other'},{source:'other'},{buffer:50},{from:102}]){
   assert.equal(lookup([{...base,...change}],position,july,{coast:sea}),null)
 }
 assert.equal(lookup([base],position,july,{coast:land(-10)}),null)
 assert.deepEqual(lookup([base],position,july,{coast:land(70)}),{speed:null,uncertain:true})
 assert.equal(lookup([base],position,july,{coast:land(120)}).speed,30)
 const harbour=strip(-200,200,5,{...rule,from:501,to:831})
 assert.equal(lookup([base,harbour],position,july,{coast:land(180)}).speed,5)
 assert.equal(lookup([base,harbour],position,july,{coast:land(105)}).uncertain,true)
})
test('Boundary uncertainty suppresses higher value and retains mapped lower value',()=>{
 for(const x of [12,-12]){
   const r=lookup([base,slow],{...position,longitude:lonAt(180+x)},july,{coast:sea,course:90})
   assert.equal(r.uncertain,true)
   assert.equal(r.speed,x<0?null:5)
   assert.equal(r.ahead,undefined)
 }
})
test('Preview follows COG to first crossing including narrow zones and stops at gaps or land',()=>{
 const ahead=(zones,course,coast=sea,range)=>lookup(zones,position,july,{coast,course,range})?.ahead
 assert.deepEqual(ahead([base,slow],90),{speed:5,metres:180})
 assert.equal(ahead([base,slow],270),undefined)
 assert.equal(ahead([base,slow],null),undefined)
 assert.equal(ahead([base,slow],90,sea,150),undefined)
 assert.equal(ahead([base,slow],90,land(130)),undefined)
 assert.equal(ahead([base,slow,strip(70,85,null)],90),undefined)
 assert.equal(ahead([strip(-600,80,30),slow],90),undefined)
 assert.equal(ahead([base,strip(505,555,5)],90),undefined)
 assert.deepEqual(ahead([base,strip(63,64,8),slow],90),{speed:8,metres:60})
 assert.deepEqual(ahead([base,slow],60),{speed:5,metres:210})
})

test('WFS reader accepts the documented Arendal zone and rejects ambiguous buffer metadata',()=>{
 const xml=`<wfs:FeatureCollection><gml:featureMember><ms:layer_754 gml:id="sample">
   <ms:gjelderfor>Arendal</ms:gjelderfor><ms:buffersone_meter>100</ms:buffersone_meter>
   <ms:forskriftlenke>${rule.source}</ms:forskriftlenke>
   <ms:gjelderforfartoytype>fritidsfartøyUnder24m</ms:gjelderforfartoytype>
   <ms:periodegyldigfra>01.05</ms:periodegyldigfra><ms:periodegyldigtil>31.08</ms:periodegyldigtil>
   <ms:hastighet>5</ms:hastighet><gml:MultiSurface srsName="EPSG:4326">
   <gml:Polygon><gml:LinearRing><gml:posList srsDimension="2">58 8 59 8 59 9 58 9 58 8</gml:posList>
   </gml:LinearRing></gml:Polygon></gml:MultiSurface>
   </ms:layer_754></gml:featureMember></wfs:FeatureCollection>`
 assert.equal(lookup(parse(xml),position,july,{coast:land(60)}).speed,5)
 assert.throws(()=>parse(xml.replace('>100<','>ukjent<')),/buffer/)
 assert.throws(()=>parse(xml.replace('<wfs:FeatureCollection>', '<wfs:FeatureCollection next="more">')),/Incomplete/)
})

test('Zone details explain GPS, coverage, shore distance and rule without inventing a speed',()=>{
 const service=require('./speed-zones').speedZones('')
 assert.equal(service.read(null,1),null)
 assert.equal(service.status().state,'gps')
 assert.equal(service.read({at:1,value:{latitude:0,longitude:0}},1),null)
 assert.equal(service.status().state,'outside')
 const details={}
 assert.equal(lookup([base],position,july,{details}),null)
 assert.equal(details.reason,'coast')
 const summer={}
 assert.equal(lookup([base],position,july,{coast:land(145),details:summer}).speed,30)
 assert.deepEqual(summer,{buffer:100,shore:145,from:101,to:1231})
})

test('Expired zones and a 504 give unknown with retry information and no repeated download',async t=>{
 const fs=require('node:fs/promises')
 const dir=await fs.mkdtemp(require('node:path').join(require('node:os').tmpdir(),'tc-zones-'))
 const api=require('./speed-zones').speedZones(dir)
 const real=global.fetch
 t.after(async()=>{global.fetch=real;api.stop();await fs.rm(dir,{recursive:true,force:true})})
 let calls=0
 global.fetch=async()=>{calls++;return new Response('',{status:504,headers:{'retry-after':'90'}})}
 const read=()=>api.read({at:20,value:{latitude:58.43,longitude:8.8}},20)
 const file=dir+'/limits-58.4_8.8.xml'
 await fs.writeFile(file,'<wfs:FeatureCollection></wfs:FeatureCollection>')
 const old=new Date(Date.now()-90000000)
 await fs.utimes(file,old,old)
 assert.equal(read(),null)
 assert.equal(api.status().state,'loading')
 for(let i=0;i<100&&api.status().state==='loading';i++)await new Promise(resolve=>setTimeout(resolve,10))
 assert.equal(api.status().http,504)
 assert.equal(api.status().expired,true)
 assert.ok(api.status().next>Date.now()+85000)
 assert.equal(read(),null)
 assert.equal(calls,1)
})
