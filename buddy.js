'use strict'
const rad=Math.PI/180
const ownOrientationMaxAge=20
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
function vesselId(raw){
  const id=String(raw??'').trim().replace(/^vessels\./,'')
  return /^\d{9}$/.test(id)?'urn:mrn:imo:mmsi:'+id:id
}
const p2p=u=>u?.source?.label==='signalk-p2p'||u?.source?.type==='p2p'||/^signalk-p2p(?:[.:]|$)/.test(u?.$source||'')
function discover(app,t){
  const found=new Map()
  const self=vesselId(app.selfId||app.selfContext||app.getPath?.('self'))
  for(const [id,v] of Object.entries(app.getPath?.('vessels')||{})){
    if(id==='self'||vesselId(id)===self||!/^[-a-zA-Z0-9_:]{1,128}$/.test(id))continue
    const pos=v?.navigation?.position
    if(!pos)continue
    const sources=[pos,...Object.entries(pos.values||{}).map(([key,x])=>({...x,$source:key}))]
    if(!sources.some(x=>{
      const age=t-Date.parse(x.timestamp)/1000
      return p2p(x)&&valid(x.value)&&age>=-3&&age<=60
    }))continue
    const name=v.name?.value??v.name
    found.set(id,typeof name==='string'?name.trim().slice(0,64):'')
  }
  return found
}
function buddySchema(app,items){
  const choices=discover(app,Date.now()/1000)
  const options=app.readPluginOptions?.()?.configuration?.buddies||[]
  const ids=[...choices.keys()]
  for(const b of options)if(b.detected&&b.detected!=='manual'&&!ids.includes(b.detected))ids.push(b.detected)
  const {id,...common}=items.properties
  const detected={type:'string',title:'Available P2P boats',default:'manual',enum:['manual',...ids],
    enumNames:['Enter MMSI or Signal K ID',...ids.map(k=>(choices.has(k)?choices.get(k)||'P2P':'Offline')+' · '+k.replace(/^urn:mrn:imo:mmsi:/,''))]}
  const oneOf=[{properties:{detected:{enum:['manual']},id},required:['id']}]
  if(ids.length)oneOf.push({properties:{detected:{enum:ids}}})
  return {type:'object',properties:{detected,...common},dependencies:{detected:{oneOf}}}
}
const dockSensors=new Map([
  ['environment.depth.belowTransducer','depth'],
  ['environment.depth.belowKeel','keel'],
  ['environment.wind.angleTrueWater','trueAngle'],
  ['environment.wind.angleApparent','apparentAngle'],
  ['environment.wind.speedTrue','wind'],
  ['environment.wind.speedApparent','apparent'],
  ['environment.water.temperature','water']
])
class Radar{
  constructor(list,self){
    this.own={}
    this.track=[]
    this.targets=new Map()
    for(const {id,detected,name,model} of list){
      const key=vesselId(detected&&detected!=='manual'?detected:id)
      if(!/^[a-zA-Z0-9_:-]{1,128}$/.test(key)||key==='self'||key===vesselId(self)||(/^\d+$/.test(key))||this.targets.has(key))throw Error('Buddy Radar: enter a unique remote vessel ID')
      this.targets.set(key,{id:key,name:String(name||'').trim().slice(0,64),model,history:[],rpm:new Map()})
    }
  }
  subscribe(app,unsubs,now){
    for(const [key,target] of this.targets){
      const context='vessels.'+key
      if(!target.name){
        const name=app.getPath?.('vessels.'+key+'.name')
        target.name=typeof name==='string'?name:''
      }
      app.subscriptionmanager.subscribe({context,sourcePolicy:'all',subscribe:['navigation.position','navigation.speedOverGround','navigation.courseOverGroundTrue','propulsion.*.revolutions','name',...dockSensors.keys()].map(path=>({path,policy:'instant'}))},
        unsubs,e=>app.setPluginError(String(e)),delta=>{
          if(delta.context!==context)return
          const receivedAt=now()
          for(const u of delta.updates||[]){
            if(!p2p(u))continue
            const at=Date.parse(u.timestamp)/1000
            if(!Number.isFinite(at)||at>now()+3||at<now()-60)continue
            for(const {path,value} of u.values||[]){
              if(path==='name'&&typeof value==='string')target.receivedName=value.slice(0,64)
              else this.input(target,path,value,at,receivedAt)
            }
          }
        })
    }
  }
  input(target,path,v,at,receivedAt=at){
    const sensor=dockSensors.get(path)
    if(sensor){
      if(at<target[sensor]?.at)return
      const angle=sensor.endsWith('Angle')
      const validReading=Number.isFinite(v)&&(angle?Math.abs(v)<=2*Math.PI:v>=0)
      target[sensor]={at,value:validReading?v:null}
      if(validReading&&(sensor==='depth'||sensor==='keel')){
        const points=target[sensor+'History']??=[]
        if(points.at(-1)?.at===at)points.pop()
        points.push({at,value:v})
        while(points.length>900||points[0].at<at-90)points.shift()
      }
      return
    }
    const engine=/^propulsion\.([a-zA-Z0-9_-]{1,64})\.revolutions$/.exec(path)?.[1]
    if(engine&&target.rpm){
      if((target.rpm.has(engine)||target.rpm.size<16)&&!(at<target.rpm.get(engine)?.at))
        target.rpm.set(engine,{at,value:Number.isFinite(v)&&v>=0&&v<=200?v*60:null})
      return
    }
    const field={'navigation.position':'pos','navigation.headingTrue':'heading','navigation.courseOverGroundTrue':'course','navigation.speedOverGround':'speed'}[path]
    if(!field||at<target[field]?.at)return
    const value=field==='pos'?(valid(v)?v:null):Number.isFinite(v)&&v>=0?(field==='speed'?v*3600/1852:v/rad%360):null
    if(target!==this.own&&field==='speed'){
      if(value==null||value>.3)target.stillSince=null
      else if(target.stillSince==null||at-target.speed.at>15)target.stillSince=at
    }
    if(target!==this.own&&field==='pos'&&value&&(!target.pos||at>target.pos.at)){
      const interval=receivedAt-target.positionReceivedAt
      if(interval>60)target.positionIntervals=[]
      else if(interval>0)target.positionIntervals=[...(target.positionIntervals||[]).slice(-4),interval]
      target.positionReceivedAt=receivedAt
    }
    target[field]={value,at}
    if(target===this.own&&field==='pos'){
      if(!value){this.track=[];return}
      if(this.track.at(-1)?.at===at)this.track.pop()
      this.track.push({value,at})
      while(this.track.length>400||this.track[0].at<at-70)this.track.shift()
    }
  }
  ownAt(at){
    const i=this.track.findIndex(p=>p.at>=at)
    const a=i<0?this.track.at(-1):this.track[i-1],b=this.track[i]
    if(a&&b&&b.at-a.at<=10){
      const f=(at-a.at)/(b.at-a.at)
      return {latitude:a.value.latitude+f*(b.value.latitude-a.value.latitude),
        longitude:(a.value.longitude+f*((b.value.longitude-a.value.longitude+540)%360-180)+540)%360-180}
    }
    return [a,b].find(p=>p&&Math.abs(at-p.at)<=1)?.value
  }
  dock(t){
    return Array.from(this.targets.values(),b=>{
      const sample=key=>{
        const m=b[key]
        if(m?.value==null||t-m.at>15)return null
        return {value:m.value,at:m.at,age:Math.max(0,Math.round(t-m.at))}
      }
      const keel=sample('keel')
      const depth=keel||sample('depth')
      const history=keel?b.keelHistory:b.depthHistory
      const depths=depth?history.filter(p=>p.at>=t-90).map(p=>[p.at-t,p.value]):[]
      const speed=sample('speed')
      const stationary=speed&&b.stillSince!=null&&speed.at-b.stillSince>=30
      const trueWind=sample('wind')
      const wind=trueWind||sample('apparent')
      const angle=sample(trueWind?'trueAngle':'apparentAngle')
      const windFrom=wind?.value>0&&angle&&Math.abs(wind.at-angle.at)<=5
        ?(angle.value/rad+360)%360:null
      const pos=sample('pos')
      const paired=pos&&this.ownAt(pos.at)
      const range=paired?relative(paired,pos.value).distance:null
      return {id:b.id,name:b.name||b.receivedName||b.id,model:b.model,
        depth,depths,underKeel:!!keel,wind,windFrom,trueWind:!!trueWind,
        water:sample('water'),speed,stationary,range,fixAge:pos?.age}
    })
  }
  read(t){
    const fresh=(m,ttl)=>m&&t-m.at<=ttl?m.value:null
    const own=fresh(this.own.pos,10)
    const ownSpeed=fresh(this.own.speed,10)
    const ownCourse=ownSpeed>.5?fresh(this.own.course,ownOrientationMaxAge):null
    // Align normal GPS sampling lag with the P2P estimate without extending a dropout.
    const ownLimit=3 // One GPS sampling interval plus the two-second dashboard refresh.
    const ownLag=own?Math.max(0,t-this.own.pos.at):0
    const ownAligned=own!=null&&ownCourse!=null&&Math.abs(this.own.course.at-this.own.pos.at)<=2
      &&Math.abs(this.own.speed.at-this.own.pos.at)<=2
    const ownNow=ownLag>0&&ownAligned?project(own,ownSpeed,ownCourse,Math.min(ownLimit,ownLag)):own
    const boats=Array.from(this.targets.values(),b=>{
      const age=b.pos?Math.max(0,Math.round(t-b.pos.at)):null
      const h=b.history
      while(h.length&&h[0].at<t-120)h.shift()
      const rpm=Array.from(b.rpm,([id,sample])=>({id,value:fresh(sample,60)})).filter(x=>x.value!=null)
      const info={rpm,rangeHistory:h.map(p=>[p.at-t,p.distance]),id:b.id,name:b.name||b.receivedName||b.id.replace(/^urn:mrn:imo:mmsi:/,''),model:b.model,age}
      const intervals=(b.positionIntervals||[]).slice().sort((a,b)=>a-b)
      if(intervals.length&&t-b.positionReceivedAt<=60){
        const duration=intervals.reduce((sum,n)=>sum+n,0)
        if(t-b.positionReceivedAt<=Math.max(5,3*duration/intervals.length))
          info.positionHz=intervals.length/duration
        const mid=Math.floor(intervals.length/2)
        info.positionInterval=(intervals[mid]+intervals[Math.floor((intervals.length-1)/2)])/2
      }
      const pos=fresh(b.pos,60)
      if(!own||!pos)return info
      const fix=relative(ownNow,pos)
      const speed=fresh(b.speed,60)
      const course=speed>.5?fresh(b.course,60):null
      const elapsed=Math.max(0,t-b.pos.at)
      const courseAligned=course!=null&&Math.abs(b.course.at-b.pos.at)<=5
      const canProject=courseAligned&&Math.abs(b.speed.at-b.pos.at)<=5
      const estimate=canProject&&elapsed>0
      // Stop both display vectors together if either moving fix reaches its limit.
      if((canProject||speed===0)&&(ownAligned||ownSpeed===0))
        info.motionSeconds=Math.max(0,Math.min(2.25,30-elapsed,ownLimit-ownLag))
      const predicted=estimate?relative(ownNow,project(pos,speed,course,Math.min(30,elapsed))):fix
      // Project both vessels from their own fixes. Keep this separate from measured history.
      const aligned=elapsed<=30&&speed!=null&&Math.abs(b.speed.at-b.pos.at)<=5
      if(aligned&&ownSpeed!=null&&(speed===0||courseAligned)
          &&(ownSpeed===0||ownCourse!=null)){
        const futureOwn=project(own,ownSpeed,ownCourse??0,300+t-this.own.pos.at)
        const futureBuddy=project(pos,speed,course??0,300+elapsed)
        info.distanceInFiveMinutes=relative(futureOwn,futureBuddy).distance
      }
      const paired=this.ownAt(b.pos.at)
      if(paired&&(!h.length||b.pos.at-h.at(-1).at>=2))h.push({at:b.pos.at,distance:relative(paired,pos).distance})
      info.rangeHistory=h.map(p=>[p.at-t,p.distance])
      const baseline=h.find(p=>p.at>=b.pos.at-60)
      const span=baseline?h.at(-1).at-baseline.at:0
      const change=span?h.at(-1).distance-baseline.distance:0
      const rate=span>=10&&t-h.at(-1).at<=30?change*60/span:null
      const trend=rate==null?null:Math.abs(change)<8?'steady':change<0?'closer':'away'
      const speedDiff=elapsed<=30&&speed!=null&&ownSpeed!=null?speed-ownSpeed:null
      const courseDiff=elapsed<=30&&course!=null&&ownCourse!=null?(course-ownCourse+540)%360-180:null
      return {...info,...predicted,speed,course,trend,rate,span,speedDiff,courseDiff,estimated:estimate,held:elapsed>30,
        fix:estimate?fix:undefined}
    })
    return {own:!!own,speed:ownSpeed,course:ownCourse,heading:fresh(this.own.heading,ownOrientationMaxAge),boats}
  }
}
module.exports={Radar,relative,discover,buddySchema}

// Map traffic uses reported positions, independent of Buddy Radar predictions.
function traffic(app,own,t,mode,targets=new Map()){
  if(!valid(own))return []
  const vessels=app.getPath?.('vessels')||{}
  const self=vesselId(app.selfId||app.selfContext||app.getPath?.('self'))
  const mmsi=v=>vesselId(v?.mmsi?.value??v?.mmsi)
  const mine=mmsi(vessels[self]||vessels.self)||vesselId(app.getSelfPath?.('mmsi')?.value??app.getSelfPath?.('mmsi'))
  const found=new Map()
  const samples=p=>p?[p,...Object.entries(p.values||{}).map(([key,x])=>({...x,$source:key}))]:[]
  for(const [id,v] of Object.entries(vessels)){
    const key=mmsi(v)||vesselId(id)
    if(id==='self'||vesselId(id)===self||key===mine||key===self)continue
    const nav=v?.navigation
    for(const p of samples(nav?.position)){
      const peer=p2p(p)
      const meta=p.source||app.getPath?.('sources.'+p.$source)
      const ais=!peer&&(/ais|vdm/i.test([p.$source,meta?.label,meta?.type,meta?.sentence].join(' '))||
        [129038,129039,129040].includes(Number(meta?.pgn)))
      if(peer?mode==='ais':!ais||mode==='p2p')continue
      const age=t-Date.parse(p.timestamp)/1000
      if(!valid(p.value)||!(age>=-3&&age<=(peer?60:180)))continue
      const fix=relative(own,p.value)
      if(fix.distance>6000)continue
      const previous=found.get(key)
      const both=previous&&(previous.both||previous.peer!==peer)
      if(previous&&previous.age<=age){previous.both=both;continue}
      const reading=field=>samples(nav[field]).find(s=>s.$source===p.$source&&Number.isFinite(s.value)&&s.value>=0&&Math.abs(t-Date.parse(s.timestamp)/1000)<=30)?.value
      const speed=reading('speedOverGround'),course=reading('courseOverGroundTrue')
      const buddy=targets.get(key)||targets.get(vesselId(id))
      const name=buddy?.name||v.name?.value||v.name||buddy?.receivedName
      const heading=reading('headingTrue')
      found.set(key,{id:key,buddyId:buddy?.id,...fix,age,peer,both:!!both,model:buddy?.model,
        heading:heading!=null&&heading<2*Math.PI?heading/rad:null,
        name:typeof name==='string'?name.replace(/[@ ]+$/,'').trim().slice(0,32):'',
        speed:speed==null?null:speed*3600/1852,course:course==null?null:course/rad})
    }
  }
  return [...found.values()].sort((a,b)=>a.distance-b.distance).slice(0,150)
}
module.exports.traffic=traffic
