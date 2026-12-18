'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {Computer,settings}=require('./engine')
const {formatted,flatten}=require('./display')
const now=()=>Date.now()/1000
const properties={
  parallel:{type:'boolean',title:'Parallel test mode – publish to navigation.tripComputerTest',default:true},
  battery:{type:'string',title:'Battery bank ID under electrical.batteries (blank disables SOC)',default:'fomleMonitor',pattern:'^[a-zA-Z0-9_-]*$'},
  engineCount:{type:'integer',title:'Number of engines',enum:[1,2],default:1},
  secondEngine:{type:'string',title:'Second engine ID under propulsion',default:'starboard',pattern:'^[a-zA-Z0-9]+$'},
  engine:{type:'string',title:'First engine ID under propulsion (match the existing Signal K path)',default:'port',pattern:'^[a-zA-Z0-9]+$'}
}
for(const [key,[title,value,minimum,maximum]] of Object.entries(settings))
  properties[key]={type:'number',title,default:value,minimum,...(maximum==null?{}:{maximum})}

module.exports=app=>{
  let computer,file,timer,prefix,unsubs=[],lastPublish,lastSave,previous
  const plugin={
    id:'signalk-trip-computer',name:'Signal K Trip Computer',
    description:'Beta · Automatic trip detection using GPS and engine data',
    schema:{type:'object',properties}
  }
  function save(t) {
    const json=JSON.stringify(computer.save())
    if(json!==previous) {
      fs.writeFileSync(file+'.tmp',json,{mode:0o600})
      fs.renameSync(file+'.tmp',file)
      previous=json
    }
    lastSave=t
  }
  function publish(t) {
    const values=flatten(formatted(computer.report(t)),prefix)
    lastPublish=t
    app.handleMessage(plugin.id,{updates:[{timestamp:new Date(t*1000).toISOString(),values}]})
  }
  function update(data={},action) {
    const t=now()
    const before=computer.report(t)
    if(action) computer.command(t,action)
    else computer.input(t,data)
    const after=computer.report(t)
    const change=action || before.active!==after.active || before.state!==after.state
    if(change || t-lastSave>=10) {
      try { save(t) } catch(e) { app.setPluginError('Could not save trip: '+e.message) }
    }
    if(change || t-lastPublish>=10) publish(t)
  }
  plugin.start=(options={})=>{
    if(computer) plugin.stop()
    const opt=Object.fromEntries(Object.entries(properties).map(([k,p])=>[k,options[k]??p.default]))
    if(options.engineCount==null && options.twin===true) opt.engineCount=2
    if(!properties.engineCount.enum.includes(opt.engineCount)) throw Error('Select one or two engines')
    opt.twin=opt.engineCount===2
    for(const [k,p] of Object.entries(properties)) {
      if(p.type==='integer') continue
      if(typeof opt[k]!==p.type || (p.type==='number' && (!Number.isFinite(opt[k]) ||
        opt[k]<p.minimum || opt[k]>p.maximum)) || (p.pattern && !new RegExp(p.pattern).test(opt[k])))
        throw Error('Invalid setting: '+k)
    }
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
    if(opt.twin) {
      const second='propulsion.'+opt.secondEngine+'.'
      paths.set(second+'revolutions','rpm2')
      paths.set(second+'fuel.rate','fuel2')
      paths.set(second+'engineLoad','load2')
      paths.set(second+'load','legacyLoad2')
    }
    if(opt.battery) paths.set('electrical.batteries.'+opt.battery+'.capacity.stateOfCharge','soc')
    const dir=app.getDataDirPath()
    fs.mkdirSync(dir,{recursive:true})
    const mode=opt.twin?'.'+opt.engine+'.'+opt.secondEngine:''
    file=path.join(dir,prefix+mode+'.json')
    previous=fs.existsSync(file)?fs.readFileSync(file,'utf8'):null
    computer=new Computer(opt,previous?JSON.parse(previous):{})
    lastPublish=lastSave=0
    const stamps={}
    try {
      app.subscriptionmanager.subscribe({context:'vessels.self',
        subscribe:Array.from(paths.keys(),path=>({path,policy:'instant',minPeriod:200}))},
      unsubs,e=>app.setPluginError(String(e)),delta=>{
        if(!computer) return
        for(const u of delta.updates||[]) {
          const t=now(), stamp=u.timestamp==null?t:Date.parse(u.timestamp)/1000
          if(!Number.isFinite(stamp)||stamp<t-opt.timeout||stamp>t+5) continue
          const data={}
          for(const {path,value} of u.values||[]) {
            const key=paths.get(path)
            if(key && !(stamp<stamps[key])) {
              data[key]=value
              stamps[key]=stamp
            }
          }
          for(const suffix of ['','2']) {
            const key='load'+suffix, legacy='legacyLoad'+suffix
            if(!(key in data) && legacy in data && !(stamps[key]>=t-opt.timeout))
              data[key]=data[legacy]
            delete data[legacy]
          }
          if(Object.keys(data).length) update(data)
        }
      })
      update()
      timer=setInterval(()=>update(),1000)
      app.setPluginStatus('Publishing to '+prefix)
    } catch(e) { plugin.stop(); throw e }
  }
  plugin.stop=()=>{
    clearInterval(timer)
    unsubs.splice(0).forEach(f=>f())
    if(computer) {
      computer.advance(now())
      try { save(now()) } finally { computer=null }
    }
  }
  plugin.registerWithRouter=router=>{
    router.get('/dashboard',(req,res)=>{
      if(!computer) return res.sendStatus(503)
      const t=now(), last=computer.dashboard(t,true)
      res.set('Cache-Control','no-store').json({
        parallel:prefix==='navigation.tripComputerTest',
        live:formatted(computer.dashboard(t)),last:last?formatted(last):null
      })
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
