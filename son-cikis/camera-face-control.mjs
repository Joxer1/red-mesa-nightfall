// Camera face motion. Pure, local landmark reduction; no images, IDs,
// embeddings, biometric templates, recordings or network calls.
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const num=(v,d=0)=>Number.isFinite(v)?v:d;
const rad=d=>d*Math.PI/180;
const HEAD_YAW=rad(65),HEAD_PITCH=rad(48),EYE_YAW=rad(5.5),EYE_PITCH=rad(4.5);
const WINDOW_MS=620,SAMPLES=6,LOST_MS=700;
const FIELDS=['headYaw','headPitch','eyeYaw','eyePitch','jawOpen','smile','blink','browRaise','mouthRound'];
const zero=()=>Object.fromEntries(FIELDS.map(k=>[k,0]));
const med=a=>{const s=[...a].sort((x,y)=>x-y);return s.length%2?s[(s.length-1)/2]:(s[s.length/2]+s[s.length/2-1])*.5;};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const point=(p)=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<3&&Math.abs(p.y)<3;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const mean=(a,b)=>({x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,z:(num(a.z)+num(b.z))*.5});
const dead=(v,d)=>Math.sign(v)*Math.max(0,Math.abs(v)-d);
function coeff(shapes,name){return clamp(num(shapes?.[name]));}
function has(shapes,name){return Number.isFinite(shapes?.[name]);}
function hasAny(shapes,names){return names.some(k=>has(shapes,k));}
function angleFromMatrix(matrix){
  const a=matrix?.data??matrix;
  if(!a||a.length!==16||!Array.from(a).every(Number.isFinite))return null;
  // MediaPipe MatrixData proto defaults to column-major. Detect transposed
  // producer matrices via the homogeneous last row if nonzero translation.
  const col=Math.abs(a[3])+Math.abs(a[7])+Math.abs(a[11]);
  const row=Math.abs(a[12])+Math.abs(a[13])+Math.abs(a[14]);
  if(Math.min(col,row)>.025||Math.abs(a[15]-1)>.05)return null;
  const transpose=col>row+.005;
  const x=a[transpose?2:8],y=a[transpose?6:9],z=a[10];
  const length=Math.hypot(x,y,z);
  if(length<.2||length>3||z/length<.24)return null;
  // Metric +Z points forward from the face toward the camera. Three looks
  // toward -Z, so yaw + turns left for the player and pitch + looks up.
  return {yaw:Math.atan2(x,z),pitch:Math.atan2(y,Math.hypot(x,z))};
}
function poseFromLandmarks(landmarks){
  const l=landmarks[33],r=landmarks[263],top=landmarks[10],bot=landmarks[152];
  if(![l,r,top,bot].every(point)||![l,r,top,bot].every(p=>Number.isFinite(p.z)))return null;
  const w=dist(l,r),h=dist(top,bot);
  if(w<.045||h<.07||w>.8||h>1.5)return null;
  // Weak-perspective fallback. Remove neutral depth asymmetry during
  // calibration; not a pixel-accurate replacement for matrix geometry.
  return {yaw:Math.atan2(r.z-l.z,w),pitch:-Math.atan2(bot.z-top.z,h)};
}
function localEyes(landmarks,shapes){
  const pairs=[[33,133,159,145,468],[362,263,386,374,473]];
  const readings=[];
  for(const [a,b,top,bottom,iris] of pairs){
    const p=landmarks[a],q=landmarks[b],u=landmarks[top],v=landmarks[bottom],i=landmarks[iris];
    if(![p,q,u,v,i].every(point))continue;
    const dx=q.x-p.x,dy=q.y-p.y,w=Math.hypot(dx,dy);
    if(w<.008)continue;
    const center=mean(p,q),mid=mean(u,v),height=Math.abs((v.x-u.x)*(-dy/w)+(v.y-u.y)*(dx/w));
    const horizontal=((i.x-center.x)*dx+(i.y-center.y)*dy)/(w*w);
    const vertical=((i.x-mid.x)*(-dy/w)+(i.y-mid.y)*(dx/w))/Math.max(height,w*.28);
    readings.push({x:clamp(horizontal,-.6,.6),y:clamp(-vertical,-.7,.7),opening:height/w});
  }
  if(readings.length){
    const x=readings.reduce((s,r)=>s+r.x,0)/readings.length;
    const y=readings.reduce((s,r)=>s+r.y,0)/readings.length;
    const opening=readings.reduce((s,r)=>s+r.opening,0)/readings.length;
    return {x,y,opening};
  }
  // Camera-space look coefficients use Google's ARKit-style expression names.
  const x=(coeff(shapes,'eyeLookOutLeft')+coeff(shapes,'eyeLookInRight')-coeff(shapes,'eyeLookInLeft')-coeff(shapes,'eyeLookOutRight'))*.5;
  const y=(coeff(shapes,'eyeLookUpLeft')+coeff(shapes,'eyeLookUpRight')-coeff(shapes,'eyeLookDownLeft')-coeff(shapes,'eyeLookDownRight'))*.5;
  return {x:clamp(x,-.6,.6),y:clamp(y,-.7,.7),opening:.3};
}
function reduce(frame,mirror){
  // Landmark array required to establish a real visible face. A stale matrix
  // or blendshape packet alone must not move the game.
  const face=frame?.face;
  if(!Array.isArray(face)||!point(face[33])||!point(face[263])||dist(face[33],face[263])<.045)return null;
  const matrixPose=angleFromMatrix(frame.faceMatrix);
  const pose=matrixPose??poseFromLandmarks(face);
  if(!pose||Math.abs(pose.yaw)>rad(78)||Math.abs(pose.pitch)>rad(75))return null;
  const s=frame.blendshapes??{};
  const eyes=localEyes(face,s);
  const mouthTop=face[13],mouthBottom=face[14],mouthLeft=face[61],mouthRight=face[291];
  const mouthValid=[mouthTop,mouthBottom,mouthLeft,mouthRight].every(point)&&dist(mouthLeft,mouthRight)>.008;
  const jaw=has(s,'jawOpen')?coeff(s,'jawOpen'):mouthValid?clamp(dist(mouthTop,mouthBottom)/dist(mouthLeft,mouthRight)*1.5):0;
  const smile=(coeff(s,'mouthSmileLeft')+coeff(s,'mouthSmileRight')-coeff(s,'mouthFrownLeft')-coeff(s,'mouthFrownRight'))*.5;
  const blink=hasAny(s,['eyeBlinkLeft','eyeBlinkRight'])?(coeff(s,'eyeBlinkLeft')+coeff(s,'eyeBlinkRight'))*.5:clamp((.20-eyes.opening)/.15);
  const browRaise=(coeff(s,'browInnerUp')+coeff(s,'browOuterUpLeft')+coeff(s,'browOuterUpRight'))/3;
  const mouthRound=Math.max(coeff(s,'mouthFunnel'),coeff(s,'mouthPucker'));
  const sign=mirror?-1:1;
  return {headYaw:pose.yaw*sign,headPitch:pose.pitch,eyeYaw:eyes.x*sign,eyePitch:eyes.y,jawOpen:jaw,smile,blink,browRaise,mouthRound,mode:matrixPose?'matrix':'landmarks'};
}
// The face is disabled pending a short neutral pose. Motion data is reduced
// into bounded game controls; the calibration consists only of 9 scalars.
export function createCameraFaceControl(){
  let baseline=null,samples=[],began=null,lastAt=-Infinity,lastGood=-Infinity,lastMode=null,lastMirror=null,filtered=zero();
  function calibrate(){baseline=null;samples=[];began=null;filtered=zero();lastGood=-Infinity;lastMode=null;lastMirror=null;lastAt=-Infinity;}
  const snapshot=(valid=false,progress=baseline?1:0,mode=lastMode)=>({valid,calibrated:!!baseline,calibrationProgress:clamp(progress),mode,...filtered});
  function sample(frame,{mirror=false}={}){
    const t=frame?.time;
    if(!Number.isFinite(t)||t<0||t<lastAt)return {...snapshot(false),...zero()};
    if(t===lastAt)return snapshot(!!baseline&&lastGood===t);
    const dt=Number.isFinite(lastAt)?clamp(t-lastAt,1,130):50;
    lastAt=t;
    const raw=reduce(frame,mirror);
    if(!raw){
      // Safety release: no stale yaw/jaw or gaze is emitted on loss.
      filtered=zero();
      if(!baseline||t-lastGood>LOST_MS){baseline=null;samples=[];began=null;lastMode=null;}
      return snapshot(false,baseline?1:0);
    }
    // A different pose source or mirrored-video setting changes coordinates.
    // Recalibrate instead of injecting a discontinuity.
    if(lastMode!==null&&(lastMode!==raw.mode||lastMirror!==mirror)){
      baseline=null;samples=[];began=null;filtered=zero();
    }
    lastMode=raw.mode;lastMirror=mirror;
    lastGood=t;
    if(!baseline){
      // Blink/expressive mouth and brisk head movement are not a neutral pose.
      const prior=samples.at(-1);
      if(raw.blink>.6||raw.jawOpen>.35||
         (prior&&(Math.abs(wrap(raw.headYaw-prior.headYaw))>rad(5)||Math.abs(raw.headPitch-prior.headPitch)>rad(5)))){
        samples=[];began=null;return snapshot(false,0,raw.mode);
      }
      if(began===null)began=t;
      const firstSample=samples[0];
      if(firstSample&&(Math.abs(wrap(raw.headYaw-firstSample.headYaw))>rad(7)||Math.abs(raw.headPitch-firstSample.headPitch)>rad(7))){
        samples=[];began=t;
      }
      samples.push(raw);
      if(samples.length>36)samples.shift();
      const progress=clamp(Math.min((t-began)/WINDOW_MS,samples.length/SAMPLES));
      if(t-began>=WINDOW_MS&&samples.length>=SAMPLES){
        baseline=Object.fromEntries(FIELDS.map(k=>[k,med(samples.map(x=>x[k]))]));
        samples=[];began=null;
        return snapshot(true,1,raw.mode);
      }
      return snapshot(false,progress,raw.mode);
    }
    const eyeShut=raw.blink>.55;
    const target={
      headYaw:clamp(dead(wrap(raw.headYaw-baseline.headYaw),rad(2.1)),-HEAD_YAW,HEAD_YAW),
      headPitch:clamp(dead(raw.headPitch-baseline.headPitch,rad(2)),-HEAD_PITCH,HEAD_PITCH),
      eyeYaw:eyeShut?0:clamp(dead(raw.eyeYaw-baseline.eyeYaw,.045)*.42,-EYE_YAW,EYE_YAW),
      eyePitch:eyeShut?0:clamp(dead(raw.eyePitch-baseline.eyePitch,.07)*.26,-EYE_PITCH,EYE_PITCH),
      jawOpen:clamp((raw.jawOpen-baseline.jawOpen-.015)*1.30),
      smile:clamp((raw.smile-baseline.smile)*1.25,-1,1),
      blink:clamp(raw.blink),
      browRaise:clamp((raw.browRaise-baseline.browRaise)*1.45),
      mouthRound:clamp((raw.mouthRound-baseline.mouthRound)*1.25)
    };
    // Time-correct low pass and angular velocity caps. Releasing to neutral
    // is conventional motion, but no single tracker spike turns the camera.
    const alpha=1-Math.exp(-dt/100);
    for(const k of FIELDS){
      const expression=k==='jawOpen'||k==='blink'||k==='mouthRound';
      const speed=k.startsWith('head')?rad(180):k.startsWith('eye')?rad(40):Infinity;
      const a=expression?1-Math.exp(-dt/55):alpha;
      const desired=(target[k]-filtered[k])*a;
      filtered[k]+=clamp(desired,-speed*dt/1000,speed*dt/1000);
      if(Math.abs(filtered[k])<.0001)filtered[k]=0;
    }
    return snapshot(true,1,raw.mode);
  }
  return {sample,calibrate,reset:calibrate,get calibrated(){return !!baseline;}};
}
// Compact avatar expression only, already opt-in camera controls. No head
// landmarks/matrix, images, confidence, camera metadata or neutral profile.
const signed=(n,limit)=>Math.round(clamp(num(n)/limit,-1,1)*63);
const unsigned=n=>Math.round(clamp(num(n))*63);
export function cameraExpressionPacket(result){
  if(!result?.valid||!result.calibrated)return null;
  return [unsigned(result.jawOpen),signed(result.smile,1),unsigned(result.blink),unsigned(result.browRaise),unsigned(result.mouthRound),signed(result.eyeYaw,EYE_YAW),signed(result.eyePitch,EYE_PITCH)];
}
export function readCameraExpression(packet){
  if(!Array.isArray(packet)||packet.length!==7||!packet.every(Number.isInteger))return null;
  const [jaw,smile,blink,brow,round,x,y]=packet;
  if([jaw,blink,brow,round].some(v=>v<0||v>63)||[smile,x,y].some(v=>v<-63||v>63))return null;
  return {jawOpen:jaw/63,smile:smile/63,blink:blink/63,browRaise:brow/63,mouthRound:round/63,eyeYaw:x/63*EYE_YAW,eyePitch:y/63*EYE_PITCH};
}
export const CAMERA_FACE_LIMITS=Object.freeze({headYaw:HEAD_YAW,headPitch:HEAD_PITCH,eyeYaw:EYE_YAW,eyePitch:EYE_PITCH});
