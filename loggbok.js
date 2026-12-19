'use strict'

// Only read the local plugin. Never send device credentials or follow redirects.
async function readProfile(app) {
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
  const boatId=clean(p?.boatId)
  if(p?.version!==1 || !boatId || !Array.isArray(p.engines)) throw Error('unsupported')
  if(c.loggbokBoatId && c.loggbokBoatId!==boatId) throw Error('boat')
  if(p.engines.length!==c.engineCount) throw Error('count')
  const ids=new Set()
  const engines=p.engines.map(m=>{
    const id=clean(m?.id)
    if(!id||ids.has(id)) throw Error('mapping')
    ids.add(id)
    return m
  })
  if(c.twin) {
    const positions=['port','starboard']
    if(!positions.every(side=>engines.some(m=>m.position===side))) throw Error('mapping')
    engines.sort((a,b)=>positions.indexOf(a.position)-positions.indexOf(b.position))
    if(c.engine==='starboard'||c.secondEngine==='port') engines.reverse()
  }
  const make=clean(p.make)
  const brand=make.toLowerCase().replace(/\s/g,'')
  const hull=['Planing','Semi-displacement','Displacement'].includes(p.hull)?p.hull:c.hull
  const profile={boatId,syncedAt:Number.isFinite(Date.parse(p.syncedAt))?p.syncedAt:null,
    boatName:clean(p.boatName)||c.boatName,boatModel:[make,clean(p.model)].filter(Boolean).join(' ')||c.boatModel,
    logo:brand==='scand'?'Scand':brand==='nordwest'?'Nord West':make?'Trip Computer':c.logo,hull}
  engines.forEach((m,i)=>{
    const name=[clean(m.make),clean(m.model)].filter(Boolean).join(' ')
    const fallback=i && c.secondEngineModel!=='Same as first'?c.secondEngineModel:c.engineModel
    profile[i?'secondEngineModel':'engineModel']=name||fallback
    const rpm=i?c.secondMaxRPM||c.maxRPM:c.maxRPM
    const fuel=i?c.secondMaxLPH||c.maxLPH:c.maxLPH
    profile[i?'secondMaxRPM':'maxRPM']=Number.isFinite(m.maxRPM)&&m.maxRPM>c.rpm&&m.maxRPM<=12000?m.maxRPM:rpm
    profile[i?'secondMaxLPH':'maxLPH']=Number.isFinite(m.maxLPH)&&m.maxLPH>=0.1&&m.maxLPH<=100000?m.maxLPH:fuel
  })
  profile.motorIds=engines.map(m=>clean(m.id))
  return profile
}
function syncProfile(app,computer,manual,notify) {
  let stopped=false,busy=false,pending=null
  let bound=computer.profileSnapshot
  const apply=()=>{
    if(!pending||computer.trip||computer.pending) return
    if(pending===manual) {
      Object.assign(computer.c,manual)
      computer.profileSnapshot=null
      pending=null
      computer.sync.pending=false
      notify()
      return
    }
    Object.assign(computer.c,pending)
    computer.profileSnapshot=pending
    pending=null
    computer.sync.pending=false
    notify()
  }
  async function poll(){
    if(stopped||busy) return
    busy=true
    try {
      const p=parseProfile(await readProfile(app),manual)
      if(stopped) return
      const old=computer.profileSnapshot
      if(bound && bound.boatId!==p.boatId) throw Error('boat')
      if(bound && bound.motorIds.join('\0')!==p.motorIds.join('\0')) throw Error('mapping')
      bound=p
      const same=old && Object.keys(p).every(k=>k==='syncedAt'||JSON.stringify(p[k])===JSON.stringify(old[k]))
      pending=same?null:p
      computer.sync={state:'ok',syncedAt:p.syncedAt,pending:!!pending}
      apply()
    } catch(e) {
      if(stopped) return
      if(pending!==manual) pending=null
      const state=['auth','count','boat','mapping','unsupported'].includes(e.message)?e.message:'offline'
      const reset=!!computer.profileSnapshot && ['boat','mapping','count'].includes(state)
      computer.sync={...computer.sync,state,pending:reset||pending===manual}
      if(reset) {pending=manual;apply()}
    } finally {busy=false}
  }
  computer.sync={state:'waiting'}
  poll()
  const timer=setInterval(poll,60000)
  return {apply,stop(){stopped=true;clearInterval(timer)}}
}
module.exports={parseProfile,syncProfile}
