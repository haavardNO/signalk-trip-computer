'use strict'
const knot = 1852 / 3600
const settings = {
  rpm: ['Engine running threshold (RPM)', 300, 1],
  start: ['Start speed (kn)', 1.5, 0.1],
  seconds: ['Time above start speed (s)', 30, 1],
  displacement: ['Alternative departure distance with engine running (m)', 100, 20],
  stop: ['Stop speed (kn)', 0.5, 0],
  radius: ['Stop radius (m)', 50, 5],
  offMinutes: ['Stop delay with engine off (min)', 15, 1],
  onMinutes: ['Stop delay with running engine or unknown RPM (min)', 30, 1],
  timeout: ['Sensor timeout (s)', 10, 2],
  maxSpeed: ['Maximum plausible speed (kn)', 45, 3],
  history: ['Engine pre-roll (s)', 180, 0, 600]
}
const defaults = Object.fromEntries(Object.entries(settings).map(([k,v])=>[k,v[1]]))
function metres(a,b) {
  const rad = Math.PI/180
  const h = Math.sin((a.latitude-b.latitude)*rad/2)**2 +
    Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((a.longitude-b.longitude)*rad/2)**2
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))
}
const validPoint = p => p && Number.isFinite(p.latitude) && Math.abs(p.latitude)<=90 &&
  Number.isFinite(p.longitude) && Math.abs(p.longitude)<=180
const ratio = (n,d) => d>0 ? n/d : null
function empty(t) {
  return {startTime:t,endTime:null,distance:0,fallbackDistance:0,runningTime:0,
    fuelUsed:0,fuelTime:0,rpmSum:0,loadSum:0,loadTime:0,maximumSpeed:0}
}
class Computer {
  constructor(options={}, saved={}) {
    this.c={...defaults,...options}
    this.s={}
    this.trip=saved.trip || null
    this.last=saved.last || null
    this.hold=!!(this.trip && saved.hold)
    this.known=!!this.trip
    this.history=[]
    this.blocked=saved.blocked || false
  }
  save() { return {trip:this.trip,last:this.last,hold:this.hold,blocked:this.blocked} }
  read(key,t) {
    const m=this.s[key]
    return m && t-m.t<=this.c.timeout ? m.v : null
  }
  advance(t) {
    if(this.time==null) this.time=t
    if(t-this.time>this.c.timeout) {
      this.fast=this.still=null
    }
    if(t<=this.time) return
    const from=this.time
    this.time=t
    const a=this.trip || this.pending
    if(!a) return
    const duration=k=>Math.max(0,Math.min(t,(this.s[k]?.t ?? -Infinity)+this.c.timeout)-from)
    const rpm=this.read('rpm',from), fuel=this.read('fuel',from), load=this.read('load',from)
    if(rpm*60>=this.c.rpm) {
      const dt=duration('rpm')
      a.runningTime+=dt
      a.rpmSum+=dt*rpm
      if(load!=null) {
        const seconds=Math.min(dt,duration('load'))
        a.loadSum+=seconds*load
        a.loadTime+=seconds
      }
    }
    if(fuel!=null) {
      a.fuelUsed+=duration('fuel')*fuel
      a.fuelTime+=duration('fuel')
    }
    const speed=this.read('speed',from)
    if(speed>this.c.stop*knot) {
      this.unconfirmed=(this.unconfirmed||0)+duration('speed')*speed
    }
    if(!this.read('pos',t) && this.unconfirmed) {
      a.distance+=this.unconfirmed
      a.fallbackDistance+=this.unconfirmed
      this.unconfirmed=0
    }
  }
  input(t, values={}) {
    this.advance(t)
    const c=this.c
    for(const [key,v] of Object.entries(values)) {
      if(key==='pos') continue
      const max={speed:c.maxSpeed*knot,rpm:200,load:1,fuel:Infinity}[key]
      if(Number.isFinite(v) && v>=0 && v<=max) this.s[key]={v,t}
      else delete this.s[key]
    }
    const continuous=this.read("pos",t)!=null
    let fix=values.pos
    if(validPoint(fix)) {
      const prev=this.s.pos
      if(prev && t-prev.t<=c.timeout && metres(prev.v,fix)>12+(t-prev.t)*c.maxSpeed*knot) fix=null
      else this.s.pos={v:fix,t}
    } else fix=null
    const speed=this.read('speed',t), rpm=this.read('rpm',t)
    const motor=rpm==null ? null : rpm*60>=c.rpm
    const pos=this.read('pos',t)
    if(speed!=null && pos) this.known=true
    if(!this.trip) {
      if(this.blocked) {
        if(speed!=null && speed<=c.stop*knot) this.blocked=false
        else return
      }
      if(speed==null || speed<c.start*knot) this.fast=null
      else this.fast ??= t
      if(!motor && this.fast==null) {
        this.resetPending()
        return
      }
      this.pending ??= empty(t)
      if(pos) this.origin ??= pos
      if(speed>c.stop*knot) this.departure ??= {t,a:{...this.pending}}
      else if(speed!=null && !this.fast) this.departure=null
      // Keep cumulative snapshots so a long warm-up costs at most history seconds.
      if(!c.history || !this.history.length || t-this.history.at(-1).t>=1)
        this.history.push({t,a:{...this.pending},pos})
      while(this.history.length>1 && this.history[1].t<=t-c.history) this.history.shift()

    }
    const a=this.trip || this.pending
    if(speed!=null) a.maximumSpeed=Math.max(a.maximumSpeed,speed)
    if(fix) {
      this.unconfirmed=0
      if(this.base && continuous && (speed==null || speed>c.stop*knot)) {
        const d=metres(this.base.v,fix)
        if(d>=5) {
          a.distance+=d
          this.base=null
        }
      } else this.base=null
      this.base ??= {v:fix,t}
    }
    if(!this.trip) {
      if((this.fast!=null && t-this.fast>=c.seconds) ||
        (motor && fix && this.origin && metres(this.origin,fix)>=c.displacement)) {
        const first=this.departure && this.departure.t<this.history[0].t ?
          this.departure : this.history[0]
        for(const k of ['runningTime','rpmSum','loadTime','loadSum','fuelUsed','fuelTime','distance','fallbackDistance'])
          a[k]-=first.a[k]
        a.startTime=first.t
        this.trip=a
        this.known=true
        this.pending=null
        this.history=[]
      }
      return
    }
    if(this.hold || !pos || speed==null || speed>c.stop*knot) this.still=null
    else {
      if(!this.still || metres(pos,this.still.pos)>c.radius) this.still={pos,t}
      if(t-this.still.t>=60*(motor===false ? c.offMinutes : c.onMinutes)) this.finish(t)
    }
  }
  resetPending() {
    this.unconfirmed=0
    this.pending=this.fast=this.origin=this.base=this.departure=null
    this.history=[]
  }
  finish(t) {
    this.last={...this.trip,endTime:t}
    this.trip=this.still=null
    this.hold=false
    this.resetPending()
  }
  command(t,action) {
    this.advance(t)
    if(action==='start' && !this.trip) {
      this.resetPending()
      this.trip=empty(t)
      this.known=true
      this.blocked=false
    } else if(action==='stop' && this.trip) {
      this.finish(t)
      this.blocked=true
    } else if(this.trip && ['hold','resume'].includes(action)) {
      this.hold=action==='hold'
      this.still=null
    } else throw Error('Invalid command for current trip state')
  }
  report(t) {
    const a=this.trip || this.last || empty(t)
    const tripTime=Math.max(0,(a.endTime ?? t)-a.startTime)
    const currentSpeed=this.read('speed',t), currentFuelRate=this.read('fuel',t)
    return {active:this.known ? !!this.trip : null,
      state:this.trip ? (this.hold?'held':this.still?'paused':'active') :
        this.pending?'ready':this.last?'finished':'idle',
      startTime:this.trip || this.last ? Math.round(a.startTime*1000):null,endTime:a.endTime==null?null:a.endTime*1000,
      tripTime,runningTime:a.runningTime,distance:a.distance,fallbackDistance:a.fallbackDistance,
      fuelUsed:a.fuelTime?a.fuelUsed:null,fuelCoverage:ratio(a.fuelTime,tripTime),
      currentSpeed,maximumSpeed:a.maximumSpeed,averageSpeed:ratio(a.distance,tripTime),
      currentFuelRate,averageFuelRate:ratio(a.fuelUsed,a.fuelTime),
      currentFuelPerDistance:currentFuelRate!=null && currentSpeed>this.c.stop*knot ? currentFuelRate/currentSpeed:null,
      averageFuelPerDistance:a.fuelTime?ratio(a.fuelUsed,a.distance):null,
      currentRevolutions:this.read('rpm',t),averageRevolutions:ratio(a.rpmSum,a.runningTime),
      averageLoad:ratio(a.loadSum,a.loadTime)}
  }
}
module.exports={Computer,settings,metres}
