const test=require('node:test')
const assert=require('node:assert/strict')
const {chartView,moveChart,chartPointers}=require('./public/map-touch')
const point=(x,y,span=1)=>({x,y,span})
function location(view,p){
 const [x,y]=view.offset(p.x-view.ox,p.y-view.oy)
 return [x+view.x,y+view.y]
}
for(const angle of [0,37,180,293]){
 test('Pinch and pan preserve the chart point under the fingers at '+angle+' degrees',()=>{
   const view=chartView(60,120,1280,800,1400,angle)
   const a=point(400,350,120),b=point(620,270,240)
   const next=moveChart(view,a,b)
   assert.equal(next.width,700)
   const before=location(view,a),after=location(next,b)
   assert.ok(Math.hypot(before[0]-after[0],before[1]-after[1])<1e-8)
   assert.equal(moveChart(next,b,a).width,1400)
 })
}
test('Chart bounds prevent dragging beyond loaded area',()=>{
 const view=chartView(0,0,1280,800,1400,48)
 for(const span of [1,10000]){
   const next=moveChart(view,point(320,300,100),point(1e5,-1e5,span))
   assert.equal(next.width,span===1?view.maxWidth:350)
   for(const x of [0,1280])for(const y of [0,800]){
     assert.ok(location(next,point(x,y)).every(n=>Math.abs(n)<=2000))
   }
 }
})
test('Lifting a finger continues panning and cancellation ends the gesture once',()=>{
 const el={setPointerCapture(){},querySelector:()=>true,getBoundingClientRect:()=>({left:0,top:0})}
 const changes=[]
 chartPointers(el,(a,b)=>changes.push([a,b]))
 const e=(pointerId,clientX)=>({pointerId,button:0,clientX,clientY:80})
 el.onpointerdown(e(1,100))
 el.onpointerdown(e(2,200))
 el.onpointermove(e(2,300))
 el.onpointerup(e(1,100))
 el.onpointermove(e(2,305))
 el.onpointercancel(e(2,305))
 el.onlostpointercapture(e(2,305))
 assert.deepEqual(changes,[[point(150,80,100),point(200,80,200)],[point(300,80),point(305,80)],[null,null]])
})

test('Full zoom fits the loaded tile at every orientation',()=>{
 for(const [w,h] of [[1280,800],[400,900],[700,700]])for(let a=0;a<360;a+=5){
   const v=chartView(450,-350,w,h,9000,a)
   assert.ok(v.width>2800&&v.width<=3998)
   for(const x of [0,w])for(const y of [0,h])
     assert.ok(location(v,point(x,y)).every(n=>Math.abs(n)<=2000))
 }
})
test('Traffic card range trend projects both velocities onto the bearing',()=>{
 const {rangeRate}=require('./public/map-touch')
 const own={speed:6,course:90}
 const target={bearing:90,speed:6,course:90,age:2}
 assert.equal(rangeRate(own,target),0)
 assert.ok(rangeRate(own,{...target,course:270})<0)
 assert.ok(rangeRate(own,{...target,speed:9})>0)
 assert.equal(rangeRate(own,{...target,age:31}),null)
 assert.equal(rangeRate(own,{...target,course:null}),null)
})
test('Target taps tolerate jitter but dragging, pinch and cancellation never select',()=>{
 const el={setPointerCapture(){},querySelector:()=>true,getBoundingClientRect:()=>({left:0,top:0})}
 const taps=[]
 chartPointers(el,()=>{},id=>taps.push(id))
 const press=(id,x,type='pointerup')=>({pointerId:id,button:0,type,clientX:x,clientY:40,target:{closest:()=>({targetKey:'Fredli'})}})
 el.onpointerdown(press(1,30));el.onpointermove(press(1,33));el.onpointerup(press(1,33))
 el.onpointerdown(press(1,30));el.onpointermove(press(1,90));el.onpointerup(press(1,30))
 el.onpointerdown(press(1,30));el.onpointerdown(press(2,90));el.onpointerup(press(2,90));el.onpointerup(press(1,30))
 el.onpointerdown(press(1,30));el.onpointercancel(press(1,30,'pointercancel'))
 assert.deepEqual(taps,['Fredli'])
})

test('Overview zoom keeps the wider grid through pinch and rotation',()=>{
 for(const angle of [0,45,90,135]){
   const start=chartView(0,0,1280,800,3000,angle,5800)
   const view=moveChart(start,point(500,300,100),point(500,300,10))
   assert.ok(view.width>8000)
   for(const x of [0,1280])for(const y of [0,800])
     assert.ok(location(view,point(x,y)).every(n=>Math.abs(n)<=5800))
 }
})
