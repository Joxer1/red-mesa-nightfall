// The curve supplies chassis-relative world foot targets. Fit them to each
// selected skeleton without applying scale to the knees or the shins.
import {contactTriangle} from '../../rig-contact.mjs';
export function poseRedCarExitStance(T,avatar,b,frame){
  const pose=frame.stance;
  if(!pose?.weight||!b.hips?.parent)return;
  const V=T.Vector3,Q=T.Quaternion;
  const forward=new V(0,0,1).applyQuaternion(avatar.getWorldQuaternion(new Q()));
  forward.y=0;forward.normalize();
  const legs=['left','right'].map((key,i)=>({
    upper:b[key+'upleg'],lower:b[key+'leg'],foot:b[key+'foot'],
    mark:(frame.side>0?i===0:i===1)?pose.lead:pose.trail,index:i
  })).filter(l=>l.upper&&l.lower&&l.foot);
  if(legs.length!==2)return;
  const size=legs.map(({upper,lower,foot})=>{
    const a=upper.getWorldPosition(new V()),m=lower.getWorldPosition(new V()),e=foot.getWorldPosition(new V());
    return a.distanceTo(m)+m.distanceTo(e);
  });
  const ankleDepth=.078;
  const hipHeight=Math.min(size[0],size[1])*.965+ankleDepth;
  const hip=b.hips.getWorldPosition(new V());
  const targetHeight=T.MathUtils.lerp(pose.pelvis-.055*pose.brace,hipHeight,pose.rise)+frame.pose.y;
  let boundedHeight=targetHeight;
  for(const [index,{upper,mark}] of legs.entries()){
    const socket=upper.getWorldPosition(new V()),dx=socket.x-mark.x,dz=socket.z-mark.z;
    const maxExtension=size[index]-.027;
    const legalY=frame.pose.y+mark.y+ankleDepth+
      Math.sqrt(Math.max(.023,maxExtension*maxExtension-dx*dx-dz*dz))-(socket.y-hip.y);
    boundedHeight=Math.min(boundedHeight,T.MathUtils.lerp(targetHeight,legalY,mark.weight));
  }
  hip.y=T.MathUtils.lerp(hip.y,boundedHeight,pose.weight);
  b.hips.position.copy(b.hips.parent.worldToLocal(hip));
  b.hips.updateWorldMatrix(true,true);
  const swing=(bone,child,goal)=>{
    const origin=bone.getWorldPosition(new V());
    const old=child.getWorldPosition(new V()).sub(origin).normalize();
    const wanted=goal.clone().sub(origin).normalize();
    const world=new Q().setFromUnitVectors(old,wanted).multiply(bone.getWorldQuaternion(new Q()));
    bone.quaternion.copy(world.premultiply(bone.parent.getWorldQuaternion(new Q()).invert())).normalize();
    bone.updateWorldMatrix(true,true);
  };
  for(const {upper,lower,foot,mark,index} of legs){
    if(mark.weight<.001)continue;
    const hip=upper.getWorldPosition(new V()),knee=lower.getWorldPosition(new V());
    const old=foot.getWorldPosition(new V()),flat=foot.getWorldQuaternion(new Q());
    const target=old.clone().lerp(new V(mark.x,frame.pose.y+mark.y+ankleDepth,mark.z),mark.weight);
    const ray=target.clone().sub(hip),d=ray.length();if(d<.001)continue;ray.divideScalar(d);
    const geometry=contactTriangle(hip.distanceTo(knee),knee.distanceTo(old),d);
    if(!geometry)continue;
    const footAim=forward.clone().addScaledVector(new V(forward.z,0,-forward.x),index===0?.14:-.14);
    footAim.addScaledVector(ray,-footAim.dot(ray));
    if(footAim.lengthSq()<.001)footAim.set(0,0,1).addScaledVector(ray,-ray.z);
    if(footAim.lengthSq()<.001)continue;
    footAim.normalize();
    swing(upper,lower,hip.clone().addScaledVector(ray,geometry.along).addScaledVector(footAim,geometry.bend));
    swing(lower,foot,hip.clone().addScaledVector(ray,geometry.distance));
    foot.quaternion.copy(flat.premultiply(foot.parent.getWorldQuaternion(new Q()).invert()));
  }
}
