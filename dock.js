'use strict'

// Volatile sensor history independent of trip detection and trip storage.
class Dock {
  constructor(c) {
    this.paths=new Map([
      ['navigation.speedOverGround','speed'],['steering.rudderAngle','angle'],
      ['environment.depth.belowTransducer','depth'],
      ['electrical.batteries.'+c.dockBattery+'.current','current'],
      ['electrical.batteries.'+c.startBattery+'.voltage','volt']
    ])
    for(const key of ['ipsPort','ipsStarboard']){
      const path=c[key]
      if(!path) continue
      if(this.paths.has(path)) throw Error('Use distinct IPS angle paths, separate from the rudder and other Dock sensors')
      this.paths.set(path,key)
    }
    this.limits={ipsPort:Math.PI,ipsStarboard:Math.PI,speed:c.maxSpeed*1852/3600,angle:Math.PI,current:Infinity,depth:Infinity,volt:Infinity}
    this.values={}
    this.rows=[]
    this.invert=c.invertCurrent
  }
  input(path,v,stamp,t) {
    const key=this.paths.get(path)
    if(!key||stamp<this.values[key]?.stamp||stamp<t-5||stamp>t+1) return
    const valid=Number.isFinite(v)&&Math.abs(v)<=this.limits[key]&&
      (v>=0||key==='angle'||key.startsWith('ips')||key==='current')
    this.values[key]={stamp,value:valid?(key==='current'&&this.invert?-v:v):null}
  }
  read(t) {
    const get=k=>{
      const item=this.values[k]
      return item && t-item.stamp<=(k==='speed'||k==='angle'||k.startsWith('ips')?3:5)?item.value:null
    }
    const degrees=k=>get(k)==null?null:get(k)*180/Math.PI
    const speed=get('speed'),volt=get('volt'),depth=get('depth')
    while(this.rows.length && this.rows[0][0]<t-90) this.rows.shift()
    if(!this.rows.length||t-this.rows.at(-1)[0]>=1) this.rows.push([t,volt,depth])
    return {speed:speed==null?null:speed*3600/1852,angle:degrees('angle'),
      ipsPort:degrees('ipsPort'),ipsStarboard:degrees('ipsStarboard'),
      current:get('current'),volt,depth,rows:this.rows.map(([at,v,d])=>[at-t,v,d])}
  }
}
module.exports=Dock
