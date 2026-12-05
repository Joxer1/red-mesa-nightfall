// View planning only. The player opts in locally; no room packet changes anyone's camera.
const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const normalized=(x,z)=>{
  const d=Math.hypot(x,z);
  return d>1e-4?[x/d,z/d]:[0,1];
};
export function planStoryShot({center,focus,listener,actorA,actorB,elapsed=0}={},obstructed=()=>false){
  if(!valid(center)||!valid(listener))return null;
  const look=valid(focus)?focus:center;
  const [ax,az]=valid(actorA)&&valid(actorB)?normalized(actorB.x-actorA.x,actorB.z-actorA.z):[1,0];
  let [px,pz]=[-az,ax];
  const ox=listener.x-center.x,oz=listener.z-center.z;
  if(px*ox+pz*oz<0){px=-px;pz=-pz;}
  const current=Math.max(0,Number(elapsed)||0);
  // Establish the place, then shift framing without crossing the dialogue axis.
  const close=current>=7&&Math.floor(current/7)%3!==2;
  const subject=close?.62:.23;
  const target={x:center.x+(look.x-center.x)*subject,y:Number.isFinite(look.y)?clamp(look.y,.2,30):(center.y??0)+1.37,z:center.z+(look.z-center.z)*subject};
  const radius=close?3.8:5.3;
  const along=close?1.05:-.68;
  const height=(Number.isFinite(center.y)?center.y:0)+(close?1.58:1.82);
  for(const factor of [1,.74,.52]){
    const pos={x:center.x+(px*radius+ax*along)*factor,y:height,z:center.z+(pz*radius+az*along)*factor};
    if(!obstructed(pos,target))return {pos,target,fov:close?47:57};
  }
  // Never reposition the player; stay at their actual eye when a prop blocks our view.
  const pos={x:listener.x,y:Number.isFinite(listener.y)?listener.y+1.62:1.62,z:listener.z};
  return obstructed(pos,target)?null:{pos,target,fov:57};
}

export function createStoryRigPerformance({THREE,bonesOf,solveArm}){
  const previous=new Map();
  const finitePoint=p=>valid(p)&&Number.isFinite(p.y);
  const vec=(p,y=0)=>new THREE.Vector3(p.x,Number.isFinite(p.y)?p.y:y,p.z);
  function restore(){
    for(const [bone,q] of previous)bone.quaternion.copy(q);
    previous.clear();
  }
  function remember(bone){if(bone&&!previous.has(bone))previous.set(bone,bone.quaternion.clone());}
  function pose(actor,frame={}){
    const body=actor?.instance??actor;
    if(!body?.visible||!body.getWorldPosition)return false;
    const gaze=frame.lookAt??frame.look??frame.to;
    const mood=typeof frame.gesture==='string'?frame.gesture:'listen';
    const raw=frame.amount??frame.weight??.68;
    const weight=clamp(Number.isFinite(raw)?raw:.68,0,1);
    if(!weight)return false;
    const b=bonesOf(body),head=b.head,neck=b.neck,spine=b.spine1??b.spine;
    const t=Number(frame.elapsed??frame.age??0)||0;
    if(head){
      const point=finitePoint(gaze)?vec(gaze):null;
      const origin=head.getWorldPosition(new THREE.Vector3());
      const d=point?.sub(origin)?.applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion()).invert());
      const yaw=d?clamp(Math.atan2(d.x,d.z),-.72,.72):clamp(Number(frame.headYaw)||0,-.72,.72);
      const pitch=d?clamp(-Math.atan2(d.y,Math.hypot(d.x,d.z)),-.48,.48):clamp(Number(frame.headPitch)||0,-.48,.48);
      const nod=mood==='nod'||mood==='agree'?Math.sin(t*9)*.12:frame.speaking?Math.sin(t*7)*.035:0;
      const tilt=clamp(Number(frame.headRoll)||0,-.24,.24)+(mood==='inspect'?.09:0);
      remember(head);head.rotateY(yaw*.7*weight);head.rotateX((pitch+nod)*.8*weight);head.rotateZ(tilt*weight);
      if(neck){remember(neck);neck.rotateY(yaw*.28*weight);neck.rotateX(pitch*.16*weight);}
    }
    if(spine&&['inspect','read','startle','recoil','shrug'].includes(mood)){
      remember(spine);
      spine.rotateX(((mood==='inspect'||mood==='read')?.17:mood==='shrug'?-.04:-.12)*weight);
      spine.rotateZ((mood==='inspect'?.08:.04)*weight);
    }
    if(solveArm&&['point','inspect','talk','offer','wave','gesture','shrug','reach','read','knock'].includes(mood)){
      const upper=b.rightarm,fore=b.rightforearm,hand=b.righthand;
      if(upper&&fore&&hand){
        const chest=upper.getWorldPosition(new THREE.Vector3()),p=finitePoint(gaze)?vec(gaze):null;
        const fallback=new THREE.Vector3(.26,-.08,.32).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion()));
        const direction=p?.sub(chest)??fallback;
        if(direction.lengthSq()<1e-6)direction.copy(fallback);
        direction.setLength(mood==='point'?.53:mood==='inspect'?.41:.37);
        if(mood==='talk'||mood==='gesture')direction.y+=.07*Math.sin(t*7);
        if(mood==='knock')direction.multiplyScalar(1+.10*Math.sin(t*21));
        for(const bone of [upper,fore,hand])remember(bone);
        solveArm(body,upper,fore,hand,chest.add(direction),Math.min(.86,weight),1);
      }
    }
    return true;
  }
  return {pose,restore};
}
