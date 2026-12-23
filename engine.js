'use strict'
const knot = 1852 / 3600
const settings = {
  gaugeKnots: ['Full scale for automatic or fixed speed gauge (kn)', 35, 1, 200],
  lowKnots: ['Automatic low speed scale (kn)', 15, 1, 200],
  hysteresis: ['Automatic scale return margin (kn)', 2, 0, 100],
  planingKnots: ['Estimated planing threshold (kn, 0 disables)', 12, 0, 100],
  idleRPM: ['Idle upper limit (RPM)', 900, 1, 12000],
  dieselPrice: ['Diesel price (NOK/L, 0 disables costs)', 0, 0, 10000],
  maxRPM: ['Theoretical maximum engine speed (RPM)', 3800, 1, 12000],
  maxLPH: ['Theoretical maximum fuel flow per engine (L/h)', 65, 0.1, 100000],
  secondMaxRPM: ['Second engine maximum RPM (0 = same as first)', 0, 0, 12000],
  secondMaxLPH: ['Second engine maximum L/h (0 = same as first)', 0, 0, 100000],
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
    fuelUsed:0,fuelTime:0,rpmSum:0,loadSum:0,loadTime:0,estimatedLoadTime:0,maximumSpeed:0}
}
const counters=['runningTime','rpmSum','loadTime','estimatedLoadTime','loadSum','fuelUsed','fuelTime']
// Seconds per band, accumulated with the same sensor validity windows as trip totals.
const bands={load:[20,40,60,80],fuel:[5,10,15,20,30,50],rpm:[800,1200,1600,2000,2400,3000]}
function record(stats,key,value,seconds) {
  if(!(seconds>0)) return
  stats.bins ??= {}
  const limits=bands[key]
  const bins=stats.bins[key] ??= Array(limits.length+1).fill(0)
  const i=limits.findIndex(limit=>value<limit)
  bins[i<0?limits.length:i]+=seconds
}
function trimBins(stats,base) {
  for(const [key,values] of Object.entries(stats.bins||{}))
    stats.bins[key]=values.map((v,i)=>Math.max(0,v-(base?.bins?.[key]?.[i]??0)))
}
// Each pending one-second history bucket owns its peaks. Discarding old
// buckets excludes warm-up peaks without losing short bursts between samples.
function mergePeaks(target,source) {
  for(const [key,value] of Object.entries(source||{}))
    if(value!=null && !key.endsWith('Estimated') && (target[key]==null||value>target[key]||
      (value===target[key]&&target[key+'Estimated']&&!source[key+'Estimated']))) {
      target[key]=value
      if(key==='load'||key==='load2')target[key+'Estimated']=!!source[key+'Estimated']
    }
}
function snapshot(a) {
  const copy=structuredClone(a)
  // Do not carry a warm-up baseline into a later pre-roll window.
  delete copy.socStart
  return copy
}
function motorStats(a,rpm,load,fuel,elapsed) {
  return {currentRevolutions:rpm,currentLoad:load,currentFuelRate:fuel,
    runningTime:a.runningTime,averageRevolutions:ratio(a.rpmSum,a.runningTime),
    averageLoad:ratio(a.loadSum,a.loadTime),fuelUsed:a.fuelTime?a.fuelUsed:null,
    fuelCoverage:ratio(a.fuelTime,elapsed),averageFuelRate:ratio(a.fuelUsed,a.fuelTime)}
}
class Computer {
  constructor(options={}, saved={}) {
    this.c={hull:'Planing',speedBands:[3,6,9,15,23],battery:'fomleMonitor',...defaults,...options}
    this.s={}
    this.binding=saved.binding||null
    this.trip=saved.trip || null
    this.trail=this.trip&&Array.isArray(saved.trail)?saved.trail:[]
    this.trailGap=true
    if(this.c.profileSource==='Loggbok' && this.trip?.vesselProfile) {
      this.profileSnapshot=this.trip.vesselProfile
      Object.assign(this.c,this.profileSnapshot)
    }
    this.last=saved.last || null
    this.hold=!!(this.trip && saved.hold)
    this.known=!!this.trip
    this.history=[]
    this.preSamples=[]
    this.blocked=saved.blocked || false
  }
  save() { return {trail:this.trip?this.trail:undefined,binding:this.binding,trip:this.trip,last:this.last,hold:this.hold,blocked:this.blocked} }
  recordFix(fix,t,continuous) {
    const points=this.trail,last=points.at(-1)
    const gap=this.trailGap||!continuous||!last
    if(!gap&&(t-last[0]<2||metres({latitude:last[1],longitude:last[2]},fix)<5))return
    points.push([t,fix.latitude,fix.longitude,gap])
    this.trailGap=false
    // Thin older points first. Never join segments across missing fixes.
    if(points.length>4096){
      const reduced=[]
      for(let i=0;i<3072;i+=2){
        const row=points[i]
        if(i&&points[i-1][3])row[3]=true
        reduced.push(row)
      }
      if(points[3071][3])points[3072][3]=true
      this.trail=reduced.concat(points.slice(3072))
    }
  }
  loadReading(suffix,t) {
    const candidates=['load','legacyLoad'].map(key=>this.s[key+suffix])
    for(const sample of candidates)
      if(sample && t-sample.t<=this.c.timeout) return {...sample,estimated:false}
    const rpm=this.read('rpm'+suffix,t),fuel=this.read('fuel'+suffix,t)
    const rating=suffix?this.c.loadRating2:this.c.loadRating
    if(rpm==null||rpm*60<this.c.rpm||fuel==null||!(rating>0))return null
    return {v:Math.min(1,fuel*3600000/rating),t:Math.min(this.s['rpm'+suffix].t,this.s['fuel'+suffix].t),estimated:true}
  }
  read(key,t) {
    if(key==='load'||key==='load2')return this.loadReading(key.slice(4),t)?.v??null
    const m=this.s[key]
    return m && t-m.t<=this.c.timeout ? m.v : null
  }
  begin(t) {
    const {hull,idleRPM,dieselPrice,rpm}=this.c
    const planingKnots=hull==='Planing'?this.c.planingKnots:0
    const speedBands=['Displacement','Semi-displacement'].includes(hull)?this.c.speedBands:null
    const ranges=speedBands && Array.from({length:speedBands.length+1},()=>({seconds:0,metres:0,litres:0,fuelSeconds:0}))
    return {...empty(t),vesselProfile:this.profileSnapshot,limits:{hull,planingKnots,idleRPM,dieselPrice,rpm,speedBands},ranges,
      planingTime:0,speedTime:0,idleTime:0,rpmTime:0,peaks:{}}
  }
  capture(a,t) {
    if(!a.limits) return
    const read=k=>this.read(k,t)
    const peaks={speed:read('speed'),rpm:read('rpm'),load:read('load'),fuel:read('fuel')}
    if(this.c.twin) {
      Object.assign(peaks,{rpm2:read('rpm2'),load2:read('load2'),fuel2:read('fuel2')})
      if(peaks.fuel!=null && peaks.fuel2!=null) peaks.total=peaks.fuel+peaks.fuel2
    } else peaks.total=peaks.fuel
    for(const suffix of this.c.twin?['','2']:[''])
      peaks['load'+suffix+'Estimated']=!!this.loadReading(suffix,t)?.estimated
    if(this.trip) mergePeaks(a.peaks,peaks)
    else {
      mergePeaks(this.history.at(-1).peaks??={},peaks)
      if(this.departure) mergePeaks(this.departure.peaks??={},peaks)
    }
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
    if(a.limits) {
      const {planingKnots,idleRPM,rpm}=a.limits
      const seconds=duration('speed')
      a.speedTime+=seconds
      if(a.ranges && seconds>0) {
        const speed=this.read('speed',from)
        const i=a.limits.speedBands.findIndex(limit=>speed+1e-10<limit*knot)
        const band=i<0?a.ranges.at(-1):a.ranges[i]
        band.seconds+=seconds
        band.metres+=seconds*speed
        // Match only intervals with simultaneous valid SOG and fuel readings.
        const covered=Math.min(seconds,duration('fuel'),this.c.twin?duration('fuel2'):seconds)
        if(covered>0) {
          band.fuelSeconds+=covered
          band.litres+=1000*covered*(this.s.fuel.v+(this.c.twin?this.s.fuel2.v:0))
        }
      }
      if(planingKnots && this.read('speed',from)>=planingKnots*knot)
        a.planingTime+=duration('speed')
      // Count vessel idle time once, only while all configured RPMs are
      // known and the fastest running engine is within the idle band.
      const known=this.c.twin?Math.min(duration('rpm'),duration('rpm2')):duration('rpm')
      const fastest=Math.max(this.read('rpm',from),this.c.twin?this.read('rpm2',from):0)*60
      a.rpmTime+=known
      if(fastest>=rpm && fastest<=idleRPM) a.idleTime+=known
    }
    const integrate=(stats,suffix)=>{
      const rpm=this.read('rpm'+suffix,from)
      const load=this.loadReading(suffix,from)
      const fuel=this.read('fuel'+suffix,from)
      const dt=rpm*60>=this.c.rpm ? duration('rpm'+suffix) : 0
      record(stats,'rpm',rpm*60,dt)
      stats.runningTime+=dt
      stats.rpmSum+=dt*(rpm??0)
      if(load!=null) {
        const seconds=Math.min(dt,Math.max(0,load.t+this.c.timeout-from))
        record(stats,'load',load.v*100,seconds)
        stats.loadSum+=seconds*load.v
        if(load.estimated)stats.estimatedLoadTime=(stats.estimatedLoadTime??0)+seconds
        stats.loadTime+=seconds
      }
      if(fuel!=null) {
        const seconds=duration('fuel'+suffix)
        record(stats,'fuel',fuel*3600000,Math.min(dt,seconds))
        stats.fuelUsed+=seconds*fuel
        stats.fuelTime+=seconds
      }
      return dt
    }
    const primary=integrate(a,'')
    if(this.c.twin) {
      a.second ??= empty(a.startTime)
      const secondary=integrate(a.second,'2')
      // Both running intervals start at "from", so their union is the longer one.
      a.anyRunning=(a.anyRunning??0)+Math.max(primary,secondary)
      const overlap=Math.min(duration('fuel'),duration('fuel2'))
      a.bothFuelTime=(a.bothFuelTime??0)+overlap
      a.bothFuel=(a.bothFuel??0)+overlap*((this.s.fuel?.v??0)+(this.s.fuel2?.v??0))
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
  // Keep time series outside pending snapshots to avoid quadratic copying.
  sample(t,final=false) {
    const trip=this.trip
    if(!trip && !this.pending) return
    const rows=trip?(trip.samples??=[]):this.preSamples
    const step=trip?.step||10
    const previous=rows.at(-1)
    if(previous && !final && t-previous[0]<step) return
    const row=[Number(t.toFixed(3))]
    for(const suffix of this.c.twin?['','2']:['']) {
      for(const key of ['load','fuel','rpm']) {
        const value=this.read(key+suffix,t)
        row.push(value==null?null:Number(value.toPrecision(7)))
      }
    }
    if(previous && previous[0]===row[0]) rows.pop()
    rows.push(row)
    if(!trip && rows.length>3600) rows.shift()
    if(trip && rows.length>3600) {
      trip.samples=rows.filter((_,i)=>i%2===0)
      trip.step=step*2
    }
  }
  trackSoc(a,t) {
    if(!this.c.battery || (a.bank && a.bank!==this.c.battery)) return
    const sample=this.s.soc
    if(!sample || t-sample.t>60) return
    a.bank=this.c.battery
    a.socLatest=sample.v
    a.socAt=sample.t
    if(a.socStart==null && sample.t<=a.startTime+60) a.socStart=sample.v
  }
  input(t, values={}) {
    this.advance(t)
    const c=this.c
    for(const [key,v] of Object.entries(values)) {
      if(key==='pos') continue
      const max={soc:1,speed:c.maxSpeed*knot,rpm:200,load:1,legacyLoad:1,legacyLoad2:1,fuel:Infinity,rpm2:200,load2:1,fuel2:Infinity}[key]
      if(Number.isFinite(v) && v>=0 && v<=max) this.s[key]={v,t}
      else delete this.s[key]
    }
    if(c.twin && this.read('rpm2',t)!=null) this.detectedSecond=true
    const continuous=this.read("pos",t)!=null
    let fix=values.pos
    if(validPoint(fix)) {
      const prev=this.s.pos
      if(prev && t-prev.t<=c.timeout && metres(prev.v,fix)>12+(t-prev.t)*c.maxSpeed*knot) fix=null
      else this.s.pos={v:fix,t}
    } else fix=null
    const speed=this.read('speed',t), rpm=this.read('rpm',t)
    const revs=c.twin?[rpm,this.read('rpm2',t)]:[rpm]
    const motor=revs.some(v=>v*60>=c.rpm) ? true : revs.includes(null)?null:false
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
      this.pending ??= this.begin(t)
      this.trackSoc(this.pending,t)
      // Capture a reading that arrives shortly after a possible pre-roll boundary.
      if(this.pending.socAt===t) {
        for(const item of [this.departure,...this.history]) {
          if(item && item.a.socStart==null && t-item.t<=60) item.a.socStart=this.pending.socLatest
        }
      }
      if(pos) this.origin ??= pos
      if(speed>c.stop*knot) this.departure ??= {t,a:snapshot(this.pending)}
      else if(speed!=null && !this.fast) this.departure=null
      // Keep cumulative snapshots so a long warm-up costs at most history seconds.
      if(!c.history || !this.history.length || t-this.history.at(-1).t>=1)
        this.history.push({t,a:snapshot(this.pending),pos})
      while(this.history.length>1 && this.history[1].t<=t-c.history) this.history.shift()

    }
    if(this.trip) this.trackSoc(this.trip,t)
    this.sample(t)
    const a=this.trip || this.pending
    if(c.twin && this.read('rpm2',t)!=null) a.secondSeen=true
    this.capture(a,t)
    if(speed!=null) a.maximumSpeed=Math.max(a.maximumSpeed,speed)
    if(fix) {
      this.recordFix(fix,t,continuous)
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
        if(first===this.departure) mergePeaks(a.peaks,first.peaks)
        else for(const item of this.history) mergePeaks(a.peaks,item.peaks)
        a.maximumSpeed=a.peaks.speed??0
        for(const k of [...counters,'distance','fallbackDistance','speedTime','planingTime','rpmTime','idleTime'])
          a[k]=(a[k]??0)-(first.a[k]??0)
        a.ranges?.forEach((band,i)=>{
          for(const key of Object.keys(band)) band[key]-=first.a.ranges[i][key]
        })
        trimBins(a,first.a)
        if(c.twin) {
          a.second ??= empty(first.t)
          trimBins(a.second,first.a.second)
          for(const k of counters) a.second[k]=(a.second[k]??0)-(first.a.second?.[k]??0)
          for(const k of ['anyRunning','bothFuel','bothFuelTime'])
            a[k]=(a[k]??0)-(first.a[k]??0)
        }
        a.startTime=first.t
        this.trail=this.trail.filter(row=>row[0]>=first.t)
        a.socStart=first.a.socAt!=null && first.t-first.a.socAt<=60 ?
          first.a.socLatest:first.a.socStart
        this.trackSoc(a,t)
        a.samples=this.preSamples.filter(row=>row[0]>=first.t)
        this.preSamples=[]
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
    this.trail=[]
    this.trailGap=true
    this.preSamples=[]
    this.unconfirmed=0
    this.pending=this.fast=this.origin=this.base=this.departure=null
    this.history=[]
  }
  finish(t) {
    this.sample(t,true)
    this.last={...this.trip,endTime:t}
    this.trip=this.still=null
    this.hold=false
    this.resetPending()
  }
  command(t,action) {
    this.advance(t)
    if(action==='start' && !this.trip) {
      this.resetPending()
      this.trip=this.begin(t)
      this.capture(this.trip,t)
      this.trackSoc(this.trip,t)
      this.sample(t)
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
  dashboard(t,lastOnly=false) {
    const report=this.report(t,lastOnly)
    if(!report) return null
    const trip=lastOnly?this.last:this.trip||this.last
    const scaled=(v,f)=>v==null?null:v*f
    const vessel=lastOnly?trip?.vesselProfile:this.profileSnapshot
    const limits=trip?.limits
    const sameBank=trip?.bank===this.c.battery
    const cost=limits?.dieselPrice && report.fuelUsed!=null?report.fuelUsed*1000*limits.dieselPrice:null
    report.details={
      limits, ranges:trip?.ranges?.map(({seconds,metres,litres,fuelSeconds})=>({
        seconds,nm:metres/1852,litres:fuelSeconds>0?litres:null,complete:fuelSeconds>=seconds-0.001
      })), cost, costPerNM:cost==null?null:ratio(cost*1852,report.distance),
      peakLPH:scaled(trip?.peaks?.total,3600000),
      currentSoc:this.c.battery && !lastOnly && this.s.soc && t-this.s.soc.t<=60?
        scaled(this.s.soc.v,100):null,
      socStart:sameBank?scaled(trip.socStart,100):null,
      socLatest:sameBank && (trip.endTime!=null || t-trip.socAt<=60)?scaled(trip.socLatest,100):null,
      planingTime:limits?.planingKnots && trip.speedTime?trip.planingTime:null,
      idleTime:trip?.rpmTime?trip.idleTime:null,
      speedCoverage:limits?scaled(ratio(trip.speedTime,report.tripTime),100):null,
      rpmCoverage:limits?scaled(ratio(trip.rpmTime,report.tripTime),100):null
    }
    const secondId=this.c.secondEngine||'starboard'
    const seen=vessel?.motorIds?.length===2 || trip?.secondSeen || trip?.second?.runningTime>0 ||
      (!lastOnly && this.detectedSecond)
    if(!seen && secondId!==this.c.engine) delete report.engines[secondId]
    for(const [id,engine] of Object.entries(report.engines)) {
      const second=id===secondId && id!==this.c.engine
      const stats=second?trip?.second:trip
      if(vessel?.motorIds?.length) engine.profileModel=second?vessel.secondEngineModel:vessel.engineModel
      engine.maxRPM=(second && this.c.secondMaxRPM)||this.c.maxRPM
      engine.maxLPH=(second && this.c.secondMaxLPH)||this.c.maxLPH
      if(vessel?.motorIds?.length) {
        engine.maxRPM=second?vessel.secondMaxRPM:vessel.maxRPM
        engine.maxLPH=second?vessel.secondMaxLPH:vessel.maxLPH
      }
      engine.bins=stats?.bins||{}
      const suffix=second?'2':''
      engine.peakRPM=scaled(trip?.peaks?.['rpm'+suffix],60)
      engine.peakLoadPercent=scaled(trip?.peaks?.['load'+suffix],100)
      engine.peakLoadEstimated=!!trip?.peaks?.['load'+suffix+'Estimated']
      engine.peakLPH=scaled(trip?.peaks?.['fuel'+suffix],3600000)
    }
    report.bands=bands
    report.samples=trip?.samples||[]
    report.step=trip?.step||10
    return report
  }
  report(t, lastOnly=false) {
    const a=lastOnly ? this.last : this.trip || this.last || empty(t)
    if(!a) return null
    const tripTime=Math.max(0,(a.endTime ?? t)-a.startTime)
    const currentSpeed=lastOnly?null:this.read('speed',t)
    const read=key=>lastOnly?null:this.read(key,t)
    const stats=(obj,suffix)=>{
      const m=motorStats(obj,read('rpm'+suffix),read('load'+suffix),read('fuel'+suffix),tripTime)
      m.loadEstimated=!lastOnly&&!!this.loadReading(suffix,t)?.estimated
      m.averageLoadEstimated=(obj.estimatedLoadTime??0)>0
      m.currentFuelPerDistance=m.currentFuelRate!=null && currentSpeed>this.c.stop*knot ?
        m.currentFuelRate/currentSpeed:null
      m.averageFuelPerDistance=m.fuelUsed!=null?ratio(m.fuelUsed,a.distance):null
      return m
    }
    const first=stats(a,'')
    const engines={[this.c.engine||'port']:first}
    let totals=first
    if(lastOnly && a.vesselProfile?.engineCount ? a.vesselProfile.engineCount===2 : this.c.twin) {
      const b=a.second||empty(t)
      const second=stats(b,'2')
      engines[this.c.secondEngine||'starboard']=second
      const measured=a.fuelTime+b.fuelTime>0
      totals={...first,runningTime:a.anyRunning??0,
        currentFuelRate:first.currentFuelRate==null || second.currentFuelRate==null ?
          null : first.currentFuelRate+second.currentFuelRate,
        fuelUsed:measured?a.fuelUsed+b.fuelUsed:null,
        fuelCoverage:ratio(a.bothFuelTime??0,tripTime),
        averageFuelRate:ratio(a.bothFuel,a.bothFuelTime)}
    }
    const {currentFuelRate,fuelUsed}=totals
    const validSoc=a.bank===this.c.battery && a.socStart!=null && a.socLatest!=null
    const socChange=validSoc && (a.endTime!=null || t-a.socAt<=60) ?
      Number((a.socLatest-a.socStart).toFixed(8)):null
    return {...totals,engines,socChange,active:lastOnly?false:this.known ? !!this.trip : null,
      state:lastOnly?'finished':this.trip ? (this.hold?'held':this.still?'paused':'active') :
        this.pending?'ready':this.last?'finished':'idle',
      startTime:this.trip || this.last ? Math.round(a.startTime*1000):null,endTime:a.endTime==null?null:a.endTime*1000,
      tripTime,distance:a.distance,fallbackDistance:a.fallbackDistance,
      currentSpeed,maximumSpeed:a.maximumSpeed,averageSpeed:ratio(a.distance,tripTime),
      currentFuelPerDistance:currentFuelRate!=null && currentSpeed>this.c.stop*knot ? currentFuelRate/currentSpeed:null,
      averageFuelPerDistance:fuelUsed!=null?ratio(fuelUsed,a.distance):null}
  }
}
module.exports={Computer,settings,metres}
