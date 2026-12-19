'use strict'

// The local display override wins over the server default. Keep hull and steering independent.
function dockSelection(profile,local){
  let boat=local.dockBoat||profile.dockBoat||'Auto'
  const drive=local.dockDrive||profile.dockDrive||'Auto'
  if(boat==='Auto'){
    const model=(profile.boatModel||'').toLowerCase().replace(/[^a-z0-9]/g,'')
    const logo=profile.sync?profile.logo:local.boat||profile.logo
    if(/(nordwest|nw)375|^375(coup|$)/.test(model)) boat='Nord West 375 Coupé'
    else if(/baltic|scand29/.test(model)) boat='Scand 29 Baltic'
    else if(!model && logo==='Nord West') boat='Nord West 375 Coupé'
    else if(!model && logo==='Scand') boat='Scand 29 Baltic'
    else boat='Generic'
  }
  const nw=boat==='Nord West 375 Coupé'
  return {boat,nw,ips:drive==='Twin IPS'||(drive==='Auto'&&nw)}
}

function dockInstrumentSvg(d,{boat,nw,ips},day,tr,fmt){
  const speed=d.speed??null,r=d.angle==null?null:Math.round(d.angle)
  const ink=day?'#10293d':'#f4f9ff',dim=day?'#425e73':'#a0b9cf'
  const green=day?'#008557':'#4de6ae',red=day?'#c82f38':'#ff7e78',accent=day?'#005fa4':'#54e4ea'
  const side=r>0?green:r<0?red:ink
  const direction=a=>a<0?tr('port','babord'):a>0?tr('starboard','styrbord'):tr('centred','rett frem')
  const label=r==null?'—':Math.abs(r)+'° '+direction(r)
  const scale=speed>5?Math.ceil(speed/10)*10:5
const T=(x,y,s,n,c,w=500,a='middle')=>'<text x="'+x+'" y="'+y+'" font-size="'+n+'" font-weight="'+w+'" fill="'+c+'" text-anchor="'+a+'">'+s+'</text>'
const P=(d,c,w=1,f='none')=>'<path d="'+d+'" stroke="'+c+'" stroke-width="'+w+'" fill="'+f+'" stroke-linejoin="round" stroke-linecap="round"/>'
const R=(x,y,w,h,r,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>'
let s='<defs><radialGradient id="dockSea"><stop stop-color="'+(day?'#d8ecff':'#103453')+'"/><stop offset="1" stop-color="'+(day?'#fff':'#05121f')+'"/></radialGradient></defs>'
s+='<ellipse cx="121" cy="189" rx="121" ry="130" fill="url(#dockSea)"/>'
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
s+=T(121,163,'SOG',14,dim,700)+T(121,216,fmt(speed),speed>=10?45:60,ink,700)+T(121,248,'kn',21,accent,600)+T(121,281,tr('SPEED OVER GROUND','FART OVER GRUNN'),12,dim,600)
s+=ips?'<g transform="translate(300 65) scale(1.36)">':'<g transform="translate(302 68)">'
s+='<g transform="translate(-40 -2)">'+exterior()+'</g>'
s+=P('M-38 98v14',red,3)+P('M38 98v14',green,3)
if(ips){
 const angles=[d.ipsPort,d.ipsStarboard].map(a=>a==null?null:Math.round(a))
 s+='</g>'
 s+=P('M20 302H224','#29435b')+T(21,327,'Volvo Penta IPS',17,ink,700,'start')
 angles.forEach((a,i)=>{
 const x=i?322:278,c=i?green:red,y=i?378:353
 const dir=a==null?'':direction(a)
 s+=T(21,y,i?tr('STBD','SB'):tr('PORT','BB'),15,c,700,'start')+T(116,y,a==null?'—':Math.abs(a)+'°',20,ink,700,'end')+T(128,y,dir,15,dim,500,'start')
 s+=P('M212 '+(y-5)+'H'+(x-12)+'l12 -12V313',c,1.35)
 s+='<g transform="translate('+x+' 313)">'
 s+=R(-18,-70,36,81,16,'#05121fda')
 s+='<path d="M0 0V-65" stroke="#b7c9d8" stroke-width="1.6" stroke-dasharray="3 4"/>'
 if(a!=null)s+='<g transform="rotate('+a+')" data-angle="'+a+'">'+P('M0 0V-50','#02111e',8)+P('M0 0V-50',c,4)+P('M-8 -46L0 -64L8 -46Z','#05121f',1.6,c)+'</g>'
 s+='<circle r="7" fill="#05121f" stroke="'+c+'" stroke-width="3"/><circle r="2" fill="white"/></g>'
 })
}else{
s+=P('M-39 244Q0 274 39 244','#365169',2)+P('M0 207v55','#698297',1)
if(r!=null)s+='<g transform="rotate('+(-r)+' 0 206)">'+P('M0 206v51',side,6)+'</g>'+R(-5,201,10,10,5,ink)
s+='</g>'
s+=T(20,326,tr('Rudder','Rorutslag'),16,dim,500,'start')+T(237,326,label,20,side,700,'end')
const offset=Math.max(-40,Math.min(40,r))*4.1
s+=P('M26 352H190','#783942',8)+P('M190 352H354','#115544',8)
if(r!=null)s+=P('M190 352h'+offset,side,8)
for(let k=-40;k<=40;k+=5){let x=190+k*4.1;s+=P('M'+x+' 361v'+(k%10?4:8),dim);if(!(k%20))s+=T(x,385,Math.abs(k)+'°',13,k<0?red:k?green:ink)}
if(r!=null)s+=P('M'+(182+offset)+' 337h16l-8 10Z',ink,1,ink)
}

return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 54 380 342" font-family="Arial,sans-serif">'+s+'</svg>'
function coupe(){
return `<g stroke="#928a7e" stroke-width=".55" fill="url(#ivory)" stroke-linejoin="round">
<path d="M-32 174H32V199Q32 207 24 207H-24Q-32 207 -32 199Z"/>
<rect x="-30" y="184" width="60" height="21" rx="6" fill="url(#teak)"/>
<path d="M0 9Q-34 34 -35 97L-33 181Q-32 190 -25 190H25Q32 190 33 181L35 97Q34 34 0 9Z" stroke="#b9ccda" stroke-width="1.3"/>
<path d="M-4 21L-3 0H3L4 21Z"/><path d="M0 3V16" stroke="#9a7049" stroke-width="3"/>
<path d="M-24 84Q-20 44 0 33Q20 44 24 84Z"/>
<rect x="-8" y="47" width="16" height="13" rx="2" fill="url(#pane)"/>
<path d="M-29 143L-28 81Q0 64 28 81L29 143Z" fill="#0a1c31"/>
<path d="M-26 96L-26 82Q0 68 26 82V96Z" fill="url(#pane)"/>
<path d="M-10 76V90M10 76V90" stroke="#142232" stroke-width="1.6"/>
<path d="M-26 136L-28 172Q0 178 28 172L26 136Z" fill="#12223a"/>
${[-1,1].map(b=>`<g transform="scale(${b} 1)">
<path d="M4 14Q34 37 33 100L31 173" fill="none" stroke="#957d66" stroke-width="2"/>
<path d="M4 13Q34 36 34 100L32 172" fill="none" stroke="#e6ebf1" stroke-width="1"/>
<path d="M7 150H23L24 169H7Z" fill="url(#pane)" stroke="#596477"/>
<rect x="17" y="175" width="11" height="6" rx="1" fill="url(#teak)"/></g>`).join('')}
<rect x="-4" y="150" width="8" height="19" rx="1.5" fill="url(#pane)"/>
<rect x="-26" y="182" width="52" height="6" rx="2" fill="url(#teak)"/>
<path d="M-27 142L-25 89Q0 78 25 89L27 142Q0 148 -27 142Z"/>
<rect x="-20" y="91" width="40" height="23" rx="5" fill="#c8c3bb"/>
<rect x="-18" y="93" width="36" height="19" rx="4" fill="url(#pane)"/>
<path d="M-21 119V138M21 119V138" stroke="#adb2b8" stroke-width="1.5"/>
<rect x="-11" y="116" width="22" height="10" rx="4"/>
<rect x="-6" y="127" width="12" height="9" rx="3"/>
<path d="M-2 131H2M0 131V140" stroke="#636f7a" stroke-width="1.2"/>
<rect x="9" y="129" width="9" height="9" rx="1" fill="#142c41"/>
</g></svg>`
}
function exterior(){
return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -2 80 212" width="80" height="212">
<defs>
<linearGradient id="ivory"><stop stop-color="#928f8a"/><stop offset=".07" stop-color="#fffdf2"/><stop offset=".68" stop-color="#f5efdf"/><stop offset=".94" stop-color="#e3dacc"/><stop offset="1" stop-color="#8a8986"/></linearGradient>
<linearGradient id="pane" x2=".45" y2="1"><stop stop-color="#112940"/><stop offset=".42" stop-color="#537591"/><stop offset=".48" stop-color="#91acbd"/><stop offset=".50" stop-color="#51708a"/><stop offset="1" stop-color="#102237"/></linearGradient>
<pattern id="teak" width="3" height="5" patternUnits="userSpaceOnUse"><rect width="3" height="5" fill="#b77b49"/><path d="M0 0v5" stroke="#6a3921" stroke-width=".8"/></pattern>
</defs>`+(boat==='Generic'?`
<path d="M0 5Q-36 30 -34 115L-30 199Q0 207 30 199L34 115Q36 30 0 5Z" fill="url(#ivory)" stroke="#7697ab"/>
<path d="M-25 95Q0 78 25 95L26 158H-26Z" fill="url(#pane)"/>
<rect x="-21" y="105" width="42" height="58" rx="7" fill="url(#ivory)"/>
</svg>`:nw?coupe():`
<g stroke="#817a73" stroke-width=".55" fill="url(#ivory)" stroke-linejoin="round">
<rect x="-30" y="190" width="60" height="16" rx="4"/>
<rect x="-27" y="193" width="54" height="11" rx="2" fill="url(#teak)"/>
<path d="M0 9Q-35 29 -36 92L-33 191Q-32 199 0 198Q32 199 33 191L36 92Q35 29 0 9Z" stroke="#bac6ce" stroke-width="1.4"/>
<path d="M-4 23L-3 1H3L4 23Z"/><rect x="-2" y="2" width="4" height="15" fill="url(#teak)"/>
<path d="M-29 105L-26 63Q-23 47 -12 41Q0 37 12 41Q23 47 26 63L29 105Z" fill="#173249"/>
<path d="M-27 104L-22 59Q-20 49 -13 47Q0 43 13 47Q20 49 22 59L27 104Z"/>
<rect x="-9" y="57" width="18" height="18" rx="2" fill="#c7c7bf"/>
<rect x="-7.6" y="58.4" width="15.2" height="15.2" rx="1" fill="url(#pane)"/>
<path d="M-28 107H28V160H-28Z" fill="url(#teak)" stroke="#56301b" stroke-width="2"/>
<path d="M-27 125V150H0" fill="none" stroke="#fcf1db" stroke-width="9"/>
<rect x="-19" y="125" width="9" height="21" rx="2" fill="#8d4c29" stroke="#deb079"/>
<path d="M5 106H27V120H5Z" fill="#0e2843"/><circle cx="16" cy="119" r="4" stroke="#502c19" stroke-width="1.6" fill="none"/>
<rect x="9" y="127" width="14" height="13" rx="3"/><rect x="8" y="137" width="16" height="4" rx="2" fill="#e3d4bc"/>
<path d="M-31 126L-29 99Q0 87 29 99L31 126L24 111Q0 102 -24 111Z" fill="url(#pane)" stroke="#102233" stroke-width="1.4"/>
<path d="M-25 98L-24 111M-8 94V107M8 94V107M25 98L24 111" stroke="#f5ede1" stroke-width="1.4"/>
<path d="M-29 156Q0 152 29 156V189Q0 195 -29 189Z" fill="#102c48"/>
<rect x="-27" y="158" width="54" height="31" rx="5"/>
<rect x="-22" y="161" width="44" height="24" rx="4" fill="none" stroke="#d1c9b9"/>
${[-1,1].map(b=>`<g transform="scale(${b} 1)"><path d="M4 15Q34 34 34 98L31 189" stroke="#6c7172" stroke-width="1.3" fill="none"/><path d="M4 15Q33 34 33 98L30 189" stroke="#fff" fill="none"/><path d="M17 54L21 87M24 164V183" stroke="#aba398" stroke-width="1.4"/><rect x="30" y="78" width="2" height="7" rx="1" fill="#687781"/></g>`).join('')}
</g></svg>`)
}
}
