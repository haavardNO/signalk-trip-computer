const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const {chart,layer}=require('./chart')
const {setTimeout:wait}=require('node:timers/promises')
const m={key:'58.43_8.8',x:0,y:0}
async function until(fn){
 for(let i=0;i<150;i++){
   const r=fn()
   if(r?.complete)return r
   await wait(5)
 }
 throw Error('Missing chart')
}
test('Persists all chart layers, prefetches east and reopens both without network',async t=>{
 const dir=await fs.mkdtemp(require('node:path').join(require('node:os').tmpdir(),'chart-test-'))
 t.after(()=>fs.rm(dir,{recursive:true,force:true}))
 let calls=0
 const c=chart(dir,async()=>{calls++;return 'numberMatched="0"'})
 const active=await until(()=>c.read({...m,x:490}))
 assert.equal(c.read(m,active.revision).layers,undefined)
 const next={...m,key:'58.43_8.82'}
 for(let i=0;i<50&&calls<12;i++){c.read({...m,x:490});await wait(5)}
 assert.equal(calls,12)
 await until(()=>c.read(next))
 c.stop()
 const offline=chart(dir,async()=>{calls++;throw Error('offline')})
 for(const pos of [m,next])assert.deepEqual((await until(()=>offline.read(pos))).soundings,[])
 assert.equal(calls,12)
 offline.stop()
})
test('Incomplete layers rejected and overlapping results deduplicated',async()=>{
 await assert.rejects(layer('rocks',58,8,null,async()=> 'numberMatched="1"'),/Incomplete/)
 let n=0
 const data=await layer('rocks',58,8,null,async(b,hits)=>hits?
   'numberMatched="'+(n++?1:1000)+'"':'<wfs:member><app:Skjær gml:id="x"><gml:Point srsName="urn:ogc:def:crs:EPSG::4326"><gml:pos>58 8</gml:pos></gml:Point></app:Skjær></wfs:member>')
 assert.deepEqual(data,[[0,0,0]])
})
test('Storage quota removes only owned files, oldest first',async t=>{
 const dir=await fs.mkdtemp(require('node:path').join(require('node:os').tmpdir(),'chart-size-'))
 t.after(()=>fs.rm(dir,{recursive:true,force:true}))
 await fs.mkdir(dir+'/chart-v1')
 const old=dir+'/chart-v1/58.43_8.8-areas.json'
 const fresh=dir+'/limits-58.4_8.8.xml'
 const protect=dir+'/trip.json'
 for(const file of [old,fresh,protect])await fs.writeFile(file,'1234')
 await fs.utimes(old,new Date(0),new Date(0))
 await require('./map-storage').prune(dir,4)
 await assert.rejects(fs.stat(old),{code:'ENOENT'})
 for(const file of [fresh,protect])assert.equal((await fs.stat(file)).size,4)
})
test('Old layers remain visible offline, then refresh and invalidate client versions',async t=>{
 const dir=await fs.mkdtemp(require('node:path').join(require('node:os').tmpdir(),'chart-refresh-'))
 t.after(()=>fs.rm(dir,{recursive:true,force:true}))
 const empty=async()=> 'numberMatched="0"'
 const c=chart(dir,empty)
 await until(()=>c.read(m));c.stop()
 const file=dir+'/chart-v1/'+m.key+'-areas.json'
 await fs.utimes(file,new Date(0),new Date(0))
 const offline=chart(dir,async()=>{throw Error('offline')})
 const stale=await until(()=>offline.read(m))
 assert.equal(stale.stale,true)
 offline.stop()
 const online=chart(dir,empty)
 const updated=await until(()=>{const view=online.read(m,stale.revision);return !view.stale&&view})
 assert.notEqual(updated.revision,stale.revision)
 assert.deepEqual(Object.keys(updated.layers),['areas'])
 online.stop()
})

test('Overview reopens eight neighbouring land tiles offline and skips unchanged geometry',async t=>{
 const {surroundings}=require('./coast')
 const dir=await fs.mkdtemp(require('node:path').join(require('node:os').tmpdir(),'tc-wide-'))
 const folder=dir+'/buddy-coast-v1'
 await fs.mkdir(folder)
 const cells=[]
 const probe=surroundings(dir,()=>({read(p){cells.push(p)},stop(){}}))
 assert.equal(probe.read(m).tiles.length,0)
 probe.stop()
 assert.equal(cells.length,8)
 for(const {latitude:lat,longitude:lon} of cells){
   const key=lat+'_'+lon
   await fs.writeFile(folder+'/'+key+'.json',JSON.stringify({lat,lon,key,paths:['M0,0 1,1 0,1Z']}))
 }
 const original=global.fetch
 let calls=0
 global.fetch=async()=>{calls++;throw Error('offline')}
 const service=surroundings(dir)
 t.after(async()=>{service.stop();global.fetch=original;await fs.rm(dir,{recursive:true,force:true})})
 let result
 for(let i=0;i<60;i++){
   result=service.read(m)
   if(result.tiles.length===8)break
   await wait(10)
 }
 assert.equal(result.tiles.length,8)
 assert.equal(calls,0)
 assert.equal(service.read(m,result.version).tiles,undefined)
 for(const cell of result.tiles)assert.ok(Math.abs(Math.max(Math.abs(cell.x),Math.abs(cell.y))-3900)<1)
})
