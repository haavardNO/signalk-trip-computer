'use strict'

const zones={aftCabin:'Aft cabin',cockpit:'Cockpit',cabin:'Cabin',refrigerator:'Refrigerator',coolBox:'Cool box'}

// Independent of trip boundaries. All history clocks use server seconds.
module.exports=class Telemetry {
  constructor(c) {
    const bank='electrical.batteries.'+(c.battery||c.dockBattery||'fomleMonitor')
    this.paths={
      voltage:bank+'.voltage', amps:bank+'.current',
      alt:'electrical.alternators.port.current', loads:'electrical.loads.house.current',
      bb:c.tank1Path||'tanks.fuel.bb.currentLevel', sb:c.tank2Path||'tanks.fuel.stb.currentLevel'
    }
    for(const side of ['fixed','mobile']){
      const base=c[side+'Solar']||'electrical.solar.'+side
      if(!/^[\w-]+(?:\.[\w-]+)+$/.test(base))throw Error('Invalid solar prefix')
      for(const key of ['power','current','energyToday'])this.paths[side+key]=base+'.'+key
    }
    for(const zone of Object.keys(zones)){
      this.paths[zone]=c[zone+'Path']||'environment.inside.'+zone+'.temperature'
    }
    if(c.tankMode==='1'||this.paths.bb===this.paths.sb)delete this.paths.sb
    this.values=new Map()
    this.keys=new Set(Object.values(this.paths))
    this.rows=[]
    this.sun=[]
    this.sign=c.invertCurrent?-1:1
  }
  input(path,value,stamp){
    if(this.keys.has(path)&&!(this.values.get(path)?.stamp>stamp))
      this.values.set(path,{stamp,value:Number.isFinite(value)?value:null})
  }
  read(t,computer,dock){
    const d={angle:dock.angle,start:dock.voltageSide||dock.voltageMeasurements?null:dock.volt}
    if(dock.voltageMeasurements)d.voltageMeasurements=dock.voltageMeasurements
    else if(dock.voltageSide){
      d.voltageMeasurements=[{side:dock.voltageSide,value:dock.volt}]
      if(dock.dualVoltage)d.voltageMeasurements.push({side:'starboard',value:dock.volt2})
    }else if(dock.voltageConfigured===false)d.voltageMeasurements=[]
    for(const [key,path] of Object.entries(this.paths)){
      const item=this.values.get(path)
      const age=Object.hasOwn(zones,key)?180:key.endsWith('energyToday')?300:['bb','sb'].includes(key)?60:10
      d[key]=item&&t-item.stamp<=age?item.value:null
    }
    for(const zone of Object.keys(zones)){
      const v=d[zone]
      d[zone]=v>=173.15&&v<=373.15?Math.round((v-273.15)*10)/10:null
    }
    for(const k of ['bb','sb'])if(d[k]<0||d[k]>1)d[k]=null
    if(d.amps!=null)d.amps*=this.sign
    const read=k=>computer.read(k,t)
    const sum=k=>!computer.c.twin?read(k):read(k)==null||read(k+'2')==null?null:read(k)+read(k+'2')
    const load=sum('load'),fuel=sum('fuel')
    d.loadEstimated=!!(computer.loadReading?.('',t)?.estimated||(computer.c.twin&&computer.loadReading?.('2',t)?.estimated))
    d.load=load==null?null:load*(computer.c.twin?50:100)
    d.speed=dock.speed
    d.rate=fuel==null?null:fuel*3600000
    d.per=d.speed>.5&&d.rate!=null?d.rate/d.speed:null
    d.soc=computer.c.battery&&read('soc')!=null?read('soc')*100:null
    const push=(rows,period,span,values)=>{
      while(rows.length&&rows[0][0]<t-span)rows.shift()
      if(!rows.length||t-rows.at(-1)[0]>=period)rows.push([t,...values])
    }
    const rpm=k=>read(k)==null?null:60*read(k)
    push(this.rows,3,600,[d.speed,d.rate,d.per,rpm('rpm'),computer.c.twin?rpm('rpm2'):null])
    push(this.sun,20,3600,[d.fixedpower,d.mobilepower])
    return {...d,t,rows:this.rows,sun:this.sun}
  }
}

module.exports.zoneOptions=Object.fromEntries(Object.entries(zones).map(([key,name])=>[key+'Path',{
  type:'string',title:'Baltic · '+name+' temperature path (K)',default:'environment.inside.'+key+'.temperature',
  pattern:'^[a-zA-Z0-9_-]+([.][a-zA-Z0-9_-]+)+$',maxLength:180
}]))

module.exports.tankOptions={}
for(const i of [1,2]){
  const prefix='tank'+i
  module.exports.tankOptions[prefix+'Path']={type:'string',title:'Tank '+i+' · Signal K level path (0–1)',
    default:'tanks.fuel.'+(i===1?'bb':'stb')+'.currentLevel',pattern:'^[a-zA-Z0-9_-]+([.][a-zA-Z0-9_-]+)+$',maxLength:180}
  module.exports.tankOptions[prefix+'Name']={type:'string',title:'Tank '+i+' · name (optional)',default:'',maxLength:24}
  module.exports.tankOptions[prefix+'Litres']={type:'number',title:'Tank '+i+' · capacity in litres (0 = unknown)',default:0,minimum:0,maximum:1000000}
}
module.exports.fuelSettings=(c,profile)=>{
  const imported=c.tankMode==='Auto'?profile?.fuelTanks:null
  const count=imported?.length||Number(c.tankMode)||null
  return {count,source:imported?'Loggbok':'Manual',tanks:[1,2].slice(0,count||2).map(i=>{
    const tank=imported?.[i-1]
    return {name:tank?.name||c['tank'+i+'Name']?.trim()||'',
      capacityLitres:tank?.capacityLitres||c['tank'+i+'Litres']||null}
  })}
}
