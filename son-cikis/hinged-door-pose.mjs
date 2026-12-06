import {easeContact,manualDoorRetreatFrame,manualDoorSweepClear} from './rig-contact.mjs?v=lever2';

const LEVER_REACH=.067, LEVER_ROTATION=.63;
export function createHingedDoorLevers(T,leaf,[x,y,z],scale=1){
  const material=new T.MeshStandardMaterial({color:0xcfa96d,roughness:.42,metalness:.45});
  const box=(parent,w,h,d,px,py,pz)=>{
    const part=new T.Mesh(new T.BoxGeometry(w*scale,h*scale,d*scale),material);
    part.position.set(px,py,pz);parent.add(part);
  };
  const levers=[-1,1].map(side=>{
    const pivot=new T.Group();
    pivot.name='Hinged door lever';
    pivot.position.set(x+LEVER_REACH*scale,y,side*z);
    leaf.add(pivot);
    box(leaf,.061,.102,.018,x+LEVER_REACH*scale,y,side*(z-.039*scale));
    box(pivot,.040,.043,.065,0,0,-side*.024*scale);
    box(pivot,.14,.028,.034,-LEVER_REACH*scale,0,0);
    return pivot;
  });
  return {setPress(amount){for(const pivot of levers)pivot.rotation.z=LEVER_ROTATION*amount;}};
}

export function hingedDoorCoordinates(THREE,leaf,{base=0,angle,span,grab,leverScale=1},side,progress,press=0){
  const parent=leaf.parent;
  parent.updateWorldMatrix(true,false);
  const theta=base+angle*progress,c=Math.cos(theta),s=Math.sin(theta);
  const local=(x,y,z)=>parent.localToWorld(new THREE.Vector3(
    leaf.position.x+c*x+s*z,leaf.position.y+y,leaf.position.z-s*x+c*z));
  const hinge=local(0,0,0),tip=local(span,0,0);
  const leverAngle=LEVER_ROTATION*press;
  const x=grab[0]+LEVER_REACH*leverScale*(1-Math.cos(leverAngle)),y=grab[1]-LEVER_REACH*leverScale*Math.sin(leverAngle);
  const center=local(x,y,grab[2]*side);
  const outward=local(x,y,(grab[2]+.1)*side).sub(center).normalize();
  const top=local(x-.1*Math.sin(leverAngle),y+.1*Math.cos(leverAngle),grab[2]*side).sub(center).normalize();
  return {hinge,tip,center,outward,top,palmPoint:center.clone().addScaledVector(top,.019)};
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
