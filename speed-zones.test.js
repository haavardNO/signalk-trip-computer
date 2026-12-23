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
