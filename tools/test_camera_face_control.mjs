import test from 'node:test';
import assert from 'node:assert/strict';
import {createCameraFaceControl,cameraExpressionPacket,readCameraExpression,cameraAvatarLook,CAMERA_FACE_LIMITS} from '../son-cikis/camera-face-control.mjs';
import {createRoomAvatarVoice} from '../son-cikis/room-avatar-voice.mjs';
import {sampleCampFace} from '../son-cikis/camp-facial-acting.mjs';

const rad=d=>d*Math.PI/180;
function matrix(yaw=0,pitch=0,roll=0){
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const cr=Math.cos(roll),sr=Math.sin(roll);
  return [cy*cr-sy*sp*sr,cp*sr,-sy*cr-cy*sp*sr,0,-cy*sr-sy*sp*cr,cp*cr,sy*sr-cy*sp*cr,0,sy*cp,sp,cy*cp,0,0,0,-50,1];
}
function face({irisX=0,irisY=0,leftDepth=0,rightDepth=0,tiltDepth=0}={}){
  const p=Array.from({length:478},()=>({x:.5,y:.5,z:0}));
  const pt=(i,x,y,z=0)=>p[i]={x,y,z};
  pt(33,.35,.40,leftDepth);pt(133,.44,.40);pt(362,.56,.4);pt(263,.65,.4,rightDepth);
  pt(159,.395,.385);pt(145,.395,.415);pt(386,.605,.385);pt(374,.605,.415);
  pt(468,.395+irisX,.4+irisY);pt(473,.605+irisX,.4+irisY);
  pt(10,.5,.22,0);pt(152,.5,.75,tiltDepth);
  pt(13,.5,.6);pt(14,.5,.602);pt(61,.445,.6);pt(291,.555,.6);
  return p;
}
function frame(t,opts={}){
  const {yaw=0,pitch=0,roll=0,blendshapes={},rawMatrix=matrix(yaw,pitch,roll),...rest}=opts;
  return {time:t,face:face(rest),blendshapes,faceMatrix:rawMatrix};
}
function neutral(ctrl,opts={},mirror=false,offset=0){
 for(let t=0;t<=700;t+=70)ctrl.sample(frame(t+offset,opts),{mirror});
 assert.equal(ctrl.calibrated,true);
}
function drive(ctrl,opts={},mirror=false,start=770,end=1470){
 let out;
 for(let t=start;t<=end;t+=70)out=ctrl.sample(frame(t,opts),{mirror});
 return out;
}
test('neutral pose requires multiple stable frames, motion during calibration resets',()=>{
 const c=createCameraFaceControl();
 assert.equal(c.sample(frame(0)).valid,false);
 for(let t=70;t<=280;t+=70) assert.equal(c.sample(frame(t,{yaw:rad(t/8)})).valid,false);
 assert(!c.calibrated);
 for(let t=350;t<=1050;t+=70)c.sample(frame(t,{yaw:rad(11)}));
 assert(c.calibrated);
 const n=c.sample(frame(1120,{yaw:rad(11)}));
 assert(Math.abs(n.headYaw)<.001&&Math.abs(n.headPitch)<.001);
});
test('head yaw/pitch follow relative pose with deadzones and camera convention',()=>{
 const c=createCameraFaceControl();neutral(c,{yaw:rad(8),pitch:rad(-4)});
 const n=c.sample(frame(770,{yaw:rad(8.6),pitch:rad(-3.5)}));
 assert.equal(n.headYaw,0);assert.equal(n.headPitch,0);
 const a=drive(c,{yaw:rad(28),pitch:rad(-14)},false,840,1540);
 assert(a.valid&&a.headYaw>rad(15)&&a.headYaw<rad(21));
 assert(a.headPitch<rad(-6)&&a.headPitch>rad(-10));
});
test('eyes use iris-relative offsets; long blinks release gaze and avatar movement stays tiny',()=>{
 const c=createCameraFaceControl();neutral(c);
 const a=drive(c,{irisX:.025,irisY:-.012});
 assert(a.eyeYaw>rad(2)&&a.eyeYaw<=CAMERA_FACE_LIMITS.eyeYaw);
 assert(a.eyePitch>0&&a.eyePitch<=CAMERA_FACE_LIMITS.eyePitch);
 assert.equal(a.headYaw,0);
 const b=drive(c,{irisX:.025,irisY:-.012,blendshapes:{eyeBlinkLeft:1,eyeBlinkRight:1}},false,1540,2240);
 assert(b.blink>.96&&Math.abs(b.eyeYaw)<.002&&Math.abs(b.eyePitch)<.002);
});
test('a quick blink preserves both gaze offsets and head motion',()=>{
 const c=createCameraFaceControl();neutral(c);
 const a=drive(c,{irisX:.016,irisY:-.009});
 assert(a.lookEyeYaw>rad(9)&&a.lookEyePitch>rad(5));
 const b=c.sample(frame(1720,{yaw:rad(12),irisX:.04,blendshapes:{eyeBlinkLeft:1,eyeBlinkRight:1}}));
 assert(Math.abs(a.lookEyeYaw-b.lookEyeYaw)<.0001&&Math.abs(a.lookEyePitch-b.lookEyePitch)<.0001);
 assert(b.headYaw>rad(7));
 const open=c.sample(frame(1970,{irisX:.016,irisY:-.009}));
 assert(open.lookEyeYaw>rad(9));
});
test('4,6,9 FPS motion has consistent useful head and gaze angles with little latency',()=>{
 for(const fps of [4,6,9]){
  const c=createCameraFaceControl(),step=1000/fps;let now=0;
  for(;now<1000;now+=step)c.sample(frame(now));
  assert(c.calibrated,'did not calibrate at '+fps);
  const r=c.sample(frame(now,{yaw:rad(28),pitch:rad(-15),irisX:.011,irisY:.007}));
  assert(r.lookHeadYaw>rad(20)&&r.lookHeadPitch<rad(-10),'first movement '+fps);
  assert(r.lookEyeYaw>rad(5)&&r.lookEyePitch<rad(-3),'eye movement '+fps);
  let t=r;
  for(let n=1;n<=Math.ceil(.6*fps);n++)t=c.sample(frame(now+n*step,{yaw:rad(28),pitch:rad(-15),irisX:.011,irisY:.007}));
  assert(t.lookYaw>rad(37)&&t.lookPitch<rad(-9)&&t.lookYaw<rad(60),'settled angles '+fps);
  assert(t.eyeYaw<=CAMERA_FACE_LIMITS.eyeYaw&&t.lookEyeYaw<=CAMERA_FACE_LIMITS.lookEyeYaw);
 }
});
test('detector-specific time ignores stale duplicates and one calibration blink at 4FPS',()=>{
 const c=createCameraFaceControl();
 for(let t=0;t<=1000;t+=250){
  c.sample({...frame(t,{blendshapes:t===500?{eyeBlinkLeft:1,eyeBlinkRight:1}:{}}),faceTime:t});
  c.sample({...frame(t+20,{yaw:rad(50)}),faceTime:t});
 }
 assert(c.calibrated);
 const a=c.sample({...frame(1250,{yaw:rad(18)}),faceTime:1250});
 const b=c.sample({...frame(1450,{yaw:rad(48)}),faceTime:1250});
 assert.equal(a.headYaw,b.headYaw);
 const stale=c.sample({...frame(2500),faceTime:1250});
 assert(!stale.valid&&stale.lookYaw===0);
});
test('gaze fallback uses calibrated blend coefficients and gain is adjustable',()=>{
 const c=createCameraFaceControl();const mk=(t,v={})=>{
  const f=frame(t,{blendshapes:{eyeLookOutLeft:0,eyeLookInRight:0,eyeLookInLeft:0,eyeLookOutRight:0,eyeLookUpLeft:0,eyeLookUpRight:0,...v}});
  f.face=f.face.slice(0,468);return f;
 };
 for(let t=0;t<=900;t+=250)c.sample(mk(t));
 let o=c.sample(mk(1000,{eyeLookOutLeft:.7,eyeLookInRight:.7,eyeLookUpLeft:.6,eyeLookUpRight:.6}));
 assert(o.lookEyeYaw>rad(10)&&o.lookEyePitch>rad(9));
 o=c.sample(mk(1250,{eyeLookOutLeft:.7,eyeLookInRight:.7}),{eyeGain:0});
 assert.equal(o.lookYaw,0);
});
test('portrait fixture captured actual MediaPipe column-major matrix; sign and tilt verified',()=>{
 const portraitMatrix=[0.9990420341491699,0.016755787655711174,-0.04042738303542137,0,-0.012562005780637264,0.9947210550308228,0.10184593498706818,0,0.04192047193646431,-0.10124045610427856,0.9939783215522766,0,-0.4553893208503723,23.10484504699707,-66.65389251708984,1];
 const c=createCameraFaceControl();neutral(c);
 const q=drive(c,{rawMatrix:portraitMatrix});
 assert(q.headYaw>0&&q.headPitch<rad(-3));
 const d=createCameraFaceControl();neutral(d,{rawMatrix:portraitMatrix});
 const n=drive(d,{rawMatrix:portraitMatrix});
 assert(Math.abs(n.lookYaw)<.001&&Math.abs(n.lookPitch)<.001);
});
test('mirrored landmark input flips only horizontal direction, setting change recalibrates',()=>{
 const a=createCameraFaceControl(),b=createCameraFaceControl();neutral(a);neutral(b,{},true);
 const q=drive(a,{yaw:rad(24),pitch:rad(12),irisX:.024});
 const r=drive(b,{yaw:rad(24),pitch:rad(12),irisX:.024},true);
 assert(q.headYaw*r.headYaw<0);
 assert(Math.abs(q.headYaw+r.headYaw)<.001&&Math.abs(q.eyeYaw+r.eyeYaw)<.001);
 assert(Math.abs(q.headPitch-r.headPitch)<.001);
 const change=b.sample(frame(1540),{mirror:false});assert(!change.calibrated&&!change.valid&&change.headYaw===0);
});
test('matrix and landmarks handle missing, transposed and malformed pose; hard limits and slew apply',()=>{
 const c=createCameraFaceControl();neutral(c);
 const first=c.sample(frame(770,{yaw:rad(75),pitch:rad(20)}));
 assert(first.headYaw<=rad(220)*.07+.0001);
 const a=drive(c,{yaw:rad(75),pitch:rad(20)},false,840,2100);
 assert(a.headYaw<=CAMERA_FACE_LIMITS.headYaw);
 const x=createCameraFaceControl();
 const transpose=m=>[0,1,2,3].flatMap(i=>[0,1,2,3].map(j=>m[j*4+i]));
 neutral(x,{rawMatrix:transpose(matrix())});
 const t=drive(x,{rawMatrix:transpose(matrix(rad(22),rad(-15)))});
 assert(t.headYaw>rad(18)&&t.headPitch<rad(-10));
 const b=createCameraFaceControl();neutral(b,{rawMatrix:null});
 const f=drive(b,{rawMatrix:null,rightDepth:.11,tiltDepth:.12});
 assert(f.valid&&f.mode==='landmarks'&&f.headYaw>0&&f.headPitch<0);
 const lose=b.sample(frame(1540,{rawMatrix:matrix()}));
 assert(!lose.valid&&!lose.calibrated);
});
test('lost/invalid/out-of-order input releases face and extended loss restarts calibration',()=>{
 const c=createCameraFaceControl();neutral(c);
 const a=drive(c,{yaw:rad(35),irisX:.02});
 assert(a.valid&&a.headYaw>0);
 const missing=c.sample({time:1540,face:[],blendshapes:{jawOpen:1},faceMatrix:matrix()});
 assert.equal(missing.valid,false);assert.equal(missing.headYaw,0);assert.equal(missing.jawOpen,0);
 assert(missing.calibrated);
 assert.equal(c.sample({time:1500,face:face(),faceMatrix:matrix()}).valid,false);
 const lost=c.sample({time:2700,face:[]});assert(!lost.calibrated);
 c.reset();assert(!c.calibrated);
});
test('mouth/brow/eye expression preserves only strictly verified small fields',()=>{
 const c=createCameraFaceControl();neutral(c);
 const r=drive(c,{irisX:.02,blendshapes:{jawOpen:.78,mouthSmileLeft:.65,mouthSmileRight:.7,browInnerUp:.7,browOuterUpLeft:.6,browOuterUpRight:.6,mouthPucker:.5}});
 const p=cameraExpressionPacket(r);assert.equal(p.length,23);assert(p.every(Number.isInteger));
 const reduced=readCameraExpression(p);
 assert(reduced.jawOpen>.8&&reduced.smile>.6&&reduced.browRaise>.8&&reduced.mouthRound>.5);
 for(const bad of [null,{},[1],[63,0,0,0,0,0,0,1],[64,0,0,0,0,0,0],[1,0,0,0,0,0,1.3],[1,-64,0,0,0,0,0],[NaN,0,0,0,0,0,0]])assert.equal(readCameraExpression(bad),null);
 assert.equal(cameraExpressionPacket({...r,valid:false}),null);
});
test('camera avatar uses one face renderer without mic, throttles and returns to normal after packet expires',()=>{
 const frames=[],closed=[],avatar={visible:true};
 let distance=0;
 const voice=createRoomAvatarVoice({getAudio:()=>null,getDistance:()=>distance,faceController:{apply(a,f){frames.push(f);return true;},dispose(a){closed.push(a);}}});
 assert.equal(voice.pose('player',avatar,0),false);
 const packet=[63,40,20,50,0,20,0];
 for(let t=0;t<=500;t+=20)voice.pose('player',avatar,t,packet);
 assert(frames.length>=7&&frames.length<15);
 const f=frames.at(-1);assert(f.cameraFace.weight>.98&&f.cameraFace.jawOpen===1&&!f.speaking);
 for(let t=540;t<=1300;t+=40)voice.pose('player',avatar,t,null);
 assert.equal(frames.at(-1).cameraFace,undefined);
 const n=frames.length;
 voice.pose('player',avatar,1400,[1,2]);assert.equal(frames.length,n);
 voice.pose('player',avatar,1450,packet);distance=27;
 voice.pose('player',avatar,1500,packet);
 assert.deepEqual(closed,[avatar]);
 voice.dispose(avatar);assert.equal(closed.length,1);
});
test('facial geometry sampler preserves ordinary voice and applies bounded camera eyelid/mouth/eyes',()=>{
 const normal=sampleCampFace({time:1.2,liveSpeech:true,speaking:true,speechLevel:.75});
 const tracked=sampleCampFace({time:1.2,liveSpeech:true,speaking:true,speechLevel:.75,cameraFace:{weight:1,jawOpen:.9,blink:.83,smile:.7,browRaise:.65,mouthRound:.39,eyeYaw:.08,eyePitch:-.06}});
 assert(normal.open>.6&&tracked.open===.9&&tracked.shut===.83&&tracked.smile===.7&&tracked.brow===.65);
 assert(tracked.gazeX>.7&&tracked.gazeY<-.7&&tracked.round===.39);
 assert.deepEqual(sampleCampFace({time:1.2,liveSpeech:true,speaking:true,speechLevel:.75,cameraFace:{weight:0}}),normal);
});

test('individual wink, smile, brows, eye widening and articulation are tracked and bounded',()=>{
 const c=createCameraFaceControl();neutral(c);
 const r=drive(c,{blendshapes:{eyeBlinkLeft:.97,eyeBlinkRight:.02,mouthSmileLeft:.81,mouthFrownRight:.64,browOuterUpLeft:.86,browDownRight:.79,mouthPressLeft:.72,mouthPressRight:.8,mouthStretchLeft:.65,mouthStretchRight:.62,noseSneerLeft:.8,eyeWideRight:.76}});
 const packet=cameraExpressionPacket(r),v=readCameraExpression(packet);
 assert.equal(packet.length,23);assert.ok(v.blinkLeft>.85&&v.blinkRight<.1);
 assert(v.smileLeft>.8&&v.smileRight<-.6);assert(v.browLeft>v.browRight&&v.browDownRight>.7);
 assert(v.mouthPress>.75&&v.mouthStretch>.6&&v.noseSneer>.8&&v.eyeWideRight>.7);
 const a=sampleCampFace({time:1,cameraFace:{...v,weight:1},speaking:true,liveSpeech:true,speechLevel:1});
 assert(a.shutLeft>.85&&a.shutRight<.1&&a.smileLeft>.8&&a.smileRight<-.6&&a.browDownRight>.7);
 assert(a.press>.75&&a.stretch>.6&&a.wideRight>.7);
 assert.equal(readCameraExpression([...packet.slice(0,-1),64]),null);
 assert.equal(readCameraExpression([...packet.slice(0,8),-1,...packet.slice(9)]),null);
 assert.ok(readCameraExpression(packet.slice(0,7)),'legacy peers supported');
 assert.ok(readCameraExpression(packet.slice(0,20)),'face-only packets supported');
 assert.equal(cameraAvatarLook(packet.slice(0,20)),null);
});

test('head matrix isolates all three axes including roll during simultaneous yaw and pitch',()=>{
 const c=createCameraFaceControl();neutral(c,{yaw:rad(7),pitch:rad(-5),roll:rad(3)});
 const r=drive(c,{yaw:rad(38),pitch:rad(20),roll:rad(25)});
 const look=cameraAvatarLook(cameraExpressionPacket(r));
 assert(look.yaw>rad(27)&&look.yaw<rad(33));
 assert(look.pitch>rad(21)&&look.pitch<rad(26));
 assert(look.roll>rad(18)&&look.roll<rad(24));
 const neg=drive(c,{yaw:rad(-30),pitch:rad(-28),roll:rad(-26)},false,1540,2240);
 const a=cameraAvatarLook(cameraExpressionPacket(neg));
 assert(a.yaw<rad(-30)&&a.pitch<rad(-20)&&a.roll<rad(-24));
 assert.equal(cameraAvatarLook([...cameraExpressionPacket(neg).slice(0,22),64]),null);
 const lost=c.sample({time:2310,face:[]});
 assert.equal(cameraAvatarLook(cameraExpressionPacket(lost)),null);
});
test('head roll is independent of the neutral camera orientation and mirror direction',()=>{
 const c=createCameraFaceControl();neutral(c,{},true);
 const r=drive(c,{yaw:rad(25),roll:rad(30)},true);
 assert(r.headRoll<rad(-25)&&r.headYaw<rad(-21));
 assert(Math.abs(r.headPitch)<.01);
});
