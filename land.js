'use strict'
const path=require('node:path')
const fs=require('node:fs/promises')
const {ttl,store,schedule,backoff}=require('./map-storage')
const layers={
  base:['N50Arealdekkeflate,N50Vannflate',3000],
  detail:['N50Veger,N50Bygningsflate,N50Bygningspunkt',3000],
  names:['SSR',0],
  water:['N50Vannflate',3000],
  shade:['fjellskygge',2048]
}
const maxBytes=16*1024*1024
function valid(b,n){
  if(n===0){
    try{return b.length<=maxBytes&&JSON.parse(b).every(row=>Array.isArray(row)&&typeof row[0]==='string'&&row.length===4&&row.slice(1).every(Number.isFinite))}
    catch{return false}
  }
  return b.length>=57&&b.length<=maxBytes&&b.toString('hex',0,8)==='89504e470d0a1a0a'&&
    b.toString('ascii',12,16)==='IHDR'&&b.readUInt32BE(16)===n&&b.readUInt32BE(20)===n&&
    b.subarray(-12).toString('hex')==='0000000049454e44ae426082'
}
async function download(key,name,signal){
  if(name==='names')return require('./navigation').places(key,signal)
  const [lat,lon]=key.split('_').map(Number)
  const y=6000/111195,x=y/Math.cos(lat*Math.PI/180)
  const [layer,size]=layers[name]
  const query=new URLSearchParams({SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',LAYERS:layer,
    STYLES:'',CRS:'EPSG:4326',BBOX:[lat-y,lon-x,lat+y,lon+x].join(','),WIDTH:size,HEIGHT:size,FORMAT:'image/png',TRANSPARENT:'TRUE'})
  const response=await schedule(signal,()=>fetch('https://wms.geonorge.no/skwms1/wms.topo?'+query,{signal}))
  backoff(response)
  if(!response.ok||!response.headers.get('content-type')?.startsWith('image/png'))throw Error('No land image')
  const chunks=[]
  let bytes=0
  for await(const chunk of response.body){
    if((bytes+=chunk.length)>maxBytes)throw Error('Oversized land image')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
function land(dir,get=download){
  const folder=path.join(dir,'land-v1')
  const cells=new Map()
  let active,stopped=false
  const file=(key,name)=>path.join(folder,key+'-'+name+(name==='names'?'.json':'.png'))
  function cell(key){
    if(cells.has(key))return cells.get(key)
    const c={key,dates:{},retry:{},ready:false}
    cells.set(key,c)
    if(cells.size>4)cells.delete(cells.keys().next().value)
    Promise.all(Object.entries(layers).map(async([name,[,n]])=>{
      try{
        const f=file(key,name),s=await fs.stat(f)
        if(s.size<=maxBytes&&valid(await fs.readFile(f),n))c.dates[name]=s.mtimeMs
      }catch{}
    })).then(()=>{c.ready=true})
    return c
  }
  async function load(c,name){
    const controller=active=new AbortController()
    const timer=setTimeout(()=>controller.abort(),45000)
    try{
      const b=await get(c.key,name,controller.signal)
      if(stopped||!valid(b,layers[name][1]))throw Error('Invalid land image')
      const f=file(c.key,name)
      await store(dir,f,b)
      c.dates[name]=(await fs.stat(f)).mtimeMs
    }catch{c.retry[name]=Date.now()+60000}
    finally{clearTimeout(timer);active=null}
  }
  return {
    stop(){stopped=true;active?.abort()},
    image(key,name,version){
      const c=cells.get(key)
      if(!c||!Object.hasOwn(layers,name)||!c.dates[name]||String(c.dates[name])!==version)return null
      return file(key,name)
    },
    read(m,waterOnly=false){
      const names=waterOnly?['water']:Object.keys(layers)
      if(stopped||!m)return
      const c=cell(m.key),queue=[c]
      const [lat,lon]=m.key.split('_').map(Number)
      const north=-m.y/1111.95,east=m.x/(2223.9*Math.cos(lat*Math.PI/180))
      if(Math.max(Math.abs(north),Math.abs(east))>.3){
        const next=Math.abs(north)>Math.abs(east)?Math.round(lat*100+Math.sign(north))/100+'_'+lon:
          lat+'_'+Math.round(lon*50+Math.sign(east))/50
        queue.push(cell(next))
      }
      const now=Date.now()
      for(const item of queue){
        if(active||!item.ready)break
        const name=names.find(k=>(!item.dates[k]||now-item.dates[k]>=ttl)&&!(item.retry[k]>now))
        if(name)void load(item,name)
      }
      return {key:c.key,dates:waterOnly?{water:c.dates.water}:{...c.dates},complete:names.every(n=>c.dates[n]),
        stale:names.some(n=>now-c.dates[n]>=ttl),failed:names.some(n=>c.retry[n]>now)}
    }
  }
}
module.exports={land,download,layers}
