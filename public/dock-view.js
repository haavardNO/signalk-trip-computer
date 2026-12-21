'use strict'
function dockSelection(profile,local){
  const drive=local.dockDrive||profile.dockDrive||'Auto'
  const model=(profile.boatModel||'').toLowerCase().replace(/[^a-z0-9]/g,'')
  const logo=profile.sync?profile.logo:local.boat||profile.logo
  const ipsModel=/(nordwest|nw)375|^375(coup|$)/.test(model)||(!model&&logo==='Nord West')||
    (profile.engineCount===2&&/ips/i.test([profile.engineModel,profile.secondEngineModel].join(' ')))
  return {ips:drive==='Twin IPS'||(drive==='Auto'&&ipsModel)}
}

function dockInstrumentSvg(d,{ips},day,tr,fmt){
  const speed=d.speed??null
  const ink=day?'#10293d':'#f4f9ff',dim=day?'#425e73':'#a0b9cf'
  const green=day?'#008557':'#4de6ae',red=day?'#c82f38':'#ff7e78',accent=day?'#005fa4':'#54e4ea'
  const scale=speed>5?Math.ceil(speed/10)*10:5
  const T=(x,y,s,n,c,w=500,a='middle')=>'<text x="'+x+'" y="'+y+'" font-size="'+n+'" font-weight="'+w+'" fill="'+c+'" text-anchor="'+a+'">'+s+'</text>'
  const P=(d,c,w=1,f='none')=>'<path d="'+d+'" stroke="'+c+'" stroke-width="'+w+'" fill="'+f+'" stroke-linejoin="round" stroke-linecap="round"/>'
  let s='<defs><radialGradient id="dockSea"><stop stop-color="'+(day?'#d8ecff':'#103453')+'"/><stop offset="1" stop-color="'+(day?'#fff':'#05121f')+'"/></radialGradient></defs>'
  s+='<g transform="translate(83 -26) scale(.88)"><ellipse cx="121" cy="189" rx="121" ry="130" fill="url(#dockSea)"/>'
  const xy=(a,l)=>[121+Math.sin(a*Math.PI/180)*l,189-Math.cos(a*Math.PI/180)*l].join(' ')
  const arc=(a,b,l,c,w)=>P('M'+xy(a,l)+'A'+l+' '+l+' 0 '+(b-a>180?1:0)+' 1 '+xy(b,l),c,w)
  const end=-119+238*(speed??0)/scale
  s+=arc(-119,119,103,'#253a50',8)
  if(speed)s+=arc(-119,end,103,'#66adff',8)
  for(let k=0;k<=50;k++){
   let a=-119+238*k/50
   s+=P('M'+xy(a,93)+'L'+xy(a,k%10?89:82),k%10?dim:ink,k%10?1:2)
   if(!(k%10)){let [x,y]=xy(a,70).split(' ');s+=T(x,+y+5,k*scale/50,15,ink,600)}
  }
  if(speed!=null)s+=P('M'+xy(end,112)+'L'+xy(end,83),ink,4)
  s+=T(121,151,'SOG',14,dim,700)+T(121,207,fmt(speed),speed>=10?45:60,ink,700)+T(121,233,'kn',21,accent,600)
  s+='</g>'
  return '<svg viewBox="68 35 244 214" aria-hidden="true" font-family="Arial,sans-serif">'+s+'</svg>'
}

function dockMode(state,speed){
  if(!Number.isFinite(speed)||speed===5) return
  const band=speed>5?'load':'angle'
  if(state.band!==band) Object.assign(state,{band,mode:band})
}

function dockArc(d,{ips},mode,tr,fmt){
  const load=mode==='load'
  const value=load?d.load:d.angle
  const name=load?(d.twin?tr('Average engine load','Snittbelastning'):tr('Engine load','Motorbelastning')):ips?'IPS':tr('Rudder','Rorutslag')
  const caption=load?'LOAD':ips?'IPS':'RUDDER'
  const limit=load?100:Math.max(40,Math.ceil(Math.abs(value||0)/10)*10)
  const pos=Number.isFinite(value)?Math.max(0,Math.min(1,load?value/limit:(1+value/limit)/2)):null
  const color=load?'var(--blue)':value<0?'var(--red)':value>0?'var(--green)':'var(--ink)'
  const number=pos==null?'—':(load&&d.loadEstimated?'≈ ':'')+fmt(Math.abs(value),0)
  const unit=pos==null?'':load?' %':'°'
  const side=pos==null||load||value===0?'':value<0?tr('port','babord'):tr('starboard','styrbord')
  const shortSide=side?(value<0?tr('P','BB'):tr('S','SB')):''
  const reading=number+unit+(side?' '+side:'')
  // Match the centre of the speed dial. The lower arc sits just inside its rim.
  const point=t=>{
    const radians=(44-88*t)*Math.PI/180
    return [190-87*Math.sin(radians),-38.7+87*Math.cos(radians)]
  }
  const trace=(from,to,color,opacity=1)=>
    `<path d="M${point(from).join(' ')} A87 87 0 0 0 ${point(to).join(' ')}" stroke="${color}" opacity="${opacity}"/>`
  const marker=pos==null?'':`<circle cx="${point(pos)[0]}" cy="${point(pos)[1]}" r="4.5" fill="${color}"/>`
  const tracks=load?trace(0,1,'var(--line)'):trace(0,.5,'var(--red)',.45)+trace(.5,1,'var(--green)',.45)
  return {label:name+' · '+reading,svg:`<svg viewBox="68 0 244 70" aria-hidden="true" font-family="Arial,sans-serif">
    <text x="190" y="14" text-anchor="middle" fill="var(--muted)" font-size="10" font-weight="700" letter-spacing="1">${caption}</text>
    <text x="190" y="35" text-anchor="middle" fill="var(--ink)" font-size="14" font-weight="650">${number}${unit}${shortSide?`<tspan dx="4" fill="${color}">${shortSide}</tspan>`:''}</text>
    <g fill="none" stroke-width="5" stroke-linecap="round">${tracks}</g>${marker}</svg>`}
}
