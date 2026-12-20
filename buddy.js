'use strict'
const rad=Math.PI/180
const valid=p=>Number.isFinite(p?.latitude)&&Math.abs(p.latitude)<=90&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180
function relative(a,b){
  const p=a.latitude*rad,q=b.latitude*rad,l=(b.longitude-a.longitude)*rad
  const h=Math.sin((q-p)/2)**2+Math.cos(p)*Math.cos(q)*Math.sin(l/2)**2
  const distance=12742000*Math.asin(Math.sqrt(Math.min(1,h)))
  const bearing=(360+Math.atan2(Math.sin(l)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(l))/rad)%360
  return {distance,bearing:distance<1?null:bearing}
}
// Always project from the original fix. Never feed estimates back into history.
function project(pos,speed,course,seconds){
  const d=speed*1852/3600*seconds/6371000
  const lat=pos.latitude*rad,az=course*rad
  const y=Math.asin(Math.max(-1,Math.min(1,Math.sin(lat)*Math.cos(d)+Math.cos(lat)*Math.sin(d)*Math.cos(az))))
  const x=Math.atan2(Math.sin(az)*Math.sin(d)*Math.cos(lat),Math.cos(d)-Math.sin(lat)*Math.sin(y))
  return {latitude:y/rad,longitude:(pos.longitude+x/rad+540)%360-180}
}
class Radar{
  constructor(list,self){
    this.own={}
    this.targets=new Map()
    for(const {id,name,model} of list){
      const key=String(id||'').trim().replace(/^vessels\./,'')
      if(!/^[a-zA-Z0-9_:-]{1,128}$/.test(key)||key==='self'||key===String(self).replace(/^vessels\./,'')||this.targets.has(key))throw Error('Buddy Radar: enter a unique remote vessel ID')
      this.targets.set(key,{id:key,name:String(name||key).slice(0,64),model,history:[]})
    }
  }
  subscribe(app,unsubs,now){
    for(const [key,target] of this.targets){
      const context='vessels.'+key
      app.subscriptionmanager.subscribe({context,sourcePolicy:'all',subscribe:['position','speedOverGround','courseOverGroundTrue'].map(k=>({path:'navigation.'+k,policy:'instant'}))},
        unsubs,e=>app.setPluginError(String(e)),delta=>{
          if(delta.context!==context)return
          for(const u of delta.updates||[]){
            if(u.source?.label!=='signalk-p2p'&&u.source?.type!=='p2p'&&!/^signalk-p2p(?:[.:]|$)/.test(u.$source||''))continue
            const at=Date.parse(u.timestamp)/1000
            if(!Number.isFinite(at)||at>now()+3||at<now()-60)continue
            for(const {path,value} of u.values||[])this.input(target,path,value,at)
          }
        })
    }
  }
  input(target,path,v,at){
    const field={'navigation.position':'pos','navigation.courseOverGroundTrue':'course','navigation.speedOverGround':'speed'}[path]
    if(!field||at<target[field]?.at)return
    const value=field==='pos'?(valid(v)?v:null):Number.isFinite(v)&&v>=0?(field==='speed'?v*3600/1852:v/rad%360):null
    target[field]={value,at}
  }
  read(t){
    const fresh=(m,ttl)=>m&&t-m.at<=ttl?m.value:null
    const own=fresh(this.own.pos,10)
    const boats=Array.from(this.targets.values(),b=>{
      const age=b.pos?Math.max(0,Math.round(t-b.pos.at)):null
      const info={id:b.id,name:b.name,model:b.model,age}
      const pos=fresh(b.pos,60)
      if(!own||!pos){b.history=[];return info}
      const fix=relative(own,pos)
      const speed=fresh(b.speed,60)
      const course=speed>.5?fresh(b.course,60):null
      const elapsed=Math.max(0,t-b.pos.at)
      const estimate=course!=null&&elapsed>0&&Math.abs(b.speed.at-b.pos.at)<=5&&Math.abs(b.course.at-b.pos.at)<=5
      const predicted=estimate?relative(own,project(pos,speed,course,Math.min(30,elapsed))):fix
      const h=b.history
      while(h.length&&h[0].at<b.pos.at-60)h.shift()
      if(!h.length||b.pos.at-h.at(-1).at>=2)h.push({at:b.pos.at,distance:fix.distance})
      const change=h.at(-1).distance-h[0].distance
      const trend=age>15||h.length<3||h.at(-1).at-h[0].at<10?null:Math.abs(change)<8?'steady':change<0?'closer':'away'
      return {...info,...predicted,speed,course,trend,estimated:estimate,held:elapsed>30,
        fix:estimate?fix:undefined}
    })
    return {own:!!own,course:fresh(this.own.speed,10)>.5?fresh(this.own.course,10):null,boats}
  }
}
module.exports={Radar,relative}
