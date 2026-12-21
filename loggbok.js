'use strict'

// Only read the local plugin. Never send device credentials or follow redirects.
async function readProfile(app,getProfile) {
  if(getProfile) return getProfile()
  // Optional public provider supplied by the sibling plugin on secured servers.
  const provider=app.pluginsMap?.['signalk-loggbok']
  if(typeof provider?.getBoatProfile==='function') {
    let timer
    try {
      return await Promise.race([provider.getBoatProfile(),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('offline')),4500)
      })])
    } finally {clearTimeout(timer)}
  }
  const port=Number(process.env.PORT)||Number(app.config?.settings?.port)||3000
  const url='http://127.0.0.1:'+port+'/plugins/signalk-loggbok/'
  for(const route of ['profile','status']) {
    const response=await fetch(url+route,{signal:AbortSignal.timeout(4500),redirect:'error'})
    if(response.status===404 && route==='profile') continue
    if(!response.ok) throw Error([401,403].includes(response.status)?'auth':'offline')
    const body=await response.json()
    return route==='profile'?body:body.profile
  }
}
function clean(value) {
  return typeof value==='string'?value.trim().slice(0,100):''
}
function parseProfile(p,c) {
  if(p==null) throw Error('none')
  const boatId=clean(p.boatId)
  if(p.version!==1 || !boatId || !Array.isArray(p.engines)) throw Error('unsupported')
  if(c.loggbokBoatId && c.loggbokBoatId!==boatId) throw Error('boat')
  const count=p.engines.length
  if(count>2) throw Error('count')
  const positions=count===2?['port','starboard']:['single']
  if(count===2 && (c.engine==='starboard'||c.secondEngine==='port')) positions.reverse()
  const engines=count?positions.map(side=>p.engines.find(m=>m?.position===side)):[]
  const ids=engines.map(m=>clean(m?.id))
  if(ids.some(id=>!id)||new Set(ids).size!==count) throw Error('mapping')
  const paths=[c.engine||'port',c.secondEngine||'starboard']
  if(count===2 && paths[0]===paths[1]) throw Error('mapping')
  const make=clean(p.make),brand=make.toLowerCase().replace(/\s/g,'')
  const profile={boatId,revision:clean(p.revision),syncedAt:Number.isFinite(Date.parse(p.syncedAt))?p.syncedAt:null,
    boatName:clean(p.boatName),boatModel:[brand==='nordwest'?'NordWest':make,clean(p.model)].filter(Boolean).join(' '),
    logo:brand==='scand'?'Scand':brand==='nordwest'?'Nord West':'Trip Computer',
    hull:['Planing','Semi-displacement','Displacement'].includes(p.hull)?p.hull:'Unknown',
    engineCount:count||c.engineCount,twin:count?count===2:c.twin,motorIds:ids,
    mapping:engines.map((m,i)=>({id:ids[i],position:m.position,path:paths[i]}))}
  engines.forEach((m,i)=>{
    const name=[clean(m.make),clean(m.model)].filter(Boolean).join(' ')
    profile[i?'secondEngineModel':'engineModel']=name||'Unspecified'
    const rpm=i?c.secondMaxRPM||c.maxRPM:c.maxRPM
    const fuel=i?c.secondMaxLPH||c.maxLPH:c.maxLPH
    profile[i?'secondMaxRPM':'maxRPM']=Number.isFinite(m.maxRPM)&&m.maxRPM>c.rpm&&m.maxRPM<=12000?m.maxRPM:rpm
    const rated=Number.isFinite(m.maxLPH)&&m.maxLPH>=0.1&&m.maxLPH<=100000
    profile[i?'loadRating2':'loadRating']=rated?m.maxLPH:(i?c.loadRating2:c.loadRating)
    profile[i?'secondMaxLPH':'maxLPH']=Number.isFinite(m.maxLPH)&&m.maxLPH>=0.1&&m.maxLPH<=100000?m.maxLPH:fuel
  })
  // Optional metadata only. Sensor paths always stay local.
  const tanks=p.fuelTanks
  if(Array.isArray(tanks)&&[1,2].includes(tanks.length)){
    const sorted=(tanks.length===1?['single']:['port','starboard']).map(pos=>tanks.find(t=>t?.position===pos))
    if(sorted.every(t=>clean(t?.id))&&new Set(sorted.map(t=>clean(t.id))).size===sorted.length)
      profile.fuelTanks=sorted.map(t=>({id:clean(t.id),position:t.position,name:clean(t.name).slice(0,24),
        capacityLitres:Number.isFinite(t.capacityLitres)&&t.capacityLitres>0&&t.capacityLitres<=1000000?t.capacityLitres:null}))
  }
  return profile
}
function syncProfile(app,computer,manual,notify) {
  let stopped=false,busy=false,candidate=null,pending
  let getProfile, refresh=false
  const signature=p=>JSON.stringify([p.boatId,p.mapping])
  const apply=()=>{
    if(pending===undefined||computer.trip||computer.pending) return
    const profile=pending
    pending=undefined
    computer.sync.pending=false
    const changed=computer.c.twin!==(profile?.twin??manual.twin)
    Object.assign(computer.c,manual,profile)
    if(changed){
      computer.history=[]
      computer.preSamples=[]
      computer.detectedSecond=false
      for(const k of ['rpm2','load2','fuel2']) delete computer.s[k]
    }
    computer.profileSnapshot=profile
    notify()
  }
  function stage(profile,state,proposal=null){
    const old=computer.profileSnapshot||null
    pending=JSON.stringify(old)===JSON.stringify(profile)?undefined:profile
    computer.sync={state,syncedAt:candidate?.syncedAt,revision:candidate?.revision,
      pending:pending!==undefined,proposal}
    apply()
  }
  function evaluate(p){
    candidate=p
    if(computer.binding!==signature(p)){
      computer.binding=null
      if(p.mapping.length){
        stage(null,'confirm',{boatId:p.boatId,boatName:p.boatName,boatModel:p.boatModel,mapping:p.mapping})
        return
      }
    }
    stage(p,p.mapping.length?'ok':'empty')
  }
  async function poll(){
    if(stopped||busy) return
    busy=true
    try {
      const raw=await readProfile(app,getProfile)
      if(!stopped) evaluate(parseProfile(raw,manual))
    } catch(e) {
      if(stopped) return
      candidate=null
      const state=['auth','count','boat','mapping','unsupported','none'].includes(e.message)?e.message:'offline'
      if(['boat','count','mapping'].includes(state)) computer.binding=null
      stage(null,state)
    } finally {
      busy=false
      if(refresh && !stopped){
        refresh=false
        void poll()
      }
    }
  }
  function confirm(proposal){
    if(stopped||busy||computer.trip||computer.pending||!candidate||!computer.sync.proposal||
      JSON.stringify(proposal)!==JSON.stringify(computer.sync.proposal)) return false
    computer.binding=signature(candidate)
    evaluate(candidate)
    return true
  }
  computer.sync={state:'waiting'}
  const unsubscribe=app.onPropertyValues?.('signalk-loggbok.getBoatProfile',values=>{
    const value=(values||[]).filter(Boolean).at(-1)?.value
    const provider=typeof value==='function'?value:null
    if(stopped||getProfile===provider) return
    getProfile=provider
    if(busy) refresh=true
    else queueMicrotask(()=>{if(!busy) void poll()})
  })
  poll()
  const timer=setInterval(poll,60000)
  return {apply,confirm,poll,stop(){stopped=true;clearInterval(timer);unsubscribe?.()}}
}
module.exports={parseProfile,syncProfile}
