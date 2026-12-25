const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const {land,layers}=require('./land')
const {cacheFiles,ttl}=require('./map-storage')
const wait=require('node:timers/promises').setTimeout
const here={key:'58.43_8.8',x:480,y:0}
const next={key:'58.43_8.82',x:0,y:0}
async function folder(t){
 const dir=await fs.mkdtemp(require('node:path').join(require('node:os').tmpdir(),'tc-land-'))
 t.after(()=>fs.rm(dir,{recursive:true,force:true}))
 return dir
}
async function until(read){
 for(let i=0;i<300;i++){
   const result=read()
   if(result)return result
   await wait(5)
 }
 throw Error('Timed out waiting for land cache')
}
async function fixture(key,name){
 if(name==='names')return Buffer.from('[]')
 const n=layers[name][1]
 const b=Buffer.alloc(64)
 b.write('89504e470d0a1a0a',0,'hex')
 b.write('IHDR',12)
 b.writeUInt32BE(n,16)
 b.writeUInt32BE(n,20)
 b.write('0000000049454e44ae426082',52,'hex')
 return b
}
test('Land caches all layers, anticipates movement and restarts offline',async t=>{
 const dir=await folder(t)
 let calls=0
 const service=land(dir,async(...args)=>{calls++;return fixture(...args)})
 await until(bothAreasRequested)
 function bothAreasRequested(){
   service.read(here)
   return calls===10
 }
 await until(()=>service.read(next).complete)
 assert.equal((await cacheFiles(dir)).length,10)
 service.stop()
 const offline=land(dir,async()=>{calls++;throw Error('offline')})
 for(const tile of [here,next]){
   await until(()=>offline.read(tile).complete)
   const info=offline.read(tile)
   assert.ok(offline.image(tile.key,'base',String(info.dates.base)))
   assert.equal(offline.image(tile.key,'../../foo','1'),null)
   assert.equal(offline.image(tile.key,'base','bad'),null)
 }
 assert.equal(calls,10)
 offline.stop()
})
test('Invalid response cannot replace an expired working land layer',async t=>{
 const dir=await folder(t)
 const service=land(dir,fixture)
 await until(()=>service.read(next).complete)
 const file=service.image(next.key,'base',String(service.read(next).dates.base))
 service.stop()
 const old=new Date(Date.now()-ttl-20000)
 await fs.utimes(file,old,old)
 const refresh=land(dir,async()=>Buffer.from('Exception'))
 await until(()=>refresh.read(next).failed)
 assert.ok(refresh.read(next).stale)
 assert.deepEqual(await fs.readFile(file),await fixture(next.key,'base'))
 refresh.stop()
})
test('Wide map with Land off requests only water for current and next area',async t=>{
 const dir=await folder(t),calls=[]
 const service=land(dir,async(key,name)=>{calls.push(name);return fixture(key,name)})
 await until(()=>{service.read(here,true);return calls.length===2})
 await until(()=>service.read(next,true).complete)
 assert.deepEqual(calls,['water','water'])
 assert.ok(service.read(here,true).dates.water)
 service.stop()
})
