// Camera face motion. Pure, local landmark reduction; no images, IDs,
// embeddings, biometric templates, recordings or network calls.
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const num=(v,d=0)=>Number.isFinite(v)?v:d;
const rad=d=>d*Math.PI/180;
const HEAD_YAW=rad(65),HEAD_PITCH=rad(48),HEAD_ROLL=rad(40),EYE_YAW=rad(5.5),EYE_PITCH=rad(4.5);
const WINDOW_MS=620,SAMPLES=4,LOST_MS=1100,BLINK_HOLD_MS=520;
const LOOK_EYE_YAW=rad(18),LOOK_EYE_PITCH=rad(14),LOOK_HEAD_YAW=rad(75),LOOK_HEAD_PITCH=rad(52);
const FIELDS=['headYaw','headPitch','headRoll','eyeYaw','eyePitch','jawOpen','smile','blink','browRaise','mouthRound','lookEyeYaw','lookEyePitch'];
const DETAIL=['blinkLeft','blinkRight','smileLeft','smileRight','browLeft','browRight','browDownLeft','browDownRight','mouthPress','mouthStretch','noseSneer','eyeWideLeft','eyeWideRight'];
FIELDS.push(...DETAIL);
const BASE=['headYaw','headPitch','headRoll','jawOpen','smile','browRaise','mouthRound',...DETAIL.filter(k=>!k.startsWith('blink'))];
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
  const yaw=Math.atan2(x,z),pitch=Math.atan2(y,Math.hypot(x,z));
  // Right vector projected on the no-roll head basis. This isolates axial
  // tilt even while yaw and pitch change, using the existing matrix only.
  // For column-major the first column is indices 0,1,2.
  const right=transpose?[a[0],a[4],a[8]]:[a[0],a[1],a[2]];
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const along=right[0]*cy-right[2]*sy;
  const up=-right[0]*sy*sp+right[1]*cp-right[2]*cy*sp;
  if(Math.hypot(along,up)<.2)return null;
  return {yaw,pitch,roll:Math.atan2(up,along)};
}
function poseFromLandmarks(landmarks,aspect=1){
  const l=landmarks[33],r=landmarks[263],top=landmarks[10],bot=landmarks[152];
  if(![l,r,top,bot].every(point)||![l,r,top,bot].every(p=>Number.isFinite(p.z)))return null;
  const w=dist(l,r),h=dist(top,bot);
  if(w<.045||h<.07||w>.8||h>1.5)return null;
  // Weak-perspective fallback. Remove neutral depth asymmetry during
  // calibration; not a pixel-accurate replacement for matrix geometry.
  return {yaw:Math.atan2(r.z-l.z,w),pitch:-Math.atan2(bot.z-top.z,h),roll:Math.atan2(l.y-r.y,(r.x-l.x)*aspect)};
}
function localEyes(landmarks,shapes,aspect=1){
  // Eye-local projected iris displacement, independent of image dimensions
  // and minor head tilt. Corners are the stable reference; eyelids alone
  // move in the gaze direction and can otherwise hide the iris displacement.
  const pairs=[[33,133,159,145,468,'Right'],[362,263,386,374,473,'Left']];
  const readings=[];
  for(const [a,b,top,bottom,iris,side] of pairs){
    const p=landmarks[a],q=landmarks[b],u=landmarks[top],v=landmarks[bottom];
    const i=landmarks[iris];
    if(![p,q,u,v,i].every(point))continue;
    const dx=(q.x-p.x)*aspect,dy=q.y-p.y,w=Math.hypot(dx,dy);
    if(w<.008*aspect)continue;
    const center=mean(p,q);
    const height=Math.abs((v.x-u.x)*aspect*(-dy/w)+(v.y-u.y)*(dx/w));
    const opening=height/w;
    // Blend iris center and perimeter if the real model supplied them; this
    // damps tiny individual-point jitter without losing fast gaze changes.
    const ring=landmarks.slice(iris+1,iris+5);
    let eye=i;
    if(ring.length===4&&ring.every(r=>point(r)&&dist(r,i)>.0001&&dist(r,i)<.055)){
      const rx=ring.reduce((n,r)=>n+r.x,0)/4,ry=ring.reduce((n,r)=>n+r.y,0)/4;
      if(Math.hypot((rx-i.x)*aspect,ry-i.y)<w*.10)eye={x:i.x*.6+rx*.4,y:i.y*.6+ry*.4};
    }
    const horizontal=((eye.x-center.x)*aspect*dx+(eye.y-center.y)*dy)/(w*w);
    const vertical=((eye.x-center.x)*aspect*(-dy/w)+(eye.y-center.y)*(dx/w))/(w*.32);
    const closed=coeff(shapes,'eyeBlink'+side)>.58||opening<.11;
    const usable=!closed&&Math.abs(horizontal)<.61&&Math.abs(vertical)<1.25;
    readings.push({x:clamp(horizontal,-.6,.6),y:clamp(-vertical,-1,1),opening,usable,closed});
  }
  const usable=readings.filter(r=>r.usable);
  // Avoid combining two eyes that disagree strongly (partial occlusion,
  // glasses reflection, or extreme head turn). In that case use blendshapes.
  const consistent=usable.length!==2||(Math.abs(usable[0].x-usable[1].x)<.24&&Math.abs(usable[0].y-usable[1].y)<.55);
  const iris=usable.length&&consistent?{x:usable.reduce((s,r)=>s+r.x,0)/usable.length,y:usable.reduce((s,r)=>s+r.y,0)/usable.length}:null;
  const opening=readings.length?readings.reduce((s,r)=>s+r.opening,0)/readings.length:.3;
  // ARKit-style look coefficient signs: physical left appears on the
  // right side of an unmirrored front-camera image, like matrix +yaw.
  const hasHorizontal=hasAny(shapes,['eyeLookOutLeft','eyeLookInRight','eyeLookInLeft','eyeLookOutRight']);
  const hasVertical=hasAny(shapes,['eyeLookUpLeft','eyeLookUpRight','eyeLookDownLeft','eyeLookDownRight']);
  const x=(coeff(shapes,'eyeLookOutLeft')+coeff(shapes,'eyeLookInRight')-coeff(shapes,'eyeLookInLeft')-coeff(shapes,'eyeLookOutRight'))*.5;
  const y=(coeff(shapes,'eyeLookUpLeft')+coeff(shapes,'eyeLookUpRight')-coeff(shapes,'eyeLookDownLeft')-coeff(shapes,'eyeLookDownRight'))*.5;
  const closedBoth=readings.length===2&&readings.every(r=>r.closed);
  return {iris,blendX:hasHorizontal?clamp(x,-1,1):null,blendY:hasVertical?clamp(y,-1,1):null,opening,closedBoth};
}
function reduce(frame,mirror){
  // Landmark array required to establish a real visible face. A stale matrix
  // or blendshape packet alone must not move the game.
  const face=frame?.face;
  if(!Array.isArray(face)||!point(face[33])||!point(face[263])||dist(face[33],face[263])<.045)return null;
  const aspect=Number.isFinite(frame.width)&&Number.isFinite(frame.height)&&frame.height>0?clamp(frame.width/frame.height,.5,3):1;
  const matrixPose=angleFromMatrix(frame.faceMatrix);
  const pose=matrixPose??poseFromLandmarks(face,aspect);
  if(!pose||Math.abs(pose.yaw)>rad(78)||Math.abs(pose.pitch)>rad(75)||Math.abs(pose.roll)>rad(75))return null;
  const s=frame.blendshapes??{};
  const eyes=localEyes(face,s,aspect);
  const mouthTop=face[13],mouthBottom=face[14],mouthLeft=face[61],mouthRight=face[291];
  const mouthValid=[mouthTop,mouthBottom,mouthLeft,mouthRight].every(point)&&dist(mouthLeft,mouthRight)>.008;
  const jaw=has(s,'jawOpen')?coeff(s,'jawOpen'):mouthValid?clamp(dist(mouthTop,mouthBottom)/dist(mouthLeft,mouthRight)*1.5):0;
  const smile=(coeff(s,'mouthSmileLeft')+coeff(s,'mouthSmileRight')-coeff(s,'mouthFrownLeft')-coeff(s,'mouthFrownRight'))*.5;
  const blink=hasAny(s,['eyeBlinkLeft','eyeBlinkRight'])?(coeff(s,'eyeBlinkLeft')+coeff(s,'eyeBlinkRight'))*.5:clamp((.20-eyes.opening)/.15);
  const browRaise=(coeff(s,'browInnerUp')+coeff(s,'browOuterUpLeft')+coeff(s,'browOuterUpRight'))/3;
  const mouthRound=Math.max(coeff(s,'mouthFunnel'),coeff(s,'mouthPucker'));
  const side=(left,right,average)=>[has(s,left)?coeff(s,left):average,has(s,right)?coeff(s,right):average];
  const [blinkLeft,blinkRight]=side('eyeBlinkLeft','eyeBlinkRight',blink);
  const [smileLeft,smileRight]=[hasAny(s,['mouthSmileLeft','mouthFrownLeft'])?coeff(s,'mouthSmileLeft')-coeff(s,'mouthFrownLeft'):smile,hasAny(s,['mouthSmileRight','mouthFrownRight'])?coeff(s,'mouthSmileRight')-coeff(s,'mouthFrownRight'):smile];
  const browLeft=hasAny(s,['browInnerUp','browOuterUpLeft'])?(coeff(s,'browInnerUp')+coeff(s,'browOuterUpLeft'))*.5:browRaise;
  const browRight=hasAny(s,['browInnerUp','browOuterUpRight'])?(coeff(s,'browInnerUp')+coeff(s,'browOuterUpRight'))*.5:browRaise;
  const detail={blinkLeft,blinkRight,smileLeft,smileRight,browLeft,browRight,browDownLeft:coeff(s,'browDownLeft'),browDownRight:coeff(s,'browDownRight'),
    mouthPress:(coeff(s,'mouthPressLeft')+coeff(s,'mouthPressRight'))*.5,mouthStretch:(coeff(s,'mouthStretchLeft')+coeff(s,'mouthStretchRight'))*.5,
    noseSneer:Math.max(coeff(s,'noseSneerLeft'),coeff(s,'noseSneerRight')),eyeWideLeft:coeff(s,'eyeWideLeft'),eyeWideRight:coeff(s,'eyeWideRight')};
  if(mirror)for(const key of ['blink','smile','brow','browDown','eyeWide']){const a=key+'Left',b=key+'Right';[detail[a],detail[b]]=[detail[b],detail[a]];}
  const sign=mirror?-1:1;
  return {...detail,headYaw:pose.yaw*sign,headPitch:pose.pitch,headRoll:pose.roll*sign,irisX:eyes.iris?eyes.iris.x*sign:null,irisY:eyes.iris?.y??null,blendX:eyes.blendX===null?null:eyes.blendX*sign,blendY:eyes.blendY,eyesClosed:blink>.55||eyes.closedBoth,jawOpen:jaw,smile,blink,browRaise,mouthRound,mode:matrixPose?'matrix':'landmarks'};
}
// The face is disabled pending a short neutral pose. Motion data is reduced
// into bounded game controls; the calibration consists only of 9 scalars.
export function createCameraFaceControl(){
  let baseline=null,samples=[],began=null,lastAt=-Infinity,lastGood=-Infinity,lastMode=null,lastMirror=null,filtered=zero(),eyeGood=-Infinity;
  let options={headGain:1.35,eyeGain:1};
  function calibrate(){baseline=null;samples=[];began=null;filtered=zero();lastGood=-Infinity;lastMode=null;lastMirror=null;lastAt=-Infinity;eyeGood=-Infinity;}
  const snapshot=(valid=false,progress=baseline?1:0,mode=lastMode)=>{
    const lookHeadYaw=clamp(filtered.headYaw*options.headGain,-LOOK_HEAD_YAW,LOOK_HEAD_YAW);
    const lookHeadPitch=clamp(filtered.headPitch*options.headGain,-LOOK_HEAD_PITCH,LOOK_HEAD_PITCH);
    return {valid,calibrated:!!baseline,calibrationProgress:clamp(progress),mode,...filtered,lookHeadYaw,lookHeadPitch,
      lookYaw:clamp(lookHeadYaw+filtered.lookEyeYaw*options.eyeGain,-rad(80),rad(80)),
      lookPitch:clamp(lookHeadPitch+filtered.lookEyePitch*options.eyeGain,-rad(56),rad(56))};
  };
  const makeBlank=()=>({...snapshot(false),...zero(),lookHeadYaw:0,lookHeadPitch:0,lookYaw:0,lookPitch:0});
  const estimateEye=(raw,base,axis)=>{
    // Subtract each source separately so source loss does not push the
    // camera away from neutral. A strong disagreement prefers eye geometry.
    const suffix=axis==='x'?'X':'Y';
    const k='iris'+suffix,b='blend'+suffix;
    const d=Number.isFinite(raw[k])&&Number.isFinite(base[k])?raw[k]-base[k]:null;
    const c=Number.isFinite(raw[b])&&Number.isFinite(base[b])?(raw[b]-base[b])*(axis==='x'?.34:.50):null;
    if(d!==null&&c!==null)return Math.abs(d-c)<(axis==='x'?.15:.30)?d*.76+c*.24:d;
    return d??c;
  };
  function sample(frame,{mirror=false,headGain=1.35,eyeGain=1}={}){
    options={headGain:clamp(num(headGain,1.35),.6,2),eyeGain:clamp(num(eyeGain,1),0,2)};
    // Face observations can be interleaved with slower or faster hand/body
    // results. Only a genuinely new faceTime is evidence of a new gaze.
    const observation=Number.isFinite(frame?.faceTime)?frame.faceTime:frame?.time;
    const latest=Number.isFinite(frame?.time)?frame.time:observation;
    if(!Number.isFinite(observation)||observation<0||observation<lastAt)return makeBlank();
    if(observation===lastAt){
      if(Number.isFinite(latest)&&latest-observation>LOST_MS)return makeBlank();
      return snapshot(!!baseline&&lastGood===observation);
    }
    const t=observation,dt=Number.isFinite(lastAt)?clamp(t-lastAt,1,350):50;
    lastAt=t;
    const raw=reduce(frame,mirror);
    if(!raw){
      // Safety release: no stale yaw/jaw or gaze is emitted on loss.
      filtered=zero();eyeGood=-Infinity;
      if(!baseline||t-lastGood>LOST_MS){baseline=null;samples=[];began=null;lastMode=null;}
      return snapshot(false,baseline?1:0);
    }
    if(lastMode!==null&&(lastMode!==raw.mode||lastMirror!==mirror)){
      baseline=null;samples=[];began=null;filtered=zero();eyeGood=-Infinity;
    }
    lastMode=raw.mode;lastMirror=mirror;lastGood=t;
    if(!baseline){
      // A normal blink is skipped, not a reset. At 4 fps a single blink
      // previously reset the entire slow calibration and made it unusable.
      const prior=samples.at(-1),firstSample=samples[0];
      if(prior&&(Math.abs(wrap(raw.headYaw-prior.headYaw))>rad(9)||Math.abs(raw.headPitch-prior.headPitch)>rad(9)||Math.abs(wrap(raw.headRoll-prior.headRoll))>rad(9))||
         firstSample&&(Math.abs(wrap(raw.headYaw-firstSample.headYaw))>rad(8)||Math.abs(raw.headPitch-firstSample.headPitch)>rad(8)||Math.abs(wrap(raw.headRoll-firstSample.headRoll))>rad(8))){
        samples=[];began=null;
      }
      if(raw.eyesClosed||raw.jawOpen>.40)return snapshot(false,began===null?0:Math.min(.95,(t-began)/WINDOW_MS),raw.mode);
      if(began===null)began=t;
      samples.push(raw);
      if(samples.length>36)samples.shift();
      const progress=clamp(Math.min((t-began)/WINDOW_MS,samples.length/SAMPLES));
      if(t-began>=WINDOW_MS&&samples.length>=SAMPLES){
        baseline={...Object.fromEntries(BASE.map(k=>[k,med(samples.map(x=>x[k]))]))};
        for(const k of ['irisX','irisY','blendX','blendY']){
          const good=samples.map(x=>x[k]).filter(Number.isFinite);
          baseline[k]=good.length>=2?med(good):null;
        }
        samples=[];began=null;
        return snapshot(true,1,raw.mode);
      }
      return snapshot(false,progress,raw.mode);
    }
    const x=raw.eyesClosed?null:estimateEye(raw,baseline,'x');
    const y=raw.eyesClosed?null:estimateEye(raw,baseline,'y');
    if(x!==null||y!==null)eyeGood=t;
    // Keep last gaze through an ordinary blink; if eyes remain unavailable
    // for more than half a second, smoothly release their contribution.
    const gaze=(delta,key,scale,limit,zone)=>delta===null?(t-eyeGood<=BLINK_HOLD_MS?filtered[key]:0):clamp(dead(delta,zone)*scale,-limit,limit);
    const target={
      headYaw:clamp(dead(wrap(raw.headYaw-baseline.headYaw),rad(1.5)),-HEAD_YAW,HEAD_YAW),
      headPitch:clamp(dead(raw.headPitch-baseline.headPitch,rad(1.35)),-HEAD_PITCH,HEAD_PITCH),
      headRoll:clamp(dead(wrap(raw.headRoll-baseline.headRoll),rad(.8)),-HEAD_ROLL,HEAD_ROLL),
      eyeYaw:gaze(x,'eyeYaw',.72,EYE_YAW,.018),
      eyePitch:gaze(y,'eyePitch',.44,EYE_PITCH,.045),
      lookEyeYaw:gaze(x,'lookEyeYaw',1.70,LOOK_EYE_YAW,.018),
      lookEyePitch:gaze(y,'lookEyePitch',1.02,LOOK_EYE_PITCH,.045),
      jawOpen:clamp((raw.jawOpen-baseline.jawOpen-.015)*1.30),
      smile:clamp((raw.smile-baseline.smile)*1.25,-1,1),
      blink:clamp(raw.blink),
      browRaise:clamp((raw.browRaise-baseline.browRaise)*1.45),
      mouthRound:clamp((raw.mouthRound-baseline.mouthRound)*1.25)
    };
    for(const k of DETAIL){
      if(k.startsWith('blink'))target[k]=clamp(raw[k]);
      else target[k]=clamp((raw[k]-baseline[k])*(k.startsWith('brow')?1.45:1.25),k.startsWith('smile')?-1:0,1);
    }
    // Time-correct rather than frame-count smoothing; at 4–9 FPS the actual
    // 111–250 ms observation gap is used, not an arbitrary 130 ms ceiling.
    for(const k of FIELDS){
      const head=k.startsWith('head'),eye=k.startsWith('eye')||k.startsWith('lookEye');
      const speed=head?rad(220):eye?rad(120):Infinity;
      const tau=head?82:k.startsWith('blink')?20:eye?42:35;
      const a=1-Math.exp(-dt/tau);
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
  const legacy=[unsigned(result.jawOpen),signed(result.smile,1),unsigned(result.blink),unsigned(result.browRaise),unsigned(result.mouthRound),signed(result.eyeYaw,EYE_YAW),signed(result.eyePitch,EYE_PITCH)];
  // Preserve old fields first; use only coarse expression coefficients.
  if(!DETAIL.every(k=>Number.isFinite(result[k])))return legacy;
  const detailed=[...legacy,...DETAIL.map(k=>k.startsWith('smile')?signed(result[k],1):unsigned(result[k]))];
  if(![result.headYaw,result.headPitch,result.headRoll].every(Number.isFinite))return detailed;
  return [...detailed,signed(result.headYaw,HEAD_YAW),signed(result.headPitch,HEAD_PITCH),signed(result.headRoll,HEAD_ROLL)];
}
export function readCameraExpression(packet){
  if(!Array.isArray(packet)||(![7,7+DETAIL.length,10+DETAIL.length].includes(packet.length))||!packet.every(Number.isInteger))return null;
  const [jaw,smile,blink,brow,round,x,y]=packet;
  if([jaw,blink,brow,round].some(v=>v<0||v>63)||[smile,x,y].some(v=>v<-63||v>63))return null;
  const result={jawOpen:jaw/63,smile:smile/63,blink:blink/63,browRaise:brow/63,mouthRound:round/63,eyeYaw:x/63*EYE_YAW,eyePitch:y/63*EYE_PITCH};
  if(packet.length>7)for(let i=0;i<DETAIL.length;i++){const k=DETAIL[i],v=packet[i+7];if(v>63||v<(k.startsWith('smile')?-63:0))return null;result[k]=v/63;}
  if(packet.length===10+DETAIL.length){
    const [yaw,pitch,roll]=packet.slice(7+DETAIL.length);
    if([yaw,pitch,roll].some(v=>v<-63||v>63))return null;
    result.headYaw=yaw/63*HEAD_YAW;result.headPitch=pitch/63*HEAD_PITCH;result.headRoll=roll/63*HEAD_ROLL;
  }
  return result;
}
// Visible avatar head only: no camera, aim, body movement, or input command.
export function cameraAvatarLook(packet){
 const f=readCameraExpression(packet);
 return f&&[f.headYaw,f.headPitch,f.headRoll].every(Number.isFinite)?{yaw:f.headYaw,pitch:f.headPitch,roll:f.headRoll}:null;
}
export const CAMERA_FACE_LIMITS=Object.freeze({headYaw:HEAD_YAW,headPitch:HEAD_PITCH,headRoll:HEAD_ROLL,eyeYaw:EYE_YAW,eyePitch:EYE_PITCH,lookEyeYaw:LOOK_EYE_YAW,lookEyePitch:LOOK_EYE_PITCH,lookHeadYaw:LOOK_HEAD_YAW,lookHeadPitch:LOOK_HEAD_PITCH});
