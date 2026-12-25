'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {Computer,settings}=require('./engine')
const {formatted,flatten}=require('./display')
const now=()=>Date.now()/1000
const choice=(title,...values)=>({type:'string',title,enum:values,default:values[0]})
const models=['Unspecified','Yanmar 6LPA-STP2','Volvo Penta D4','Volvo Penta D6']
const properties={
  buddies:{type:'array',title:'Selected P2P vessels',default:[],maxItems:16,items:{type:'object',required:['id'],properties:{
    id:{type:'string',title:'MMSI (9 digits) or Signal K vessel ID',pattern:'^(vessels[.])?([0-9]{9}|(?![0-9]+$)[a-zA-Z0-9_:-]{1,128})$'},
    name:{type:'string',title:'Display name'},model:choice('Boat icon','Generic','Scand','NordWest')
  }}},
  tankMode:choice('Diesel tanks','Auto','1','2'),
  ...require('./telemetry').tankOptions,
  ...require('./telemetry').zoneOptions,
  victronLayout:{type:'boolean',title:'Victron / Shelly EM equipment labels',default:false},
  ...require('./telemetry').powerOptions,
  fixedSolar:{type:'string',title:'Fixed solar · path prefix',default:'electrical.solar.fixed'},
  mobileSolar:{type:'string',title:'Mobile solar · path prefix',default:'electrical.solar.mobile'},
  dockDrive:choice('Dock · steering','Auto','Rudder','Twin IPS'),
  steeringPath:{type:'string',title:'Dock · common rudder / IPS angle path (radians, positive to starboard)',default:'steering.rudderAngle',maxLength:180,pattern:'^[a-zA-Z0-9_-]+([.][a-zA-Z0-9_-]+)+$'},
  startBattery:{type:'string',title:'Dock · start battery ID (voltage)',default:'fomleMonitor-second',pattern:'^[a-zA-Z0-9_-]*$'},
  voltageMeasurements:{type:'array',title:'Dock · named voltage measurements',default:[],maxItems:6,items:{
    type:'object',required:['name','path'],properties:{
      name:{type:'string',title:'Display name',minLength:1,maxLength:40},
      path:{type:'string',title:'Signal K path (volts)',maxLength:180,pattern:'^[a-zA-Z0-9_-]+([.][a-zA-Z0-9_-]+)+$'}
    }
  }},
  portVoltagePath:{type:'string',title:'Dock · port engine voltage path (optional)',default:'',maxLength:180,pattern:'^([a-zA-Z0-9_-]+([.][a-zA-Z0-9_-]+)+)?$'},
  starboardVoltagePath:{type:'string',title:'Dock · starboard engine voltage path (optional)',default:'',maxLength:180,pattern:'^([a-zA-Z0-9_-]+([.][a-zA-Z0-9_-]+)+)?$'},
  dockBattery:{type:'string',title:'Dock · DC battery ID (blank uses SOC bank)',default:'',pattern:'^[a-zA-Z0-9_-]*$'},
  invertCurrent:{type:'boolean',title:'Dock · reverse battery current sign',default:false},
  profileSource:choice('Boat profile source','Manual','Loggbok'),
  loggbokBoatId:{type:'string',title:'Expected Loggbok boat ID (optional)',default:'',maxLength:100},
  boatName:{type:'string',title:'Boat name (optional)',default:'',maxLength:80},
  boatModel:{type:'string',title:'Boat make and model (optional)',default:'',maxLength:80},
  engineModel:choice('Engine model',...models),
  secondEngineModel:choice('Second engine model','Same as first',...models),
  hull:choice('Hull type','Planing','Semi-displacement','Displacement'),
  logo:{...choice('Dashboard logo','Trip Computer','Scand','Nord West','None'),enumNames:['Trip Computer','Scand','NordWest','None']},
  scale:choice('Speed gauge scale','Dynamic','Automatic','Fixed'),
  speedBands:{type:'string',title:'Speed bands for non-planing boats (kn, comma-separated)',default:'3,6,9,15,23'},
  parallel:{type:'boolean',title:'Parallel test mode – publish to navigation.tripComputerTest',default:true},
  battery:{type:'string',title:'Battery bank ID under electrical.batteries (blank disables SOC)',default:'fomleMonitor',pattern:'^[a-zA-Z0-9_-]*$'},
  engineCount:{type:'integer',title:'Number of engines',enum:[1,2],default:1},
  secondEngine:{type:'string',title:'Second engine ID under propulsion',default:'starboard',pattern:'^[a-zA-Z0-9]+$'},
  engine:{type:'string',title:'First engine ID under propulsion (match the existing Signal K path)',default:'port',pattern:'^[a-zA-Z0-9]+$'}
}
for(const [key,[title,value,minimum,maximum]] of Object.entries(settings))
  properties[key]={type:'number',title,default:value,minimum,...(maximum==null?{}:{maximum})}

const sharedFields=['hull','boatName','boatModel','logo','engineModel','secondEngineModel']
function sharedProfile(c) {
  const model=v=>v==='Unspecified'?null:v
  return {
    version:1,boatName:c.boatName.trim()||null,boatModel:c.boatModel.trim()||null,
    hull:c.hull,logo:c.logo==='None'?null:c.logo,engineCount:c.engineCount,
    engine1:{id:c.engine,model:model(c.engineModel)},
    engine2:{id:c.twin?c.secondEngine:null,model:c.twin?
      model(c.secondEngineModel==='Same as first'?c.engineModel:c.secondEngineModel):null}
  }
}
module.exports=app=>{
  const windForecast=require('./weather')()
  const rainForecast=require('./weather')(fetch,'nowcast')
  function readMap(coast,query){
    const m=coast&&query.coast===coast.version?{...coast,paths:undefined}:coast
    return query.chart!==undefined?charts.read(m,query.chart):m
  }
  let land,charts,speedZones,wideCoast,coastMap,radar,telemetry,dock,sync,computer,file,timer,prefix,unsubs=[],lastPublish,lastSave,previous
  const plugin={
    id:'signalk-trip-computer',name:'Signal K Trip Computer',
    description:'Beta · Automatic trip detection using GPS and engine data',
    uiSchema:require('./configuration')(properties).uiSchema,
    get schema(){
      const {schema}=require('./configuration')(properties)
      schema.properties.buddies.items=require('./buddy').buddySchema(app,properties.buddies.items)
      return schema
    }
  }
  let metrics,cacheStats,cacheAt
  const trailIds=new WeakMap()
  function trackDelta(query){
    const rows=computer.trail
    if(!trailIds.has(rows))trailIds.set(rows,require('node:crypto').randomUUID())
    const id=trailIds.get(rows)
    const count=Number(query.after)
    const offset=query.track===id&&Number.isSafeInteger(count)&&count>0&&count<=rows.length?count:0
    return {track:id,offset,trail:rows.slice(offset)}
  }
  function save(t) {
    const json=JSON.stringify(computer.save())
    if(json!==previous) {
      fs.writeFileSync(file+'.tmp',json,{mode:0o600})
      fs.renameSync(file+'.tmp',file)
      metrics.writes++
      metrics.written+=Buffer.byteLength(json)
      previous=json
    }
    lastSave=t
  }
  function publish(t) {
    const values=flatten(formatted(computer.report(t)),prefix)
    if(computer.c.profileSource!=='Loggbok') values.push(...flatten(sharedProfile(computer.c),prefix+'.profile'))
    lastPublish=t
    app.handleMessage(plugin.id,{updates:[{timestamp:new Date(t*1000).toISOString(),values}]})
  }
  function update(data={},action) {
    const t=now()
    sync?.apply()
    const before=computer.report(t)
    if(action) computer.command(t,action)
    else computer.input(t,data)
    const after=computer.report(t)
    const change=action || before.active!==after.active || before.state!==after.state
    // Preserve immediate checkpoints on transitions and clean shutdown.
    const interval=computer.trip&&t-computer.trip.startTime>=600?60:10
    if(change || t-lastSave>=interval) {
      try { save(t) } catch(e) { app.setPluginError('Could not save trip: '+e.message) }
    }
    if(change || t-lastPublish>=10) publish(t)
  }
  plugin.start=(options={})=>{
    if(computer) plugin.stop()
    const opt=Object.fromEntries(Object.entries(properties).map(([k,p])=>[k,options[k]??p.default]))
    if(options.engineCount==null && options.twin===true) opt.engineCount=2
    if(!properties.engineCount.enum.includes(opt.engineCount)) throw Error('Select one or two engines')
    opt.loadRating=options.maxLPH??null
    opt.loadRating2=options.secondMaxLPH||opt.loadRating
    opt.twin=opt.engineCount===2
    for(const [k,p] of Object.entries(properties)) {
      if(p.type==='integer') continue
      if(p.type==='array'){
        if(!Array.isArray(opt[k])||opt[k].length>p.maxItems)throw Error('Invalid setting: '+k)
        continue
      }
      if(typeof opt[k]!==p.type || (p.maxLength && opt[k].length>p.maxLength) || (p.enum && !p.enum.includes(opt[k])) || (p.type==='number' && (!Number.isFinite(opt[k]) ||
        opt[k]<p.minimum || opt[k]>p.maximum)) || (p.pattern && !new RegExp(p.pattern).test(opt[k])))
        throw Error('Invalid setting: '+k)
    }
    if(opt.tankMode==='2'&&opt.tank1Path===opt.tank2Path)throw Error('Choose different diesel tank paths')
    opt.speedBands=opt.speedBands.split(',').map(Number)
    if(opt.speedBands.length>12 || opt.speedBands.some((v,i)=>!Number.isFinite(v)||v<0.1||v>200||v<=opt.speedBands[i-1]))
      throw Error('Enter 1–12 increasing speed limits in knots, e.g. 3,6,9,15,23')
    if(opt.scale==='Automatic' && (opt.lowKnots>=opt.gaugeKnots || opt.hysteresis>=opt.lowKnots))
      throw Error('Speed scale requires hysteresis < low scale < full scale')
    if(opt.idleRPM<opt.rpm) throw Error('Idle limit must be at least the engine running threshold')
    if(opt.maxRPM<=opt.rpm || (opt.twin && opt.secondMaxRPM && opt.secondMaxRPM<=opt.rpm))
      throw Error('Maximum RPM must exceed the engine running threshold')
    if(opt.twin && opt.secondMaxLPH && opt.secondMaxLPH<0.1)
      throw Error('Second engine maximum must be zero or at least 0.1 L/h')
    if(opt.stop>=opt.start || opt.start>=opt.maxSpeed) throw Error('Check speed thresholds')
    if(opt.twin && opt.engine===opt.secondEngine) throw Error('Engine IDs must be different')
    for(const id of [opt.engine,opt.secondEngine])
      if(id in Object.prototype) throw Error('Invalid engine ID')
    prefix=opt.parallel?'navigation.tripComputerTest':'navigation.tripComputer'
    const motor='propulsion.'+opt.engine+'.'
    const paths=new Map([['navigation.position','pos'],['navigation.speedOverGround','speed'],
      [motor+'revolutions','rpm'],[motor+'fuel.rate','fuel'],[motor+'engineLoad','load'],[motor+'load','legacyLoad']])
    if(opt.twin || (opt.profileSource==='Loggbok' && opt.engine!==opt.secondEngine)) {
      const second='propulsion.'+opt.secondEngine+'.'
      paths.set(second+'revolutions','rpm2')
      paths.set(second+'fuel.rate','fuel2')
      paths.set(second+'engineLoad','load2')
      paths.set(second+'load','legacyLoad2')
    }
    if(opt.battery) paths.set('electrical.batteries.'+opt.battery+'.capacity.stateOfCharge','soc')
    radar=new (require('./buddy').Radar)(opt.buddies,app.selfId||app.selfContext)
    telemetry=new (require('./telemetry'))(opt)
    dock=new (require('./dock'))({...opt,dockBattery:opt.dockBattery||opt.battery||'fomleMonitor'})
    paths.set('navigation.courseOverGroundTrue',null)
    paths.set('navigation.headingTrue',null)
    metrics={since:now(),writes:0,written:0,requests:0,bytes:0,totalMs:0,lastMs:0}
    cacheStats=null
    const dir=app.getDataDirPath()
    speedZones=require('./speed-zones').speedZones(dir)
    land=require('./land').land(dir)
    charts=require('./chart').chart(dir)
    wideCoast=require('./coast').surroundings(dir)
    coastMap=require('./coast').coast(dir)
    fs.mkdirSync(dir,{recursive:true})
    const mode=opt.twin?'.'+opt.engine+'.'+opt.secondEngine:''
    file=path.join(dir,prefix+mode+'.json')
    previous=fs.existsSync(file)?fs.readFileSync(file,'utf8'):null
    computer=new Computer(opt,previous?JSON.parse(previous):{})
    lastPublish=lastSave=0
    const stamps={}
    try {
      app.subscriptionmanager.subscribe({context:'vessels.self',
        subscribe:Array.from(new Set([...paths.keys(),...dock.paths.keys(),...telemetry.keys]),path=>({path,policy:'instant',minPeriod:200}))},
      unsubs,e=>app.setPluginError(String(e)),delta=>{
        if(!computer) return
        for(const u of delta.updates||[]) {
          const t=now(), stamp=u.timestamp==null?t:Date.parse(u.timestamp)/1000
          if(!Number.isFinite(stamp)||stamp<t-opt.timeout||stamp>t+5) continue
          const data={}
          for(const {path,value} of u.values||[]) {
            radar.input(radar.own,path,value,stamp)
            telemetry.input(path,value,stamp)
            dock.input(path,value,stamp,t)
            const key=paths.get(path)
            if(key && (computer.c.twin||!key.endsWith("2")) && !(stamp<stamps[key])) {
              data[key]=value
              stamps[key]=stamp
            }
          }
          if(Object.keys(data).length) update(data)
        }
      })
      update()
      if(opt.profileSource==='Loggbok') {
        sync=require('./loggbok').syncProfile(app,computer,opt,()=>{save(now());publish(now())})
      }
      radar.subscribe(app,unsubs,now)
      timer=setInterval(()=>{const t=now();if(radar.targets.size)radar.read(t);telemetry.read(t,computer,dock.read(t));update()},1000)
      app.setPluginStatus('Publishing to '+prefix)
    } catch(e) { plugin.stop(); throw e }
  }
  plugin.stop=()=>{
    speedZones?.stop()
    charts?.stop()
    land?.stop()
    wideCoast?.stop()
    coastMap?.stop()
    sync?.stop()
    sync=null
    clearInterval(timer)
    unsubs.splice(0).forEach(f=>f())
    if(computer) {
      computer.advance(now())
      try { save(now()) } finally { computer=null }
    }
  }
  function boatSettings(){
    const c=computer.c
    const active=computer.profileSnapshot
    return {activeProfile:active?{revision:active.revision,syncedAt:active.syncedAt,mapping:active.mapping}:null,
      sync:computer.sync,imported:!!computer.profileSnapshot,canConfirm:!computer.trip&&!computer.pending,
      boatName:c.boatName,boatModel:c.boatModel,logo:c.logo,hull:c.hull,engineCount:c.engineCount,
      engineModel:c.engineModel,secondEngineModel:c.secondEngineModel,dockDrive:c.dockDrive}
  }
  plugin.registerWithRouter=router=>{
    // Signal K 2.30 protects /plugins at the server level. Newer servers
    // expose per-route permissions, so keep an explicit admin scope there.
    const admin=typeof router.access==='function'?router.access('admin'):router
    const canShare=typeof app.readPluginOptions==='function' && typeof app.savePluginOptions==='function'
    router.get('/profile',(req,res)=>computer?
      res.set('Cache-Control','no-store').json(sharedProfile(computer.c)):res.sendStatus(503))
    admin.post('/confirm-mapping',(req,res)=>{
      if(!req.is('application/json')) return res.sendStatus(415)
      if(!sync?.confirm(req.body)) return res.sendStatus(409)
      res.json({confirmed:true})
    })
    if(canShare) admin.post('/profile',(req,res)=>{
      if(!computer) return res.sendStatus(503)
      if(computer.sync) return res.sendStatus(409)
      if(!req.is('application/json')) return res.sendStatus(415)
      const current=computer
      const keys=Object.keys(req.body||{})
      if(!keys.length || !keys.every(k=>{
        if(!sharedFields.includes(k) || (k==='secondEngineModel'&&!current.c.twin)) return false
        const v=req.body[k],p=properties[k]
        return typeof v==='string' && (p.enum?p.enum.includes(v):v.length<=p.maxLength && !/[\x00-\x1f]/.test(v))
      })) return res.sendStatus(400)
      const configuration=app.readPluginOptions()?.configuration
      if(!configuration) return res.sendStatus(409)
      // Trips capture hull settings in begin(). Sensor subscriptions stay unchanged.
      app.savePluginOptions({...configuration,...req.body},err=>{
        if(err) return res.sendStatus(500)
        if(computer!==current) return res.sendStatus(409)
        Object.assign(current.c,req.body)
        publish(now())
        res.json(sharedProfile(current.c))
      })
    })
    const weatherRoute=forecast=>async(req,res)=>{
      if(!computer)return res.sendStatus(503)
      const t=now()
      const fix=radar.own.pos
      const position=fix&&t-fix.at<=10?fix.value:null
      return res.set('Cache-Control','no-store').json(await forecast(position,t))
    }
    router.get('/dock-weather',weatherRoute(windForecast))
    router.get('/rain-now',weatherRoute(rainForecast))
    router.get('/dock',(req,res)=>{
      if(!computer) return res.sendStatus(503)
      const t=now(), twin=!!computer.c.twin
      const first=computer.read('load',t), second=twin?computer.read('load2',t):first
      const load=first==null||second==null?null:50*(first+second)
      return res.set('Cache-Control','no-store').json({...dock.read(t),buddies:radar.dock(t),
        position:radar.own.pos&&t-radar.own.pos.at<=3?radar.own.pos.value:null,
        headingAge:radar.own.heading?t-radar.own.heading.at:null,
        heading:radar.own.heading&&t-radar.own.heading.at<=10?radar.own.heading.value:null,load,twin,loadEstimated:computer.loadReading('',t)?.estimated||(twin&&computer.loadReading('2',t)?.estimated),motorLoads:(twin?['','2']:['']).map(suffix=>{
        const sample=computer.loadReading(suffix,t)
        return {percent:sample?100*sample.v:null,estimated:!!sample?.estimated}
      }),profile:boatSettings()})
    })
    router.get('/diagnostics',async(req,res)=>{
      if(!computer)return res.sendStatus(503)
      const stats=metrics
      if(!cacheStats||now()-cacheAt>=60){
        cacheAt=now()
        cacheStats=require('./map-storage').cacheFiles(path.dirname(file))
          .then(files=>files.reduce((sum,f)=>sum+f.size,0)).catch(()=>null)
      }
      const memory=process.memoryUsage()
      const points=computer.trip?computer.trail.length:0
      res.set('Cache-Control','no-store').json({...stats,points,rss:memory.rss,heap:memory.heapUsed,
        cacheBytes:await cacheStats,uptime:Math.round(now()-stats.since)})
    })
    router.get('/land/:key/:layer',(req,res)=>{
      const file=computer&&land.image(req.params.key,req.params.layer,req.query.v)
      if(!file)return res.sendStatus(404)
      res.set('Cache-Control','private, max-age=86400')
      res.sendFile(path.resolve(file),{dotfiles:'allow'},err=>{
        if(err&&!res.headersSent)res.sendStatus(404)
      })
    })
    router.get('/dashboard',(req,res)=>{
      if(!computer) return res.sendStatus(503)
      const begin=performance.now()
      const opt=computer.c
      const t=now(), last=computer.dashboard(t,true)
      const coast=req.query?.coast!==undefined&&radar.own.pos?.value&&t-radar.own.pos.at<=3
        ?coastMap.read(radar.own.pos.value):null
      res.set('Cache-Control','no-store').json({
        profile:{
          fuel:require('./telemetry').fuelSettings(opt,computer.profileSnapshot),
          ...boatSettings(),source:opt.profileSource,engine:opt.engine,secondEngine:opt.secondEngine,
          canShare:canShare&&!computer.sync,canSetHull:canShare&&!computer.sync,
          scale:opt.scale,lowKnots:opt.lowKnots,gaugeKnots:opt.gaugeKnots,hysteresis:opt.hysteresis
        },
        limit:req.query?.limits?speedZones.read(radar.own.pos,t,radar.own,coast):null,
        limitStatus:speedZones.status(),
        ...(coast&&req.query.trail==='1'&&computer.trip?trackDelta(req.query):{}),
        traffic:coast&&['ais','p2p','both'].includes(req.query.traffic)
          ?require('./buddy').traffic(app,radar.own.pos.value,t,req.query.traffic,radar.targets):undefined,
        ...require('./navigation').navigation(app,radar.own.pos,t,!!coast),
        radar:radar.read(t),
        land:coast&&req.query.chart!==undefined&&['1','water'].includes(req.query.land)?land.read(coast,req.query.land==='water'):undefined,
        surroundings:coast&&req.query.chart!==undefined&&req.query.wide==='1'
          ?wideCoast.read(coast,req.query.wideVersion):undefined,
        coast:coast?readMap(coast,req.query):null,
        telemetry:telemetry.read(t,computer,dock.read(t)),
        parallel:prefix==='navigation.tripComputerTest',
        live:formatted(computer.dashboard(t)),last:last?formatted(last):null
      })
      metrics.requests++
      metrics.lastMs=performance.now()-begin
      metrics.totalMs+=metrics.lastMs
      metrics.bytes+=Number(res.getHeader?.('content-length'))||0
    })
    router.get('/status',(req,res)=>computer?res.json(formatted(computer.report(now()))):res.sendStatus(503))
    router.post('/control/:action',(req,res)=>{
      if(!computer) return res.sendStatus(503)
      if(!req.is('application/json')) return res.sendStatus(415)
      try { update({},req.params.action); res.json(formatted(computer.dashboard(now()))) }
      catch(e) { res.status(400).json({error:e.message}) }
    })
  }
  return plugin
}
