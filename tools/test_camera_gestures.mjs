import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCameraGestures} from '../son-cikis/camera-gestures.mjs';
const p=(x,y,z=0,visibility=1)=>({x,y,z,visibility});
function pose(a=0,b=-a,{yaw=0,shift=0,ySwing=false,hideWrist=false,lean=0}={}){
 const points=new Array(33).fill(null);
 points[11]=p(.63+shift,.30,-yaw*.15);
 points[12]=p(.37+shift,.30,yaw*.15);
 points[23]=p(.59+shift-lean,.60);points[24]=p(.41+shift-lean,.60);
 points[15]=p(.66+shift,.73+(ySwing?a*.3:0),-yaw*.15+(ySwing?0:a*.3),hideWrist?0:1);
 points[16]=p(.34+shift,.73+(ySwing?b*.3:0),yaw*.15+(ySwing?0:b*.3),hideWrist?0:1);
 return points;
}
function hand(kind='open',{x=.35,y=.65,scale=.09,side='Right'}={}){
 const h=Array.from({length:21},()=>p(x,y));
 const pt=(i,u,v,w=0)=>h[i]=p(x+u*scale,y+v*scale,w*scale);
 pt(0,0,0);pt(1,-.17,-.25);pt(2,-.42,-.48);pt(3,-.62,-.58);pt(4,-.80,-.62);
 const xs=[-.47,-.14,.23,.54];
 [5,9,13,17].forEach((k,i)=>{
   const u=xs[i],extended=kind==='open'||kind==='point'&&i===0;
   pt(k,u,-.9);pt(k+1,u,-1.32);
   if(extended){pt(k+2,u,-1.60);pt(k+3,u,-1.91);}
   else {pt(k+2,u,-1.15,.24);pt(k+3,u,-.92,.41);}
 });
 if(kind==='grab'){h[4]={...h[8],x:h[8].x+.01};}
 return {landmarks:h,handedness:side};
}
const frame=(time,po=pose(),hands=[])=>({time,pose:po,hands});
const ctx=(options={})=>({context:{active:true,canInteract:false,canPunch:false,...options}});
function warmed({calib=frame(0),context=ctx()}={}){
 const g=createCameraGestures();assert.ok(g.calibrate(calib));
 for(let t=100;t<=800;t+=100)g.sample(frame(t,calib.pose,calib.hands),context);
 return g;
}
test('explicit calibration is required; start, pause and reset are safe',()=>{
 const g=createCameraGestures();
 assert.equal(g.sample(frame(0),ctx()).calibrated,false);
 assert.equal(g.calibrate(frame(0,[],[])),false);
 assert.equal(g.calibrate(frame(0)),true);
 let out=g.sample(frame(100),{context:{active:false}});
 assert.equal(out.moveY,0);assert.equal(out.interact,false);
 g.reset();assert.equal(g.calibrated,false);
});
test('slow rhythmic opposing arm swing walks; faster repeated swing sprints; stop clears promptly',()=>{
 const g=warmed();
 let slow=[],fast=[];
 for(let t=900;t<3700;t+=80){let a=Math.sin((t-900)/1000*2*Math.PI)*.45;slow.push(g.sample(frame(t,pose(a,-a)),ctx()));}
 assert.ok(slow.some(r=>r.moveY===1&&!r.sprint),'no walk');
 assert.ok(slow.every(r=>!r.sprint),'walk became sprint');
 for(let t=3700;t<5700;t+=80){let a=Math.sin((t-3700)/540*2*Math.PI)*.53;fast.push(g.sample(frame(t,pose(a,-a)),ctx()));}
 assert.ok(fast.some(r=>r.moveY===1&&r.sprint),'no sprint');
 let out;
 for(let t=5700;t<=6200;t+=100)out=g.sample(frame(t),ctx());
 assert.equal(out.moveY,0);assert.equal(out.sprint,false);
});
test('shoulder turn and torso lean steer with mirrored direction, not while idle',()=>{
 for(const yaw of [-.8,.8]){
  const g=warmed();let out;
  for(let t=900;t<2900;t+=80){const a=Math.sin((t-900)/950*2*Math.PI)*.42;out=g.sample(frame(t,pose(a,-a,{yaw})),ctx());}
  assert.ok(out.moveY>0);assert.equal(Math.sign(out.moveX),Math.sign(yaw));
 }
 const g=warmed();assert.equal(g.sample(frame(900,pose(0,0,{yaw:1})),ctx()).moveX,0);
});
test('one arm, simultaneous arm motion, jitter, low confidence and occlusion cannot drive locomotion',()=>{
 for(const mode of ['one','same','jitter']){
  const g=warmed();
  for(let t=900;t<3500;t+=70){
   const a=Math.sin(t/1000*2*Math.PI)*(mode==='jitter'?.022:.50),b=mode==='one'?0:a;
   const out=g.sample(frame(t,pose(a,b)),ctx());
   assert.equal(out.moveY,0,mode);assert.equal(out.sprint,false);
  }
 }
 const g=warmed();
 for(let t=900;t<2900;t+=80){const a=Math.sin((t-900)/850*2*Math.PI)*.45;g.sample(frame(t,pose(a,-a)),ctx());}
 assert.equal(g.sample(frame(2900,pose(.5,-.5,{hideWrist:true})),ctx()).moveY,0);
 assert.equal(g.sample(frame(3000,[],[]),ctx()).moveY,0);
});
test('finger push on selected target fires once; merely pointing, no target, and no calibration do not',()=>{
 const g=warmed({calib:frame(0,[],[hand('open')]),context:ctx({canInteract:true,targetKey:'garage-button'})});
 const c=ctx({canInteract:true,targetKey:'garage-button'});
 let events=0;
 for(let t=900;t<=1300;t+=100){const out=g.sample(frame(t,[],[hand('point')]),c);events+=+out.interact;}
 assert.equal(events,0);
 for(let t=1400;t<=1700;t+=100){const s=.09+(t-1400)/300*.045;const out=g.sample(frame(t,[],[hand('point',{scale:s})]),c);events+=+out.interact;}
 assert.equal(events,1);
 for(let t=1800;t<=2600;t+=100){const out=g.sample(frame(t,[],[hand('point',{scale:.16})]),c);events+=+out.interact;}
 assert.equal(events,1);
 const g2=warmed({calib:frame(0,[],[hand('open')])});
 for(let t=900;t<1900;t+=100){const out=g2.sample(frame(t,[],[hand('point',{scale:.09+(t-900)/1000*.065})]),ctx());assert.equal(out.interact,false);}
});
test('pinch then pull triggers interaction; focus changes or hand loss cancel unfinished gesture',()=>{
 for(const cancel of ['none','focus','lost']){
  const c=ctx({canInteract:true,targetKey:'door'});
  const g=warmed({calib:frame(0,[],[hand('open')]),context:c});
  for(let t=900;t<=1200;t+=100)assert.equal(g.sample(frame(t,[],[hand('grab')]),c).interact,false);
  if(cancel==='focus')g.sample(frame(1300,[],[hand('grab',{scale:.075})]),ctx({canInteract:true,targetKey:'different'}));
  else if(cancel==='lost')g.sample(frame(1300,[],[]),c);
  else g.sample(frame(1300,[],[hand('grab',{scale:.085})]),c);
  const out=g.sample(frame(1400,[],[hand('grab',{scale:.06})]),cancel==='focus'?ctx({canInteract:true,targetKey:'different'}):c);
  assert.equal(out.interact,cancel==='none');
 }
});
test('fast fist thrust fires once; slow movement and unsupported context are inert',()=>{
 const punch=ctx({canPunch:true});
 const g=warmed({calib:frame(0,[],[hand('open')]),context:punch});
 for(let t=900;t<=1100;t+=100)assert.equal(g.sample(frame(t,[],[hand('fist')]),punch).punch,false);
 assert.equal(g.sample(frame(1200,[],[hand('fist',{scale:.13})]),punch).punch,true);
 for(let t=1300;t<=2200;t+=100)assert.equal(g.sample(frame(t,[],[hand('fist',{scale:.15})]),punch).punch,false);
 const slow=warmed({calib:frame(0,[],[hand('open')]),context:punch});
 for(let t=900;t<2000;t+=100)assert.equal(slow.sample(frame(t,[],[hand('fist',{scale:.09+(t-900)/1000*.015})]),punch).punch,false);
});
test('both hands can interact; global cooldown prevents two events within one sample',()=>{
 const c=ctx({canInteract:true,targetKey:'door'});
 const g=warmed({calib:frame(0,[],[hand('open',{side:'Left',x:.7}),hand('open')]),context:c});
 for(let t=900;t<=1200;t+=100)g.sample(frame(t,[],[hand('point',{side:'Left',x:.7}),hand('point')]),c);
 assert.equal(g.sample(frame(1300,[],[hand('point',{side:'Left',x:.7,scale:.14}),hand('point',{scale:.14})]),c).interact,true);
 assert.equal(g.sample(frame(1400,[],[hand('point',{side:'Left',x:.7,scale:.18}),hand('point',{scale:.18})]),c).interact,false);
});
test('slow swing beginning at a neutral pose does not count initial rest as a stride',()=>{
 const g=warmed();let out;
 for(let t=900;t<=1300;t+=80){const a=Math.sin((t-900)/1000*2*Math.PI)*.45;out=g.sample(frame(t,pose(a,-a)),ctx());assert.equal(out.moveY,0);}
});
test('vertical arm swing works when depth is flat, brisk paired fists are not punches',()=>{
 const g=warmed();
 let walking=false;
 for(let t=900;t<3100;t+=75){
   const a=Math.sin((t-900)/650*2*Math.PI)*.45;
   const po=pose(a,-a,{ySwing:true});
   const out=g.sample(frame(t,po,[hand('fist',{x:.66,y:po[15].y,side:'Left'}),hand('fist',{x:.34,y:po[16].y})]),ctx({canPunch:true}));
   walking ||= out.moveY>0;
   assert.equal(out.punch,false);
 }
 assert.equal(walking,true);
});
test('stale detector timestamps and gaps cannot act or retain movement',()=>{
 const g=warmed();let out;
 for(let t=900;t<2700;t+=80){const a=Math.sin((t-900)/800*2*Math.PI)*.45;out=g.sample(frame(t,pose(a,-a)),ctx());}
 assert.ok(out.moveY>0);
 out=g.sample({...frame(2700,pose(.5,-.5)),poseTime:2200},ctx());
 assert.equal(out.moveY,0);
 assert.equal(g.sample(frame(4000,pose(.5,-.5)),ctx()).moveY,0);
 const h=warmed({calib:frame(0,[],[hand('open')]),context:ctx({canPunch:true})});
 for(let t=900;t<1200;t+=100)h.sample(frame(t,[],[hand('fist')]),ctx({canPunch:true}));
 assert.equal(h.sample({...frame(1200,[],[hand('fist',{scale:.15})]),handsTime:800},ctx({canPunch:true})).punch,false);
});
test('press and pull can be restricted to target interaction kind',()=>{
 const c=ctx({canInteract:true,interactKind:'press',targetKey:'garage'});
 const g=warmed({calib:frame(0,[],[hand('open')]),context:c});
 for(let t=900;t<=1200;t+=100)g.sample(frame(t,[],[hand('grab')]),c);
 assert.equal(g.sample(frame(1300,[],[hand('grab',{scale:.06})]),c).interact,false);
 const pull=ctx({canInteract:true,interactKind:'pull',targetKey:'door'});
 const h=warmed({calib:frame(0,[],[hand('open')]),context:pull});
 for(let t=900;t<=1200;t+=100)h.sample(frame(t,[],[hand('point')]),pull);
 assert.equal(h.sample(frame(1300,[],[hand('point',{scale:.14})]),pull).interact,false);
});
test('a deliberate index-finger push works even with a stationary wrist',()=>{
 const point=(z=0)=>{let h=hand('point');for(let i=6;i<=8;i++)h.landmarks[i].z=z*(i-5)/3;return h;};
 const c=ctx({canInteract:true,interactKind:'press',targetKey:'button'});
 const g=warmed({calib:frame(0,[],[hand('open')]),context:c});
 for(let t=900;t<=1200;t+=100)assert.equal(g.sample(frame(t,[],[point()]),c).interact,false);
 assert.equal(g.sample(frame(1300,[],[point(-.038)]),c).interact,true);
});
test('real MediaPipe hand landmarks with default visibility=0 remain usable; low per-hand confidence is rejected',()=>{
 const zero=(row)=>({...row,score:.99,landmarks:row.landmarks.map(p=>({...p,visibility:0}))});
 const g=warmed({calib:frame(0,[],[zero(hand('open'))]),context:ctx({canInteract:true,targetKey:'button'})});
 const c=ctx({canInteract:true,targetKey:'button'});
 for(let t=900;t<=1200;t+=100)g.sample(frame(t,[],[zero(hand('point'))]),c);
 assert.equal(g.sample(frame(1300,[],[zero(hand('point',{scale:.15}))]),c).interact,true);
 const bad=createCameraGestures();assert.equal(bad.calibrate(frame(0,[],[{...zero(hand()),score:.1}])),false);
});
