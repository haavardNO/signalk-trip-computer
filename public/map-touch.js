'use strict'
// Coordinates in metres, east and south of the current chart tile centre.
function chartView(x,y,w,h,width,angle){
 const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
 // Keep the entire rotated viewport inside the loaded 4 km tile.
 const longest=Math.max(w,h)
 const extent=Math.max(w*Math.abs(c)+h*Math.abs(s),w*Math.abs(s)+h*Math.abs(c))
 const maxWidth=extent?Math.floor(3998*longest/extent):3998
 width=Math.max(350,Math.min(maxWidth,width))
 const k=longest/width,ox=.59*w,oy=.5*h
 const offset=(px,py)=>[(px*c-py*s)/k,(px*s+py*c)/k]
 const corners=[0,w].flatMap(u=>[0,h].map(v=>offset(u-ox,v-oy)))
 const bound=(n,i)=>Math.min(1999-Math.max(...corners.map(p=>p[i])),Math.max(n,-1999-Math.min(...corners.map(p=>p[i]))))
 return {x:bound(x,0),y:bound(y,1),ox,oy,w,h,k,width,maxWidth,angle,offset,
   pixels:(dx,dy)=>[k*(dx*c+dy*s),k*(dy*c-dx*s)]}
}
function moveChart(view,from,to){
 const width=Math.min(view.maxWidth,Math.max(350,view.width*from.span/to.span))
 const [ax,ay]=view.offset(from.x-view.ox,from.y-view.oy)
 const [bx,by]=view.offset(to.x-view.ox,to.y-view.oy)
 return chartView(view.x+ax-bx*width/view.width,view.y+ay-by*width/view.width,
   view.w,view.h,width,view.angle)
}
function chartPointers(host,changed){
 const points=new Map()
 function sample(){
   const [a,b]=points.values()
   return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y))}:{...a,span:1}
 }
 function local(e){
   const rect=host.getBoundingClientRect()
   return {x:e.clientX-rect.left,y:e.clientY-rect.top}
 }
 host.onpointerdown=e=>{
   if(e.button!==0||points.size>=2||!host.querySelector('#mapScene'))return
   host.setPointerCapture(e.pointerId)
   points.set(e.pointerId,local(e))
 }
 host.onpointermove=e=>{
   if(!points.has(e.pointerId))return
   const before=sample()
   points.set(e.pointerId,local(e))
   changed(before,sample())
 }
 function end(e){
   if(points.delete(e.pointerId)&&!points.size)changed(null,null)
 }
 host.onpointerup=host.onpointercancel=host.onlostpointercapture=end
 return ()=>points.clear()
}
if(typeof module!=='undefined')module.exports={chartView,moveChart,chartPointers}
