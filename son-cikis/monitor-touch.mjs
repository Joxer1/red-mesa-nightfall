import {tapActionScore} from './player-action-score.mjs?v=1';
import {createReadyHand} from './ready-hand-rig.mjs?v=cartoon2';
import {createFirstPersonHand} from './first-person-hand.mjs?v=point2';

export const MONITOR_TOUCH=Object.freeze({duration:435,approach:158,release:245,tipOffset:Object.freeze([-.045,-.006,-.171])});
const validKind=k=>k==='cashier'||k==='depot';
const unit=n=>Number.isFinite(n)&&n>=0&&n<=1;
const smooth=t=>Math.max(0,Math.min(1,t))**2*(3-2*Math.max(0,Math.min(1,t)));

export function makeMonitorTouch(kind,uv){
  if(!validKind(kind)||!unit(uv?.x)||!unit(uv?.y))return null;
  return {kind,u:Math.round(uv.x*1024)/1024,v:Math.round(uv.y*1024)/1024};
}
export function readMonitorTouch(packet){
  if(!validKind(packet?.kind)||!unit(packet.u)||!unit(packet.v))return null;
  return {kind:packet.kind,u:packet.u,v:packet.v};
}
export function monitorTouchPoint(THREE,screen,packet){
  const tap=readMonitorTouch(packet),p=screen?.geometry?.parameters;
  if(!tap||![p?.width,p?.height].every(n=>Number.isFinite(n)&&n>0&&n<4))return null;
  screen.updateWorldMatrix(true,false);
  const point=screen.localToWorld(new THREE.Vector3((tap.u-.5)*p.width,(tap.v-.5)*p.height,0));
  const normal=new THREE.Vector3(0,0,1).applyQuaternion(screen.getWorldQuaternion(new THREE.Quaternion())).normalize();
  return {point,normal};
}
export function checkoutScreenDistance(width,height,aspect,fov,viewportHeight){
  const tan=Math.tan(fov*Math.PI/360);
  // Only the physical POS reserves the caption strip; depot framing is unchanged.
  const captionMargin=54;
  const verticalFit=Number.isFinite(viewportHeight)&&viewportHeight>0
    ?Math.min(.87,Math.max(.25,1-2*captionMargin/viewportHeight)):.87;
  return Math.max(height/(2*tan*verticalFit),width/(2*tan*Math.max(.45,aspect)*.89));
}
export function monitorTouchFrame(elapsedMs){
  if(!Number.isFinite(elapsedMs)||elapsedMs<0||elapsedMs>=MONITOR_TOUCH.duration)return null;
  const {duration,approach,release}=MONITOR_TOUCH;
  const {amount}=tapActionScore(elapsedMs/duration,approach/duration,release/duration);
  return {amount,contact:elapsedMs>=approach&&elapsedMs<=release};
}
/** Aim diagonally to expose the whole index in screen space rather than its knuckle end-on. */
function pointingOrientation(THREE,hand,normal,up,across){
  const inward=normal.clone().negate().normalize().addScaledVector(up,.39).addScaledVector(across,-.76).normalize();
  const inverse=hand.userData?.indexAxis??new THREE.Vector3(0,0,-1);
  const aim=new THREE.Quaternion().setFromUnitVectors(inverse,inward);
  const palmUp=new THREE.Vector3(0,1,0).applyQuaternion(aim);
  const flatUp=up.clone().addScaledVector(inward,-up.dot(inward)).normalize();
  palmUp.addScaledVector(inward,-palmUp.dot(inward)).normalize();
  // A small roll shows the thumb and the folded fingers on the near edge.
  const roll=Math.atan2(inward.dot(palmUp.clone().cross(flatUp)),palmUp.dot(flatUp))+.15;
  return aim.premultiply(new THREE.Quaternion().setFromAxisAngle(inward,roll));
}
function presentedFingerPad(THREE,hand,normal,pointing,scale){
  const tip=hand.userData?.contactTip?.clone()??new THREE.Vector3(...MONITOR_TOUCH.tipOffset);
  const test=tip.clone();
  let closest=test.multiply(scale).applyQuaternion(pointing).dot(normal);
  for(const local of hand.userData?.padSurface??[]){
    const depth=test.copy(local).multiply(scale).applyQuaternion(pointing).dot(normal);
    if(depth<closest){tip.copy(local);closest=depth;}
  }
  return tip.multiply(scale).applyQuaternion(pointing);
}
export function poseFirstPersonMonitorTouch(THREE,{hands,camera,point,normal,frame}){
  if(!hands?.rightTapHand||!camera||!point||!normal||!frame?.amount)return false;
  const anchor=hands.rightAnchor,hand=hands.rightTapHand;
  camera.updateWorldMatrix(true,false);
  const cameraInverse=camera.getWorldQuaternion(new THREE.Quaternion()).invert();
  const screenNormal=normal.clone().applyQuaternion(cameraInverse).normalize();
  const actualPoint=camera.worldToLocal(point.clone().addScaledVector(normal,.004));
  if(actualPoint.z>=-camera.near||actualPoint.lengthSq()>9)return false;
  const aim=pointingOrientation(THREE,hand,screenNormal,new THREE.Vector3(0,1,0),new THREE.Vector3(1,0,0));
  const wrist=actualPoint.sub(presentedFingerPad(THREE,hand,screenNormal,aim,hand.scale));
  const rest=anchor.position.clone();
  anchor.position.lerp(wrist,frame.amount);
  const tuck=Math.sin(frame.amount*Math.PI);
  anchor.position.x+=.035*tuck;
  anchor.position.y+=.061*tuck;
  anchor.position.z+=.025*tuck;
  anchor.quaternion.slerp(aim,Math.min(1,frame.amount*2.4));
  hand.visible=true;
  for(const key of ['rightOpenHand','rightGripHand','rightFist'])if(hands[key])hands[key].visible=false;
  if(hands.scannerRoot)hands.scannerRoot.visible=false;
  if(hands.scannerRig?.userData.scannerHand)hands.scannerRig.userData.scannerHand.visible=false;
  hands.nativeTap={point:actualPoint.clone().addScaledVector(screenNormal,.009),weight:frame.amount};
  const sleeve=hands.rightArm;
  if(sleeve?.geometry?.parameters?.height){
    const elbow=rest.add(new THREE.Vector3(.14,-.26,.20));
    const segment=anchor.position.clone().sub(elbow);
    sleeve.position.lerpVectors(elbow,anchor.position,.5);
    sleeve.scale.y=segment.length()/sleeve.geometry.parameters.height;
    if(segment.lengthSq()>1e-8)sleeve.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),segment.normalize());
  }
  return true;
}
function swing(THREE,bone,child,direction,amount){
  if(!bone||!child||direction.lengthSq()<1e-8)return;
  const old=child.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3()));
  if(old.lengthSq()<1e-10)return;
  const next=new THREE.Quaternion().setFromUnitVectors(old.normalize(),direction.clone().normalize())
    .multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
  if(bone.parent)next.premultiply(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
  bone.quaternion.slerp(next,amount);
  bone.updateWorldMatrix(true,true);
}
const remotePoseBackups=new WeakMap(),remotePresentingHand=new WeakMap();
export function restoreRemoteMonitorTouch(avatar){
  const backup=avatar&&remotePoseBackups.get(avatar);
  if(!backup)return;
  avatar.position.copy(backup.position);
  for(const [bone,rotation,scale] of backup.joints){bone.quaternion.copy(rotation);bone.scale.copy(scale);}
  const hand=remotePresentingHand.get(avatar);
  if(hand)hand.visible=false;
  remotePoseBackups.delete(avatar);
}
export function poseRemoteMonitorTouch(THREE,{avatar,bones,point,normal,frame,solveArm,skinMaterial}){
  if(!avatar||!bones||!point||!normal||!frame?.amount||!solveArm)return false;
  const upper=bones.rightarm||bones.rightArm,fore=bones.rightforearm||bones.rightFore,hand=bones.righthand||bones.rightHand;
  const chain=['1','2','3','4'].map(n=>bones['righthandindex'+n]);
  const hasFingers=Boolean(chain[0]&&chain[1]);
  if(!upper||!fore||!hand||!hasFingers&&!skinMaterial)return false;
  const jointList=new Set([upper,fore,hand,...chain.filter(Boolean)]);
  for(const digit of ['middle','ring','pinky'])
    for(let i=1;i<=3;i++){const bone=bones['righthand'+digit+i];if(bone)jointList.add(bone);}
  remotePoseBackups.set(avatar,{position:avatar.position.clone(),
    joints:[...jointList].map(bone=>[bone,bone.quaternion.clone(),bone.scale.clone()])});
  avatar.updateWorldMatrix(true,true);
  const direction=normal.clone().negate().normalize();
  const anchor=new THREE.Vector3();
  let length=0,previous=hand;
  for(const joint of chain){
    if(!joint)break;
    length+=previous.getWorldPosition(anchor).distanceTo(joint.getWorldPosition(new THREE.Vector3()));
    previous=joint;
  }
  length=Math.min(.24,Math.max(.06,length+(chain[3]?0:.012)));
  const displayScale=.74;
  const wrist=point.clone().addScaledVector(normal,.004);
  let pointing=null;
  let shown=remotePresentingHand.get(avatar);
  if(!hasFingers&&!shown){
    shown=createReadyHand(THREE,'right','tap')??createFirstPersonHand(THREE,skinMaterial,'right','tap');
    shown.castShadow=false;shown.receiveShadow=false;shown.visible=false;
    avatar.add(shown);remotePresentingHand.set(avatar,shown);
  }
  if(hasFingers)wrist.addScaledVector(normal,length);
  else{
    pointing=pointingOrientation(THREE,shown,normal,new THREE.Vector3(0,1,0),
      new THREE.Vector3(0,1,0).cross(normal).normalize());
    wrist.sub(presentedFingerPad(THREE,shown,normal,pointing,new THREE.Vector3().setScalar(displayScale)));
  }
  // Cameras sit farther back to frame the larger display. An observer
  // sees the reach transfer weight in the floor plane, not a floating body.
  const shoulder=upper.getWorldPosition(new THREE.Vector3());
  const elbow=fore.getWorldPosition(new THREE.Vector3()),restWrist=hand.getWorldPosition(new THREE.Vector3());
  const reach=shoulder.distanceTo(elbow)+elbow.distanceTo(restWrist)-.021;
  const reachRay=wrist.clone().sub(shoulder),height=reachRay.y;
  reachRay.y=0;
  const reachableFlat=Math.sqrt(Math.max(.008,reach*reach-height*height));
  const lean=Math.min(.62,Math.max(0,reachRay.length()-reachableFlat))*frame.amount;
  if(lean>.001&&avatar.parent){
    const moved=avatar.getWorldPosition(new THREE.Vector3()).addScaledVector(reachRay.normalize(),lean);
    avatar.position.copy(avatar.parent.worldToLocal(moved));
    avatar.updateWorldMatrix(true,true);
  }
  solveArm(avatar,upper,fore,hand,wrist,frame.amount,1);
  if(!hasFingers){
    // Shipped Poly Molly wrists have no digit bones. Reuse the existing
    // pointed hand pose at its wrist and fold the native hand into its
    // join for the brief presentation, just as held props attach to a rig.
    const visible=frame.amount>.1;
    shown.visible=visible;
    if(visible){
      shown.position.copy(avatar.worldToLocal(hand.getWorldPosition(new THREE.Vector3())));
      shown.quaternion.copy(avatar.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(pointing));
      const worldScale=avatar.getWorldScale(new THREE.Vector3());
      shown.scale.set(displayScale/worldScale.x,displayScale/worldScale.y,displayScale/worldScale.z);
      hand.scale.multiplyScalar(.015);
      hand.updateWorldMatrix(true,true);
    }
    return true;
  }
  swing(THREE,hand,chain[0],direction,frame.amount);
  for(let i=0;i<chain.length-1;i++)swing(THREE,chain[i],chain[i+1],direction,frame.amount);
  // Curl the three remaining fingers under the palm without changing mesh or
  // rig proportions. Index joints remain extended towards the active screen.
  const down=new THREE.Vector3(0,-1,0);
  for(const digit of ['middle','ring','pinky']){
    for(let i=1;i<=3;i++){
      const b=bones['righthand'+digit+i],c=bones['righthand'+digit+(i+1)];
      const wanted=direction.clone().multiplyScalar(i===1?.7:i===2?.13:-.55).addScaledVector(down,i===3?.65:1);
      swing(THREE,b,c,wanted,frame.amount*.9);
    }
  }
  return true;
}
