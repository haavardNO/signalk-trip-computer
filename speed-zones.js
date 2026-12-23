'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const {ttl,store,backoff,schedule}=require('./map-storage')
const calendar=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Oslo',day:'2-digit',month:'2-digit'})
function day(value){
  const [d,m]=value.split(/[./]/).map(Number)
  if(!(m>=1&&m<=12&&d>=1&&d<=new Date(Date.UTC(2024,m,0)).getUTCDate()))throw Error('Invalid period')
  return 100*m+d
}
function parse(xml){
  if(!xml.trimEnd().endsWith('</wfs:FeatureCollection>')||xml.includes('ExceptionReport')||/ next="/.test(xml))throw Error('Incomplete speed zones')
  const zones=[]
  for(const part of xml.split('<gml:featureMember>').slice(1)){
    const get=k=>part.split('<ms:'+k+'>')[1]?.split('</ms:'+k+'>')[0]?.trim()
    if(!part.includes('<ms:layer_754 ')||!part.includes('srsName="EPSG:4326"'))throw Error('Unexpected WFS layer')
    const speed=Number(get('hastighet'))
    const supported=get('gjelderforfartoytype')==='fritidsfartøyUnder24m'&&!get('annen_regulering')&&speed>0&&speed<100
    const from=day(get('periodegyldigfra')),to=day(get('periodegyldigtil'))
    const raw=get('buffersone_meter')
    const buffer=raw==='Ingen sone angitt'?0:Number(raw)
    if(!raw||!Number.isFinite(buffer)||buffer<0)throw Error('Invalid buffer')
    const polygons=part.split('<gml:Polygon>').slice(1)
    if(!polygons.length)throw Error('Missing polygon')
    for(const polygon of polygons){
      const rings=[]
      let south=90,north=-90,west=180,east=-180
      for(const match of polygon.matchAll(/<gml:posList srsDimension="2">([^<]+)<\/gml:posList>/g)){
        const pts=match[1].trim().split(/\s+/).map(Number)
        if(pts.length<8||pts.length%2||pts[0]!==pts.at(-2)||pts[1]!==pts.at(-1))throw Error('Invalid ring')
        for(let i=0;i<pts.length;i+=2){
          const y=pts[i],x=pts[i+1]
          if(!(y>=-90&&y<=90&&x>=-180&&x<=180))throw Error('Invalid coordinates')
          south=Math.min(y,south);north=Math.max(y,north)
          west=Math.min(x,west);east=Math.max(x,east)
        }
        rings.push(pts)
      }
      if(!rings.length||rings.length!==polygon.split('<gml:LinearRing>').length-1)throw Error('Missing rings')
      zones.push({area:get('gjelderfor'),buffer,rings,south,north,west,east,from,to,speed:supported?speed:null,source:get('forskriftlenke')})
    }
  }
  return zones
}
const metre=111195,margin=15,horizon=500
const localRule='https://lovdata.no/dokument/LF/forskrift/2022-01-27-146'
const stateRule='https://lovdata.no/dokument/SF/forskrift/2021-12-16-3622'
// In Arendal the 100 m attribute appears on the outer limit as well as
// the summer inshore zone. Use the supplied polygons, never buffer them twice.
function arendal(z){
  if(z.area!=='Arendal'||z.buffer!==100||![localRule,stateRule].includes(z.source))return false
  if(z.speed===5&&z.from===501&&z.to===831)return true
  return z.from===101&&z.to===1231&&(z.speed===30||z.speed===5&&z.source===localRule)
}

const coastCache=new WeakMap()
function landRings(paths){
  if(coastCache.has(paths))return coastCache.get(paths)
  const polygons=paths.map(path=>path.split('M').slice(1).map(ring=>{
    const points=ring.slice(0,-1).split(/[ ,]/).map(Number)
    if(points.length<6||points.length%2||!points.every(Number.isFinite))throw Error('Invalid coastline')
    return points
  }))
  coastCache.set(paths,polygons)
  return polygons
}

// Ray crossing in metres, east and south positive. Keep crossings in order
// so a short zone or island cannot disappear between two sampled positions.
function scan(rings,originX,originY,kx,ky,dx,dy,reach,geo){
  let inside=false,nearest=Infinity
  const cuts=[]
  // WFS stores latitude, longitude. Cached land stores x, y.
  const ix=geo?1:0,iy=1-ix
  for(const p of rings){
    let x=(p.at(ix-2)-originX)*kx,y=(p.at(iy-2)-originY)*ky
    let side=x*dy-y*dx
    for(let i=0;i<p.length;i+=2){
      const u=(p[i+ix]-originX)*kx,v=(p[i+iy]-originY)*ky
      const next=u*dy-v*dx
      const a=u-x,b=v-y
      if((side>0)!==(next>0)){
        const f=side/(side-next)
        const d=(x+f*a)*dx+(y+f*b)*dy
        if(d>=0){
          inside=!inside
          if(d<=reach)cuts.push(d)
        }
      }
      const f=Math.max(0,Math.min(1,-(a*x+b*y)/(a*a+b*b||1)))
      nearest=Math.min(nearest,(x+a*f)**2+(y+b*f)**2)
      x=u;y=v;side=next
    }
  }
  return {inside,nearest:Math.sqrt(nearest),cuts}
}

function currentZone(active){
  let best=null
  for(const z of active){
    if(!z.speed||z.buffer&&!arendal(z))return null
    if(!best||z.speed<best.speed)best=z
  }
  return best
}
function lookup(zones,{latitude,longitude},date=new Date(),{coast,course,range=horizon}={}){
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return null
  const today=day(calendar.format(date)),summer=today>=501&&today<=831
  const unit=metre*Math.cos(latitude*Math.PI/180)
  const angle=Number.isFinite(course)?course*Math.PI/180:0
  const dx=Math.sin(angle),dy=-Math.cos(angle)
  const covered=Array.isArray(coast?.paths)&&Number.isFinite(coast.x)&&Number.isFinite(coast.y)
    &&Math.max(Math.abs(coast.x),Math.abs(coast.y))<=2000-horizon-120
  let reach=covered&&Number.isFinite(course)?Math.min(range,horizon):0
  let shore=Infinity
  if(covered){
    let polygons
    try{polygons=landRings(coast.paths)}catch{return null}
    for(const rings of polygons){
      const hit=scan(rings,coast.x,coast.y,1,1,dx,dy,reach,false)
      if(hit.inside||hit.nearest<1)return null
      shore=Math.min(shore,hit.nearest)
      for(const d of hit.cuts)reach=Math.min(reach,d)
    }
  }
  const active=new Set(),events=[]
  let nearSpeed=Infinity
  const extent=Math.max(margin,reach)
  for(const z of zones){
    if(latitude<z.south-extent/metre||latitude>z.north+extent/metre||
       longitude<z.west-extent/unit||longitude>z.east+extent/unit)continue
    if(z.from<=z.to?today<z.from||today>z.to:today<z.from&&today>z.to)continue
    const hit=scan(z.rings,longitude,latitude,unit,-metre,dx,dy,reach,true)
    if(hit.inside)active.add(z)
    if(hit.nearest<=margin)nearSpeed=Math.min(nearSpeed,z.speed||0)
    for(const d of hit.cuts)events.push({d,z})
  }
  const best=currentZone(active)
  if(!best||best.buffer&&!covered)return null
  const result={speed:best.speed,source:best.source}
  // The land layer may omit visible rocks. It can flag a conflict, never
  // promote a mapped 5 kn area to 30 kn (e.g. inner harbour or river).
  const inshore=summer&&arendal(best)&&shore<=100+margin
  if(nearSpeed<best.speed||inshore&&best.speed>5)return {speed:null,uncertain:true}
  if(nearSpeed===best.speed||inshore&&shore>=100-margin||shore<margin)result.uncertain=true
  if(!reach||result.uncertain)return result
  events.sort((a,b)=>a.d-b.d)
  for(let i=0;i<events.length;){
    const distance=events[i].d
    if(distance>=reach)break
    do{
      const {z}=events[i++]
      if(!active.delete(z))active.add(z)
    }while(i<events.length&&events[i].d-distance<0.01)
    const next=currentZone(active)
    if(!next)break
    if(next.speed<best.speed){
      result.ahead={speed:next.speed,metres:Math.max(10,Math.round(distance/10)*10)}
      break
    }
  }
  return result
}
function speedZones(dir){
  let tile,busy=false,controller,stopped=false
  const retry=new Map()
  async function load(key,lat,lon){
    busy=true
    const file=path.join(dir,'limits-'+key+'.xml')
    try{
      const stored=await fs.stat(file).catch(()=>null)
      if(stored&&Date.now()-stored.mtimeMs<86400000){
        const zones=parse(await fs.readFile(file,'utf8'))
        tile={key,zones,at:stored.mtimeMs}
        return
      }
      if(stopped)return
      controller=new AbortController()
      controller.timer=setTimeout(()=>controller.abort(),25000)
      const bbox=[lat-.05,lon-.1,lat+.05,lon+.1,'EPSG:4326'].join(',')
      const response=await schedule(controller.signal,()=>fetch('https://services.kystverket.no/wfs.ashx?service=WFS&request=GetFeature&version=1.1.0&typeName=layer_754&srsName=EPSG:4326&bbox='+bbox,{signal:controller.signal}))
      backoff(response)
      if(!response.ok)throw Error('Speed zone request failed')
      const chunks=[]
      let size=0
      for await(const chunk of response.body){
        size+=chunk.length
        if(size>32000000)throw Error('Speed zone response too large')
        chunks.push(chunk)
      }
      const xml=Buffer.concat(chunks).toString()
      tile={key,zones:parse(xml),at:Date.now()}
      await store(dir,file,xml)
    }catch{retry.set(key,Date.now()+60000)}
    finally{clearTimeout(controller?.timer);busy=false}
  }
  return {
    stop(){stopped=true;controller?.abort()},
    read(fix,t,own,coast){
      const fresh=sample=>Number.isFinite(sample?.at)&&Math.abs(t-sample.at)<=3
      if(!fix?.value||!fresh(fix))return null
      const {latitude,longitude}=fix.value
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude<57||latitude>72||longitude<4||longitude>32)return null
      const lat=Math.round(latitude*10)/10,lon=Math.round(longitude*5)/5
      const key=lat+'_'+lon
      if(tile?.key===key&&Date.now()-tile.at<86400000){
        const moving=fresh(own?.speed)&&own.speed.value>0.5&&fresh(own.course)
        const course=moving?own.course.value:null
        const range=Math.min((.05-Math.abs(latitude-lat))*metre,
          (.1-Math.abs(longitude-lon))*metre*Math.cos(latitude*Math.PI/180))
        return lookup(tile.zones,fix.value,new Date(t*1000),{
          coast:Date.now()-coast?.at<ttl?coast:null,course,range
        })
      }
      if(!busy&&!(Date.now()<retry.get(key)))void load(key,lat,lon)
      return null
    }
  }
}
module.exports={speedZones,lookup,parse}
