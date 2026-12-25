const test=require('node:test')
const assert=require('node:assert/strict')
const {navigation,priority}=require('./navigation')
const own={at:1000,value:{latitude:60,longitude:8}}
const pos={timestamp:new Date(999000).toISOString(),value:{latitude:60.001,longitude:8.002}}
test('Next waypoint projects east and north from own GPS for each supported course',()=>{
 for(const branch of ['course','courseGreatCircle','courseRhumbline']){
  const app={getSelfPath:k=>k==='navigation.'+branch+'.nextPoint.position'?pos:null}
  const [x,y]=navigation(app,own,1000,true).waypoint
  assert.ok(Math.abs(x-111.195)<.01&&Math.abs(y+111.195)<.01)
 }
})
test('Stale or invalid fixes do not create a line and AtoNs are chart only',()=>{
 const app={getSelfPath:()=>({...pos,timestamp:new Date(0).toISOString()}),getPath:()=>({a:{navigation:{position:pos}},b:{navigation:{position:{...pos,value:{latitude:100,longitude:0}}}}})}
 assert.equal(navigation(app,own,1000,true).waypoint,undefined)
 assert.equal(navigation(app,own,1000,true).marks.length,1)
 assert.equal(navigation(app,own,1000,false).marks.length,0)
 assert.deepEqual(navigation(app,own,1004,true),{})
})
test('Coastal names are prioritised over addresses',()=>{
 assert.ok(priority('Øy i sjø')>priority('Holme i sjø'))
 assert.equal(priority('Adressenavn'),0)
})
