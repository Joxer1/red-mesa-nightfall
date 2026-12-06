// Ready-made Quaternius motion; the feet and reaching hand are constrained to
// the current store floor/package instead of letting an idle pose slide down.
import {SHOP_PICK,SHOP_PICK_BONES} from './assets/station-scenery/shop-pick/motion.mjs?v=1';
import {contactTriangle} from './rig-contact.mjs?v=door-approach1';
export {SHOP_PICK_BONES};
export const SHOP_PICK_CONTACT=.57;
export const SHOP_PICK_DURATION=1050;
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};

export function shelfPickEnvelope(time,itemHeight){
  const t=clamp(time);
  const descent=smooth(t/SHOP_PICK_CONTACT);
  const rise=smooth((t-SHOP_PICK_CONTACT)/(1-SHOP_PICK_CONTACT));
  const low=clamp((1.40-itemHeight)/.73,.29,1);
  const contact=smooth((t-.22)/.33)*(1-smooth((t-.61)/.30));
  const stance=smooth(t/.22)*(1-smooth((t-.87)/.13));
  return {low,stance,contact,phase:t<=SHOP_PICK_CONTACT?'crouchIn':'crouchOut',
    crouchTime:t<=SHOP_PICK_CONTACT?descent:rise,tableTime:descent*(1-rise)};
}
function frame(clip,time){
  const data=SHOP_PICK[clip].samples,n=clamp(time)*(data.length-1),i=Math.floor(n);
  return [data[i],data[Math.min(i+1,data.length-1)],n-i];
}
function rowValue([a,b,t],i){return (a[i]+(b[i]-a[i])*t)*.0001;}
export function shelfPickupApproachRadii(waiting=false){
  return waiting?[.48,.54,.60,.67,.74,.82,.91]:[.52,.59,.66,.73,.81,.90,1.0];
}

export function createShelfPickupRig(THREE,body,bones,source,bind){
  if(!source||!bind?.hips||!bones?.hips||!bones?.righthand||!bones?.rightarm||!bones?.rightforearm)return null;
  const joints=SHOP_PICK_BONES.map(key=>({key,actor:bones[key],rest:bind[key]?.quaternion.clone()}));
  const sourceQ=source.getWorldQuaternion(new THREE.Quaternion()).invert();
  const feet=[];
  for(const [i,side] of ['left','right'].entries()){
    const thigh=bones[side+'upleg'],shin=bones[side+'leg'],foot=bones[side+'foot'],rest=bind[side+'foot'];
    if(!thigh||!shin||!foot||!rest)return null;
    const at=source.worldToLocal(rest.getWorldPosition(new THREE.Vector3()));
    const rotation=sourceQ.clone().multiply(rest.getWorldQuaternion(new THREE.Quaternion()));
    feet.push({i,thigh,shin,foot,at,rotation});
  }
  const middle=(feet[0].at.x+feet[1].at.x)/2;
  const spread=clamp(Math.abs(feet[0].at.x-feet[1].at.x),.235,.36);
  const sign=Math.sign(feet[0].at.x-feet[1].at.x)||1;
  const floor=Math.min(feet[0].at.y,feet[1].at.y);
  for(const e of feet){
    e.at.x=middle+(e.i?-1:1)*sign*spread/2;
    e.at.y=floor;
    e.at.z+=e.i?.019:-.032;
  }
  return {body,hips:bones.hips,shoulder:bones.rightarm,elbow:bones.rightforearm,hand:bones.righthand,collar:bones.rightshoulder,joints,feet};
}

export function poseShelfPickup(THREE,rig,target,t,swingJoint,barrier){
  const point=new THREE.Vector3(),q=new THREE.Quaternion(),a=new THREE.Quaternion(),b=new THREE.Quaternion();
  const {body,hips,shoulder,elbow,hand,collar,feet,joints}=rig;
  body.updateWorldMatrix(true,true);
  const origin=body.getWorldPosition(new THREE.Vector3()),yaw=body.getWorldQuaternion(q);
  const forward=new THREE.Vector3(0,0,1).applyQuaternion(yaw).setY(0).normalize();
  const side=new THREE.Vector3(1,0,0).applyQuaternion(yaw).setY(0).normalize();
  const shape=shelfPickEnvelope(t,target.y-origin.y);
  if(shape.stance<=.001)return shape.contact;
  // Save the idle ankles before layering in the authored crouch. Only at the
  // edges can the motion step inward/outward; between those beats the heels
  // use two distinct model-space anchors and do not drift toward one another.
  const plants=feet.map(e=>{
    const ankle=e.foot.getWorldPosition(new THREE.Vector3());
    const actual=e.foot.getWorldQuaternion(new THREE.Quaternion());
    const anchor=body.localToWorld(e.at.clone());
    return {anchor:ankle.clone().lerp(anchor,shape.stance),
      rotation:actual.slerp(yaw.clone().multiply(e.rotation),shape.stance),
      a:e.thigh.getWorldPosition(new THREE.Vector3()).distanceTo(e.shin.getWorldPosition(new THREE.Vector3())),
      b:e.shin.getWorldPosition(new THREE.Vector3()).distanceTo(ankle)};
  });
  const crouch=frame(shape.phase,shape.crouchTime),table=frame('table',shape.tableTime);
  for(let i=0;i<joints.length;i++){
    const {key,actor,rest}=joints[i];
    if(!actor||!rest||key.endsWith('toebase')||key.endsWith('foot'))continue;
    const lower=/upleg|[a-z]leg$/.test(key);
    const used=lower?crouch:table;
    a.fromArray(used[0],3+i*4).normalize();
    b.fromArray(used[1],3+i*4).normalize();
    a.slerp(b,used[2]).multiply(rest);
    const jointBlend=lower?shape.stance*shape.low*.96:shape.stance*(.53+shape.low*.4);
    actor.quaternion.slerp(a,jointBlend);
    if(!lower&&key.startsWith('spine')){
      // Preserve the hip hinge from the ready crouch for low shelves.
      a.fromArray(crouch[0],3+i*4).normalize();b.fromArray(crouch[1],3+i*4).normalize();
      actor.quaternion.slerp(a.slerp(b,crouch[2]).multiply(rest),shape.low*shape.stance*.72);
    }
  }
  // Angle the torso over its planted feet toward the real rack face. With
  // no bend at the hips this same authored drop reads as falling straight down.
  const hinge=(.36+.32*shape.low)*shape.contact;
  const upperSpine=joints.find(j=>j.key==='spine')?.actor;
  upperSpine?.rotateX(hinge);
  joints.find(j=>j.key==='spine1')?.actor?.rotateX(hinge*.22);
  hips.updateWorldMatrix(true,true);
  const drop=clamp(-rowValue(crouch,1),.025,.36)*shape.low*shape.stance;
  const shoulderAt=shoulder.getWorldPosition(point);
  const armSpan=shoulderAt.distanceTo(elbow.getWorldPosition(new THREE.Vector3()))+
    elbow.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()));
  const wanted=target.clone().sub(shoulderAt).add(new THREE.Vector3(0,drop,0));
  const squeeze=clamp(wanted.length()-armSpan+.10,0,.37)*shape.contact;
  const forwardShift=clamp(squeeze*.98+.037*shape.low*shape.contact,0,.35);
  const lateral=clamp(wanted.dot(side)*.16,-.066,.066)*shape.contact;
  const shift=forward.clone().multiplyScalar(forwardShift).addScaledVector(side,lateral);
  const relaxed=hips.getWorldPosition(new THREE.Vector3());
  const legReach=move=>feet.every((e,i)=>e.thigh.getWorldPosition(new THREE.Vector3()).add(move).distanceTo(plants[i].anchor)<=plants[i].a+plants[i].b-.006);
  const down=new THREE.Vector3(0,-drop,0);
  let move=shift.clone().add(down);
  if(!legReach(move)){
    let lo=0,hi=1;
    for(let k=0;k<8;k++){
      const mid=(lo+hi)/2;
      if(legReach(shift.clone().multiplyScalar(mid).add(down)))lo=mid;else hi=mid;
    }
    move=shift.multiplyScalar(lo).add(down);
  }
  hips.position.copy(hips.parent.worldToLocal(relaxed.add(move).clone()));
  hips.updateWorldMatrix(true,true);
  if(barrier){
    const bodyNodes=[['head',.115],['spine2',.112],['spine',.085]];
    let correction=0;
    for(const [key,radius] of bodyNodes){
      const bone=joints.find(j=>j.key===key)?.actor;
      if(!bone)continue;
      const joint=bone.getWorldPosition(new THREE.Vector3());
      // The cooler's base stays full width; its upper glass-free opening and
      // ledges are recessed. Let shoulders lean into the air above the base,
      // never through a normal food shelf or through the cooler plinth.
      const recess=barrier.recessed?smooth((joint.y-barrier.floor-.63)/.26)*.145:0;
      const surface=joint.sub(barrier.point).dot(barrier.normal)+recess;
      correction=Math.max(correction,radius-surface);
    }
    if(correction>.001){
      relaxed.addScaledVector(barrier.normal,correction);
      hips.position.copy(hips.parent.worldToLocal(relaxed.clone()));
      hips.updateWorldMatrix(true,true);
    }
  }
  for(const e of feet){
    const plant=plants[e.i],start=e.thigh.getWorldPosition(new THREE.Vector3());
    const ray=plant.anchor.clone().sub(start),distance=ray.length();
    const triangle=contactTriangle(plant.a,plant.b,distance);
    if(!triangle||distance<1e-6)continue;
    ray.divideScalar(distance);
    const outside=Math.sign(e.at.x-feet[1-e.i].at.x);
    const pole=forward.clone().addScaledVector(side,outside*.24);
    pole.addScaledVector(ray,-pole.dot(ray)).normalize();
    const knee=start.clone().addScaledVector(ray,triangle.along).addScaledVector(pole,triangle.bend);
    swingJoint(e.thigh,e.shin,knee,1);
    swingJoint(e.shin,e.foot,start.clone().addScaledVector(ray,triangle.distance),1);
    e.foot.quaternion.copy(e.foot.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(plant.rotation));
    e.foot.updateWorldMatrix(true,true);
  }
  if(collar&&shape.contact>.001){
    const now=shoulder.getWorldPosition(new THREE.Vector3()),out=target.clone().sub(now);
    const needed=clamp(out.length()-armSpan+.024,0,.14)*shape.contact;
    if(needed>0)swingJoint(collar,shoulder,now.addScaledVector(out.normalize(),needed),shape.contact);
  }
  return shape.contact;
}
