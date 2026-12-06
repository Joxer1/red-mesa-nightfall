import {cartonActionScore} from './player-action-score.mjs?v=1';
const unit=x=>Math.min(1,Math.max(0,x));
const smooth=x=>{x=unit(x);return x*x*(3-2*x);};

export function cartonPickupFrame(progress){
  const {bend,reach,lift}=cartonActionScore(progress);
  return {bend,reach,lift};
}

// Keep the root and ankles separate from the reaching pose. Never lower the
// entire avatar or apply the general crouch over this two-foot pickup.
export function plantCleanupPickup(T,avatar,bones,forward,amount,supportAt,solve,{soleAt,shallow=false}={}){
  const hips=bones?.hips;
  if(!avatar||!hips?.parent||!(amount>.001))return;
  const vec=()=>new T.Vector3(),rot=()=>new T.Quaternion();
  const feet=['left','right'].map((side,i)=>{
    const upper=bones[side+'UpLeg'],knee=bones[side+'Leg'],foot=bones[side+'Foot'];
    if(!upper||!knee||!foot?.parent)return null;
    const h=upper.getWorldPosition(vec()),k=knee.getWorldPosition(vec()),p=foot.getWorldPosition(vec());
    const top=supportAt(p.x,p.z);
    return {upper,knee,foot,p,q:foot.getWorldQuaternion(rot()),length:h.distanceTo(k)+k.distanceTo(p),
      floor:Number.isFinite(top)?top:null,sole:soleAt?.(foot),sign:i?-1:1};
  }).filter(Boolean);
  if(!feet.length)return;
  const f=forward.clone().setY(0).normalize(),side=vec().set(f.z,0,-f.x);
  if(f.lengthSq()<.01)return;
  const localForward=f.clone().applyQuaternion(avatar.getWorldQuaternion(rot()).invert());
  const base=hips.getWorldPosition(vec());
  const ankleLift=({p,floor,sole,length})=>floor==null?0:Math.max(0,
    floor+.002-(Number.isFinite(sole)?sole:p.y-.17*length));
  const raised=Math.max(0,...feet.map(ankleLift));
  const leg=Math.min(...feet.map(row=>row.length));
  const sink=Math.min(.48,leg*.75);
  const lower=base.clone().addScaledVector(f,Math.min(.285,leg*.43)*amount);lower.y+=raised*(1-.8*amount)-sink*amount;
  hips.position.copy(hips.parent.worldToLocal(lower));hips.updateWorldMatrix(true,true);
  // Bend along the direction of the prop, not the player's platform yaw.
  for(const [name,pitch] of [['spine',shallow?.57:1.00],['spine1',shallow?.18:.37],['neck',-.24]]){
    const joint=bones[name];if(!joint)continue;
    const axis=side.clone().applyQuaternion(joint.getWorldQuaternion(rot()).invert());
    joint.rotateOnAxis(axis,pitch*amount);joint.updateWorldMatrix(true,true);
  }
  for(const row of feet){
    const {upper,knee,foot,p,q,sign}=row;
    p.y+=ankleLift(row);
    const pole=localForward.clone().add(vec().set(sign*.18,.12,0));
    solve(avatar,upper,knee,foot,p,1,sign,pole);
    foot.quaternion.copy(foot.parent.getWorldQuaternion(rot()).invert().multiply(q));
    foot.updateWorldMatrix(false,true);
  }
}

export function cleanupMopBaseY(T,points,position,quaternion,supportAt){
  let y=-Infinity;
  const v=new T.Vector3();
  for(const p of points){
    v.copy(p).applyQuaternion(quaternion);
    const support=supportAt(position.x+v.x,position.z+v.z);
    if(Number.isFinite(support))y=Math.max(y,support-v.y);
  }
  return (Number.isFinite(y)?y:position.y)+.003;
}
