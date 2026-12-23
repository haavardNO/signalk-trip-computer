const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {Computer,metres}=require('./engine')
const point=m=>({latitude:60+m/111195,longitude:5})
const run=(c,from,to,f)=>{for(let t=from;t<=to;t++) c.input(t,f(t))}
const boat=(x=0,speed=0,rpm=10)=>({pos:point(x),speed,rpm,fuel:0.01/3600,load:0.4})
test('Warm-up, sustained departure and three-minute pre-roll',()=>{
  const c=new Computer()
  run(c,0,600,()=>boat())
  assert.equal(c.report(600).active,false)
  run(c,601,630,t=>boat((t-600)*2,2))
  assert.equal(c.trip,null)
  c.input(631,boat(62,2))
  assert.equal(c.trip.startTime,451)
  assert.ok(Math.abs(c.trip.distance-60)<1)
  assert.equal(c.trip.runningTime,180)
})
test('Slow departure, fishing stop, resume and frozen totals',()=>{
  const c=new Computer()
  run(c,0,201,t=>boat(t/2,0.5))
  assert.ok(c.trip)
  run(c,202,900,()=>boat(101,0,0))
  assert.equal(c.report(900).state,'paused')
  c.input(901,boat(103,2))
  assert.equal(c.report(901).state,'active')
  run(c,902,1802,()=>boat(103,0,0))
  assert.equal(c.last.runningTime,203)
  const result=JSON.stringify(c.last)
  c.input(1803,boat(104,1))
  assert.equal(JSON.stringify(c.last),result)
})
test('Speed without RPM, GPS jump and signal loss',()=>{
  const c=new Computer()
  run(c,0,100,t=>({pos:point(t===50?5000:t*3),speed:3}))
  assert.ok(Math.abs(c.trip.distance-300)<5)
  run(c,101,120,()=>({speed:3}))
  assert.equal(c.trip.fallbackDistance,60)
  c.input(121,{pos:point(363),speed:3})
  assert.ok(c.trip.distance<365)
  run(c,122,2110,()=>({speed:0}))
  assert.ok(c.trip)
})
test('Sensor expiry and time-weighted engine readings',()=>{
  const c=new Computer({timeout:60})
  c.command(0,'start')
  c.input(0,boat())
  run(c,1,59,()=>({speed:1}))
  c.input(60,{rpm:30,load:0.8,fuel:0})
  run(c,61,180,()=>({speed:1}))
  const r=c.report(180)
  assert.equal(r.runningTime,120)
  assert.equal(r.averageRevolutions*60,1200)
  assert.ok(Math.abs(r.averageLoad-0.6)<1e-10)
  assert.ok(Math.abs(r.fuelUsed-0.01/60)<1e-10)
  assert.equal(r.currentFuelRate,null)
})
test('Hold through restart and manual stop',()=>{
  let c=new Computer()
  c.command(1,'start')
  c.command(2,'hold')
  c=new Computer({},JSON.parse(JSON.stringify(c.save())))
  assert.equal(c.report(5).active,true)
  run(c,10,2000,()=>boat(0,0,0))
  assert.equal(c.report(2000).state,'held')
  c.command(2001,'resume')
  c.command(2002,'stop')
  run(c,2003,2050,t=>boat((t-2003)*2,2))
  assert.equal(c.report(2050).active,false)
})
test('Crossing the date line',()=>{
  assert.ok(Math.abs(metres({latitude:0,longitude:179.999},{latitude:0,longitude:-179.999})-222.39)<0.1)
})
test('Signal K subscription, parallel mode, Loggbok and restart',t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'trip-test-'))
  let emit,values,unsub=0
  const plugin=require('./index')({getDataDirPath:()=>dir,
    subscriptionmanager:{subscribe:(sub,off,err,cb)=>{
      assert.equal(sub.context,'vessels.self')
      emit=cb;off.push(()=>unsub++)
    }},handleMessage:(id,d)=>{values=Object.fromEntries(d.updates[0].values.map(x=>[x.path,x.value]))},
    setPluginStatus:()=>{},setPluginError:assert.fail})
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  plugin.start()
  assert.ok('navigation.tripComputerTest.state' in values)
  plugin.stop()
  plugin.start({parallel:false,displacement:20})
  const active='navigation.tripComputer.active'
  assert.ok(!(active in values))
  const send=x=>emit({updates:[{values:[{path:'navigation.position',value:point(x)},
    {path:'navigation.speedOverGround',value:1},{path:'propulsion.port.revolutions',value:15}]}]})
  send(0)
  assert.equal(values[active],false)
  send(10);send(21)
  assert.equal(values[active],true)
  plugin.stop()
  plugin.start({parallel:false})
  assert.equal(values[active],true)
  assert.equal(unsub,2)
})
const {formatted,flatten}=require('./display')
test('Readable values keep SI data and handle durations longer than a day',()=>{
  const c=new Computer()
  c.command(0,'start')
  c.input(0,{speed:1852/360,rpm:25,load:0.42,fuel:12/3600000})
  c.input(1)
  const result=formatted(c.report(1))
  assert.equal(result.currentRevolutions,25)
  assert.equal(result.display.currentRPM,1500)
  assert.equal(result.display.currentLoadPercent,42)
  assert.equal(result.display.currentSpeedKnots,10)
  assert.equal(result.display.currentLitresPerNM,1.2)
  assert.equal(result.display.currentLitresPerHour,12)
  assert.equal(formatted(c.report(90061)).display.tripTime,'25:01:01')
  assert.equal(formatted(c.report(90061)).display.currentRPM,null)
})
test('Two engines have independent totals, shared elapsed time and persistent state',()=>{
  const config={twin:true,engine:'left',secondEngine:'right',timeout:3600}
  let c=new Computer(config)
  c.command(0,'start')
  c.input(0,{rpm:25,rpm2:30,load:0.3,load2:0.6,fuel:10/3600000,fuel2:12/3600000})
  c.input(3600)
  c=new Computer(config,JSON.parse(JSON.stringify(c.save())))
  c.input(3600,{rpm:0,rpm2:30,fuel:0,fuel2:12/3600000})
  c.input(7200)
  const r=formatted(c.report(7200))
  assert.equal(r.display.runningTime,'02:00:00')
  assert.equal(r.engines.left.display.runningTime,'01:00:00')
  assert.equal(r.engines.right.display.runningTime,'02:00:00')
  assert.equal(r.engines.right.display.averageRPM,1800)
  assert.equal(r.engines.right.display.averageLoadPercent,60)
  assert.equal(r.display.fuelUsedLitres,34)
  assert.equal(r.display.averageLitresPerHour,17)
  assert.equal(r.display.currentLitresPerHour,12)
  assert.equal(r.display.fuelCoveragePercent,100)
  const v=flatten(r,'navigation.tripComputer')
  assert.equal(v.find(x=>x.path==='navigation.tripComputer.engines.right.display.fuelUsedLitres').value,24)
})
test('Secondary engine alone starts trip and prevents premature closure',()=>{
  const c=new Computer({twin:true,history:5,displacement:20,offMinutes:1,onMinutes:2})
  run(c,0,40,t=>({...boat(t*0.51,0.51,0),rpm2:20,fuel2:10/3600000}))
  run(c,41,110,()=>({...boat(20,0,0),rpm2:20,fuel2:10/3600000}))
  assert.ok(c.trip)
  assert.equal(c.report(110).engines.starboard.runningTime,110)
  c.input(111,{...boat(20,0,0),rpm2:0})
  assert.equal(c.trip,null)
})
test('A missing fuel sensor never appears as a zero rate',()=>{
  const c=new Computer({twin:true})
  c.command(0,'start')
  c.input(0,{fuel:10/3600000,fuel2:20/3600000})
  c.input(8,{fuel:10/3600000})
  c.input(15)
  const r=formatted(c.report(15))
  assert.equal(r.currentFuelRate,null)
  assert.equal(r.display.fuelCoveragePercent,66.7)
  assert.equal(r.display.averageLitresPerHour,30)
  assert.equal(r.engines.port.display.currentLitresPerHour,10)
  assert.equal(r.engines.starboard.display.currentLitresPerHour,null)
})
test('Last trip stays separate from live data, including per-engine economy',()=>{
  const c=new Computer({twin:true})
  assert.equal(c.report(0,true),null)
  c.command(0,'start')
  const v={speed:1852/360,fuel:10/3600000,fuel2:12/3600000}
  c.input(0,{...v,pos:point(0)})
  c.input(10,{...v,pos:point(1852/36)})
  const r=formatted(c.report(10))
  assert.equal(r.engines.port.display.currentLitresPerNM,1)
  assert.equal(r.engines.starboard.display.averageLitresPerNM,1.2)
  c.command(10,'stop')
  c.command(12,'start')
  c.input(13,{speed:2,fuel:0,fuel2:0})
  const last=formatted(c.report(13,true))
  assert.equal(last.active,false)
  assert.equal(last.display.currentSpeedKnots,null)
  assert.equal(last.display.averageLitresPerNM,2.2)
  assert.equal(last.tripTime,10)
  assert.equal(c.report(13).tripTime,1)
})
test('Chart bins count time, drop expired readings and exclude stopped engines',()=>{
  const c=new Computer({timeout:10})
  c.command(0,'start')
  c.input(0,{rpm:20,load:0.2,fuel:10/3600000})
  c.input(5,{rpm:30})
  c.input(20,{rpm:0,fuel:0,load:0})
  c.command(30,'stop')
  const saved=new Computer({},JSON.parse(JSON.stringify(c.save())))
  const bins=saved.dashboard(31,true).engines.port.bins
  assert.deepEqual(bins.load,[0,10,0,0,0])
  assert.deepEqual(bins.fuel,[0,0,10,0,0,0,0])
  assert.deepEqual(bins.rpm,[0,0,5,10,0,0,0])
  assert.equal(saved.report(31).engines.port.bins,undefined)
})
test('Charts trim pre-roll and keep engine data separate',()=>{
  const c=new Computer({twin:true,history:3,seconds:2})
  run(c,0,20,t=>({rpm:15,rpm2:40,load:0.3,load2:1,speed:t>=18?2:0}))
  const r=c.dashboard(20)
  assert.equal(r.engines.port.bins.load[1],3)
  assert.equal(r.engines.starboard.bins.load[4],3)
  assert.equal(r.engines.starboard.bins.rpm[5],3)
})
test('Second dashboard row needs both configuration and an RPM observation',()=>{
  const c=new Computer({twin:true})
  c.command(0,'start')
  c.input(1,{rpm:20})
  assert.deepEqual(Object.keys(c.dashboard(1).engines),['port'])
  c.input(2,{rpm2:0})
  assert.equal(Object.keys(c.dashboard(20).engines).length,2)
  const single=new Computer()
  single.input(0,{rpm2:10})
  assert.equal(Object.keys(single.dashboard(0).engines).length,1)
})
test('Engine count selects the subscribed paths and honours legacy settings',t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tc-count-'))
  let paths
  const plugin=require('./index')({getDataDirPath:()=>dir,handleMessage(){},setPluginStatus(){},
    subscriptionmanager:{subscribe(sub){paths=sub.subscribe.map(s=>s.path)}}})
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  for(const opt of [{},{engineCount:2},{twin:true},{engineCount:1,twin:true}]) {
    plugin.start(opt)
    assert.equal(paths.includes('propulsion.starboard.revolutions'),(opt.engineCount??(opt.twin?2:1))===2)
  }
  assert.throws(()=>plugin.start({engineCount:3}))
})
test('Timeline covers pre-roll, sensor expiry, restart and final sample',()=>{
  const cfg={twin:true,seconds:2}
  let c=new Computer(cfg)
  c.input(1,{speed:2,rpm:20,load:.5,fuel:0,rpm2:21})
  c.input(3,{speed:2})
  c.input(11,{speed:2})
  c.input(21,{speed:2})
  c=new Computer(cfg,JSON.parse(JSON.stringify(c.save())))
  c.input(52,{rpm:22})
  c.command(53,'stop')
  const rows=c.dashboard(54,true).samples
  assert.deepEqual(rows.map(x=>x[0]),[1,11,21,52,53])
  assert.deepEqual(rows[0],[1,.5,0,20,null,null,21])
  assert.equal(rows[2][3],null)
  assert.equal(rows[4][3],22)
  assert.equal(c.report(54).samples,undefined)
})
test('Signal K engineLoad takes priority over the legacy load alias',t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tc-load-'))
  let emit,read
  const plugin=require('./index')({getDataDirPath:()=>dir,handleMessage(){},setPluginStatus(){},
    subscriptionmanager:{subscribe(sub,off,err,cb){emit=cb}}})
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  plugin.start({engineCount:2})
  plugin.registerWithRouter({get(path,fn){if(path==='/status')read=()=>fn({},{json:x=>x})},post(){}})
  const input=(path,value)=>emit({updates:[{values:[{path:'propulsion.'+path,value}]}]})
  input('port.load',.21)
  assert.equal(read().currentLoad,.21)
  input('port.engineLoad',.46)
  input('port.load',.9)
  input('starboard.engineLoad',.52)
  assert.equal(read().currentLoad,.46)
  assert.equal(read().engines.starboard.currentLoad,.52)
})
test('Theoretical scales are per engine, inherited and never clip measured data',()=>{
  const c=new Computer({twin:true,maxRPM:3200,maxLPH:35.5,secondMaxLPH:48})
  c.command(0,'start')
  c.input(0,{rpm:60,rpm2:55,fuel:40/3600000,fuel2:47/3600000})
  c.input(10)
  const r=formatted(c.dashboard(10))
  assert.equal(r.engines.port.maxRPM,3200)
  assert.equal(r.engines.starboard.maxRPM,3200)
  assert.equal(r.engines.port.maxLPH,35.5)
  assert.equal(r.engines.starboard.maxLPH,48)
  assert.equal(r.engines.port.display.currentRPM,3600)
  assert.equal(r.display.currentLitresPerHour,87)
  assert.ok(Math.abs(r.fuelUsed-87*10/3600000)<1e-12)
  assert.equal(c.report(10).engines.port.maxRPM,undefined)
  const plugin=require('./index')({})
  assert.throws(()=>plugin.start({maxRPM:250}),/Maximum RPM/)
  assert.throws(()=>plugin.start({maxLPH:0}),/Invalid setting/)
})
test('SOC is signed net change, persists and freezes at last measured value',()=>{
  let c=new Computer()
  c.input(0,{soc:.6})
  c.command(1,'start')
  c.input(10,{soc:.73})
  assert.equal(formatted(c.report(10)).display.socChangePercentagePoints,13)
  c=new Computer({},JSON.parse(JSON.stringify(c.save())))
  c.input(20,{soc:.7})
  assert.equal(c.report(20).socChange,.1)
  c.input(30,{soc:.55})
  assert.equal(c.report(30).socChange,-.05)
  assert.equal(c.report(100).socChange,null)
  c.command(100,'stop')
  c.input(110,{soc:.9})
  assert.equal(c.report(110,true).socChange,-.05)
  assert.equal(new Computer({battery:'other'},c.save()).report(110,true).socChange,null)
})
test('SOC pre-roll selects the retained start, handles delayed or invalid readings',()=>{
  const c=new Computer({history:5,seconds:2})
  run(c,0,20,t=>({rpm:20,speed:t>=18?2:0,soc:t/100}))
  assert.equal(c.report(20).socChange,.05)
  const late=new Computer({seconds:2})
  late.input(0,{speed:2})
  late.input(1,{speed:2,soc:0})
  late.input(2,{speed:2,soc:.01})
  assert.equal(late.report(2).socChange,.01)
  const missing=new Computer()
  missing.command(0,'start')
  missing.input(1,{soc:60})
  missing.input(62,{soc:.7})
  assert.equal(missing.report(62).socChange,null)
})
test('Trip data uses valid sensor intervals and retains the price and thresholds at departure',()=>{
  let c=new Computer({dieselPrice:18.9,planingKnots:12,idleRPM:900})
  c.input(0,{soc:.62})
  c.command(0,'start')
  c.input(0,{speed:7,rpm:40,load:.68,fuel:36/3600000})
  c.input(10,{speed:0,rpm:15,load:.2,fuel:0,soc:.748})
  c.input(25)
  c=new Computer({dieselPrice:20,planingKnots:15},JSON.parse(JSON.stringify(c.save())))
  c.input(30,{speed:7,rpm:0})
  c.command(35,'stop')
  const r=c.dashboard(100,true)
  const d=r.details
  assert.equal(d.idleTime,10)
  assert.equal(d.planingTime,15)
  assert.equal(d.limits.dieselPrice,18.9)
  assert.equal(d.speedCoverage,25/35*100)
  assert.equal(d.socStart,62)
  assert.equal(d.socLatest,74.8)
  assert.equal(d.peakLPH,36)
  assert.equal(r.engines.port.peakRPM,2400)
  assert.equal(r.engines.port.peakLoadPercent,68)
  assert.ok(Math.abs(d.cost-1.89)<1e-9)
  assert.ok(Math.abs(d.costPerNM-1.89*1852/r.distance)<1e-8)
  assert.equal(c.report(100,true).details,undefined)
})
test('Twin peaks must be simultaneous, idle requires both readings and counts only once',()=>{
  const c=new Computer({twin:true})
  c.command(0,'start')
  c.input(0,{rpm:10,rpm2:12,fuel:40/3600000,fuel2:5/3600000})
  c.input(2,{rpm:10,rpm2:40,fuel:0,fuel2:30/3600000})
  c.input(5,{rpm2:null,fuel2:null,fuel:41/3600000})
  c.command(10,'stop')
  const r=c.dashboard(100,true)
  assert.equal(r.details.idleTime,2)
  assert.equal(r.details.rpmCoverage,50)
  assert.equal(r.details.peakLPH,45)
  assert.equal(r.engines.port.peakLPH,41)
  assert.equal(r.engines.starboard.peakLPH,30)
  assert.equal(r.details.cost,null)
  assert.equal(r.details.planingTime,null)
})
test('Warm-up peaks and idle time are trimmed, brief peaks survive between timeline samples',()=>{
  const c=new Computer({history:5,seconds:2})
  run(c,0,20,t=>({rpm:t===0?60:t===18?40:10,load:t===1?.99:.55,speed:t>=18?7:0}))
  const r=c.dashboard(20)
  assert.equal(r.details.planingTime,2)
  assert.equal(r.details.idleTime,4)
  assert.equal(r.engines.port.peakRPM,2400)
  assert.equal(Math.round(r.engines.port.peakLoadPercent),55)
})
test('Legacy trips and missing sensors never invent new measurements',()=>{
  const c=new Computer({dieselPrice:18},{last:{startTime:0,endTime:10,fuelUsed:1,fuelTime:10,distance:20}})
  const r=c.dashboard(20,true)
  assert.equal(r.details.cost,null)
  assert.equal(r.details.peakLPH,null)
  assert.equal(r.details.idleTime,null)
  c.command(21,'start')
  c.input(22,{fuel:0})
  c.input(23)
  const d=c.dashboard(23).details
  assert.equal(d.cost,0)
  assert.equal(d.costPerNM,null)
  assert.equal(d.socStart,null)
  assert.equal(d.planingTime,null)
  assert.equal(d.idleTime,null)
})
test('Hull choice is saved per trip and speed bins trim warm-up without changing totals',()=>{
  let c=new Computer({hull:'Semi-displacement',history:5,seconds:2,speedBands:[3,6]})
  run(c,0,20,t=>({...boat(),speed:t>=18?7:0}))
  const d=c.dashboard(20).details
  assert.equal(d.planingTime,null)
  assert.deepEqual(d.ranges.map(b=>b.seconds),[3,0,2])
  assert.ok(Math.abs(d.ranges[2].nm-14/1852)<1e-8)
  assert.ok(Math.abs(d.ranges[0].litres-30/3600)<1e-8)
  c=new Computer({hull:'Planing'},JSON.parse(JSON.stringify(c.save())))
  c.command(21,'stop')
  c.command(22,'start')
  c.input(22,{speed:8})
  c.input(24)
  assert.equal(c.dashboard(24,true).details.limits.hull,'Semi-displacement')
  assert.equal(c.dashboard(24).details.planingTime,2)
  assert.equal(c.dashboard(24).details.ranges,undefined)
})
test('Speed bands only count simultaneous valid fuel and SOG from both engines',()=>{
  const c=new Computer({hull:'Displacement',twin:true})
  c.command(0,'start')
  c.input(0,{speed:3*1852/3600,fuel:1/3600,fuel2:2/3600})
  c.input(6,{fuel2:null})
  c.input(20)
  const band=c.dashboard(20).details.ranges[1]
  assert.equal(band.seconds,10)
  assert.equal(band.complete,false)
  assert.equal(band.litres,5)
})
test('Reject unknown logos, invalid speed bands and invalid automatic scale limits',()=>{
  const plugin=require('./index')({})
  assert.throws(()=>plugin.start({logo:'unknown'}),/logo/)
  assert.throws(()=>plugin.start({speedBands:'6,3'}),/speed limits/)
  assert.throws(()=>plugin.start({scale:'Automatic',lowKnots:35}),/Speed scale/)
})
test('Dashboard exposes model selections alongside the active vessel settings',t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tc-profile-'))
  const plugin=require('./index')({getDataDirPath:()=>dir,handleMessage(){},setPluginStatus(){},
    subscriptionmanager:{subscribe(){}}})
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  let dashboard
  plugin.registerWithRouter({get(path,fn){if(path==='/dashboard')dashboard=fn},post(){}})
  const read=()=>{let result;dashboard({},{set(){return this},json:x=>{result=x}});return result.profile}
  plugin.start({logo:'Scand',engineModel:'Yanmar 6LPA-STP2'})
  assert.equal(read().logo,'Scand')
  assert.equal(read().engineModel,'Yanmar 6LPA-STP2')
  plugin.start({engineCount:2,engineModel:'Volvo Penta D4',secondEngineModel:'Volvo Penta D6'})
  assert.equal(read().engineCount,2)
  assert.equal(read().secondEngineModel,'Volvo Penta D6')
  assert.throws(()=>plugin.start({engineModel:'invalid'}),/engineModel/)
})
test('Loggbok profile uses resolved models, scoped paths, admin updates and explicit clearing',t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tc-share-'))
  let config={engineCount:2,engine:'left',secondEngine:'right',dieselPrice:17,parallel:false}
  let values,post,get
  const plugin=require('./index')({getDataDirPath:()=>dir,setPluginStatus(){},subscriptionmanager:{subscribe(){}},
    readPluginOptions:()=>({configuration:config}),savePluginOptions:(o,cb)=>{config=o;cb()},
    handleMessage:(id,msg)=>{values=Object.fromEntries(msg.updates[0].values.map(v=>[v.path,v.value]))}})
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  plugin.registerWithRouter({get(path,fn){if(path==='/profile')get=fn},post(){},
    access(level){assert.equal(level,'admin');return {post(path,fn){if(path==='/profile')post=fn}}}})
  const res={set(){return this},json(x){this.result=x},sendStatus(n){this.result=n}}
  const save=body=>{post({body,is:()=>true},res);return res.result}
  plugin.start(config)
  assert.equal(save({parallel:true}),400)
  assert.equal(save({engineCount:1}),400)
  assert.equal(save({hull:'Invalid'}),400)
  for(const hull of ['Semi-displacement','Displacement','Planing','Semi-displacement']) {
    assert.equal(save({hull}).hull,hull)
    assert.equal(config.hull,hull)
    assert.equal(values['navigation.tripComputer.profile.hull'],hull)
  }
  assert.equal(save({engineModel:'Unknown'}),400)
  assert.equal(save({boatName:'Test',boatModel:'Nord West',engineModel:'Volvo Penta D6'}).engine2.model,'Volvo Penta D6')
  assert.equal(values['navigation.tripComputer.profile.engine2.id'],'right')
  assert.equal(config.dieselPrice,17)
  plugin.start(config)
  get({},res)
  assert.equal(res.result.hull,'Semi-displacement')
  assert.equal(res.result.boatName,'Test')
  assert.equal(res.result.engine1.id,'left')
  assert.equal(save({secondEngineModel:'Volvo Penta D4'}).engine2.model,'Volvo Penta D4')
  plugin.start({parallel:true})
  assert.equal(values['navigation.tripComputerTest.profile.engine2.id'],null)
  assert.equal(values['navigation.tripComputerTest.profile.engine1.model'],null)
  assert.equal(save({secondEngineModel:'Volvo Penta D4'}),400)
})

const {parseProfile,syncProfile}=require('./loggbok')
const boatProfile=()=>({version:1,boatId:'a',boatName:'Example',make:'Scand',hull:'Semi-displacement',
  engines:[{id:'m',position:'single',make:'Yanmar',model:'6LPA-STP2',maxRPM:3700}]})
test('Loggbok maps by position, preserves local sensor IDs and handles missing ratings',()=>{
  const c=new Computer({engineCount:2,twin:true,engine:'left',secondEngine:'right',maxLPH:55})
  const p=boatProfile()
  p.engines=[{id:'2',position:'starboard',model:'Other',maxRPM:0},{id:'1',position:'port',model:'Custom',maxLPH:44}]
  const v=parseProfile(p,c.c)
  assert.equal(v.engineModel,'Custom')
  assert.equal(v.secondEngineModel,'Other')
  assert.equal(v.secondMaxLPH,55)
  assert.equal(v.secondMaxRPM,3800)
  assert.equal(v.maxLPH,44)
  assert.equal(v.engine,undefined)
  assert.throws(()=>parseProfile({...p,version:2},c.c),/unsupported/)
  assert.throws(()=>parseProfile(p,{...c.c,loggbokBoatId:'other'}),/boat/)
  assert.equal(parseProfile(boatProfile(),c.c).engineCount,1)
  p.engines[0].position='port'
  assert.throws(()=>parseProfile(p,c.c),/mapping/)
})
test('Loggbok profile waits for trip end and freezes on subsequent trip across restart',async t=>{
  const c=new Computer({engineCount:1,profileSource:'Loggbok'})
  let raw={...boatProfile(),hull:'Planing',revision:'1'}
  t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>raw}))
  const sync=syncProfile({},c,{...c.c},()=>{})
  t.after(()=>sync.stop())
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(sync.confirm(c.sync.proposal))
  c.command(0,'start')
  raw={...boatProfile(),revision:'2'}
  await sync.poll()
  assert.equal(c.sync.pending,true)
  assert.equal(c.c.hull,'Planing')
  c.command(10,'stop')
  sync.apply()
  assert.equal(c.c.hull,'Semi-displacement')
  c.command(11,'start')
  const copy=new Computer({profileSource:'Loggbok'},JSON.parse(JSON.stringify(c.save())))
  assert.equal(copy.c.maxRPM,3700)
  assert.equal(copy.dashboard(12).engines.port.profileModel,'Yanmar 6LPA-STP2')
})
test('Manual mode never requests Loggbok. Local status fallback reads only a versioned profile and blocks writes',async t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tc-lb-'))
  const calls=[]
  const plugin=require('./index')({getDataDirPath:()=>dir,setPluginStatus(){},subscriptionmanager:{subscribe(){}},
    readPluginOptions(){},savePluginOptions:assert.fail,handleMessage(){}})
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  let dashboard,write,body,confirm
  const res={set(){return this},json(x){body=x},sendStatus(x){body=x}}
  plugin.registerWithRouter({get(k,f){if(k==='/dashboard')dashboard=()=>{f({},res);return body.profile}},
    post(){},access(){return {post(k,f){if(k==='/confirm-mapping')confirm=proposal=>f({is:()=>true,body:proposal},res);else write=()=>f({},res)}}}})
  let status=404
  t.mock.method(global,'fetch',async url=>{
    calls.push(url)
    if(url.endsWith('/profile'))return {ok:false,status}
    return {ok:true,json:async()=>({profile:boatProfile()})}
  })
  plugin.start()
  assert.equal(calls.length,0)
  assert.equal(dashboard().canShare,true)
  plugin.start({profileSource:'Loggbok'})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls.length,2)
  assert.equal(dashboard().sync.state,'confirm')
  confirm(dashboard().sync.proposal)
  assert.equal(body.confirmed,true)
  assert.equal(dashboard().engineModel,'Yanmar 6LPA-STP2')
  assert.equal(dashboard().canShare,false)
  write()
  assert.equal(body,409)
  status=401
  plugin.start({profileSource:'Loggbok',boatName:'Local'})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(dashboard().sync.state,'auth')
  assert.equal(dashboard().boatName,'Local')
})
test('Local Loggbok provider works without HTTP and protects against switching boats',async t=>{
  const c=new Computer({engineCount:1,boatName:'Local'})
  let tick,profile=boatProfile()
  t.mock.method(global,'setInterval',fn=>{tick=fn;return null})
  t.mock.method(global,'fetch',assert.fail)
  const sync=syncProfile({pluginsMap:{'signalk-loggbok':{getBoatProfile:()=>profile}}},c,{...c.c},()=>{})
  t.after(()=>sync.stop())
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(c.sync.proposal.mapping[0].path,'port')
  assert.ok(sync.confirm(c.sync.proposal))
  assert.equal(c.c.boatName,'Example')
  profile={...profile,boatId:'new'}
  await tick()
  assert.equal(c.sync.state,'confirm')
  assert.equal(c.c.boatName,'Local')
  await tick()
  assert.equal(c.sync.state,'confirm')
})
test('Dock uses SI inputs and expires live readings without inventing zeros',()=>{
  const Dock=require('./dock')
  const d=new Dock({maxSpeed:40,dockBattery:'house',startBattery:'start',invertCurrent:true})
  const send=(path,v)=>d.input(path,v,10,10)
  send('navigation.speedOverGround',1852/3600)
  send('steering.rudderAngle',-Math.PI/6)
  send('electrical.batteries.house.current',-52)
  send('electrical.batteries.start.voltage',13.8)
  send('environment.depth.belowTransducer',2.5)
  const r=d.read(10)
  assert.ok(Math.abs(r.speed-1)<1e-9)
  assert.equal(Math.round(r.angle),-30)
  assert.equal(r.current,52)
  assert.deepEqual(r.rows,[[0,13.8,2.5]])
  assert.equal(d.read(14).angle,null)
  assert.equal(d.read(16).depth,null)
  d.input('steering.rudderAngle',0,17,17)
  assert.equal(d.read(17).angle,0)
  for(let i=18;i<=110;i++)d.read(i)
  assert.equal(d.read(110).rows.length,91)
  assert.equal(d.read(110).rows[0][0],-90)
})
test('Dock endpoint works independently of trip start and clears on restart',t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tc-dock-'))
  let send,read,result
  const plugin=require('./index')({getDataDirPath:()=>dir,setPluginStatus(){},handleMessage(){},
    subscriptionmanager:{subscribe(s,o,e,cb){send=values=>cb({updates:[{values}]})}}})
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  plugin.registerWithRouter({get(k,f){if(k==='/dock')read=()=>{f({},{set(){return this},json(v){result=v}});return result}},post(){}})
  plugin.start()
  send([{path:'electrical.batteries.fomleMonitor-second.voltage',value:12.3},{path:'environment.depth.belowTransducer',value:0}])
  assert.equal(read().volt,12.3)
  assert.equal(read().depth,0)
  plugin.start()
  assert.equal(read().volt,null)
})

test('IPS reads one common steering angle and expires it after three seconds',()=>{
  const Dock=require('./dock')
  const steeringPath='steering.custom.angle'
  const d=new Dock({steeringPath})
  d.input('steering.rudderAngle',0.5,10,10)
  assert.equal(d.read(10).angle,null)
  d.input(steeringPath,-Math.PI/15,10,10)
  assert.equal(Math.round(d.read(12).angle),-12)
  assert.equal(d.read(14).angle,null)
  d.input(steeringPath,0,15,15)
  assert.equal(d.read(15).angle,0)
})
test('Dock follows the model and supports independent local drive overrides',()=>{
  const {dockSelection:select,dockArc:render}=require('node:vm').runInNewContext(
    fs.readFileSync(require.resolve('./public/dock-view.js'),'utf8')+'\n;({dockSelection,dockArc})')
  const profile={boatModel:'Nord West 375 Coupé',logo:'Scand'}
  const nw=select(profile,{})
  assert.ok(nw.ips)
  assert.equal(select(profile,{dockDrive:'Rudder'}).ips,false)
  assert.equal(select(profile,{dockBoat:'Scand 29 Baltic'}).ips,true)
  assert.equal(select({boatModel:'Scand 29 Baltic'},{}).ips,false)
  assert.equal(select({logo:'Nord West'},{}).ips,true)
  assert.equal(select({boatModel:'Other'},{}).ips,false)
  const {svg,label}=render({angle:-12},nw,'angle',en=>en,String)
  assert.equal((svg.match(/<circle/g)||[]).length,1)
  assert.match(label,/12° port/)
  assert.match(svg,/>P<\/tspan>/)
  assert.doesNotMatch(svg,/NaN|undefined/)
})

test('Loggbok 0.6 twin mapping follows IDs across restart and reordering, never RPM',async t=>{
  const manual={profileSource:'Loggbok',engineCount:1,engine:'left',secondEngine:'right',rpm:300,maxRPM:3900,maxLPH:69}
  let raw={...boatProfile(),revision:'017',hull:null,engines:[
    {id:'e2',position:'starboard',model:'Experimental <B>',maxLPH:82},
    {id:'e1',position:'port',model:'A',maxRPM:3250}
  ]}
  const connect=async c=>{
    const sync=syncProfile({pluginsMap:{'signalk-loggbok':{getBoatProfile:()=>raw}}},c,manual,()=>{})
    t.after(()=>sync.stop())
    await new Promise(resolve=>setImmediate(resolve))
    return sync
  }
  const c=new Computer(manual),sync=await connect(c)
  const proposal=c.sync.proposal
  assert.deepEqual(proposal.mapping.map(m=>[m.id,m.path]),[['e1','left'],['e2','right']])
  assert.equal(sync.confirm({...proposal,boatId:'other'}),false)
  assert.ok(sync.confirm(proposal))
  assert.equal(c.c.engineCount,2)
  assert.equal(c.c.hull,'Unknown')
  assert.equal(c.begin(0).limits.planingKnots,0)
  assert.equal(c.begin(0).ranges,null)
  assert.equal(c.dashboard(20).engines.right.profileModel,'Experimental <B>')
  assert.equal(c.dashboard(20).engines.right.maxRPM,3900)
  assert.equal(c.dashboard(20).engines.right.maxLPH,82)
  assert.equal(c.dashboard(20).engines.left.maxRPM,3250)
  raw.engines.reverse()
  const copy=new Computer(manual,JSON.parse(JSON.stringify(c.save())))
  const after=await connect(copy)
  assert.equal(copy.sync.state,'ok')
  assert.equal(copy.sync.revision,'017')
  raw.engines.forEach(m=>m.position=m.position==='port'?'starboard':'port')
  await after.poll()
  assert.equal(copy.sync.state,'confirm')
  assert.equal(copy.binding,null)
  assert.equal(after.confirm(proposal),false)
  raw.engines=[]
  await after.poll()
  assert.equal(copy.sync.state,'empty')
  assert.equal(copy.c.engineCount,1)
  assert.equal(copy.c.boatName,'Example')
  raw=null
  await after.poll()
  assert.equal(copy.sync.state,'none')
  assert.equal(copy.profileSnapshot,null)
})
test('Loggbok plugin subscribes to both configured paths and publishes no copied profile',async t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tc-lb-'))
  let sub,send,confirm,read,body
  const raw={...boatProfile(),revision:'17',engines:[{id:'p',position:'port'},{id:'s',position:'starboard'}]}
  const plugin=require('./index')({getDataDirPath:()=>dir,setPluginStatus(){},
    pluginsMap:{'signalk-loggbok':{getBoatProfile:()=>raw}},
    subscriptionmanager:{subscribe(s,o,e,cb){sub=s.subscribe;send=values=>cb({updates:[{values}]})}},
    handleMessage(id,msg){assert.ok(msg.updates[0].values.every(v=>!v.path.includes('.profile.')))}})
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  const res={set(){return this},json(v){body=v},sendStatus(v){body=v}}
  plugin.registerWithRouter({get(k,f){if(k==='/dashboard')read=()=>{f({},res);return body}},
    post(){},access(level){assert.equal(level,'admin');return {post(k,f){if(k==='/confirm-mapping')confirm=p=>f({is:()=>true,body:p},res)}}}})
  const start=async()=>{plugin.start({profileSource:'Loggbok'});await new Promise(r=>setImmediate(r))}
  await start()
  assert.ok(sub.some(s=>s.path==='propulsion.starboard.revolutions'))
  confirm(read().profile.sync.proposal)
  assert.equal(read().profile.engineCount,2)
  assert.deepEqual(read().profile.activeProfile.mapping.map(m=>m.path),['port','starboard'])
  assert.equal(read().profile.activeProfile.revision,raw.revision)
  send([{path:'propulsion.starboard.revolutions',value:21}])
  assert.equal(read().live.engines.starboard.currentRevolutions,21)
  await start()
  assert.equal(read().profile.sync.state,'ok')
  assert.equal(read().live.engines.starboard.currentRevolutions,null)
})

test('Dock mode follows crossings and keeps a manual override within each speed band',()=>{
  const mode=require('node:vm').runInNewContext(
    fs.readFileSync(require.resolve('./public/dock-view.js'),'utf8')+'\n;dockMode')
  const state={mode:'angle',band:null}
  mode(state,4)
  assert.equal(state.mode,'angle')
  state.mode='load'
  for(const speed of [4.5,5,null,4.9]) mode(state,speed)
  assert.equal(state.mode,'load')
  mode(state,5.1)
  assert.equal(state.band,'load')
  state.mode='angle'
  for(const speed of [6,5,null,5.1]) mode(state,speed)
  assert.equal(state.mode,'angle')
  mode(state,4.9)
  assert.equal(state.band,'angle')
  mode(state,6)
  assert.equal(state.mode,'load')
  mode(state,4)
  assert.equal(state.mode,'angle')
})

test('Overview SOC is available before a trip and expires independently of saved SOC',()=>{
  const c=new Computer()
  c.input(10,{soc:0.75})
  assert.equal(c.dashboard(10).details.currentSoc,75)
  assert.equal(c.dashboard(70).details.currentSoc,75)
  assert.equal(c.dashboard(71).details.currentSoc,null)
})

test('Loggbok PropertyValues takes over after an authenticated HTTP fallback is denied',async t=>{
  const c=new Computer({engineCount:1})
  let listener, released=false, calls=0
  t.mock.method(global,'fetch',async()=>{calls++;return {ok:false,status:401}})
  const sync=syncProfile({onPropertyValues(key,cb){
    assert.equal(key,'signalk-loggbok.getBoatProfile')
    listener=cb
    cb([undefined])
    return ()=>{released=true}
  }},c,{...c.c},()=>{})
  t.after(()=>sync.stop())
  const flush=()=>new Promise(resolve=>setImmediate(resolve))
  await flush()
  assert.equal(c.sync.state,'auth')
  listener([undefined,{value:boatProfile}])
  await flush()
  assert.ok(sync.confirm(c.sync.proposal))
  assert.equal(c.sync.state,'ok')
  assert.equal(c.c.boatName,'Example')
  assert.equal(calls,1)
  sync.stop()
  assert.ok(released)
})

test('Fomle GPX Node-RED messages reach the dashboard and expire',t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tc-gpx-'))
  const fixture=require('node:path').join(__dirname,'simulator/Fomle-Elektrisk.json')
  if(!fs.existsSync(fixture))return t.skip('Optional local GPX fixture')
  const nodes=JSON.parse(fs.readFileSync(fixture))
  const simulate=new Function('msg','context','node','Date',nodes.find(n=>n.type==='function').func)
  let state,clock=Date.now(),read,send
  const run=payload=>simulate({payload},{get:()=>state,set:(k,v)=>state=v},{status(){}},class extends Date {static now(){return clock}})
  const plugin=require('./index')({getDataDirPath:()=>dir,setPluginStatus(){},handleMessage(){},
    subscriptionmanager:{subscribe(s,u,e,cb){
      const paths=new Set(s.subscribe.map(v=>v.path))
      send=messages=>cb({updates:[{values:messages.filter(m=>paths.has(m.topic)).map(m=>({path:m.topic,value:m.payload}))}]})
    }}})
  plugin.registerWithRouter({get(k,f){if(k==='/dashboard')read=()=>{
    let body
    f({},{set(){return this},json(v){body=v}})
    return body.telemetry
  }},post(){},access(){return {post(){}}}})
  plugin.start()
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  run('reset');run('start');clock+=1000
  send(run('tick')[0])
  const d=read()
  for(const key of ['speed','rate','angle','load','voltage','start','amps','alt','loads','soc','fixedpower','mobilepower','fixedenergyToday','mobileenergyToday','bb','sb','aftCabin','cockpit','cabin','refrigerator','coolBox'])
    assert.ok(Number.isFinite(d[key]),key)
  assert.ok(d.fixedpower>0&&d.mobilepower>0)
  assert.ok(Math.abs(d.amps-d.alt-d.fixedcurrent-d.mobilecurrent+d.loads)<1e-6)
  assert.equal(d.rows.length,1)
  assert.equal(d.sun.length,1)
  run('off');clock+=1000;send(run('tick')[0])
  assert.equal(read().mobilepower,0)
  send(run('stop')[0])
  assert.equal(read().alt,0)
  assert.equal(read().speed,0)
})

test('Electrical telemetry preserves zero, rejects stale samples and keeps bounded history',()=>{
  const source=new (require('./telemetry'))({fixedSolar:'electrical.solar.panel'})
  const computer={read:()=>null,c:{}},read=t=>source.read(t,computer,{speed:null})
  source.input('electrical.solar.panel.power',0,10)
  source.input('electrical.solar.panel.power',123,9)
  assert.equal(read(12).fixedpower,0)
  assert.equal(read(21).fixedpower,null)
  for(let i=22;i<=4000;i++)read(i)
  assert.ok(read(4000).sun.length<=181)
  assert.ok(read(4000).rows.length<=201)
})

test('Signal K 2.30 plain router supports profile writes and confirmation between trips',async t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tc-router-'))
  let config={boatName:'Initial'},result
  const plugin=require('./index')({getDataDirPath:()=>dir,setPluginStatus(){},handleMessage(){},
    readPluginOptions:()=>({configuration:config}),savePluginOptions:(v,done)=>{config=v;done()},
    onPropertyValues(key,fn){fn([{value:()=>boatProfile()}]);return ()=>{}},
    subscriptionmanager:{subscribe(){}}})
  t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true})})
  const get={},post={}
  plugin.registerWithRouter({get(k,f){get[k]=f},post(k,f){post[k]=f}})
  const res={set(){return this},sendStatus(v){result=v},json(v){result=v}}
  function profile(){get['/dashboard']({},res);return result.profile}
  function write(k,body,action){post[k]({is:()=>true,body,params:{action}},res);return result}
  plugin.start()
  assert.equal(profile().canShare,true)
  write('/profile',{boatName:'Fredli'})
  assert.equal(config.boatName,'Fredli')
  plugin.start({profileSource:'Loggbok'})
  await new Promise(resolve=>setImmediate(resolve))
  const proposal=profile().sync.proposal
  assert.ok(proposal)
  assert.equal(profile().canShare,false)
  assert.equal(write('/profile',{boatName:'Other'}),409)
  write('/control/:action',{},'start')
  assert.equal(profile().canConfirm,false)
  assert.equal(write('/confirm-mapping',proposal),409)
  write('/control/:action',{},'stop')
  assert.equal(profile().canConfirm,true)
  assert.equal(write('/confirm-mapping',proposal).confirmed,true)
  assert.equal(profile().sync.state,'ok')
})

test('Baltic temperatures use configured Kelvin paths, preserve zero and expire',()=>{
  const source=new (require('./telemetry'))({coolBoxPath:'environment.inside.ice.temperature'})
  const read=t=>source.read(t,{read:()=>null,c:{}},{speed:null})
  source.input('environment.inside.ice.temperature',273.15,10)
  source.input('environment.inside.cabin.temperature',294.25,10)
  source.input('environment.inside.cockpit.temperature',22,10)
  const d=read(11)
  assert.equal(d.cabin,21.1)
  assert.equal(d.coolBox,0)
  assert.equal(d.cockpit,null)
  assert.equal(d.refrigerator,null)
  assert.equal(read(191).cabin,null)
})

test('Buddy Radar filters P2P by context, converts units and expires stale position',()=>{
 const {Radar,relative}=require('./buddy')
 assert.throws(()=>new Radar([{id:'mine'}],'mine'))
 const radar=new Radar([{id:'other',name:'Fredli'}],'mine')
 let push,t=100
 radar.subscribe({subscriptionmanager:{subscribe(s,u,e,cb){push=cb}}},[],()=>t)
 const send=(lon,label='signalk-p2p')=>{
   radar.input(radar.own,'navigation.position',{latitude:0,longitude:0},t)
   push({context:'vessels.other',updates:[{source:{label},timestamp:new Date(t*1000).toISOString(),values:[
    {path:'navigation.position',value:{latitude:0,longitude:lon}},
    {path:'navigation.speedOverGround',value:1852/3600},
    {path:'navigation.courseOverGroundTrue',value:Math.PI/2}]}]})
   return radar.read(t).boats[0]
 }
 assert.equal(send(.003,'ais').distance,undefined)
 assert.equal(send(.003).trend,null)
 t+=5;send(.002)
 t+=5;const b=send(.001)
 assert.equal(b.trend,'closer')
 assert.equal(Math.round(b.distance),111)
 assert.equal(b.bearing,90)
 assert.equal(b.course,90)
 assert.ok(Math.abs(b.speed-1)<1e-9)
 t+=61
 radar.input(radar.own,'navigation.position',{latitude:0,longitude:0},t)
 assert.equal(radar.read(t).boats[0].distance,undefined)
 assert.ok(relative({latitude:0,longitude:179.999},{latitude:0,longitude:-179.999}).distance<225)
})

test('Buddy trend needs fresh remote observations even when own vessel moves',()=>{
  const radar=new (require('./buddy').Radar)([{id:'vessels.other'}],'own')
  const pos=(target,t,longitude)=>radar.input(target,'navigation.position',{latitude:0,longitude},t)
  for(const t of [0,5,10]){
    pos(radar.own,t,0)
    pos(radar.targets.get('other'),t,.001+t*.0001)
    radar.read(t)
  }
  assert.equal(radar.read(10).boats[0].trend,'away')
  pos(radar.own,11,.002)
  assert.equal(radar.read(11).boats[0].trend,'away')
  pos(radar.own,26,0)
  assert.equal(radar.read(26).boats[0].trend,'away')
  pos(radar.own,41,0)
  assert.equal(radar.read(41).boats[0].trend,null)
  assert.equal(radar.read(52).own,false)
})

test('Manual and Loggbok settings are separated without renaming stored options',()=>{
  const {schema,uiSchema}=require('./index')({})
  const [manual,loggbok]=schema.dependencies.profileSource.oneOf
  assert.ok(manual.properties.engineModel)
  assert.ok(loggbok.properties.loggbokBoatId)
  assert.equal(loggbok.properties.engineModel,undefined)
  assert.equal(uiSchema.speedBands['ui:widget'],'hidden')
  assert.equal(schema.properties.buddies.maxItems,16)
})

test('Buddy uses a bounded projection from the last fix, never from a previous estimate',()=>{
  const r=new (require('./buddy').Radar)([{id:'other'}],'own')
  const b=r.targets.get('other'),pos={latitude:0,longitude:179.9999}
  function read(t){
    r.input(r.own,'navigation.position',pos,t)
    return r.read(t).boats[0]
  }
  r.input(b,'navigation.position',pos,100)
  r.input(b,'navigation.speedOverGround',5,100)
  assert.equal(read(103).estimated,false)
  r.input(b,'navigation.courseOverGroundTrue',Math.PI/2,100)
  assert.equal(read(100).estimated,false)
  assert.equal(Math.round(read(108).distance),40)
  const a=read(114)
  assert.equal(a.estimated,true)
  assert.equal(a.fix.distance,0)
  assert.equal(a.bearing,90)
  assert.equal(Math.round(a.distance),70)
  assert.equal(a.trend,null)
  assert.equal(Math.round(read(144).distance),150)
  assert.equal(read(144).held,true)
  assert.equal(read(161).distance,undefined)
  r.input(b,'navigation.position',pos,165)
  assert.equal(read(166).distance,0)
  r.input(b,'navigation.speedOverGround',0,165)
  r.input(b,'navigation.courseOverGroundTrue',0,165)
  assert.equal(read(167).estimated,false)
  r.input(b,'navigation.speedOverGround',2,165)
  assert.equal(Math.round(read(170).distance),10)
  r.input(b,'navigation.position',pos,170)
  assert.equal(read(170).distance,0)
})

test('Buddy discovery lists only recent remote P2P positions and keeps saved offline choices',()=>{
  const now=Date.now()
  const make=(name,source='signalk-p2p.XX',age=0)=>({name,navigation:{position:{
    value:point(0),$source:source,timestamp:new Date(now-age*1000).toISOString()}}})
  const id='urn:mrn:imo:mmsi:123456789'
  const vessels={own:make('Mine'),[id]:make('Companion'),old:make('Old','signalk-p2p.XX',65),ais:make('AIS','n2k')}
  const plugin=require('./index')({selfContext:'vessels.own',getPath:p=>p==='vessels'?vessels:null,
    readPluginOptions:()=>({configuration:{buddies:[{detected:'old'}]}})})
  const list=()=>plugin.schema.properties.buddies.items.properties.detected
  assert.deepEqual(list().enum,['manual',id,'old'])
  assert.equal(list().enumNames[1],'Companion · 123456789')
  vessels.another=make('Next')
  assert.ok(list().enum.includes('another'))
})

test('Bare MMSI, detected IDs and full IDs select the same buddy context',()=>{
  const {Radar}=require('./buddy')
  const id='urn:mrn:imo:mmsi:123456789'
  for(const item of [{id:'123456789'},{id:'vessels.'+id},{detected:id,id:'previous'}]){
    const radar=new Radar([item],'own')
    radar.subscribe({subscriptionmanager:{subscribe(s){assert.equal(s.context,'vessels.'+id)}}},[],()=>0)
    assert.ok(radar.targets.has(id))
  }
  assert.throws(()=>new Radar([{id:'123456789'},{detected:id}],'own'))
  assert.throws(()=>new Radar([{id:'123456789'}],id))
  assert.throws(()=>new Radar([{id:'123'}],'own'))
})

test('Delayed buddy fixes compare simultaneous positions and unwrap north',()=>{
  const r=new (require('./buddy').Radar)([{id:'other'}],'own')
  const b=r.targets.get('other')
  function report(target,t,m,cog){
    r.input(target,'navigation.position',point(m),t)
    r.input(target,'navigation.speedOverGround',2,t)
    r.input(target,'navigation.courseOverGroundTrue',cog*Math.PI/180,t)
  }
  report(r.own,0,0,359)
  report(b,0,100,1)
  r.read(0)
  for(let t=1;t<=30;t++)report(r.own,t,2*t,359)
  report(b,20,140,1)
  const a=r.read(30).boats[0]
  assert.equal(a.trend,'steady')
  assert.ok(Math.abs(a.courseDiff-2)<1e-8)
  assert.equal(a.speedDiff,0)
  report(b,30,180,355)
  const c=r.read(30).boats[0]
  assert.equal(c.trend,'away')
  assert.ok(Math.abs(c.courseDiff+4)<1e-8)
  assert.equal(Math.round(c.rate),40)
  assert.equal(r.read(41).boats[0].rate,undefined)
})

test('Engine load prefers fresh measurement and estimates each running engine from its own rating',()=>{
  const c=new Computer({twin:true,loadRating:65,loadRating2:50,timeout:5})
  c.input(0,{rpm:51,rpm2:51,fuel:46.8/3600000,fuel2:55/3600000,load:-.01})
  assert.ok(Math.abs(c.read('load',0)-.72)<1e-9)
  assert.equal(c.read('load2',0),1)
  c.input(1,{load:.55,legacyLoad:.61})
  assert.equal(c.read('load',1),.55)
  c.input(2,{load:-.01})
  assert.equal(c.read('load',2),.61)
  assert.equal(c.loadReading('',2).estimated,false)
  c.input(7,{rpm:51,fuel:46.8/3600000,rpm2:0,fuel2:1/3600000})
  assert.equal(c.loadReading('',7).estimated,true)
  assert.equal(c.read('load2',7),null)
  c.c.loadRating=null
  assert.equal(c.read('load',7),null)
})

test('Buddy exposes fresh RPM and heading while retaining up to two minutes of paired fixes',()=>{
  const r=new (require('./buddy').Radar)([{id:'other'}],'own')
  const peer=r.targets.get('other')
  for(let t=0;t<=130;t+=10){
    r.input(r.own,'navigation.headingTrue',Math.PI,t)
    r.input(r.own,'navigation.position',point(0),t)
    r.input(peer,'navigation.position',point(25+t),t)
    r.read(t)
  }
  r.input(peer,'propulsion.starboard.revolutions',40,130)
  const data=r.read(130)
  assert.equal(data.heading,180)
  assert.deepEqual(data.boats[0].rpm,[{id:'starboard',value:2400}])
  assert.equal(data.boats[0].rangeHistory[0][0],-120)
  assert.equal(r.read(191).boats[0].rpm.length,0)
})

test('Trip retains the provenance of average and peak engine load after saving',()=>{
  let c=new Computer({loadRating:65})
  c.input(0,{rpm:51,fuel:46.8/3600000})
  c.command(0,'start')
  c.input(2,{load:.55})
  c.command(4,'stop')
  c=new Computer({},JSON.parse(JSON.stringify(c.save())))
  const motor=c.dashboard(5,true).engines.port
  assert.equal(motor.averageLoadEstimated,true)
  assert.equal(motor.peakLoadEstimated,true)
  assert.equal(Math.round(motor.peakLoadPercent),72)
})

test('Dock wind forecast uses rounded GPS, filters the next day and reuses cached data',async()=>{
  const t=36000
  let calls=0
  const weather=require('./weather')(async url=>{
    calls++
    assert.match(url,/lat=58.20&lon=8.28$/)
    return {ok:true,headers:{get:()=>null},json:async()=>({properties:{timeseries:
      [-1,0,1,24,25].map(h=>({time:new Date((t+h*3600)*1000).toISOString(),
        data:{instant:{details:{wind_from_direction:90,wind_speed:5}}}}))}})}
  })
  assert.equal((await weather(null,t)).status,'position')
  const position={latitude:58.2008,longitude:8.281}
  assert.deepEqual((await weather(position,t)).rows.map(row=>row.at),[t,t+3600,t+86400])
  await weather(position,t+90)
  assert.equal(calls,1)
})

test('MET nowcast keeps current rain separate from future intensity and handles unavailable radar',async()=>{
  const t=36000
  const response=coverage=>({ok:true,headers:{get:()=>null},json:async()=>({properties:{
    meta:{radar_coverage:coverage},
    timeseries:[[-300,0],[0,1.2],[300,2],[7200,4]].map(([offset,rate])=>({
      time:new Date((t+offset)*1000).toISOString(),data:{instant:{details:{precipitation_rate:rate}}}
    }))
  }})})
  const position={latitude:58.2008,longitude:8.281}
  const weather=require('./weather')
  const nowcast=weather(async url=>{
    assert.match(url,/nowcast\/2.0\/complete\?lat=58.201&lon=8.281$/)
    return response('ok')
  },'nowcast')
  const result=await nowcast(position,t)
  assert.equal(result.rate,1.2)
  assert.deepEqual(result.rows.map(row=>row.rate),[0,1.2,2])
  const offline=weather(async()=>response('no coverage'),'nowcast')
  assert.equal((await offline(position,t)).status,'unavailable')
})

test('Loggbok fuel tanks use physical position, manual overrides and safe fallback',()=>{
  const {parseProfile}=require('./loggbok'),{fuelSettings}=require('./telemetry')
  const c={tankMode:'Auto',tank1Litres:200}
  const parse=fuelTanks=>parseProfile({boatId:'test',version:1,engines:[],fuelTanks},c)
  const single={id:'t1',position:'single',name:'Diesel',capacityLitres:400}
  const profile=parse([single])
  assert.equal(fuelSettings(c,profile).count,1)
  assert.equal(fuelSettings(c,profile).tanks[0].capacityLitres,400)
  const pair=parse([{id:'t2',position:'starboard',name:'SB'},{...single,position:'port',name:'BB'}])
  assert.deepEqual(fuelSettings(c,pair).tanks.map(t=>t.name),['BB','SB'])
  assert.equal(fuelSettings({...c,tankMode:'1'},pair).tanks[0].capacityLitres,200)
  for(const invalid of [undefined,[],[single,single],[{...single,position:'port'}]])
    assert.equal(fuelSettings(c,parse(invalid)).count,null)
})
test('Single diesel sensor preserves empty, stale and invalid readings',()=>{
  const path='tanks.fuel.0.currentLevel'
  const source=new (require('./telemetry'))({tankMode:'1',tank1Path:path})
  const read=t=>source.read(t,{c:{},read:()=>null},{})
  assert.ok(!source.keys.has('tanks.fuel.stb.currentLevel'))
  source.input(path,0,1)
  assert.equal(read(1).bb,0)
  source.input(path,.8,2)
  assert.equal(read(2).bb,.8)
  assert.equal(read(63).bb,null)
  source.input(path,1.5,64)
  assert.equal(read(64).bb,null)
})

test('Dock accepts independent alternator readings and keeps their trends separate',()=>{
  const Dock=require('./dock')
  const portVoltagePath='propulsion.port.alternatorVoltage'
  const starboardVoltagePath='propulsion.starboard.alternatorVoltage'
  const dock=new Dock({dockBattery:'house',startBattery:'277-second',portVoltagePath,starboardVoltagePath})
  assert.equal(dock.paths.has('electrical.batteries.277-second.voltage'),false)
  dock.input(portVoltagePath,14.15,10,10)
  dock.input(starboardVoltagePath,14.04,10,10)
  const reading=dock.read(10)
  assert.equal(reading.voltageSide,'port')
  assert.equal(reading.dualVoltage,true)
  assert.deepEqual(reading.rows,[[0,14.15,null,14.04]])
  dock.input(starboardVoltagePath,14.06,16,16)
  assert.equal(dock.read(16).volt,null)
  assert.equal(dock.read(16).volt2,14.06)
  const single=new Dock({dockBattery:'house',starboardVoltagePath})
  single.input(starboardVoltagePath,14.04,10,10)
  assert.equal(single.read(10).voltageSide,'starboard')
  assert.equal(single.read(10).volt,14.04)
})

test('Named Dock voltage readings follow configured order and reject duplicate paths',()=>{
  const Dock=require('./dock')
  const voltageMeasurements=[
    {name:'Forbruk',path:'electrical.batteries.house.voltage'},
    {name:'Baugthruster',path:'electrical.batteries.277-second.voltage'},
    {name:'Volvo BB',path:'propulsion.port.alternatorVoltage'}
  ]
  const dock=new Dock({voltageMeasurements,startBattery:'legacy'})
  voltageMeasurements.forEach(({path},i)=>dock.input(path,12+i,10,10))
  const result=dock.read(10)
  assert.deepEqual(result.voltageMeasurements,voltageMeasurements.map(({name},i)=>({name,value:12+i})))
  assert.deepEqual(result.rows,[[0,12,null,13,14]])
  assert.equal(dock.paths.has('electrical.batteries.legacy.voltage'),false)
  assert.throws(()=>new Dock({voltageMeasurements:[voltageMeasurements[0],voltageMeasurements[0]]}),/separate/)
})

test('Buddy projects both vessels five minutes forward and suppresses old fixes',()=>{
  const radar=new (require('./buddy').Radar)([{id:'other'}],'own')
  const buddy=radar.targets.get('other')
  function send(target,at,speed){
    radar.input(target,'navigation.position',{latitude:0,longitude:0},at)
    radar.input(target,'navigation.speedOverGround',speed,at)
    radar.input(target,'navigation.courseOverGroundTrue',Math.PI/2,at)
  }
  send(radar.own,100,2)
  send(buddy,100,3)
  const read=t=>radar.read(t).boats[0].distanceInFiveMinutes
  assert.equal(Math.round(read(100)),300)
  send(radar.own,110,2)
  assert.equal(Math.round(read(110)),330)
  send(radar.own,131,2)
  assert.equal(read(131),undefined)
})

test('Buddy reports the median time between distinct received position fixes',()=>{
  const radar=new (require('./buddy').Radar)([{id:'other'}],'own')
  const buddy=radar.targets.get('other')
  const pos={latitude:0,longitude:0}
  const position=(at,receivedAt)=>radar.input(buddy,'navigation.position',pos,at,receivedAt)
  position(100,101)
  position(100,103)
  position(104,107)
  position(108,115)
  position(112,129)
  assert.equal(radar.read(129).boats[0].positionInterval,8)
  assert.equal(radar.read(190).boats[0].positionInterval,undefined)
  position(195,196)
  assert.equal(radar.read(196).boats[0].positionInterval,undefined)
})

test('Buddy aligns parallel boats between GPS and P2P updates without changing measured fixes',()=>{
  const radar=new (require('./buddy').Radar)([{id:'other'}],'own')
  const buddy=radar.targets.get('other')
  function send(target,t,m){
    radar.input(target,'navigation.position',point(m),t)
    radar.input(target,'navigation.speedOverGround',5,t)
    radar.input(target,'navigation.courseOverGroundTrue',0,t)
  }
  for(let i=0;i<120;i++){
    const t=i/4
    if(i%4===0)send(radar.own,t,5*t)
    if(i%40===0)send(buddy,t,100+5*t)
    assert.ok(Math.abs(radar.read(t).boats[0].distance-100)<.001)
  }
  assert.deepEqual(radar.own.pos.value,point(145))
  assert.equal(Math.round(radar.read(33).boats[0].distance),105)
  assert.equal(radar.read(40).boats[0].distance,undefined)
})

function radarDisplay(){
  const context={localStorage:{}}
  require('node:vm').runInNewContext(fs.readFileSync(require.resolve('./public/radar.js'),'utf8'),context)
  return context
}

test('Buddy display at 0.5 Hz uses relative motion and blends GPS corrections without accumulating drift',()=>{
  const {radarTrack,radarPoint}=radarDisplay()
  const radar=new (require('./buddy').Radar)([{id:'other'}],'own')
  const buddy=radar.targets.get('other')
  function send(target,t,m,speed){
    radar.input(target,'navigation.position',point(m),t)
    radar.input(target,'navigation.speedOverGround',speed,t)
    radar.input(target,'navigation.courseOverGroundTrue',0,t)
  }
  send(radar.own,0,0,3)
  send(buddy,0,100,5)
  const first=radar.read(.75)
  const a=radarTrack(first.boats[0],first,.75,null,true)
  for(let i=0;i<=120;i++){
    const t=.75+i/60
    assert.ok(Math.abs(radarPoint(a,t).y+100+2*t)<.001)
  }
  send(radar.own,2,6,3)
  send(buddy,2,114,5)
  const second=radar.read(2.75)
  assert.equal(second.boats[0].positionHz,.5)
  const b=radarTrack(second.boats[0],second,2.75,a,true)
  assert.equal(radarPoint(b,2.75).y,radarPoint(a,2.75).y)
  assert.ok(Math.abs(radarPoint(b,4.55).y+113.1)<.001)
  assert.equal(radarPoint(b,12).y,radarPoint(b,5).y)
  const jump=radarTrack({...second.boats[0],distance:200},second,2.75,a,true)
  assert.equal(radarPoint(jump,2.75).y,-200)
  const still=radarTrack(second.boats[0],second,2.75,a,false)
  assert.equal(radarPoint(still,4).y,still.y)
  assert.equal(radar.read(9).boats[0].positionHz,undefined)
  assert.equal(radar.read(9).boats[0].motionSeconds,0)
})

test('Buddy keeps own heading and COG between ten-second reports and expires them after 20 seconds',()=>{
  const radar=new (require('./buddy').Radar)([],'own')
  const report=(at)=>{
    radar.input(radar.own,'navigation.headingTrue',Math.PI,at)
    radar.input(radar.own,'navigation.courseOverGroundTrue',Math.PI/2,at)
  }
  report(0)
  radar.input(radar.own,'navigation.speedOverGround',3,10)
  assert.equal(radar.read(10.02).heading,180)
  assert.equal(radar.read(10.02).course,90)
  report(10.03)
  radar.input(radar.own,'navigation.speedOverGround',3,30)
  assert.equal(radar.read(30.02).heading,180)
  assert.equal(radar.read(30.02).course,90)
  assert.equal(radar.read(30.04).heading,null)
  assert.equal(radar.read(30.04).course,null)
})

test('Buddy heading filter crosses north on the short arc and follows large turns immediately',()=>{
  const {stableHeading,rangeScale}=radarDisplay()
  assert.equal(stableHeading(30,30.4),30)
  assert.ok(stableHeading(359,1)>359.5)
  assert.ok(stableHeading(1,359)<.5)
  assert.equal(stableHeading(359,20),20)
  assert.equal(stableHeading(0,null),null)
  assert.equal(rangeScale(101,100),200)
  assert.equal(rangeScale(99,200),200)
  assert.equal(rangeScale(85,200),100)
})

test('Buddy Dock pairs position fixes, identifies depth and wind reference and expires measurements',()=>{
  const radar=new (require('./buddy').Radar)([{id:'other'}],'own')
  const buddy=radar.targets.get('other')
  const send=(path,value,at=10)=>radar.input(buddy,path,value,at)
  radar.input(radar.own,'navigation.position',point(0),10)
  radar.input(radar.own,'navigation.position',point(20),12)
  send('navigation.position',point(100))
  send('environment.depth.belowTransducer',4)
  send('environment.wind.speedApparent',2)
  const read=t=>radar.dock(t)[0]
  assert.equal(Math.round(read(12).range),100)
  assert.equal(read(12).depth.value,4)
  assert.equal(read(12).trueWind,false)
  send('environment.depth.belowKeel',3,12)
  send('environment.wind.speedTrue',0,12)
  assert.equal(read(13).underKeel,true)
  assert.equal(read(13).depth.value,3)
  assert.equal(read(13).wind.value,0)
  assert.equal(read(28).depth,null)
  assert.equal(read(28).range,null)
  assert.equal(read(28).wind,null)
})

test('Buddy Dock keeps depth references separate and requires sustained low speed',()=>{
  const r=new (require('./buddy').Radar)([{id:'other'}],'own')
  const send=(path,v,t)=>r.input(r.targets.get('other'),path,v,t)
  const read=t=>r.dock(t)[0]
  for(const t of [0,10,20,30])send('navigation.speedOverGround',.1,t)
  assert.equal(read(30).stationary,true)
  send('navigation.speedOverGround',.1,50)
  assert.equal(read(50).stationary,false)
  send('environment.wind.angleApparent',-Math.PI/2,100)
  send('environment.wind.speedApparent',4,100)
  assert.equal(read(100).windFrom,270)
  send('environment.wind.speedTrue',5,100)
  assert.equal(read(100).windFrom,null)
  for(const t of [0,20,60,100])send('environment.depth.belowTransducer',t/10,t)
  assert.deepEqual(read(100).depths,[[-80,2],[-40,6],[0,10]])
  send('environment.depth.belowKeel',8,100)
  assert.deepEqual(read(100).depths,[[0,8]])
})

test('Chart traffic merges by MMSI, filters source, excludes self and drops stale fixes',()=>{
 const {traffic}=require('./buddy')
 const own={latitude:58,longitude:8},t=1700000000
 const boat=(source,age)=>({mmsi:'123456789',navigation:{position:{value:{...own,longitude:8.002},timestamp:new Date((t-age)*1000).toISOString(),$source:source}}})
 const vessels={a:boat('AIS.1',12),b:boat('signalk-p2p.XX',2),selfBoat:{...boat('AIS',1),mmsi:'987654321'}}
 const app={selfId:'selfBoat',getPath:key=>key==='vessels'?vessels:null}
 const read=(mode,delta=0)=>traffic(app,own,t+delta,mode)
 assert.equal(read('both').length,1)
 assert.equal(read('both')[0].both,true)
 assert.equal(read('both')[0].age,2)
 assert.equal(read('ais')[0].age,12)
 assert.equal(read('p2p',61).length,0)
 assert.equal(read('both',61)[0].peer,false)
 assert.equal(read('both',181).length,0)
})
test('Active track accepts GPS only, resumes with a gap and clears on stop',()=>{
 const c=new Computer()
 c.command(0,'start')
 c.input(1,boat(0,2))
 c.input(4,boat(8,2))
 c.input(5,boat(2000,2))
 assert.equal(c.trail.length,2)
 const next=new Computer({},JSON.parse(JSON.stringify(c.save())))
 next.input(7,boat(15,2))
 next.input(10,boat(21,2))
 next.input(100,boat(200,2))
 assert.deepEqual(next.trail.map(p=>p[3]),[true,false,true,false,true])
 next.command(101,'stop')
 assert.equal(next.trail.length,0)
 assert.equal(next.save().trail,undefined)
})
test('Automatic trip includes pre-roll track and bounds long recordings',()=>{
 const c=new Computer()
 run(c,0,20000,t=>boat(t*3,3))
 assert.ok(c.trip&&c.trail.length<=4096)
 assert.equal(c.trail[0][0],c.trip.startTime)
 assert.equal(c.trail.at(-1)[0],20000)
})

test('Dashboard resumes the active track, resets invalid cursors and measures checkpoints',async t=>{
 const path=require('node:path')
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tc-track-'))
 let clock=Date.now(),send,body
 t.mock.method(Date,'now',()=>clock)
 const routes={}
 const plugin=require('./index')({getDataDirPath:()=>dir,setPluginStatus(){},handleMessage(){},
   subscriptionmanager:{subscribe(s,u,e,cb){send=cb}}})
 plugin.registerWithRouter({get(k,f){routes[k]=f},post(k,f){routes[k]=f}})
 const res={set(){return this},json(v){body=v},getHeader(){return 123}}
 const action=action=>routes['/control/:action']({params:{action},is:()=>true},res)
 const gps=(seconds,y)=>{
   clock+=seconds*1000
   send({updates:[{values:[{path:'navigation.position',value:point(y)},{path:'navigation.speedOverGround',value:3}]}]})
 }
 const read=(track,after)=>{
   routes['/dashboard']({query:{coast:'',trail:'1',track,after}},res)
   return body
 }
 const stats=async()=>{await routes['/diagnostics']({},res);return body}
 plugin.start()
 t.after(()=>{plugin.stop();fs.rmSync(dir,{recursive:true,force:true})})
 action('start')
 gps(1,0)
 const file=path.join(dir,'buddy-coast-v1','60_5.json')
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file,JSON.stringify({key:'60_5',lat:60,lon:5,paths:[]}))
 read()
 for(let i=0;i<50&&!body.track;i++){
   await new Promise(done=>setTimeout(done,5))
   read()
 }
 const {track,trail}=body
 assert.ok(track)
 assert.equal(trail.length,1)
 gps(4,12)
 assert.equal(read(track,'1').trail.length,1)
 assert.equal(read(track,'2').trail.length,0)
 assert.equal(read('old','1').trail.length,2)
 assert.equal(read(track,'3').offset,0)
 const first=await stats()
 assert.equal(first.points,2)
 assert.equal(first.bytes,first.requests*123)
 assert.ok(first.cacheBytes>0)
 gps(600,100)
 const saved=(await stats()).writes
 gps(10,130)
 assert.equal((await stats()).writes,saved)
 gps(50,280)
 assert.equal((await stats()).writes,saved+1)
 action('stop')
 assert.equal(read(track,2).trail,undefined)
 assert.equal((await stats()).writes,saved+2)
})

test('Individual battery SOC never substitutes for the shunt or changes trip SOC',()=>{
  const opts={battery:'house',pack1Path:'bms.one.soc',pack2Path:'bms.two.soc',pack3Path:'bms.three.soc'}
  const sensor=new (require('./telemetry'))(opts)
  const c=new Computer(opts)
  c.input(1,{soc:.6})
  c.command(1,'start')
  c.input(2,{soc:.7})
  sensor.input(opts.pack1Path,.8,2)
  sensor.input(opts.pack2Path,0,2)
  sensor.input(opts.pack3Path,1,2)
  sensor.input(opts.pack1Path,.1,1)
  const live=sensor.read(2,c,{})
  assert.equal(live.soc,70)
  assert.deepEqual(live.packs,[{number:1,soc:80},{number:2,soc:0},{number:3,soc:100}])
  assert.equal(formatted(c.report(2)).display.socChangePercentagePoints,10)
  sensor.input(opts.pack2Path,82,3)
  assert.equal(sensor.read(3,c,{}).packs[1].soc,null)
  assert.equal(sensor.read(65,c,{}).soc,null)
  assert.equal(sensor.read(65,c,{}).packs[0].soc,80)
  assert.equal(sensor.read(123,c,{}).packs[0].soc,null)
})

test('Electrical separates AC shore power from DC charging and hides unconfigured readings',()=>{
  const Telemetry=require('./telemetry')
  const c=new Computer()
  const basic=new Telemetry({}).read(1,c,{})
  assert.deepEqual(basic.packs,[])
  assert.deepEqual(basic.solarSources,[])
  const meter=new Telemetry({victronLayout:true,shorePowerPath:'ac.power',chargerCurrentPath:'dc.charger',
    chargerStagePath:'dc.stage',fixedpowerPath:'roof.watts'})
  for(const [p,v] of [['ac.power',328],['dc.charger',18],['dc.stage','Bulk'],['roof.watts',186],
    ['electrical.solar.mobile.power',95],['electrical.batteries.fomleMonitor.current',32.2]])meter.input(p,v,0)
  const r=meter.read(1,c,{})
  assert.deepEqual([r.amps,r.shorePower,r.chargerCurrent,r.chargerStage],[32.2,328,18,'Bulk'])
  assert.deepEqual(r.sun,[[1,186,95]])
  assert.deepEqual(r.solarSources,['fixed','mobile'])
  assert.equal(meter.read(11,c,{}).chargerCurrent,null)
  assert.equal(meter.read(61,c,{}).shorePower,null)
  assert.equal(meter.read(121,c,{}).chargerStage,null)
})
