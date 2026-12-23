'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const {store,backoff,schedule}=require('./map-storage')
const calendar=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Oslo',day:'2-digit',month:'2-digit'})
function day(value){
  const [d,m]=value.split(/[./]/).map(Number)
  if(!(m>=1&&m<=12&&d>=1&&d<=new Date(Date.UTC(2024,m,0)).getUTCDate()))throw Error('Invalid period')
  return 100*m+d
}
function parse(xml){
  if(!xml.trimEnd().endsWith('</wfs:FeatureCollection>')||xml.includes('ExceptionReport'))throw Error('Incomplete speed zones')
  const zones=[]
  for(const part of xml.split('<gml:featureMember>').slice(1)){
    const get=k=>part.split('<ms:'+k+'>')[1]?.split('</ms:'+k+'>')[0]?.trim()
    if(!part.includes('<ms:layer_754 ')||!part.includes('srsName="EPSG:4326"'))throw Error('Unexpected WFS layer')
    const speed=Number(get('hastighet'))
    const supported=get('gjelderforfartoytype')==='fritidsfartøyUnder24m'&&!get('annen_regulering')&&speed>0&&speed<100
    const from=day(get('periodegyldigfra')),to=day(get('periodegyldigtil'))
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
      zones.push({buffer:Number(get('buffersone_meter'))||0,rings,south,north,west,east,from,to,speed:supported?speed:null,source:get('forskriftlenke')})
    }
  }
  return zones
}
function lookup(zones,{latitude:y,longitude:x},date=new Date()){
  const today=day(calendar.format(date))
  let best=null
  for(const z of zones){
    if(y<z.south||y>z.north||x<z.west||x>z.east)continue
    if(z.from<=z.to?today<z.from||today>z.to:today<z.from&&today>z.to)continue
    let inside=false
    for(const p of z.rings){
      for(let i=2;i<p.length;i+=2){
        const a=p[i-2],b=p[i]
        if((a>y)!==(b>y)&&x<p[i-1]+(y-a)*(p[i+1]-p[i-1])/(b-a))inside=!inside
      }
    }
    if(!inside)continue
    if(!z.speed||z.buffer>0)return null
    if(!best||z.speed<best.speed)best={speed:z.speed,source:z.source}
  }
  return best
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
    read(fix,t){
      if(!fix?.value||t-fix.at>3)return null
      const {latitude,longitude}=fix.value
      if(latitude<57||latitude>72||longitude<4||longitude>32)return null
      const lat=Math.round(latitude*10)/10,lon=Math.round(longitude*5)/5
      const key=lat+'_'+lon
      if(tile?.key===key&&Date.now()-tile.at<86400000)return lookup(tile.zones,fix.value)
      if(!busy&&!(Date.now()<retry.get(key)))void load(key,lat,lon)
      return null
    }
  }
}
module.exports={speedZones,lookup,parse}
