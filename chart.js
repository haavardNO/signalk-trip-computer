'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const {store,ttl}=require('./map-storage')
const {request,parse}=require('./coast')
const types={areas:'Dybdeareal',lines:'Dybdekurve',piers:'KaiBrygge',shoals:'Grunne',rocks:'Skjær',soundings:'Dybdepunkt'}
const crs='urn:ogc:def:crs:EPSG::4326'
function project(coords,lat,lon){
 const [a,b]=coords
 if(coords.length!==2||!(a>=-90&&a<=90&&b>=-180&&b<=180))throw Error('Invalid point')
 return [Math.round((b-lon)*1111950*Math.cos(lat*Math.PI/180))/10,Math.round((lat-a)*1111950)/10]
}
function feature(type,xml,lat,lon){
 const number=key=>{
   const raw=xml.split('<app:'+key+'>')[1]?.split('<')[0].trim()
   if(!raw||!Number.isFinite(+raw))throw Error('Missing depth')
   return +raw
 }
 if(!xml.includes(crs))throw Error('Wrong CRS')
 if(type==='areas'){
   const lo=number('minimumsdybde'),hi=number('maksimumsdybde')
   if(hi<lo)throw Error('Invalid depth interval')
   const color=hi<=2?'#844755':lo<2?'#68556c':lo<5?'#23646e':lo<10?'#185073':lo<20?'#103451':'#092339'
   const [d]=parse(xml,1,lat,lon)
   return d?[color,d]:null
 }
 if(type==='lines'||type==='piers'){
   const values=xml.match(/<gml:posList>([^<]+)<\/gml:posList>/)?.[1].trim().split(/\s+/).map(Number)
   if(!values||values.length<4||values.length%2||xml.split('<gml:posList>').length!==2)throw Error('Invalid line')
   const parts=[]
   let prev,last
   for(let i=0;i<values.length;i+=2){
     const p=project([values[i],values[i+1]],lat,lon)
     if(prev&&!p.some((v,j)=>Math.min(v,prev[j])>2000||Math.max(v,prev[j])< -2000)){
       if(last!==prev)parts.push('M'+prev)
       parts.push(' '+p)
       last=p
     }
     prev=p
   }
   if(!parts.length)return null
   return type==='lines'?[number('dybde'),parts.join('')]:parts.join('')
 }
 const p=project(xml.match(/<gml:pos>([^<]+)<\/gml:pos>/)?.[1].trim().split(/\s+/).map(Number)||[],lat,lon)
 return [...p,type==='rocks'?0:number('dybde')]
}
async function layer(type,lat,lon,signal,get=request){
 const dy=2001/111195,dx=dy/Math.cos(lat*Math.PI/180)
 const seen=new Set(),items=[]
 async function collect(box,level){
   const read=hits=>get(box,hits,signal,types[type])
   const count=Number((await read(true)).match(/numberMatched="(\d+)"/)?.[1])
   if(!Number.isInteger(count))throw Error('Missing WFS count')
   if(!count)return
   if(count>=1000){
     if(level>=6)throw Error('Too many results')
     const axis=level%2,mid=(box[axis]+box[axis+2])/2
     const a=box.slice(),b=box.slice()
     a[axis+2]=b[axis]=mid
     await collect(a,level+1)
     await collect(b,level+1)
     return
   }
   const xml=await read(false)
   const members=xml.match(/<wfs:member>[\s\S]*?<\/wfs:member>/g)||[]
   if(members.length!==count)throw Error('Incomplete layer')
   for(const member of members){
     const id=member.match(/gml:id="([^"]+)"/)?.[1]
     if(!id||!member.includes('<app:'+types[type]+' '))throw Error('Wrong layer')
     if(seen.has(id))continue
     seen.add(id)
     const item=feature(type,member,lat,lon)
     if(item)items.push(item)
   }
 }
 await collect([lat-dy,lon-dx,lat+dy,lon+dx],0)
 if(type==='soundings')items.sort((a,b)=>a[2]-b[2])
 return items
}
function valid(type,items){
 const line=s=>typeof s==='string'&&/^M[0-9MZ .,-]+$/.test(s)
 return Array.isArray(items)&&items.every(v=>type==='piers'?line(v):Array.isArray(v)&&(
 type==='areas'?/^#[a-f0-9]{6}$/.test(v[0])&&line(v[1]):
 type==='lines'?Number.isFinite(v[0])&&line(v[1]):v.length===3&&v.every(Number.isFinite)))
}
function chart(dir,get=request){
 const folder=path.join(dir,'chart-v1'),tiles=new Map()
 let active,stopped=false
 function cell(lat,lon){
   const id=lat+'_'+lon
   if(tiles.has(id))return tiles.get(id)
   const tile={id,lat,lon,values:{},dates:{},retry:{},disk:false}
   tiles.set(id,tile)
   if(tiles.size>5)tiles.delete(tiles.keys().next().value)
   void Promise.all(Object.keys(types).map(async type=>{
     try{
       const file=path.join(folder,id+'-'+type+'.json')
       const items=JSON.parse(await fs.readFile(file,'utf8'))
       if(valid(type,items)){
         tile.dates[type]=(await fs.stat(file)).mtimeMs
         tile.values[type]=items
       }
     }catch{}
   })).then(()=>{tile.disk=true})
   return tile
 }
 async function download(tile,type){
   const ctrl=new AbortController()
   active=ctrl
   const timer=setTimeout(()=>ctrl.abort(),90000)
   try{
     const items=await layer(type,tile.lat,tile.lon,ctrl.signal,get)
     if(stopped)return
     const file=path.join(folder,tile.id+'-'+type+'.json')
     await store(dir,file,JSON.stringify(items))
     tile.dates[type]=Date.now()
     tile.values[type]=items
   }catch{tile.retry[type]=Date.now()+60000}
   finally{clearTimeout(timer);active=null}
 }
 return {
   stop(){stopped=true;active?.abort()},
   read(m,known){
     if(!m||stopped)return m
     const [lat,lon]=m.key.split('_').map(Number)
     const tile=cell(lat,lon),queue=[tile]
     const n=-m.y/1111.95,e=m.x/(2223.9*Math.cos(lat*Math.PI/180))
     if(Math.max(Math.abs(n),Math.abs(e))>.3){
       queue.push(Math.abs(n)>Math.abs(e)?cell(Math.round(lat*100+Math.sign(n))/100,lon):cell(lat,Math.round(lon*50+Math.sign(e))/50))
     }
     for(const t of queue){
       if(active||!t.disk)break
       const type=Object.keys(types).find(k=>(!t.values[k]||Date.now()-t.dates[k]>=ttl)&&!(t.retry[k]>Date.now()))
       if(type)void download(t,type)
     }
     const received=typeof known==='string'&&known.startsWith(m.key+':')?known.slice(m.key.length+1).split(','):[]
     const {soundings,...layers}=Object.fromEntries(Object.entries(tile.values).filter(([name])=>!received.includes(name+'@'+tile.dates[name])))
     const keys=Object.keys(tile.values).sort()
     const revision=m.key+':'+keys.map(k=>k+'@'+tile.dates[k]).join(',')
     const oldest=Math.min(m.at||Date.now(),...Object.values(tile.dates))
     return {...m,revision,oldest,stale:Date.now()-oldest>=ttl,complete:keys.length===6,...(revision===known?{}:{soundings,layers})}
   }
 }
}
module.exports={chart,layer}
