'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const {ttl,store,schedule,backoff}=require('./map-storage')
const metre=111195
const cosine=lat=>Math.cos(lat*Math.PI/180)
const crs='urn:ogc:def:crs:EPSG::4326'

function request(bounds,hits,signal,type='Landareal'){
  return schedule(signal,()=>fetchWfs(bounds,hits,signal,type))
}
async function fetchWfs(bounds,hits,signal,type){
  const query=new URLSearchParams({service:'WFS',version:'2.0.0',request:'GetFeature',
    typeNames:'app:'+type,srsName:crs,bbox:bounds.join(',')+','+crs,
    ...(hits?{resultType:'hits'}:{count:'1000'})})
  const response=await fetch('https://wfs.geonorge.no/skwms1/wfs.dybdedata?'+query,{signal})
  backoff(response)
  if(!response.ok)throw Error('WFS '+response.status)
  const chunks=[]
  let size=0
  for await(const chunk of response.body){
    size+=chunk.length
    if(size>16000000)throw Error('Large map response')
    chunks.push(chunk)
  }
  const xml=Buffer.concat(chunks).toString()
  if(!xml.trimEnd().endsWith('</wfs:FeatureCollection>')||/ExceptionReport| next="/.test(xml))throw Error('Incomplete WFS')
  return xml
}

// Clip each closed ring to the local rectangle before rounding to metres.
function clip(points,axis,limit,sign){
  let a=points.at(-1)
  const out=[]
  for(const b of points){
    const inside=p=>sign*(p[axis]-limit)>=0
    if(inside(a)!==inside(b)){
      const f=(limit-a[axis])/(b[axis]-a[axis])
      out.push(a.map((v,i)=>v+f*(b[i]-v)))
    }
    if(inside(b))out.push(b)
    a=b
  }
  return out
}
function parse(xml,count,lat,lon){
  const polygons=[...xml.matchAll(/<gml:Polygon [^>]*>([\s\S]*?)<\/gml:Polygon>/g)]
  if(polygons.length!==count||(xml.match(/<wfs:member>/g)||[]).length!==count)throw Error('WFS count mismatch')
  const paths=[]
  for(const [full,body] of polygons){
    const rings=[...body.matchAll(/<gml:posList>([^<]+)<\/gml:posList>/g)]
    if(!full.includes(crs)||!rings.length||rings.length!==body.split('<gml:LinearRing>').length-1)throw Error('Invalid polygon')
    let d=''
    for(const [,coords] of rings){
      const nums=coords.trim().split(/\s+/).map(Number)
      if(nums.length<8||nums.length%2||nums.some(v=>!Number.isFinite(v))||
        nums[0]!==nums.at(-2)||nums[1]!==nums.at(-1))throw Error('Invalid ring')
      let pts=[]
      for(let i=0;i<nums.length;i+=2)pts.push([(nums[i+1]-lon)*metre*cosine(lat),(lat-nums[i])*metre])
      for(const axis of [0,1])for(const sign of [-1,1])pts=clip(pts,axis,-2000*sign,sign)
      const rounded=pts.map(p=>p.map(Math.round).join(',')).filter((v,i,a)=>v!==a[i-1])
      if(rounded.length>=3)d+='M'+rounded.join(' ')+'Z'
    }
    if(d)paths.push(d)
  }
  return paths
}

function coast(dir,exact=false){
  const folder=path.join(dir,'buddy-coast-v1')
  let current,neighbor,busy=false,controller,stopped=false
  const retries=new Map()
  async function load(key,lat,lon,ahead=false){
    if(busy||stopped||Date.now()<retries.get(key))return
    const install=tile=>{
      if(ahead)neighbor=tile
      else current=tile
      retries.delete(key)
    }
    busy=true
    const file=path.join(folder,key+'.json')
    try{
      let cached
      try{cached=JSON.parse(await fs.readFile(file,'utf8'))}catch{}
      if(cached?.key===key&&Array.isArray(cached.paths)&&cached.paths.every(d=>/^M[0-9MZ ,\-]+Z$/.test(d))){
        cached.at=(await fs.stat(file)).mtimeMs
        install(cached)
        if(Date.now()-cached.at<ttl)return
      }
      if(stopped)return
      controller=new AbortController()
      const signal=controller.signal
      controller.timer=setTimeout(()=>controller.abort(),25000)
      const dy=2001/metre,dx=dy/cosine(lat)
      const bounds=[lat-dy,lon-dx,lat+dy,lon+dx]
      const hits=await request(bounds,true,signal)
      const count=Number(hits.match(/numberMatched="(\d+)"/)?.[1])
      if(!Number.isInteger(count)||count>=1000)throw Error('Unsupported WFS result size')
      const paths=count?parse(await request(bounds,false,signal),count,lat,lon):[]
      const tile={key,lat,lon,paths,at:Date.now()}
      install(tile)
      await store(dir,file,JSON.stringify(tile))
    }catch{retries.set(key,Date.now()+60000)}
    finally{clearTimeout(controller?.timer);busy=false}
  }
  return {
    stop(){stopped=true;controller?.abort()},
    read(pos,known){
      if(!Number.isFinite(pos?.latitude)||!Number.isFinite(pos?.longitude)||pos.latitude<57||pos.latitude>72||pos.longitude<4||pos.longitude>32)return null
      const lat=exact?pos.latitude:Math.round(pos.latitude*100)/100
      const lon=exact?pos.longitude:Math.round(pos.longitude*50)/50
      const key=lat+'_'+lon
      if(current?.key!==key&&neighbor?.key===key){
        const old=current
        current=neighbor
        neighbor=old
      }
      if(current?.key!==key||Date.now()-current.at>=ttl)void load(key,lat,lon)
      else if(!exact){
        // Load the nearest neighboring cell before crossing its boundary.
        const north=(pos.latitude-lat)*100
        const east=(pos.longitude-lon)*50
        if(Math.max(Math.abs(north),Math.abs(east))>.36){
          const vertical=Math.abs(north)>Math.abs(east)
          const a=vertical?Math.round(lat*100+Math.sign(north))/100:lat
          const b=vertical?lon:Math.round(lon*50+Math.sign(east))/50
          const next=a+'_'+b
          if(neighbor?.key!==next)void load(next,a,b,true)
        }
      }
      if(!current)return null
      const x=(pos.longitude-current.lon)*metre*cosine(current.lat)
      const y=(current.lat-pos.latitude)*metre
      if(Math.max(Math.abs(x),Math.abs(y))>2000)return null
      const version=current.key+'@'+current.at
      return {key:current.key,version,at:current.at,x,y,paths:known===version?undefined:current.paths}
    }
  }
}

// Eight overlapping 4 km land cells. Reuse the disk cache and request scheduler.
function surroundings(dir,create=coast){
  const slots=new Map()
  return {
    stop(){for(const item of slots.values())item.stop();slots.clear()},
    read(m,known){
      const [lat,lon]=m.key.split('_').map(Number)
      const tiles=[]
      for(const [i,j] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
        const id=i+','+j
        if(!slots.has(id))slots.set(id,create(dir,true))
        const latitude=+(lat-j*3900/metre).toFixed(6)
        const longitude=+(lon+i*3900/(metre*cosine(lat))).toFixed(6)
        const tile=slots.get(id).read({latitude,longitude})
        if(!tile||tile.key!==latitude+'_'+longitude)continue
        tiles.push({x:(longitude-lon)*metre*cosine(lat),y:(lat-latitude)*metre,
          scale:cosine(lat)/cosine(latitude),paths:tile.paths,at:tile.at,id})
      }
      const version=m.key+':'+tiles.map(t=>t.id+'@'+t.at).join(';')
      return {key:m.key,version,stale:tiles.some(t=>Date.now()-t.at>=ttl),
        tiles:known===version?undefined:tiles}
    }
  }
}
module.exports={coast,parse,request,surroundings}
