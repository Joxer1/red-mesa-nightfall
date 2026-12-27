import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCameraGestures,classifyCameraHand} from '../son-cikis/camera-gestures.mjs';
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

// Actual MediaPipe Tasks Vision 0.10.21 hand Landmarker outputs, CPU, against
// the documented public Google MediaPipe test images (not user camera data):
// https://storage.googleapis.com/mediapipe-assets/fist.jpg
// https://storage.googleapis.com/mediapipe-assets/pointing_up.jpg
// https://storage.googleapis.com/mediapipe-assets/thumb_up.jpg
const actual={"thumb_up":[[[0.63766,0.67251,-0.0],[0.63553,0.53672,-0.06463],[0.5739,0.41198,-0.08622],[0.49846,0.32476,-0.0988],[0.47504,0.25069,-0.09537],[0.40855,0.47194,-0.04455],[0.33809,0.46786,-0.09547],[0.44137,0.50818,-0.10529],[0.48065,0.5157,-0.10386],[0.3939,0.55102,-0.0294],[0.34182,0.55766,-0.08081],[0.4623,0.58221,-0.08122],[0.47268,0.56166,-0.07628],[0.39498,0.62047,-0.02503],[0.34252,0.62936,-0.08353],[0.44986,0.64314,-0.06416],[0.46511,0.62137,-0.04176],[0.39607,0.68433,-0.0253],[0.35818,0.70205,-0.05784],[0.42559,0.70193,-0.04406],[0.44209,0.69025,-0.02799]],[[0.06767,0.03154,0.05232],[0.0632,-0.00387,0.02011],[0.05398,-0.03926,0.01002],[0.03504,-0.06931,0.00357],[0.01851,-0.08722,0.00745],[0.00449,-0.02814,-0.004],[-0.00393,-0.02502,-0.03295],[0.00733,-0.01996,-0.03219],[0.02427,-0.01566,-0.00475],[-0.00451,-0.00414,0.00254],[-0.01123,-0.00381,-0.03554],[0.01569,0.00245,-0.03558],[0.0192,-0.00407,0.00375],[-0.00539,0.01719,0.00352],[-0.01136,0.01739,-0.02873],[0.01331,0.01883,-0.02674],[0.02057,0.01271,-0.00058],[0.00082,0.04363,0.00549],[-0.01115,0.03869,-0.01641],[0.00596,0.03601,-0.02908],[0.01175,0.03884,-0.01461]]],"fist":[[[0.47585,0.66203,-0.0],[0.60849,0.55699,-0.04231],[0.71095,0.43155,-0.06501],[0.68636,0.31985,-0.08633],[0.56278,0.31982,-0.09477],[0.60802,0.30134,-0.0171],[0.62907,0.21235,-0.06478],[0.62234,0.33191,-0.09101],[0.60741,0.36827,-0.10657],[0.51314,0.31746,-0.02301],[0.52953,0.24506,-0.067],[0.54899,0.38086,-0.07748],[0.54313,0.38799,-0.08344],[0.42918,0.34495,-0.03757],[0.44858,0.27254,-0.08287],[0.47715,0.39672,-0.06619],[0.4671,0.40961,-0.05002],[0.34773,0.37293,-0.0564],[0.38645,0.32721,-0.07132],[0.41112,0.39776,-0.04647],[0.39374,0.41053,-0.0285]],[[-0.0098,0.08273,0.00874],[0.02566,0.06255,-0.00652],[0.0492,0.03617,-0.01514],[0.05035,0.00591,-0.02679],[0.01609,-0.00532,-0.03206],[0.02897,-0.00357,0.00153],[0.03409,-0.01726,-0.02163],[0.0335,-0.00391,-0.0252],[0.02785,0.01134,-0.00704],[0.00153,-0.00491,0.00536],[0.01033,-0.0189,-0.02674],[0.0129,0.00826,-0.0343],[0.01317,0.01189,-0.00294],[-0.01989,-0.00046,-0.00076],[-0.011,-0.008,-0.0284],[-0.00549,0.01338,-0.03423],[-0.00296,0.02241,-0.00992],[-0.03907,0.01264,-0.00772],[-0.03082,0.0023,-0.02245],[-0.0181,0.01447,-0.03234],[-0.024,0.02345,-0.0225]]],"pointing_up":[[[0.48025,0.74567,0.0],[0.54213,0.66409,-0.04049],[0.57817,0.56229,-0.06957],[0.52712,0.50257,-0.09801],[0.44323,0.49833,-0.12644],[0.47279,0.44165,-0.05651],[0.47991,0.32852,-0.09778],[0.48487,0.26073,-0.12376],[0.47704,0.19792,-0.14565],[0.39346,0.47317,-0.06853],[0.42033,0.4232,-0.13001],[0.46133,0.52108,-0.14259],[0.45788,0.55748,-0.1414],[0.33393,0.51892,-0.08361],[0.36148,0.48817,-0.14844],[0.41062,0.57325,-0.13258],[0.40525,0.59683,-0.10965],[0.2803,0.57427,-0.10181],[0.3081,0.53875,-0.14221],[0.35448,0.59111,-0.12148],[0.3535,0.61333,-0.09992]],[[0.01647,0.08629,0.03691],[0.04206,0.0563,0.02061],[0.05095,0.03182,0.00477],[0.04324,0.00812,-0.02255],[0.01607,0.00446,-0.03482],[0.02428,-0.01303,0.0054],[0.02479,-0.0419,-0.00192],[0.02575,-0.06288,-0.00924],[0.02402,-0.07992,-0.03056],[0.00038,-0.00624,0.00498],[0.00821,-0.01749,-0.02968],[0.01845,0.00749,-0.03731],[0.01729,0.01733,-0.01216],[-0.01795,0.00615,-0.00321],[-0.00926,0.00507,-0.03461],[0.00529,0.02765,-0.03308],[0.00605,0.03649,-0.00811],[-0.03125,0.02934,-0.01052],[-0.02409,0.0206,-0.02853],[-0.00821,0.03096,-0.0329],[-0.00952,0.03874,-0.01909]]]};
function realHand(name,{scale=.09,x=.48,y=.65}={}){
 const [image,world]=actual[name],a=image[0];
 const dist=(i,j)=>Math.hypot(image[i][0]-image[j][0],image[i][1]-image[j][1]);
 const factor=scale/((dist(5,17)+dist(0,9))/2);
 return {landmarks:image.map(b=>p(x+(b[0]-a[0])*factor,y+(b[1]-a[1])*factor,(b[2]-a[2])*factor,0)),
   worldLandmarks:world.map(b=>p(...b,0)),handedness:'Right',score:.98};
}
test('actual Hand Landmarker frontal fist is NOT rejected as a pinch; thumb-up remains inert',()=>{
 for(const world of [true,false]){
  for(const [name,expected] of [['fist','fist'],['pointing_up','point'],['thumb_up','other']]){
   const h=realHand(name);if(!world)delete h.worldLandmarks;
   assert.equal(classifyCameraHand(h),expected,name+' world='+world);
  }
 }
});
for(const fps of [4,6,9,15])test(fps+' FPS: single-sample real fist closure+thrust, grip/pull, press, release and partial detector reuse',()=>{
 let time=0;const dt=1000/fps;
 const g=createCameraGestures(),combat=ctx({canPunch:true});
 const base=frame(time,[],[realHand('thumb_up')]);
 assert.ok(g.calibrate(base));
 const update=(hands,c= combat)=>{time+=dt;return g.sample(frame(time,[],hands),c);};
 while(time<800)update([realHand('thumb_up')]);
 // No intermediate fist recognition: at this detector cadence the hand may
 // close and reach forward in one frame. This was lost by the old classifier.
 assert.equal(update([realHand('fist',{scale:.125})]).punch,true);
 let n=0;while(n++<Math.ceil(fps*1.0))assert.equal(update([realHand('fist',{scale:.125})]).punch,false);
 // Retraction rearms a held fist after cooldown, then next fast forward motion fires once.
 for(let i=0;i<Math.ceil(fps*.6);i++)assert.equal(update([realHand('fist',{scale:.09})]).punch,false);
 assert.equal(update([realHand('fist',{scale:.126})]).punch,true);
 // A button and door each retain their target keys. Switch context with a
 // released hand, then deliberately grasp or push.
 g.reset();const pull=ctx({canInteract:true,interactKind:'pull',targetKey:'door'});
 assert.ok(g.calibrate(frame(time,[],[hand('open')])));
 while(time<base.time+4000)update([hand('open')],pull);
 update([realHand('fist',{scale:.12})],pull);
 assert.equal(update([realHand('fist',{scale:.085})],pull).interact,true);
 for(let i=0;i<Math.ceil(fps*.9);i++)assert.equal(update([realHand('fist',{scale:.085})],pull).interact,false);
 g.reset();const press=ctx({canInteract:true,interactKind:'press',targetKey:'button'});
 assert.ok(g.calibrate(frame(time,[],[realHand('pointing_up')])));
 for(let i=0;i<Math.ceil(fps*.8);i++)update([realHand('pointing_up')],press);
 const sampleTime=time; const sample=frame(sampleTime,[],[realHand('pointing_up')]);
 assert.equal(g.sample({...sample,time:time+35,handsTime:sampleTime},press).interact,false);
 time+=dt;assert.equal(g.sample({...frame(time,[],[realHand('pointing_up',{scale:.117})]),handsTime:time},press).interact,true);
 assert.equal(g.sample({...frame(time+30,[],[realHand('pointing_up',{scale:.117})]),handsTime:time},press).interact,false);
});
for(const fps of [4,6,9,15])test(fps+' FPS variable timestamps: walking, jogging and stop',()=>{
 const g=createCameraGestures();g.calibrate(frame(0));let t=0,i=0;
 const tick=(period,amp)=>{t+=1000/fps*[.83,1.13,.96,1.08][i++%4];const a=Math.sin(t/period*Math.PI*2+.1)*amp;
  return g.sample(frame(t,pose(a,-a)),ctx());};
 let walk=false,run=false,slowMisrun=false;
 while(t<3200){const v=tick(1100,.44);walk ||= v.moveY>0;slowMisrun ||= v.sprint;}
 assert.ok(walk,'no walk');assert.equal(slowMisrun,false,'slow stride became running');
 while(t<6200){const v=tick(600,.63);run ||= v.sprint;}
 assert.ok(run,'no run');
 for(let j=0;j<Math.ceil(fps*.8);j++){t+=1000/fps;g.sample(frame(t),ctx());}
 assert.equal(g.sample(frame(t+100,pose(0,0,{hideWrist:true})),ctx()).moveY,0);
});
test('changing focus while fist is closed and stale/duplicated samples cannot trigger a new action',()=>{
 const g=warmed({calib:frame(0,[],[hand('open')]),context:ctx({canInteract:true,targetKey:'old',interactKind:'pull'})});
 const old=ctx({canInteract:true,targetKey:'old',interactKind:'pull'}),next=ctx({canInteract:true,targetKey:'new',interactKind:'pull'});
 g.sample(frame(900,[],[realHand('fist',{scale:.12})]),old);
 assert.equal(g.sample(frame(1150,[],[realHand('fist',{scale:.08})]),next).interact,false);
 assert.equal(g.sample(frame(1400,[],[realHand('fist',{scale:.06})]),next).interact,false);
 assert.equal(g.sample({...frame(1800,[],[realHand('fist',{scale:.14})]),handsTime:1000},next).interact,false);
});
test('wrist tilt and late retraction are not new forward punches',()=>{
 const c=ctx({canPunch:true});const h=warmed({calib:frame(0,[],[realHand('fist')]),context:c});
 const stretch=realHand('fist');stretch.landmarks.forEach(p=>{p.x=.48+(p.x-.48)*1.7;});
 assert.equal(h.sample(frame(900,[],[stretch]),c).punch,false,'one-axis tilt must not look like approaching fist');
 const g=createCameraGestures();g.calibrate(frame(0,[],[realHand('fist')]));
 g.sample(frame(100,[],[realHand('fist')]),c);
 assert.equal(g.sample(frame(350,[],[realHand('fist',{scale:.145})]),c).punch,false,'cooldown active');
 assert.equal(g.sample(frame(600,[],[realHand('fist',{scale:.135})]),c).punch,false,'withdrawing while near old anchor must not punch');
});
test('temporary loss does not rearm an extended fist that never retracted',()=>{
 const c=ctx({canPunch:true});const g=warmed({calib:frame(0,[],[realHand('fist')]),context:c});
 assert.equal(g.sample(frame(900,[],[realHand('fist',{scale:.13})]),c).punch,true);
 g.sample(frame(1150,[],[]),c);
 g.sample(frame(1400,[],[realHand('fist',{scale:.135})]),c);
 assert.equal(g.sample(frame(1550,[],[realHand('fist',{scale:.175})]),c).punch,false);
});
