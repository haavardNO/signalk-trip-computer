'use strict'

// Volatile sensor history independent of trip detection and trip storage.
class Dock {
  constructor(c) {
    this.paths=new Map([
      ['navigation.speedOverGround','speed'],[c.steeringPath||'steering.rudderAngle','angle'],
      ['environment.depth.belowTransducer','depth'],
      ['electrical.batteries.'+c.dockBattery+'.current','current']
    ])
    if(this.paths.size!==4) throw Error('Choose a separate steering sensor path')
    const {portVoltagePath,starboardVoltagePath,startBattery}=c
    const named=c.voltageMeasurements||[]
    this.voltageSide=portVoltagePath?'port':starboardVoltagePath?'starboard':null
    this.dualVoltage=Boolean(portVoltagePath&&starboardVoltagePath)
    const primary=portVoltagePath||starboardVoltagePath||(startBattery&&'electrical.batteries.'+startBattery+'.voltage')
    const legacy=[primary,this.dualVoltage&&starboardVoltagePath].filter(Boolean).map(path=>({path}))
    this.voltages=named.length?named:legacy
    this.limits={speed:c.maxSpeed*1852/3600,angle:Math.PI,current:Infinity,depth:Infinity}
    this.voltages=this.voltages.map((measurement,i)=>{
      const path=measurement?.path
      const name=typeof measurement?.name==='string'?measurement.name.trim():''
      if(named.length&&(!name||name.length>40||typeof path!=='string'||path.length>180||!/^[\w-]+(?:\.[\w-]+)+$/.test(path)))
        throw Error('Each Dock voltage measurement needs a name and valid Signal K path')
      if(this.paths.has(path)) throw Error('Choose separate Dock voltage and sensor paths')
      const key=i===0?'volt':'volt'+(i+1)
      this.paths.set(path,key)
      this.limits[key]=Infinity
      return {key,name}
    })
    this.values={}
    this.rows=[]
    this.invert=c.invertCurrent
  }
  input(path,v,stamp,t) {
    const key=this.paths.get(path)
    if(!key||stamp<this.values[key]?.stamp||stamp<t-5||stamp>t+1) return
    const valid=Number.isFinite(v)&&Math.abs(v)<=this.limits[key]&&
      (v>=0||key==='angle'||key==='current')
    this.values[key]={stamp,value:valid?(key==='current'&&this.invert?-v:v):null}
  }
  read(t) {
    const get=k=>{
      const item=this.values[k]
      return item && t-item.stamp<=(k==='speed'||k==='angle'?3:5)?item.value:null
    }
    const degrees=k=>get(k)==null?null:get(k)*180/Math.PI
    const speed=get('speed'),volt=get('volt'),depth=get('depth'),volt2=get('volt2')
    const voltageValues=this.voltages.map(({key})=>get(key))
    while(this.rows.length && this.rows[0][0]<t-90) this.rows.shift()
    if(!this.rows.length||t-this.rows.at(-1)[0]>=1) this.rows.push([t,volt,depth,...voltageValues.slice(1)])
    return {speed:speed==null?null:speed*3600/1852,angle:degrees('angle'),
      current:get('current'),volt,depth,volt2,voltageSide:this.voltageSide,dualVoltage:this.dualVoltage,
      voltageMeasurements:this.voltages[0]?.name?this.voltages.map(({name},i)=>({name,value:voltageValues[i]})):null,
      voltageConfigured:this.voltages.length>0,
      rows:this.rows.map(([at,...values])=>[at-t,...values])}
  }
}
module.exports=Dock
