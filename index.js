'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {Computer,settings}=require('./engine')
const now=()=>Date.now()/1000
const properties={
  parallel:{type:'boolean',title:'Parallel test mode – publish to navigation.tripComputerTest',default:true},
  engine:{type:'string',title:'Engine ID under propulsion',default:'port',pattern:'^[a-zA-Z0-9_-]+$'}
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
    const report=computer.report(t)
    const values=Object.entries(report).filter(([k,v])=>k!=='active'||v!==null)
      .map(([k,value])=>({path:prefix+'.'+k,value}))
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
    for(const [k,p] of Object.entries(properties)) {
      if(typeof opt[k]!==p.type || (p.type==='number' && (!Number.isFinite(opt[k]) ||
        opt[k]<p.minimum || opt[k]>p.maximum)) || (p.pattern && !new RegExp(p.pattern).test(opt[k])))
        throw Error('Invalid setting: '+k)
    }
    if(opt.stop>=opt.start || opt.start>=opt.maxSpeed) throw Error('Check speed thresholds')
    prefix=opt.parallel?'navigation.tripComputerTest':'navigation.tripComputer'
    const motor='propulsion.'+opt.engine+'.'
    const paths=new Map([['navigation.position','pos'],['navigation.speedOverGround','speed'],
      [motor+'revolutions','rpm'],[motor+'fuel.rate','fuel'],[motor+'load','load']])
    const dir=app.getDataDirPath()
    fs.mkdirSync(dir,{recursive:true})
    file=path.join(dir,prefix+'.json')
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
    router.get('/status',(req,res)=>computer?res.json(computer.report(now())):res.sendStatus(503))
    router.post('/control/:action',(req,res)=>{
      if(!computer) return res.sendStatus(503)
      if(!req.is('application/json')) return res.sendStatus(415)
      try { update({},req.params.action); res.json(computer.report(now())) }
      catch(e) { res.status(400).json({error:e.message}) }
    })
  }
  return plugin
}
