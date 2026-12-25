'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const {setTimeout:delay}=require('node:timers/promises')
const ttl=30*86400000
const quota=512*1024*1024
const groups=[
 ['land-v1',/^\d+(?:\.\d+)?_\d+(?:\.\d+)?-((base|water|detail|names|shade)\.png|names\.json)$/],
 ['chart-v1',/^\d+(?:\.\d+)?_\d+(?:\.\d+)?-(areas|lines|piers|rocks|shoals|soundings)\.json$/],
 ['buddy-coast-v1',/^\d+(?:\.\d+)?_\d+(?:\.\d+)?\.json$/],
 ['',/^limits-\d+(?:\.\d+)?_\d+(?:\.\d+)?\.xml$/]
]
async function cacheFiles(dir){
 const list=[]
 for(const [folder,pattern] of groups){
   const base=path.join(dir,folder)
   for(const name of await fs.readdir(base).catch(()=>[])){
     if(!pattern.test(name))continue
     const file=path.join(base,name)
     const stat=await fs.lstat(file).catch(()=>null)
     if(stat?.isFile())list.push({file,at:stat.mtimeMs,size:stat.size})
   }
 }
 return list
}
async function prune(dir,limit=quota){
 const list=await cacheFiles(dir)
 let total=list.reduce((s,f)=>s+f.size,0)
 for(const f of list.sort((a,b)=>a.at-b.at)){
   if(total<=limit)break
   await fs.unlink(f.file)
   total-=f.size
 }
}
let writes=Promise.resolve()
function store(dir,file,body){
 const task=writes.then(async()=>{
   await fs.mkdir(path.dirname(file),{recursive:true})
   await fs.writeFile(file+'.tmp',body)
   await fs.rename(file+'.tmp',file)
   await prune(dir)
 })
 writes=task.catch(()=>{})
 return task
}
// Local policy, not a published provider quota. Serialize across views.
let queue=Promise.resolve(),next=0
function schedule(signal,fn){
 const task=queue.then(async()=>{
   signal.throwIfAborted()
   if(next-Date.now()>10000)throw Error('Map service cooling down')
   await delay(Math.max(0,next-Date.now()),undefined,{signal})
   next=Date.now()+1000
   return fn()
 })
 queue=task.catch(()=>{})
 return task
}
function backoff(response){
 if(![429,503,504].includes(response.status))return
 const raw=response.headers.get('retry-after')
 const until=Number(raw)>0?Date.now()+Number(raw)*1000:Date.parse(raw)
 next=Math.max(next,Date.now()+60000,until||0)
}
module.exports={cacheFiles,store,ttl,prune,schedule,backoff}
