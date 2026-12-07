import {easeContact,manualDoorRetreatFrame,manualDoorSweepClear} from './rig-contact.mjs?v=right-pull1';

export function hingedDoorCoordinates(THREE,leaf,{base=0,angle,span,grab},side,progress){
  const parent=leaf.parent;
  parent.updateWorldMatrix(true,false);
  const theta=base+angle*progress,c=Math.cos(theta),s=Math.sin(theta);
  const local=(x,y,z)=>parent.localToWorld(new THREE.Vector3(
    leaf.position.x+c*x+s*z,leaf.position.y+y,leaf.position.z-s*x+c*z));
  const hinge=local(0,0,0),tip=local(span,0,0);
  const center=local(grab[0],grab[1],grab[2]*side);
  const outward=local(grab[0],grab[1],(grab[2]+.1)*side).sub(center).normalize();
  return {hinge,tip,center,outward};
}

// Classify against the closed leaf (not the door's open/closed label).
// The same swing is a push from one side and a pull from the opposite side.
export function hingedDoorPushesAway(gripAt,side,opening){
  if(typeof gripAt!=='function')return false;
  const closed=gripAt(side,0),started=gripAt(side,.12);
  if(!closed?.center||!closed.outward||!started?.center)return false;
  const along=(started.center.x-closed.center.x)*closed.outward.x+
    (started.center.z-closed.center.z)*closed.outward.z;
  return (opening?along:-along)<0;
}

// Camera and network-avatar presentation use the same real door-space target.
// Distance only fades a genuinely unreachable arm; no extension past the joint limit.
export function hingedDoorReach(hand,distance,max){
  return !Number.isFinite(distance)||!Number.isFinite(max)||max<=0?0:
    hand*(1-easeContact((distance-max+.030)/.115));
}
export function hingedDoorWrist(THREE,{center,approach,outward,depth=.105,palmDrop=.029}){
  const up=new THREE.Vector3(0,1,0);
  const back=approach.clone().sub(center).normalize();
  if(back.lengthSq()<.001)back.copy(outward);
  // Most of the direction comes from the forearm, so a door opening past
  // 90° does not suddenly flip the wrist over with its normal.
  if(back.dot(outward)>.05)back.lerp(outward,.19).normalize();
  const across=new THREE.Vector3().crossVectors(up,back);
  if(across.lengthSq()<1e-6)across.set(1,0,0);else across.normalize();
  const crest=new THREE.Vector3().crossVectors(back,across).normalize();
  const rotation=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across,crest,back));
  return {wrist:center.clone().addScaledVector(back,depth).addScaledVector(crest,palmDrop),rotation};
}
// The planted actor starts at the handle. As the panel swings farther,
// slide the pushing palm toward a reachable spot on the leaf rather than
// stretching the arm; let the panel finish its swing if it moves out of reach.
export function hingedDoorPushWrist(T,grip,shoulder,length){
  const fit=center=>hingedDoorWrist(T,{...grip,center,approach:shoulder,depth:.089,palmDrop:.024});
  const handle=fit(grip.center);
  const distance=shoulder.distanceTo(handle.wrist);
  if(distance<=length-.012||!grip.hinge||!grip.tip)return {goal:handle,hold:1};
  const along=grip.tip.clone().sub(grip.hinge).setY(0),span=along.length();
  if(span<.001)return {goal:handle,hold:hingedDoorReach(1,distance,length)};
  along.divideScalar(span);
  const lever=grip.center.clone().sub(grip.hinge).dot(along);
  const contact=Math.max(span*.21,Math.min(span*.90,shoulder.clone().sub(grip.hinge).dot(along)));
  const transfer=easeContact((distance-length+.012)/.125);
  const goal=fit(grip.center.clone().addScaledVector(along,(contact-lever)*transfer));
  const gap=shoulder.distanceTo(goal.wrist)-length;
  return {goal,hold:1-easeContact((gap-.01)/.11)};
}

export function doorRetreatFit(path,handleAt,opening){
  let cost=0;
  for(let i=0;i<=10;i++){
    const t=.22+i*.056,swing=easeContact((t-.22)/.56),phase=opening?swing:1-swing;
    const p=manualDoorRetreatFrame(path,t,opening),h=handleAt(phase);
    const range=Math.hypot(p.x-h.x,p.z-h.z);
    const over=Math.max(0,range-.68);
    cost+=over*over*(i<3?4:1);
  }
  return cost;
}

// Door-side floor planner: one short authored walk pose is fitted to this
// segment. The leaning torso may reach through an open doorway, never the feet.
export function planHingedDoorApproach({start,center,normal,side,handle,blocked,finish,max=.82}){
  if(![start?.x,start?.z,center?.x,center?.z,normal?.x,normal?.z,handle?.x,handle?.z].every(Number.isFinite)||
     typeof blocked!=='function'||typeof finish!=='function'||![1,-1].includes(side))return null;
  const n=Math.hypot(normal.x,normal.z);
  if(n<.001)return null;
  const nx=normal.x/n*side,nz=normal.z/n*side;
  const depth=(x,z)=>(x-center.x)*nx+(z-center.z)*nz;
  const minimum=Math.max(.012,Math.min(.045,depth(start.x,start.z)));
  let best=null,cost=Infinity;
  for(let ring=1;ring<=8;ring++)for(let i=0;i<24;i++){
    const d=.10*ring;
    if(d>max||d>=cost)continue;
    const yaw=Math.atan2(handle.x-start.x,handle.z-start.z)+i*Math.PI/12;
    const x=start.x+Math.sin(yaw)*d,z=start.z+Math.cos(yaw)*d;
    if(depth(x,z)<minimum||Math.hypot(x-handle.x,z-handle.z)>Math.hypot(start.x-handle.x,start.z-handle.z)-.035)continue;
    let safe=true;
    for(let j=1;j<=Math.ceil(d/.035);j++){
      const t=j/Math.ceil(d/.035),px=start.x+(x-start.x)*t,pz=start.z+(z-start.z)*t;
      if(depth(px,pz)<minimum||blocked(px,pz)){safe=false;break;}
    }
    if(!safe)continue;
    const result=finish({x,z});
    if(!result)continue;
    const c=d+result.lean*.34+Math.hypot(x-handle.x,z-handle.z)*.18;
    if(c<cost){cost=c;best={...result,approach:{x0:start.x,z0:start.z,x1:x,z1:z}};}
  }
  return best;
}

// Hips stay over the same feet. Translate the shoulders forward and downward
// by a bend animation, and solve the wrist without lengthening either arm.
export function manualDoorLeanForGrip(point,handle,groundY,arm=.72){
  if(![point?.x,point?.z,handle?.x,handle?.y,handle?.z,groundY].every(Number.isFinite))return null;
  const horizontal=Math.hypot(handle.x-point.x,handle.z-point.z);
  for(let i=0;i<=12;i++){
    const lean=i/12,forward=.51*lean,drop=.25*lean;
    const horizontalFromShoulder=Math.hypot(Math.max(.06,horizontal-forward-.055),.18);
    const distance=Math.hypot(horizontalFromShoulder,groundY+1.33-drop-handle.y)-.095;
    if(distance<=arm-.035)return lean;
  }
  return null;
}

// Travel outside the ribs on approach/release. Exact contact is permitted
// only ahead of the torso or outside the corresponding shoulder plane.
export function hingedDoorArmRoute(THREE,actor,shoulder,rest,goal,blend){
  const a=actor.worldToLocal(shoulder.clone()),r=actor.worldToLocal(rest.clone()),g=actor.worldToLocal(goal.clone());
  const side=Math.sign(a.x)||-1;
  const reach=Math.max(0,Math.min(1,blend));
  const minimum=Math.max(.21,Math.abs(a.x)+.035);
  const routed=r.lerp(g,reach);
  // Keep the full hand width clear of the chest. Once the wrist clears
  // the front of the rib cage it can smoothly continue across to the latch.
  const guard=1-easeContact((routed.z-a.z-.16)/.10);
  const outside=minimum+.015*Math.sin(Math.PI*reach);
  routed.x+=side*Math.max(0,outside-side*routed.x)*guard;
  const touching=reach>.975&&routed.distanceToSquared(g)<.0004;
  return {side,position:actor.localToWorld(routed),touching,
    pole:new THREE.Vector3(side,-.74,.46)};
}

// Inherit the native head's pose delta without replacing free-look. Taking
// both samples in world space also works when the stance has turned or moved.
export function createDoorEyeFollower(T){
  const neutral=new T.Vector3(),eye=new T.Vector3(),originalEye=new T.Vector3(),shift=new T.Vector3();
  const neutralInv=new T.Quaternion(),tilt=new T.Quaternion(),
    limitedTilt=new T.Quaternion(),view=new T.Quaternion(),parent=new T.Quaternion();
  let head=null;
  function capture(bone){
    head=bone||null;
    if(head){
      head.getWorldPosition(neutral);
      head.getWorldQuaternion(neutralInv).invert();
    }
  }
  function keepEyeOutOfDoor(leaf){
    // Only the *visual* lean is clamped against the current hinged leaf.
    // Keep height/sideways travel and never touch collision or world roots.
    if(!leaf?.hinge||!leaf.tip)return;
    const a=leaf.hinge,dx=leaf.tip.x-a.x,dz=leaf.tip.z-a.z,d=Math.hypot(dx,dz);
    if(d<.001)return;
    const ux=dx/d,uz=dz/d,nx=uz,nz=-ux;
    const from=(originalEye.x-a.x)*nx+(originalEye.z-a.z)*nz;
    const to=(eye.x-a.x)*nx+(eye.z-a.z)*nz;
    const side=Math.sign(from)||1,clearance=side*Math.min(.095,Math.abs(from));
    if(side*(to-clearance)>=0||Math.abs(to-from)<1e-6)return;
    const hit=(clearance-from)/(to-from),
      along=(originalEye.x+shift.x*hit-a.x)*ux+(originalEye.z+shift.z*hit-a.z)*uz;
    if(along<-.045||along>d+.045)return;
    eye.x+=(clearance-to)*nx;
    eye.z+=(clearance-to)*nz;
  }
  function apply(camera,leaf){
    if(!head||!camera)return false;
    head.getWorldPosition(shift).sub(neutral);
    head.getWorldQuaternion(tilt).multiply(neutralInv).normalize();
    // Preserve the player's chosen aim and avoid swinging the view sharply
    // with a deeply bent pose. Translation still follows the head exactly.
    const angle=limitedTilt.identity().angleTo(tilt);
    limitedTilt.slerp(tilt,angle>0?Math.min(1,.28/angle):1);
    camera.getWorldPosition(originalEye);
    eye.copy(originalEye).add(shift);
    keepEyeOutOfDoor(leaf);
    camera.getWorldQuaternion(view).premultiply(limitedTilt);
    if(camera.parent){
      camera.position.copy(camera.parent.worldToLocal(eye));
      camera.quaternion.copy(view.premultiply(camera.parent.getWorldQuaternion(parent).invert()));
    }else{
      camera.position.copy(eye);
      camera.quaternion.copy(view);
    }
    camera.updateWorldMatrix(true,false);
    head=null;
    return true;
  }
  return {capture,apply};
}
