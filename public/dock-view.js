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
  s+=T(121,163,'SOG',14,dim,700)+T(121,216,fmt(speed),speed>=10?45:60,ink,700)+T(121,248,'kn',21,accent,600)+T(121,278,tr('SPEED OVER GROUND','FART OVER GRUNN'),13,dim,600)
  s+='</g>'
  const name=ips?'IPS':tr('Rudder','Ror')
  const value=d.angle
  const limit=Math.max(40,Math.ceil(Math.abs(value||0)/10)*10)
  const y=245
  const a=Number.isFinite(value)?Math.round(value):null
  const c=a==null?dim:a<0?red:a>0?green:ink
  const x=190+111*a/limit
  s+=T(4,y+5,name,14,ink,600,'start')
  s+=P('M79 '+y+'H190',day?'#f4cac5':'#71373f',7)+P('M190 '+y+'H301',day?'#b3e3d3':'#155344',7)
  for(let k=-4;k<=4;k++)s+=P('M'+(190+27.75*k)+' '+(y+6)+'v'+(k%2?3:6),dim)
  s+=P('M190 '+(y-8)+'v16',ink,1.5)
  if(a!=null){
    s+='<g data-angle="'+a+'">'+P('M190 '+y+'H'+x,c,7)+P('M'+(x-6)+' '+(y-13)+'h12l-6 9Z',ink,1,ink)+'</g>'
  }
  s+=T(376,y+5,a==null?'—':Math.abs(a)+'°'+(a?tr(a<0?' P':' S',a<0?' BB':' SB'):''),16,c,650,'end')
const base=276
s+=T(79,base,limit+'°',13,red)+T(190,base,'0°',13,dim)+T(301,base,limit+'°',13,green)
return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 35 380 '+(base-29)+'" font-family="Arial,sans-serif">'+s+'</svg>'
}
