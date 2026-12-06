const DECK_Y=.651;
const HANDLE_HALF_LENGTH=.94;
const HANDLE_HALF_WIDTH=.23;
const HAND_HEIGHT=-.032;
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));

// The stretcher is centered at mattress height, +Z toward the patient's feet.
// Crew 0 is at the -Z end, facing toward +Z; crew 1 faces -Z at the other end.
export function rescueStretcherContact(frame,crew,hand){
  const along=(crew===0?-1:1)*HANDLE_HALF_LENGTH;
  const across=(hand===0?1:-1)*(crew===0?1:-1)*HANDLE_HALF_WIDTH;
  const s=Math.sin(frame.yaw),c=Math.cos(frame.yaw);
  return {x:frame.x+along*s+across*c,y:frame.y+HAND_HEIGHT,z:frame.z+along*c-across*s};
}

export function installRescueStretcherView(THREE,model){
  const root=new THREE.Group();
  root.name='Rescue stretcher · mattress and grab points';root.visible=false;
  // The source pillow is along +Z. Flip it while keeping the group anchor
  // at the flat canvas deck rather than at the bottom of the little wheels.
  model.visible=true;model.position.y-=DECK_Y;
  model.rotateY(Math.PI);root.add(model);
  const undercarriage=[];
  model.traverse(node=>{
    if(node.isMesh){node.castShadow=false;node.receiveShadow=false;}
    if(node.name==='stretcher_1'||node.name==='stretcher_2')
      undercarriage.push({node,y:node.position.y,scale:node.scale.y});
  });
  function update(frame,groundY){
    root.visible=Boolean(frame?.visible);
    if(!root.visible)return;
    root.position.set(frame.x,frame.y,frame.z);
    root.rotation.y=frame.yaw;
    // Retract the rolling frame during the pickup or when the low deck would
    // intersect the ground. The patient surface and grips stay fixed.
    const floor=Number.isFinite(groundY)?groundY:frame.y-.45;
    const height=clamp((frame.y-floor)/.655,.04,1);
    const carry=clamp(Number(frame.carryWeight)||0,0,1);
    const compression=Math.min(height,1-.80*carry);
    for(const {node,y,scale} of undercarriage){
      node.position.y=DECK_Y+(y-DECK_Y)*compression;
      node.scale.y=scale*compression;
    }
  }
  return {root,update};
}

export function createRescueCarrierGrip(THREE){
  const carrierRigs=new WeakMap(),carrierBase=new Map();
  function restoreCarrierPose(){
    for(const [bone,rotation] of carrierBase)bone.quaternion.copy(rotation);
    carrierBase.clear();
  }
  function poseCarrier(actor,patient,index,weight,stretcher=null,patientHands=null){
    if(!patient||weight<=.001)return;
    weight=clamp(weight);
    const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
    const q=()=>new THREE.Quaternion(),wp=bone=>bone.getWorldPosition(v()),wq=bone=>bone.getWorldQuaternion(q());
    if(!carrierRigs.has(actor)){
      const bones=new Map();
      actor.traverse(node=>{
        if(node.isBone)bones.set(node.name.toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z]/g,''),node);
      });
      carrierRigs.set(actor,['left','right'].map(side=>['arm','forearm','hand'].map(key=>bones.get(side+key))));
    }
    const forward=v(Math.sin(stretcher?.yaw??patient.yaw),0,Math.cos(stretcher?.yaw??patient.yaw));
    const side=v(forward.z,0,-forward.x);
    const footward=v(patient.position.x,patient.position.y+.12,patient.position.z);
    const hold=(bone,child,target)=>{
      const origin=wp(bone),from=wp(child).sub(origin),to=target.clone().sub(origin);
      if(from.lengthSq()<1e-7||to.lengthSq()<1e-7)return;
      carrierBase.set(bone,bone.quaternion.clone());
      const aimed=q().setFromUnitVectors(from.normalize(),to.normalize()).multiply(wq(bone));
      bone.quaternion.slerp(aimed.premultiply(wq(bone.parent).invert()),weight);
      bone.updateWorldMatrix(true,true);
    };
    for(const [i,[upper,fore,hand]] of carrierRigs.get(actor).entries()){
      if(!upper||!fore||!hand)continue;
      const start=wp(upper),middle=wp(fore),palm=wp(hand);
      const a=start.distanceTo(middle),b=middle.distanceTo(palm);
      const contact=patientHands?.[i]??(stretcher&&rescueStretcherContact(stretcher,index,i));
      const target=contact?v(contact.x,contact.y,contact.z):footward.clone().addScaledVector(forward,i===0?.2:-.24)
        .addScaledVector(side,index===0?-.16:.16);
      const ray=target.clone().sub(start);
      const d0=ray.length();
      if(Math.min(d0,a,b)<.001)continue;
      ray.divideScalar(d0);
      const d=clamp(d0,Math.abs(a-b)+.002,a+b-.002),along=(a*a-b*b+d*d)/(2*d);
      const pole=stretcher?side.clone().multiplyScalar((i===0?-1:1)*(index===0?1:-1)).add(v(0,-1,0)):
        side.clone().multiplyScalar(index===0?-1:1).addScaledVector(forward,-.25);
      pole.addScaledVector(ray,-pole.dot(ray)).normalize();
      const elbow=start.clone().addScaledVector(ray,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      hold(upper,fore,elbow);hold(fore,hand,start.addScaledVector(ray,d));
    }
  }
  return {restoreCarrierPose,poseCarrier,carrierBase};
}

// Keep the casualty's arms near their torso instead of leaving the rotated
// arms in the old standing/hand-action pose. This visual overlay is applied
// after the avatar's native animation and can be shared by any viewer.
export function createRescuePatientPose(THREE){
  const {Vector3,Quaternion}=THREE;
  const cache=new WeakMap(),touched=new Map();
  const world=b=>b.getWorldPosition(new Vector3());
  const worldQ=b=>b.getWorldQuaternion(new Quaternion());
  function rig(actor){
    if(cache.has(actor))return cache.get(actor);
    const bones={};
    actor.traverse(node=>{
      if(node.isBone)bones[node.name.toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z]/g,'')]=node;
    });
    const {hips,neck,head,leftarm,rightarm,leftforearm,rightforearm,lefthand,righthand}=bones;
    const value=hips&&(neck||head)&&leftarm&&rightarm&&leftforearm&&rightforearm&&lefthand&&righthand?
      {hips,upper:neck||head,arms:[[leftarm,leftforearm,lefthand],[rightarm,rightforearm,righthand]]}:null;
    cache.set(actor,value);return value;
  }
  function rotate(b,child,target,weight){
    const p=world(b),a=world(child).sub(p),v=target.clone().sub(p);
    if(a.lengthSq()<1e-8||v.lengthSq()<1e-8)return;
    if(!touched.has(b))touched.set(b,b.quaternion.clone());
    const hit=new Quaternion().setFromUnitVectors(a.normalize(),v.normalize()).multiply(worldQ(b))
      .premultiply(worldQ(b.parent).invert());
    b.quaternion.slerp(hit,weight);
    b.updateWorldMatrix(true,true);
  }
  function apply(actor,strength=1){
    if(!actor||!Number.isFinite(strength)||strength<=.001)return false;
    const body=rig(actor);if(!body)return false;
    const weight=clamp(strength);
    const hips=world(body.hips),up=world(body.upper).sub(hips).normalize();
    const side=world(body.arms[0][0]).sub(world(body.arms[1][0]));
    const width=side.length();side.addScaledVector(up,-side.dot(up)).normalize();
    const front=side.clone().cross(up).normalize();
    if(width<.03||front.lengthSq()<.01)return false;
    for(const [i,[u,b,e]] of body.arms.entries()){
      const sign=i===0?1:-1,a=world(u),middle=world(b),end=world(e);
      const l1=a.distanceTo(middle),l2=middle.distanceTo(end);
      const target=hips.clone().addScaledVector(up,width*.12).addScaledVector(side,sign*width*.40)
        .addScaledVector(front,width*.24);
      const ray=target.clone().sub(a),dist=ray.length();
      if(Math.min(dist,l1,l2)<.002)continue;
      ray.divideScalar(dist);
      const d=clamp(dist,Math.abs(l1-l2)+.002,l1+l2-.002),along=(l1*l1-l2*l2+d*d)/(2*d);
      const pole=side.clone().multiplyScalar(sign).addScaledVector(front,-.3);
      pole.addScaledVector(ray,-pole.dot(ray)).normalize();
      const elbow=a.clone().addScaledVector(ray,along).addScaledVector(pole,Math.sqrt(Math.max(0,l1*l1-along*along)));
      rotate(u,b,elbow,weight);rotate(b,e,a.addScaledVector(ray,d),weight);
    }
    return true;
  }
  function restore(){
    for(const [bone,pose] of touched)bone.quaternion.copy(pose);
    touched.clear();
  }
  return {apply,restore};
}


// Cache the extremal points of the actual skinned outfit by dominant bone
// (including diagonal extrema, for the roll). Per rescue frame we evaluate
// only these points, never all vertices or the static bind-pose bounding box.
export function createRescuePatientSupport(THREE){
  const actors=new WeakMap(),samples=new WeakMap(),p=new THREE.Vector3(),world=new THREE.Vector3();
  const axes=[];
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)
    if(x||y||z)axes.push([x,y,z]);
  const readers=['getX','getY','getZ','getW'];
  function sample(mesh){
    const g=mesh.geometry;
    if(samples.has(g))return samples.get(g);
    const rows=new Map(),ids=g.getAttribute('skinIndex'),weights=g.getAttribute('skinWeight');
    const vertices=g.getAttribute('position');
    if(!vertices||!ids||!weights)return [];
    for(let i=0;i<vertices.count;i++){
      let main=0;
      for(let k=1;k<4;k++)if(weights[readers[k]](i)>weights[readers[main]](i))main=k;
      const key=ids[readers[main]](i);
      let row=rows.get(key);
      if(!row){row=axes.map(()=>[-Infinity,0]);rows.set(key,row);}
      const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
      for(let j=0;j<axes.length;j++){
        const a=axes[j],n=x*a[0]+y*a[1]+z*a[2];
        if(n>row[j][0]){row[j][0]=n;row[j][1]=i;}
      }
    }
    const result=[...new Set([...rows.values()].flatMap(row=>row.map(entry=>entry[1])))];
    samples.set(g,result);return result;
  }
  function align(actor,root,frame){
    if(!actor||!root||!Number.isFinite(frame?.surfaceY)||frame.hidden)return 0;
    if(!actors.has(actor)){
      const parts=[];
      actor.traverse(m=>{if(m.isSkinnedMesh)parts.push([m,sample(m)]);});actors.set(actor,parts);
    }
    root.updateWorldMatrix(true,false);root.updateMatrixWorld(true);
    let low=Infinity;
    for(const [mesh,indices] of actors.get(actor)){
      if(!mesh.visible)continue;
      for(const i of indices){
        mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);
        low=Math.min(low,p.y);
      }
    }
    if(!Number.isFinite(low))return 0;
    const adjust=clamp(frame.surfaceY+.005-low,-.23,.28);
    if(Math.abs(adjust)<=.0015)return 0;
    root.getWorldPosition(world);world.y+=adjust;
    if(root.parent)root.parent.worldToLocal(world);
    root.position.copy(world);root.updateWorldMatrix(true,false);root.updateMatrixWorld(true);
    return adjust;
  }
  return {align};
}
