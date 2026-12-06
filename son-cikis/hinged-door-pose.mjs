import {easeContact,manualDoorRetreatFrame,manualDoorSweepClear} from './rig-contact.mjs?v=door-grip1';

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
