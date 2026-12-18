'use strict'

// Only this view is converted. Machine-readable values retain Signal K units.
const fields={
  socChange:['socChangePercentagePoints',100,1],
  currentSpeed:['currentSpeedKnots',3600/1852],
  averageSpeed:['averageSpeedKnots',3600/1852],
  maximumSpeed:['maximumSpeedKnots',3600/1852],
  distance:['distanceNM',1/1852],
  fallbackDistance:['fallbackDistanceNM',1/1852],
  currentFuelRate:['currentLitresPerHour',3600000],
  averageFuelRate:['averageLitresPerHour',3600000],
  currentFuelPerDistance:['currentLitresPerNM',1852000],
  averageFuelPerDistance:['averageLitresPerNM',1852000],
  fuelUsed:['fuelUsedLitres',1000],
  fuelCoverage:['fuelCoveragePercent',100,1],
  currentLoad:['currentLoadPercent',100,1],
  averageLoad:['averageLoadPercent',100,1],
  currentRevolutions:['currentRPM',60,0],
  averageRevolutions:['averageRPM',60,0]
}
function duration(seconds) {
  const s=Math.round(seconds)
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60]
    .map(n=>String(n).padStart(2,'0')).join(':')
}
function display(data) {
  const out={}
  for(const [key,[name,factor,precision=2]] of Object.entries(fields)) {
    if(Object.hasOwn(data,key))
      out[name]=data[key]==null?null:Number((data[key]*factor).toFixed(precision))
  }
  for(const k of ['tripTime','runningTime']) if(k in data) out[k]=duration(data[k])
  for(const k of ['startTime','endTime']) if(k in data)
    out[k]=data[k]==null?null:new Date(data[k]).toISOString()
  return out
}
function formatted(report) {
  const {engines,...data}=report
  const result={...data,display:display(data),engines:{}}
  for(const [id,stats] of Object.entries(engines))
    result.engines[id]={...stats,display:display(stats)}
  return result
}
function flatten(data,prefix) {
  return Object.entries(data).flatMap(([key,value])=>{
    const path=prefix+'.'+key
    if(key==='active' && value===null) return []
    return value && typeof value==='object'?flatten(value,path):[{path,value}]
  })
}
module.exports={formatted,flatten}
