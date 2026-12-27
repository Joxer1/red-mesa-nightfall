// Optional webcam controls. This module sees landmarks, never camera images.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const finite=n=>Number.isFinite(n);
const usable=p=>p&&[p.x,p.y].every(finite)&&(p.visibility??1)>=.5&&(p.presence??1)>=.5;
// MediaPipe Hand Landmarker supplies visibility=0 by default (not an occlusion score).
// Its detector confidence is checked per hand; pose visibility remains separately enforced.
const handPoint=p=>p&&[p.x,p.y,p.z??0].every(finite)&&p.x>=-.10&&p.x<=1.10&&p.y>=-.10&&p.y<=1.10;
const depth=p=>finite(p?.z)?p.z:0;
const dist2=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const dist3=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,depth(a)-depth(b));
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(depth(a)+depth(b))/2});
const neutral=Object.freeze({moveX:0,moveY:0,sprint:false,interact:false,punch:false,calibrated:false,status:'Kalibrasyon gerekli',confidence:0});
const T=Object.freeze({frameGap:400,poseAge:300,handAge:280,history:1600,settle:160,
  actionCooldown:650,walkStop:420,armThreshold:.18,runHalfPeriod:350});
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
function handShape(h){
  if(!Array.isArray(h)||h.length<21||h.slice(0,21).some(x=>!handPoint(x)))return null;
  const scale=palmSize(h);
  if(scale<.025||scale>.65)return null;
  const extended=[5,9,13,17].map(k=>{
    const mcp=h[k],pip=h[k+1],dip=h[k+2],tip=h[k+3];
    return bendCos(mcp,pip,tip)<-.68&&bendCos(pip,dip,tip)<-.66&&dist3(h[0],tip)>dist3(h[0],pip)+scale*.20;
  });
  const curl=extended.filter(v=>!v).length;
  const pinch=dist3(h[4],h[8])/scale<.28;
  return {scale,point:extended[0]&&extended.slice(1).filter(v=>!v).length>=2&&!pinch,
    open:extended.filter(Boolean).length>=3&&!pinch,pinch,
    fist:curl===4&&!pinch,center:midpoint(h[0],h[9]),wrist:h[0],
    tipDepth:(depth(h[8])-depth(h[5]))/scale};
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
  if(dt<=0||dt>450)return {forward:0,lateral:0,speed:0,depth:0,expand:0,tipPush:0};
  // MediaPipe hand depth is relative to its wrist; using that alone as
  // absolute depth would turn opening a fist into a false push.
  const scale=Math.max(a.bodyScale,b.bodyScale,.12);
  const lateral=dist2(a.shape.wrist,b.shape.wrist)/scale;
  const depth=finite(a.reach)&&finite(b.reach)?b.reach-a.reach:0;
  const expand=Math.log(b.shape.scale/a.shape.scale);
  const forward=Math.max(depth,expand*1.35);
  return {forward,lateral,depth,expand,tipPush:a.shape.tipDepth-b.shape.tipDepth,speed:Math.max(forward,lateral,Math.abs(depth),Math.abs(expand)*1.35)*1000/dt};
}
export function createCameraGestures(){
  let baseline=null,neutralArm=null,calibrated=false,lastTime=-Infinity,lastMirror=true,calibrationAt=-Infinity;
  let arms=[],lastMotionAt=-Infinity,lastArm=null,lastAction=-Infinity;
  let hands=new Map(),focus=null;
  const clearTransient=()=>{arms=[];hands.clear();lastMotionAt=-Infinity;lastArm=null;focus=null;};
  function reset(){baseline=null;neutralArm=null;calibrated=false;lastTime=-Infinity;lastAction=-Infinity;clearTransient();}
  function calibrate(frame,{mirror=true}={}){
    const time=frame?.time;if(!finite(time))return false;
    const pose=fresh(frame.poseTime,time,T.poseAge)?frame.pose:null;
    const body=torsoOf(pose);
    const validHand=Array.isArray(frame.hands)&&fresh(frame.handsTime,time,T.handAge)&&frame.hands.some(row=>(!finite(row.score)||row.score>=.5)&&handShape(row.landmarks));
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
    if(!body&&!rows.length){clearTransient();return {...result,status:'El veya gövde görünmüyor'};}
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
    if(focus!==nextFocus){hands.clear();focus=nextFocus;}
    const seen=new Set();
    for(let i=0;i<rows.length;i++){
      const row=rows[i],shape=handShape(row?.landmarks);if(!shape||(finite(row.score)&&row.score<.5))continue;
      const key=handLabel(row,i);if(seen.has(key))continue;seen.add(key);
      result.confidence=Math.max(result.confidence,.8);
      const stamp=finite(frame.handsTime)?frame.handsTime:time;
      let entry=hands.get(key);if(entry&&entry.last?.time===stamp)continue;
      const q={shape,time:stamp,reach:depthReach(shape,pose,body),bodyScale:body?.scale??(shape.scale*3.1)};
      const kind=shape.point?'point':shape.pinch?'grab':shape.fist?'fist':shape.open?'open':'other';
      if(!entry||stamp-entry.last.time>T.handAge||dist2(entry.last.shape.wrist,shape.wrist)>.35){
        entry={kind,since:stamp,start:q,last:q,history:[q],triggered:false,openAt:kind==='open'?stamp:-Infinity};hands.set(key,entry);continue;
      }
      if(kind!==entry.kind){
        if(entry.kind==='open')entry.openAt=stamp;
        entry.kind=kind;entry.since=stamp;entry.start=q;entry.triggered=false;
        if(kind==='open')entry.openAt=stamp;
      }
      entry.history.push(q);entry.history=entry.history.filter(x=>stamp-x.time<=420).slice(-16);
      const age=stamp-entry.since,prev=entry.last;
      const step=handMotion(prev,q);
      const origin=entry.history.find(x=>x.time>=entry.since&&stamp-x.time>=80&&stamp-x.time<=350)??entry.start;
      const total=handMotion(origin,q);
      entry.last=q;
      if(entry.triggered||time-calibrationAt<T.settle||time-lastAction<T.actionCooldown)continue;
      let action=null;
      if(context.canInteract===true&&context.interactKind!=='pull'&&kind==='point'&&age>=150){
        // Pointing alone is deliberately inert. Extend the finger and push
        // the hand forward toward the selected switch, terminal or button.
        const pressWhole=(total.depth>.24||total.expand>.16)&&step.speed>.42&&total.forward>.23;
        const pressFinger=total.tipPush>.35&&step.tipPush>.07&&total.lateral<.16&&Math.abs(total.expand)<.13;
        if(pressWhole||pressFinger)action='interact';
      }else if(context.canInteract===true&&context.interactKind!=='press'&&!rhythmic&&(kind==='grab'||kind==='fist')&&age>=150){
        // Pinch or a recently open hand makes a deliberate grab; pull back
        // or drag toward oneself after the grasp. A fast forward motion is
        // not a pull, so the punch path below remains separate.
        const held=kind==='grab'||stamp-entry.openAt<950;
        const back=finite(origin.reach)&&finite(q.reach)?origin.reach-q.reach:0;
        const shrink=Math.log(origin.shape.scale/q.shape.scale);
        const drag=total.lateral;
        if(held&&(back>.23||shrink>.18||drag>.30&&total.forward<.10)&&step.speed>.35)action='interact';
      }
      if(!action&&!rhythmic&&context.canPunch===true&&kind==='fist'&&age>=100){
        const quick=total.speed>1.45&&step.speed>.75;
        if(quick&&(total.depth>.32||total.expand>.24||
            total.lateral>.63&&total.expand>-.05))action='punch';
      }
      if(action){
        entry.triggered=true;lastAction=time;result[action]=true;
        // A deliberate game action wins over locomotion on this sample.
        result.moveX=0;result.moveY=0;result.sprint=false;
        result.status=action==='interact'?'Etkileşim algılandı':'Yumruk algılandı';
      }
    }
    for(const key of hands.keys())if(!seen.has(key))hands.delete(key);
    if(!result.confidence){clearTransient();return {...result,status:'El veya gövde görünmüyor'};}
    if(result.status==='Kamera hazır'&&!body)result.status='El takibi hazır';
    return result;
  }
  return {calibrate,sample,reset,get calibrated(){return calibrated;}};
}
