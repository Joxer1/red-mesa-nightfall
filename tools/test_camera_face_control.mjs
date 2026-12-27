import test from 'node:test';
import assert from 'node:assert/strict';
import {createCameraFaceControl,cameraExpressionPacket,readCameraExpression,CAMERA_FACE_LIMITS} from '../son-cikis/camera-face-control.mjs';
import {createRoomAvatarVoice} from '../son-cikis/room-avatar-voice.mjs';
import {sampleCampFace} from '../son-cikis/camp-facial-acting.mjs';

const rad=d=>d*Math.PI/180;
function matrix(yaw=0,pitch=0){
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  return [cy,0,-sy,0,-sy*sp,cp,-cy*sp,0,sy*cp,sp,cy*cp,0,0,0,-50,1];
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
  const {yaw=0,pitch=0,blendshapes={},rawMatrix=matrix(yaw,pitch),...rest}=opts;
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
test('eyes use iris-relative offsets; blinks zero gaze and movement stays tiny',()=>{
 const c=createCameraFaceControl();neutral(c);
 const a=drive(c,{irisX:.025,irisY:-.012});
 assert(a.eyeYaw>rad(2)&&a.eyeYaw<=CAMERA_FACE_LIMITS.eyeYaw);
 assert(a.eyePitch>0&&a.eyePitch<=CAMERA_FACE_LIMITS.eyePitch);
 assert.equal(a.headYaw,0);
 const b=drive(c,{irisX:.025,irisY:-.012,blendshapes:{eyeBlinkLeft:1,eyeBlinkRight:1}},false,1540,2240);
 assert(b.blink>.96&&Math.abs(b.eyeYaw)<.002&&Math.abs(b.eyePitch)<.002);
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
 assert(first.headYaw<=rad(180)*.07+.0001);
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
 const lost=c.sample({time:2400,face:[]});assert(!lost.calibrated);
 c.reset();assert(!c.calibrated);
});
test('mouth/brow/eye expression preserves only strictly verified small fields',()=>{
 const c=createCameraFaceControl();neutral(c);
 const r=drive(c,{irisX:.02,blendshapes:{jawOpen:.78,mouthSmileLeft:.65,mouthSmileRight:.7,browInnerUp:.7,browOuterUpLeft:.6,browOuterUpRight:.6,mouthPucker:.5}});
 const p=cameraExpressionPacket(r);assert.equal(p.length,7);assert(p.every(Number.isInteger));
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
