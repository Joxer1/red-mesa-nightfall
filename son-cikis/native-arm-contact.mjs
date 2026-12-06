// Skin the chosen avatar with its actual shoulder, elbow, wrist and fingers.
// Contacts move those joints by rotation, never lengthen or squeeze the mesh.
import {contactTriangle} from './rig-contact.mjs?v=1';

export function handAnatomy(T,hand,bones,side){
  const points=['index','middle','ring','pinky'].map(d=>bones[side+'hand'+d+'1']);
  if(points.some(b=>!b))return null;
  hand.updateWorldMatrix(true,true);
  const [index,...rest]=points.map(b=>hand.worldToLocal(b.getWorldPosition(new T.Vector3())));
  const palm=rest.reduce((out,p)=>out.add(p),index.clone()).multiplyScalar(.25);
  const z=palm.clone().normalize().negate();
  const x=index.clone().sub(rest[2]).multiplyScalar(side==='left'?1:-1);
  x.addScaledVector(z,-x.dot(z)).normalize();
  const y=z.clone().cross(x);
  if(y.lengthSq()<.9)return null;
  const fromNative=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z)).invert();
  // The center of the hand is midway to the knuckles, not midway to the
  // fingertips. Keep contact on the palmar side of the skin.
  const grip=palm.clone().multiplyScalar(.65).addScaledVector(y,-palm.length()*.17);
  return {fromNative,grip};
}

export function anatomicalPalm(T,forward,palmToward){
  const z=forward.clone().normalize().negate(),y=palmToward.clone().negate();
  y.addScaledVector(z,-y.dot(z));
  if(y.lengthSq()<.001){
    y.set(0,1,0);y.addScaledVector(z,-y.dot(z));
    if(y.lengthSq()<.001){y.set(1,0,0);y.addScaledVector(z,-y.dot(z));}
  }
  y.normalize();
  const x=y.clone().cross(z).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
}
export function aimArmJoint(T,joint,child,point){
  const at=joint.getWorldPosition(new T.Vector3());
  const current=child.getWorldPosition(new T.Vector3()).sub(at);
  const next=point.clone().sub(at);
  if(Math.min(current.lengthSq(),next.lengthSq())<1e-10)return;
  const turn=new T.Quaternion().setFromUnitVectors(current.normalize(),next.normalize());
  const rotation=joint.getWorldQuaternion(new T.Quaternion()).premultiply(turn);
  joint.quaternion.copy(joint.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(rotation));
  joint.updateWorldMatrix(true,true);
}
export function solveNativeArm(T,arm,fore,wrist,wanted,outward){
  const shoulder=arm.getWorldPosition(new T.Vector3());
  const elbow=fore.getWorldPosition(new T.Vector3());
  const hand=wrist.getWorldPosition(new T.Vector3());
  const ray=wanted.clone().sub(shoulder),length=ray.length();
  const upper=elbow.distanceTo(shoulder),lower=hand.distanceTo(elbow);
  // Prevent hyperextension and folding the forearm onto the upper arm.
  // A tiny bend also keeps the outer elbow pole stable near full reach.
  const span=angle=>Math.sqrt(Math.max(0,upper*upper+lower*lower-2*upper*lower*Math.cos(angle)));
  const wantedSpan=T.MathUtils.clamp(length,span(Math.PI*26/180),span(Math.PI*173/180));
  const triangle=contactTriangle(upper,lower,wantedSpan);
  if(!triangle||length<1e-5)return false;
  ray.divideScalar(length);
  const pole=outward.clone().addScaledVector(ray,-ray.dot(outward));
  if(pole.lengthSq()<.001){pole.set(0,-1,0);pole.addScaledVector(ray,-pole.dot(ray));}
  if(pole.lengthSq()<.001)pole.set(1,0,0);
  aimArmJoint(T,arm,fore,shoulder.clone().addScaledVector(ray,triangle.along).addScaledVector(pole.normalize(),triangle.bend));
  aimArmJoint(T,fore,wrist,shoulder.addScaledVector(ray,triangle.distance));
  return true;
}
const sides=['left','right'];
const v3=T=>new T.Vector3();
export function createNativeCameraArms(T,camera,avatar,{poseFingers,clearFingers,parent=camera}={}){
  const bones={},parts={left:[],right:[]},hands={left:[],right:[]};
  avatar.traverse(o=>{
    if(o.isBone)bones[o.name.toLowerCase().replace(/^mixamorig[:_]?/,'')]=o;
    if(!o.isMesh)return;
    const match=/^(arm|hand)_([LR])$/.exec(o.userData.quaterniusPart);
    o.visible=Boolean(match);o.castShadow=false;o.receiveShadow=false;
    if(!match)return;
    o.frustumCulled=false;
    (match[1]==='arm'?parts:hands)[match[2]==='L'?'left':'right'].push(o);
  });
  avatar.rotation.set(0,Math.PI,0);
  avatar.position.set(0,0,0);avatar.visible=false;
  avatar.updateWorldMatrix(true,true);
  const arms=sides.map(side=>{
    const chain=['arm','forearm','hand'].map(k=>bones[side+k]);
    if(chain.some(b=>!b))return null;
    const [upper,fore,wrist]=chain;
    const anatomy=handAnatomy(T,wrist,bones,side);
    const tip=bones[side+'handindex4'];
    if(!anatomy||!tip||!parts[side].length||!hands[side].length)return null;
    return {side,upper,fore,wrist,tip,anatomy,rest:chain.map(b=>b.quaternion.clone())};
  });
  if(arms.some(a=>!a))return null;
  const center=arms[0].upper.getWorldPosition(new T.Vector3()).lerp(arms[1].upper.getWorldPosition(new T.Vector3()),.5);
  const base=new T.Vector3(0,-.31,-.17).sub(center);
  const group=new T.Group();group.name='Native first-person interaction arms';group.visible=false;
  group.add(avatar);parent.add(group);avatar.visible=true;
  const originals=new Map();
  const hide=o=>{if(o&&!originals.has(o)){originals.set(o,o.visible);o.visible=false;}};
  function reset(){
    group.visible=false;
    for(const [obj,visible] of originals)obj.visible=visible;
    originals.clear();
    clearFingers?.(avatar);
  }
  function pose(specs){
    if(!specs?.length)return false;
    group.visible=true;avatar.position.copy(base);camera.updateWorldMatrix(true,true);
    const cameraQ=camera.getWorldQuaternion(new T.Quaternion());
    if(specs.filter(o=>o.contact&&(o.weight??1)>.5).length===2){
      const lean=v3(T);
      for(const a of arms){
        const row=specs.find(s=>s.side===a.side);
        const target=row.contact.clone();
        const armBase=camera.worldToLocal(a.upper.getWorldPosition(v3(T)));
        const fore=camera.worldToLocal(a.fore.getWorldPosition(v3(T)));
        const wrist=camera.worldToLocal(a.wrist.getWorldPosition(v3(T)));
        const length=armBase.distanceTo(fore)+fore.distanceTo(wrist)-.025;
        target.sub(armBase);
        if(target.length()>length)lean.add(target.setLength(Math.min(.145,target.length()-length)));
      }
      avatar.position.add(lean.multiplyScalar(.57).clampLength(0,.13));
      avatar.updateWorldMatrix(true,true);
    }
    for(const a of arms){
      const row=specs.find(r=>r.side===a.side);
      for(const o of parts[a.side])o.visible=!!row&&!row?.stowed;
      for(const o of hands[a.side])o.visible=!!row&&!row?.stowed&&!row?.keepHand;
      if(!row)continue;
      if(row.stowed){hide(row.arm);for(const o of row.mesh??[])hide(o);continue;}
      const {upper,fore,wrist,tip,anatomy,rest}=a;
      [upper,fore,wrist].forEach((b,i)=>b.quaternion.copy(rest[i]));
      upper.updateWorldMatrix(true,true);
      const {anchor,arm,mesh,shape='open'}=row;
      const direction=anchor.position.clone().sub(new T.Vector3(a.side==='left'?-.20:.20,-.52,-.12));
      const palm=row.palm??anatomicalPalm(T,direction,new T.Vector3(0,-1,.22));
      const target=anchor.position.clone();
      const wristQ=cameraQ.clone().multiply(palm).multiply(anatomy.fromNative);
      const elbow=new T.Vector3(a.side==='left'?-1:1,-1,.19).applyQuaternion(cameraQ);
      poseFingers?.(avatar,a.side,shape,row.fingerWeight??1,row.fingerBlend);
      // Use the actual distal index or inner palm, never the wrist,
      // as the anchor to a screen, door lever or cabin grab handle.
      if(row.contact){
        const local=shape==='point'?wrist.worldToLocal(tip.getWorldPosition(new T.Vector3())):anatomy.grip.clone();
        const delta=local.multiply(wrist.getWorldScale(new T.Vector3()))
          .applyQuaternion(wristQ).applyQuaternion(cameraQ.clone().invert());
        target.lerp(row.contact.clone().sub(delta),row.weight??1);
      }
      let targetWorld=camera.localToWorld(target);
      if(row.contact&&specs.every(o=>o===row||!o.contact)&&row.weight>.05){
        // Move the shoulder support forward the small distance the actor
        // leans at a far monitor corner, rather than faking a longer arm.
        const at=upper.getWorldPosition(new T.Vector3());
        const canReach=at.distanceTo(fore.getWorldPosition(new T.Vector3()))+
          fore.getWorldPosition(new T.Vector3()).distanceTo(wrist.getWorldPosition(new T.Vector3()))-.018;
        const over=targetWorld.distanceTo(at)-canReach;
        if(over>.007){
          const leaning=camera.worldToLocal(targetWorld.clone()).sub(camera.worldToLocal(at))
            .setLength(Math.min(.195,over)*row.weight);
          avatar.position.add(leaning);avatar.updateWorldMatrix(true,true);
        }
      }
      if(row.planeNormal&&row.weight>.5){
        // If the arm reaches its limit, slide along the outside face of
        // the prop. A straight radial clamp would send it through the wall.
        const normal=row.planeNormal.clone().applyQuaternion(cameraQ).normalize();
        const shoulder=upper.getWorldPosition(v3(T)),mid=fore.getWorldPosition(v3(T));
        const limit=shoulder.distanceTo(mid)+mid.distanceTo(wrist.getWorldPosition(v3(T)))-.012;
        if(shoulder.distanceTo(targetWorld)>limit){
          const offset=shoulder.clone().sub(targetWorld).dot(normal);
          if(Math.abs(offset)<limit){
            const center=shoulder.clone().addScaledVector(normal,-offset);
            const tangent=targetWorld.sub(center).clampLength(0,Math.sqrt(limit**2-offset**2)*.991);
            targetWorld=center.add(tangent);
          }
        }
      }
      solveNativeArm(T,upper,fore,wrist,targetWorld,elbow);
      wrist.quaternion.copy(wrist.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(wristQ));
      wrist.updateWorldMatrix(true,true);
      for(const part of [...parts[a.side],...hands[a.side]])if(part.visible)part.updateMatrixWorld(true);
      hide(arm);
      if(!row.keepHand)for(const o of mesh??[])hide(o);
      if(row.keepHand||row.followAnchor){
        // Any existing calibrated grip or held prop uses the reachable
        // wrist instead of floating beyond the skinned sleeve.
        const position=camera.worldToLocal(wrist.getWorldPosition(new T.Vector3()));
        row.followAnchor?.(position.clone().sub(anchor.position));
        anchor.position.copy(position);
      }
    }
    return true;
  }
  return {pose,reset,group,dispose(){
    reset();group.removeFromParent();
    const skeletons=new Set();
    avatar.traverse(o=>{if(o.isSkinnedMesh)skeletons.add(o.skeleton);});
    for(const s of skeletons)s.dispose();
  }};
}
