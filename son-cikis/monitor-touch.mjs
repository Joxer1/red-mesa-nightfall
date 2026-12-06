import {createReadyHand} from './ready-hand-rig.mjs?v=1';
import {createFirstPersonHand} from './first-person-hand.mjs?v=monitor-touch1';

export const MONITOR_TOUCH=Object.freeze({duration:370,approach:160,release:187,tipOffset:Object.freeze([-.045,-.006,-.171])});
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
export function monitorTouchFrame(elapsedMs){
  if(!Number.isFinite(elapsedMs)||elapsedMs<0||elapsedMs>=MONITOR_TOUCH.duration)return null;
  const {duration,approach,release}=MONITOR_TOUCH;
  const amount=elapsedMs<approach?smooth(elapsedMs/approach):elapsedMs<=release?1:smooth((duration-elapsedMs)/(duration-release));
  return {amount,contact:elapsedMs>=approach&&elapsedMs<=release};
}
/** Uses existing wrist anchor, sleeve and pointing variant of the existing hand. */
export function poseFirstPersonMonitorTouch(THREE,{hands,camera,point,normal,frame}){
  if(!hands?.rightTapHand||!camera||!point||!normal||!frame?.amount)return false;
  const anchor=hands.rightAnchor;
  const inward=normal.clone().negate().applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()).invert());
  if(inward.lengthSq()<.5)return false;
  const direction=inward.normalize(),actualPoint=point.clone().addScaledVector(normal,.003);
  const aim=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1),direction);
  // The displayed fingertip, not the wrist, is the point of contact.
  const fingertip=hands.rightTapHand.userData?.contactTip?.clone()??new THREE.Vector3(...MONITOR_TOUCH.tipOffset);
  const wrist=camera.worldToLocal(actualPoint).sub(fingertip.applyQuaternion(aim));
  if(wrist.z>-.15||wrist.z<-2.1||Math.abs(wrist.x)>1.4)return false;
  anchor.position.lerp(wrist,frame.amount);
  anchor.quaternion.slerp(aim,frame.amount);
  hands.rightTapHand.visible=true;
  for(const key of ['rightOpenHand','rightGripHand','rightFist'])if(hands[key])hands[key].visible=false;
  // Keep the held scanner from occluding the fingertip during the short tap.
  if(hands.scannerRoot)hands.scannerRoot.visible=false;
  if(hands.scannerRig?.userData.scannerHand)hands.scannerRig.userData.scannerHand.visible=false;
  const sleeve=hands.rightArm;
  if(sleeve?.geometry?.parameters?.height){
    const shoulder=new THREE.Vector3(.48,-.63,-.66);
    const segment=anchor.position.clone().sub(shoulder);
    sleeve.position.lerpVectors(shoulder,anchor.position,.5);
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
  const pointing=hasFingers?null:
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1),direction);
  const wrist=point.clone().addScaledVector(normal,.003);
  let shown=remotePresentingHand.get(avatar);
  if(!hasFingers&&!shown){
    shown=createReadyHand(THREE,'right','tap')??createFirstPersonHand(THREE,skinMaterial,'right','tap');
    shown.castShadow=false;shown.receiveShadow=false;shown.visible=false;
    avatar.add(shown);remotePresentingHand.set(avatar,shown);
  }
  if(hasFingers)wrist.addScaledVector(normal,length);
  else{
    const fingertip=shown.userData?.contactTip?.clone()??new THREE.Vector3(...MONITOR_TOUCH.tipOffset);
    wrist.sub(fingertip.multiplyScalar(displayScale).applyQuaternion(pointing));
  }
  // The seated torso follows the arm a little when the selected pixel is
  // beyond normal wrist reach. Correct in parent coordinates without
  // changing collision, base seat or underlying animation state.
  const shoulder=upper.getWorldPosition(new THREE.Vector3());
  const elbow=fore.getWorldPosition(new THREE.Vector3()),restWrist=hand.getWorldPosition(new THREE.Vector3());
  const reach=shoulder.distanceTo(elbow)+elbow.distanceTo(restWrist)-.035;
  const reachRay=wrist.clone().sub(shoulder);
  const lean=Math.min(.35,Math.max(0,reachRay.length()-reach))*frame.amount;
  if(lean>.001&&avatar.parent){
    const here=avatar.getWorldPosition(new THREE.Vector3());
    const moved=here.clone().addScaledVector(reachRay.normalize(),lean);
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
