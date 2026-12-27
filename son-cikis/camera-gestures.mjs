// Optional webcam controls. This module sees landmarks, never camera images.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const finite=n=>Number.isFinite(n);
const usable=p=>p&&[p.x,p.y].every(finite)&&(p.visibility??1)>=.5&&(p.presence??1)>=.5;
// MediaPipe Hand Landmarker supplies visibility=0 by default (not an occlusion score).
// Its detector confidence is checked per hand; pose visibility remains separately enforced.
const handPoint=p=>p&&[p.x,p.y,p.z??0].every(finite)&&p.x>=-.25&&p.x<=1.25&&p.y>=-.25&&p.y<=1.25;
const depth=p=>finite(p?.z)?p.z:0;
const dist2=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const dist3=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,depth(a)-depth(b));
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(depth(a)+depth(b))/2});
const neutral=Object.freeze({moveX:0,moveY:0,sprint:false,interact:false,punch:false,calibrated:false,status:'Kalibrasyon gerekli',confidence:0});
const T=Object.freeze({frameGap:620,poseAge:440,handAge:520,handGap:610,gestureWindow:620,history:1850,settle:160,
  actionCooldown:550,walkStop:460,armThreshold:.18,runHalfPeriod:365});
export const CAMERA_GESTURE_TIMING=T;
const mean=(a,b)=>(a+b)/2;
function fresh(sampleTime,now,max){return sampleTime==null||(finite(sampleTime)&&sampleTime<=now+3&&now-sampleTime<=max);}
function torsoOf(pose){
  if(!Array.isArray(pose)||![11,12].every(i=>usable(pose[i])))return null;
  const l=pose[11],r=pose[12],center=midpoint(l,r);
  const width=dist2(l,r);
  if(width<.075||width>.95)return null;
  const hips=[23,24].every(i=>usable(pose[i]))?midpoint(pose[23],pose[24]):null;
  const height=hips?dist2(center,hips):width*1.24;
  if(height<.08||height>.95)return null;
  const scale=Math.max(width*.8,height,.075);
  const confidence=Math.min(l.visibility??1,r.visibility??1);
  return {center,hips,scale,width,yaw:(depth(r)-depth(l))/scale,confidence};
}
function armSample(pose,body){
  if(!body||![15,16].every(i=>usable(pose[i])))return null;
  const [l,r]=[pose[15],pose[16]],s=body.scale;
  return {lz:(depth(l)-depth(pose[11]))/s,rz:(depth(r)-depth(pose[12]))/s,
    ly:(pose[11].y-l.y)/s,ry:(pose[12].y-r.y)/s};
}
function palmSize(h){
  if(!Array.isArray(h)||![0,5,9,17].every(i=>handPoint(h[i])))return 0;
  return Math.max(.015,mean(dist2(h[5],h[17]),dist2(h[0],h[9])));
}
function bendCos(a,b,c){
  const x=a.x-b.x,y=a.y-b.y,z=depth(a)-depth(b),u=c.x-b.x,v=c.y-b.y,w=depth(c)-depth(b);
  const n=Math.hypot(x,y,z)*Math.hypot(u,v,w);
  return n>.0000001?(x*u+y*v+z*w)/n:1;
}
// World landmarks have a more stable joint shape than image-space z. The
// image palm size and wrist remain the independent motion evidence.
function handShape(h,world=null){
  if(!Array.isArray(h)||h.length<21||h.slice(0,21).some(x=>!handPoint(x)))return null;
  if(![0,5,9,17].every(i=>h[i].x>=-.10&&h[i].x<=1.10&&h[i].y>=-.10&&h[i].y<=1.10))return null;
  const scale=palmSize(h);
  if(scale<.022||scale>.70)return null;
  const worldValid=Array.isArray(world)&&world.length>=21&&world.slice(0,21).every(p=>p&&[p.x,p.y,p.z].every(finite));
  const raw=worldValid?world:h;
  const size=mean(dist3(raw[5],raw[17]),dist3(raw[0],raw[9]));
  if(size<.008||size>2)return null;
  const fingers=[5,9,13,17].map(k=>{
    const a=raw[k],b=raw[k+1],c=raw[k+2],d=raw[k+3];
    const length=dist3(a,b)+dist3(b,c)+dist3(c,d);
    const straight=dist3(a,d)/Math.max(length,1e-6);
    const reach=(dist3(raw[0],d)-dist3(raw[0],b))/size;
    // Real fists often have an atypical DIP angle or a little finger
    // partly extended. A combined path-efficiency and reach test handles
    // oblique cameras without treating every ambiguous finger as curled.
    const extended=straight>.83&&reach>.13&&bendCos(a,b,d)<-.38;
    const curled=straight<.73||reach<-.08||bendCos(a,b,d)>.05;
    return {extended,curled};
  });
  const curls=fingers.filter(v=>v.curled).length,extendsN=fingers.filter(v=>v.extended).length;
  const gap=dist3(raw[4],raw[8])/size,thumbReach=dist3(raw[4],raw[9])/size;
  const thumbOut=thumbReach>1.0&&bendCos(raw[1],raw[2],raw[4])<-.78;
  const closed=curls>=3&&!fingers[0].extended&&!fingers[1].extended;
  // Thumb/index overlap is a normal fist in a frontal view. It must not
  // turn a closed fist into pinch by default; thumb-up is kept inert.
  const fist=closed&&!thumbOut;
  const pinch=gap<.34&&!thumbOut;
  const point=fingers[0].extended&&fingers.slice(1).filter(v=>v.curled).length>=2&&!pinch;
  return {scale,palmWidth:dist2(h[5],h[17]),palmLength:dist2(h[0],h[9]),point,open:extendsN>=3&&!pinch,pinch,fist,closed,thumbOut,
    center:midpoint(h[0],h[9]),wrist:h[0],tipDepth:(depth(h[8])-depth(h[5]))/scale};
}
export function classifyCameraHand(row){
  const f=handShape(row?.landmarks,row?.worldLandmarks);
  return f?(f.point?'point':f.fist?'fist':f.pinch?'grab':f.open?'open':'other'):'none';
}
function handLabel(row,i){
  let h=row?.handedness;if(Array.isArray(h))h=h[0];
  if(h&&typeof h==='object')h=h.categoryName??h.displayName??h.label;
  return typeof h==='string'&&h.toLowerCase().includes('left')?'Left':
    typeof h==='string'&&h.toLowerCase().includes('right')?'Right':'hand'+i;
}
function depthReach(shape,pose,body){
  if(!body||!Array.isArray(pose))return null;
  const choices=[[15,11],[16,12]].filter(([i])=>usable(pose[i]))
    .map(([i,j])=>({distance:dist2(shape.wrist,pose[i]),depth:(depth(pose[j])-depth(pose[i]))/body.scale}));
  choices.sort((a,b)=>a.distance-b.distance);
  return choices[0]?.distance<.18?choices[0].depth:null;
}
function oppositeMotion(samples){
  // Compare depth and vertical arm swing; take the clearer anti-phase signal.
  // Distances are normalized to chest height, so moving nearer to the camera
  // does not by itself cause a walk or sprint.
  if(samples.length<3)return null;
  let best=null;
  for(const axis of ['z','y']){
    const a=samples.map(s=>s['l'+axis]),b=samples.map(s=>s['r'+axis]);
    const minA=Math.min(...a),maxA=Math.max(...a),minB=Math.min(...b),maxB=Math.max(...b);
    const ra=maxA-minA,rb=maxB-minB;
    if(Math.min(ra,rb)<T.armThreshold||Math.min(ra,rb)<Math.max(ra,rb)*.32)continue;
    const ma=mean(minA,maxA),mb=mean(minB,maxB);
    let cov=0,aa=0,bb=0;
    for(let i=0;i<a.length;i++){const av=a[i]-ma,bv=b[i]-mb;cov+=av*bv;aa+=av*av;bb+=bv*bv;}
    const corr=cov/Math.sqrt(Math.max(aa*bb,1e-9));
    if(corr>-.52)continue;
    const score=Math.min(ra,rb)*-corr;
    if(!best||score>best.score)best={axis,ma,mb,ra,rb,score};
  }
  return best;
}
function swingHistory(samples,neutralArm){
  const s=oppositeMotion(samples);if(!s||!neutralArm)return null;
  const extremes=[];let prev=0;
  for(const q of samples){
    const l=q['l'+s.axis]-neutralArm['l'+s.axis],r=q['r'+s.axis]-neutralArm['r'+s.axis];
    // Both arms must cross their neutral positions in opposite directions.
    // A growing range must not treat the initial still pose as an extreme.
    const threshold=Math.max(.09,T.armThreshold*.5);
    const sign=l>threshold&&r<-threshold?1:l<-threshold&&r>threshold?-1:0;
    if(!sign||sign===prev)continue;
    const last=extremes.at(-1);
    // Reject a single twitch or landmark jump as well as extremely slow
    // movements. A run still requires deliberate repeated cycles.
    if(last&&q.time-last<145)continue;
    extremes.push(q.time);prev=sign;
  }
  if(extremes.length<2)return null;
  const slices=extremes.slice(1).map((t,i)=>t-extremes[i]).filter(t=>t>=145&&t<900);
  if(!slices.length)return null;
  slices.sort((a,b)=>a-b);
  return {halfPeriod:slices[Math.floor(slices.length/2)],count:extremes.length,last:extremes.at(-1),score:s.score};
}
function handMotion(a,b){
  const dt=b.time-a.time;
  if(dt<=0||dt>T.gestureWindow)return {forward:0,lateral:0,speed:0,depth:0,expand:0,coherentGrow:0,coherentShrink:0,dx:0,dy:0,tipPush:0};
  // MediaPipe hand depth is relative to its wrist; using that alone as
  // absolute depth would turn opening a fist into a false push.
  const scale=Math.max(a.bodyScale,b.bodyScale,.12);
  const relative=a.relativeWrist&&b.relativeWrist;
  const start=relative?a.relativeWrist:a.shape.wrist,end=relative?b.relativeWrist:b.shape.wrist;
  const dx=(end.x-start.x)/scale,dy=(end.y-start.y)/scale,lateral=Math.hypot(dx,dy);
  const depth=finite(a.reach)&&finite(b.reach)?b.reach-a.reach:0;
  const bodyGrow=relative&&a.torsoScale&&b.torsoScale?Math.log(b.torsoScale/a.torsoScale):0;
  const expand=Math.log(b.shape.scale/a.shape.scale)-bodyGrow;
  // Perspective depth expands/shrinks both palm axes. If just one axis changes, a
  // tilted/waving wrist or a tracking deformation is a poor proxy for depth.
  const growX=Math.log(Math.max(.006,b.shape.palmWidth)/Math.max(.006,a.shape.palmWidth))-bodyGrow;
  const growY=Math.log(Math.max(.006,b.shape.palmLength)/Math.max(.006,a.shape.palmLength))-bodyGrow;
  const coherentGrow=Math.min(growX,growY),coherentShrink=Math.min(-growX,-growY);
  const forward=Math.max(depth,expand*1.35);
  return {forward,lateral,depth,expand,coherentGrow,coherentShrink,dx,dy,tipPush:a.shape.tipDepth-b.shape.tipDepth,speed:Math.max(forward,lateral,Math.abs(depth),Math.abs(expand)*1.35)*1000/dt};
}
export function createCameraGestures(){
  let baseline=null,neutralArm=null,calibrated=false,lastTime=-Infinity,lastMirror=true,calibrationAt=-Infinity;
  let arms=[],lastMotionAt=-Infinity,lastArm=null,lastAction=-Infinity;
  let hands=new Map(),lostLocks=new Map(),focus=null;
  const clearTransient=()=>{arms=[];hands.clear();lostLocks.clear();lastMotionAt=-Infinity;lastArm=null;focus=null;};
  const loseTracking=time=>{
    for(const [key,e] of hands)if(e.lock)lostLocks.set(key,{lock:e.lock,until:time+900});
    hands.clear();arms=[];lastMotionAt=-Infinity;lastArm=null;
    for(const [key,e] of lostLocks)if(e.until<=time)lostLocks.delete(key);
  };
  function reset(){baseline=null;neutralArm=null;calibrated=false;lastTime=-Infinity;lastAction=-Infinity;clearTransient();}
  function calibrate(frame,{mirror=true}={}){
    const time=frame?.time;if(!finite(time))return false;
    const pose=fresh(frame.poseTime,time,T.poseAge)?frame.pose:null;
    const body=torsoOf(pose);
    const validHand=Array.isArray(frame.hands)&&fresh(frame.handsTime,time,T.handAge)&&frame.hands.some(row=>(!finite(row.score)||row.score>=.5)&&handShape(row.landmarks,row.worldLandmarks));
    if(!body&&!validHand)return false;
    clearTransient();baseline=body?{...body}:null;neutralArm=armSample(pose,body);calibrated=true;calibrationAt=time;lastTime=time;lastMirror=Boolean(mirror);lastAction=time;
    return true;
  }
  function sample(frame,{context={},mirror=true}={}){
    const result={...neutral,calibrated,status:calibrated?'Kamera hazır':'Kalibrasyon gerekli'};
    if(!calibrated)return result;
    if(context?.active!==true){clearTransient();result.status='Kontrol beklemede';return result;}
    const time=frame?.time;
    if(!finite(time)||time<lastTime){clearTransient();return {...result,status:'Takip bekleniyor'};}
    if(time-lastTime>T.frameGap||lastMirror!==Boolean(mirror)){clearTransient();calibrationAt=time;lastAction=time;}
    lastTime=time;lastMirror=Boolean(mirror);
    const body=torsoOf(fresh(frame.poseTime,time,T.poseAge)?frame.pose:null);
    const pose=body?frame.pose:null;
    const rows=fresh(frame.handsTime,time,T.handAge)&&Array.isArray(frame.hands)?frame.hands.slice(0,2):[];
    if(!body&&!rows.length){loseTracking(time);return {...result,status:'El veya gövde görünmüyor'};}
    if(!baseline&&body)baseline={...body};
    if(body)result.confidence=body.confidence;
    const currentArm=armSample(pose,body);
    if(!neutralArm&&currentArm)neutralArm={...currentArm};
    // Do not process a reused detector frame repeatedly when pose and hands
    // ran at different rates. Measured camera frames carry their own clock.
    const armTime=finite(frame.poseTime)?frame.poseTime:time;
    if(currentArm&&(!lastArm||lastArm.time!==armTime)){
      const q={...currentArm,time:armTime};
      if(lastArm){
        const dt=armTime-lastArm.time;
        if(dt>0&&dt<=T.frameGap){
          const depthMove=Math.min(Math.abs(q.lz-lastArm.lz),Math.abs(q.rz-lastArm.rz));
          const yMove=Math.min(Math.abs(q.ly-lastArm.ly),Math.abs(q.ry-lastArm.ry));
          if(Math.max(depthMove,yMove)*1000/dt>.32)lastMotionAt=time;
        }else if(dt>T.frameGap)arms=[];
      }
      arms.push(q);lastArm=q;
      arms=arms.filter(a=>armTime-a.time<=T.history).slice(-40);
    }else if(!currentArm){arms=[];lastArm=null;lastMotionAt=-Infinity;}
    if(body&&currentArm&&baseline&&time-calibrationAt>T.settle){
      const swing=swingHistory(arms,neutralArm);
      if(swing&&time-lastMotionAt<T.walkStop&&time-swing.last<900){
        // A balanced left/right swing gives forward motion only while moving;
        // the calibrated torso direction adds strafe instead of accidental
        // camera yaw or walking when somebody simply sits and turns.
        result.moveY=1;
        result.sprint=swing.count>=3&&swing.halfPeriod<=T.runHalfPeriod;
        const yaw=(body.yaw-baseline.yaw)*2.1*(mirror?1:-1);
        const shift=((body.center.x-baseline.center.x)/baseline.scale)*(mirror?-1:1);
        const lean=body.hips&&baseline.hips?(((body.center.x-body.hips.x)-(baseline.center.x-baseline.hips.x))/baseline.scale)*(mirror?-1:1):0;
        const side=clamp(yaw+shift*.38+lean*.8,-1,1);
        result.moveX=Math.abs(side)>.13?Math.sign(side)*clamp((Math.abs(side)-.13)/.8,0,1):0;
        result.status=result.sprint?'Koşuyor':'Yürüyor';
      }
    }
    // Clearing a context target cancels an unfinished grab/press. The actual
    // game interaction remains authoritative and must recheck the target.
    const rhythmic=Boolean(currentArm&&time-lastMotionAt<T.walkStop&&oppositeMotion(arms));
    const nextFocus=context.canInteract?String(context.targetKey??context.interactKind??'target'):null;
    if(focus!==nextFocus){focus=nextFocus;for(const e of hands.values())e.grabFocus=null;}
    const seen=new Set();
    for(let i=0;i<rows.length;i++){
      const row=rows[i],shape=handShape(row?.landmarks,row?.worldLandmarks);if(!shape||(finite(row.score)&&row.score<.48))continue;
      const key=handLabel(row,i);if(seen.has(key))continue;seen.add(key);
      result.confidence=Math.max(result.confidence,.8);
      const stamp=finite(frame.handsTime)?frame.handsTime:time;
      let entry=hands.get(key);
      // Cached/older results from a different detector tick are not new
      // motion evidence. A pose may contribute reach only at a close time.
      if(entry&&stamp<=entry.last.time)continue;
      const syncedPose=!finite(frame.poseTime)||Math.abs(stamp-frame.poseTime)<=180;
      const q={shape,time:stamp,focus,reach:syncedPose?depthReach(shape,pose,body):null,bodyScale:body?.scale??shape.scale*3.1,
        torsoScale:body?.scale??null,relativeWrist:body&&syncedPose?{x:shape.wrist.x-body.center.x,y:shape.wrist.y-body.center.y}:null,
        kind:shape.point?'point':shape.fist?'fist':shape.pinch?'grab':shape.open?'open':'other'};
      if(!entry||stamp-entry.last.time>T.handGap||dist2(entry.last.shape.wrist,shape.wrist)>.40){
        entry={last:q,history:[q],lock:lostLocks.get(key)?.until>stamp?lostLocks.get(key).lock:null,releaseAt:null,grabFocus:shape.open?focus:null};lostLocks.delete(key);hands.set(key,entry);continue;
      }
      const prev=entry.last;
      if(shape.open)entry.grabFocus=focus;
      const step=handMotion(prev,q);
      const history=entry.history.filter(x=>stamp-x.time<=T.gestureWindow).slice(-10);
      entry.history=[...history,q];entry.last=q;
      if(entry.lock){
        // A strike may be repeated only after the fist retracts/opens, not
        // from detector jitter. A door or button needs a true release.
        const release=shape.open||(entry.lock.action==='punch'&&(
          finite(q.reach)&&finite(entry.lock.peak.reach)&&entry.lock.peak.reach-q.reach>.24||
          Math.log(entry.lock.peak.shape.scale/q.shape.scale)>.18||
          dist2(q.shape.wrist,entry.lock.origin.shape.wrist)<Math.max(.045,entry.lock.origin.bodyScale*.15)&&
            dist2(entry.lock.peak.shape.wrist,entry.lock.origin.shape.wrist)>entry.lock.origin.bodyScale*.36));
        if(release){
          entry.releaseAt??=stamp;
          if(stamp-entry.releaseAt>=100||stamp-entry.lock.peak.time>=240&&
              (prev.shape.open||entry.lock.action==='punch'&&!shape.open)){
            entry.lock=null;entry.releaseAt=null;
            // New actions must have an anchor after release, not old motion.
            entry.history=[q];continue;
          }
        }else entry.releaseAt=null;
        continue;
      }
      if(time-calibrationAt<T.settle||time-lastAction<T.actionCooldown)continue;
      // Keep approach samples across hand-state transitions. At 4 FPS the
      // open->fist and extension can occur entirely between two samples.
      // Require substantial measured displacement, not merely the label.
      const anchors=history.filter(x=>stamp-x.time>=45);
      let hit=null;
      for(const origin of anchors){
        const total=handMotion(origin,q),dt=stamp-origin.time;
        const pair=dt<=290, priorOpen=origin.shape.open,priorPoint=origin.shape.point;
        const closeToGrab=origin.kind==='fist'||origin.kind==='grab';
        const alreadyFist=origin.kind==='fist';
        const depth=total.depth;
        const grow=total.expand;
        const forward=Math.max(depth,total.coherentGrow*1.35), backward=Math.max(-depth,total.coherentShrink*1.35);
        const forwardStep=step.depth>.035||step.coherentGrow>.045;
        const backwardStep=step.depth<-.035||step.coherentShrink>.045;
        const sameDrag=total.dx*step.dx+total.dy*step.dy>.012;
        const brisk=total.speed>.55||step.speed>.70;
        // One sample pair can be sufficient when it is a strong, compatible
        // transition. Older anchors allow slower deliberate pulls.
        const sameFocus=focus!==null&&origin.focus===focus;
        if(sameFocus&&context.canInteract===true&&context.interactKind!=='pull'&&shape.point&&(priorPoint||priorOpen)){
          const whole=(depth>.18||total.coherentGrow>.135)&&forward>.18&&brisk&&forwardStep;
          const finger=priorPoint&&total.tipPush>.28&&step.tipPush>.04&&Math.abs(grow)<.15&&total.lateral<.22;
          if(whole||finger)hit={action:'interact',origin};
        }
        if(!hit&&!rhythmic&&sameFocus&&entry.grabFocus===focus&&context.canInteract===true&&context.interactKind!=='press'&&(shape.fist||shape.pinch)){
          const held=closeToGrab||priorOpen;
          const drag=total.lateral>.28&&forward<.10;
          const deliberate=backward>(closeToGrab?.19:.27)&&backwardStep||drag&&sameDrag&&closeToGrab;
          if(held&&deliberate&&step.speed>.18&&(Math.max(total.speed,step.speed)>.36||dt>=180))hit={action:'interact',origin};
        }
        if(!hit&&!rhythmic&&context.canPunch===true&&shape.fist&&(alreadyFist||priorOpen||origin.kind==='other')){
          // A fast virtual thrust from a fist or visibly closing hand. Use
          // perspective palm expansion only as corroborated forward motion;
          // pure side-view thrust requires more travel and no palm shrink.
          const threshold=alreadyFist?.23:.30;
          const strongDepth=depth>threshold&&forwardStep, strongGrow=total.coherentGrow>(alreadyFist?.18:.24)&&forwardStep;
          const sideThrust=(!context.canInteract||context.interactKind!=='pull')&&total.lateral>(alreadyFist?.42:.56)&&grow>-.08&&sameDrag;
          const speedy=total.speed>1.0||step.speed>1.2||pair&&(strongDepth||strongGrow);
          if(speedy&&step.speed>.30&&(strongDepth||strongGrow||sideThrust))hit={action:'punch',origin};
        }
        if(hit)break;
      }
      if(hit){
        entry.lock={...hit,peak:q};entry.releaseAt=null;lastAction=time;result[hit.action]=true;
        result.moveX=0;result.moveY=0;result.sprint=false;
        result.status=hit.action==='interact'?'Etkileşim algılandı':'Yumruk algılandı';
      }
    }
    for(const [key,e] of hands)if(!seen.has(key)){if(e.lock)lostLocks.set(key,{lock:e.lock,until:time+900});hands.delete(key);}
    for(const [key,e] of lostLocks)if(e.until<=time)lostLocks.delete(key);
    if(!result.confidence){loseTracking(time);return {...result,status:'El veya gövde görünmüyor'};}
    if(result.status==='Kamera hazır'&&!body)result.status='El takibi hazır';
    return result;
  }
  return {calibrate,sample,reset,get calibrated(){return calibrated;}};
}
