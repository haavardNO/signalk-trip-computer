'use strict'
const version=require('./package.json').version

function dockWeather(fetchForecast=fetch,kind='locationforecast') {
  const immediate=kind==='nowcast'
  let cache,pending,lastAttempt=-Infinity
  return async function forecast(position,t) {
    if(!position || !Number.isFinite(position.latitude) || !Number.isFinite(position.longitude) ||
       Math.abs(position.latitude)>90 || Math.abs(position.longitude)>180) return {status:'position'}
    const query=new URLSearchParams({lat:position.latitude.toFixed(immediate?3:2),lon:position.longitude.toFixed(immediate?3:2)})
    const key=query.toString()
    if(cache?.key!==key || t>=cache.expires) {
      if(!pending && t-lastAttempt>=60) {
        lastAttempt=t
        pending=(async()=>{
          const response=await fetchForecast('https://api.met.no/weatherapi/'+kind+'/2.0/complete?'+key,{
            headers:{'User-Agent':'signalk-trip-computer/'+version+' https://github.com/haavardNO/signalk-trip-computer'},
            signal:AbortSignal.timeout(8000)
          })
          if(!response.ok)throw Error('Forecast unavailable')
          const body=await response.json()
          const coverage=body.properties?.meta?.radar_coverage
          if(immediate&&coverage&&coverage!=='ok')throw Error('No radar coverage')
          const rows=(body.properties?.timeseries||[]).map(row=>{
            const at=Date.parse(row.time)/1000
            const v=row.data?.instant?.details
            if(immediate)return {at,rate:v?.precipitation_rate}
            return {at,from:v?.wind_from_direction,speed:v?.wind_speed,gust:v?.wind_speed_of_gust,
              rain:row.data?.next_1_hours?.details?.precipitation_amount}
          }).filter(row=>Number.isFinite(row.at)&&(immediate?
            Number.isFinite(row.rate)&&row.rate>=0:
            Number.isFinite(row.speed)&&row.speed>=0&&Number.isFinite(row.from)&&row.from>=0&&row.from<=360))
          if(!rows.length)throw Error('Empty forecast')
          const expires=Date.parse(response.headers.get('expires'))/1000
          cache={key,rows,expires:Math.max(t+(immediate?300:1800),expires||0)}
        })().catch(()=>{}).finally(()=>{pending=null})
      }
      if(pending)await pending
    }
    if(cache?.key!==key || t>=cache.expires)return {status:'unavailable'}
    if(immediate){
      const current=cache.rows.filter(row=>row.at<=t).at(-1)
      const rows=cache.rows.filter(row=>row.at>=t-600&&row.at<=t+3600)
      const rate=current&&t-current.at<=600?current.rate:null
      return rows.length?{status:'ok',rate,rows}:{status:'unavailable'}
    }
    const hour=Math.floor(t/3600)*3600
    const rows=cache.rows.filter(row=>row.at>=hour&&row.at<=t+86400)
    return rows.length?{status:'ok',rows}:{status:'unavailable'}
  }
}
module.exports=dockWeather
