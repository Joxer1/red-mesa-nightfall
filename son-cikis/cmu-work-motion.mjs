import {workKeys,workClips} from './cmu-work-motion-data.mjs?v=1';
const unit=t=>Math.min(1,Math.max(0,t||0));
export const CMU_WORK=Object.freeze({lift:'115_06',mop:'14_13',lower:'115_01'});
export function captureWorkSample(kind,phase){
  const rows=workClips[kind];if(!rows)return null;
  const at=unit(phase)*(rows.length-1),i=Math.floor(at);
  return {a:rows[i],b:rows[Math.min(i+1,rows.length-1)],t:at-i};
}
export function capturedPickupScore(phase){
  const t=unit(phase),p=captureWorkSample('lift',t);
  const depth=-(p.a[1]+(p.b[1]-p.a[1])*p.t)/8000;
  const ease=x=>{const u=unit(x);return u*u*(3-2*u);};
  return {bend:unit(depth/.49),reach:ease((t-.05)/.365),lift:ease((t-.45)/.55),tip:0};
}
const active=new WeakMap();
export function restoreCapturedWork(actor){
  const pose=actor&&active.get(actor);
  if(!pose)return;
  for(const {bone,rotation,position} of pose){
    bone.quaternion.copy(rotation);bone.position.copy(position);
  }
  active.delete(actor);
}
export function applyCapturedWork(T,actor,bones,kind,phase,{blend=1,forward}={}){
  const s=captureWorkSample(kind,phase);
  if(!actor||!bones?.hips||!s||blend<=.001)return false;
  restoreCapturedWork(actor);
  actor.updateWorldMatrix(true,true);
  const Q=()=>new T.Quaternion(),V=()=>new T.Vector3();
  const facing=forward?.lengthSq()>.001?Math.atan2(forward.x,forward.z):
    Math.atan2(2*(actor.quaternion.y*actor.quaternion.w),1-2*actor.quaternion.y**2);
  const y=Q().setFromAxisAngle(new T.Vector3(0,1,0),facing),inverse=y.clone().invert();
  const get=k=>k==='Hips'?bones.hips:bones[k[0].toLowerCase()+k.slice(1)]??bones[k.toLowerCase()];
  const list=workKeys.map((k,i)=>({bone:get(k),key:k,i})).filter(o=>o.bone?.parent&&(kind!=='mop'||!/UpLeg|Leg|Foot/.test(o.key)));
  const hips=bones.hips;
  const rows=list.map(o=>({...o,rotation:o.bone.quaternion.clone(),position:o.bone.position.clone(),world:o.bone.getWorldQuaternion(Q())}));
  active.set(actor,rows);
  const leg=['leftUpLeg','leftLeg','leftFoot'].map(k=>bones[k]?.getWorldPosition(V()));
  const length=leg.every(Boolean)?leg[0].distanceTo(leg[1])+leg[1].distanceTo(leg[2]):.78;
  const delta=V().set(...[0,1,2].map(i=>(s.a[i]+(s.b[i]-s.a[i])*s.t)/8000));
  delta.x=T.MathUtils.clamp(delta.x,-.055,.055);
  delta.z=T.MathUtils.clamp(delta.z,-.095,.145);
  hips.position.copy(hips.parent.worldToLocal(hips.getWorldPosition(V())
    .add(delta.multiplyScalar(length*blend).applyQuaternion(y))));
  hips.updateWorldMatrix(true,true);
  for(const {bone,i,world} of rows){
    const k=3+i*4;
    const a=Q().fromArray(s.a,k).normalize(),b=Q().fromArray(s.b,k).normalize();
    const swing=Q().slerp(a.slerp(b,s.t),blend);
    bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(y)
      .multiply(swing).multiply(inverse).multiply(world));
    bone.updateWorldMatrix(true,true);
  }
  return true;
}
