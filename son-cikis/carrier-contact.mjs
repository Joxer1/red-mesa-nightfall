import {anatomicalPalm} from './native-arm-contact.mjs?v=1';

// Choose a real side wall, never the interior of an open stock carton.
// Angled boxes still use their own +X/-X or +Z/-Z face and flap clearance.
export function cartonSideContact(T,carton,viewer,side,{halfX=.46,halfZ=.36,height=.27,clearance=.064}={}){
  carton.updateWorldMatrix(true,false);
  const q=carton.getWorldQuaternion(new T.Quaternion());
  const local=viewer.clone().applyQuaternion(q.clone().invert());
  local.y=0;
  const normal=new T.Vector3(),p=new T.Vector3();
  if(Math.abs(local.x)>=Math.abs(local.z)){
    normal.x=Math.sign(local.x)||side;p.set(normal.x*halfX,height,0);
  }else{
    normal.z=Math.sign(local.z)||side;p.set(0,height,normal.z*halfZ);
  }
  const outward=normal.applyQuaternion(q).normalize();
  const surface=carton.localToWorld(p);
  const point=surface.clone().addScaledVector(outward,clearance);
  const t=new T.Vector3(0,.88,0);
  // Tilt the fingertips slightly away from the box, not through it.
  t.addScaledVector(outward,.13).normalize();
  return {point,surface,normal:outward,palm:anatomicalPalm(T,t,outward.clone().negate())};
}

export function shaftPalmContact(T,center,shaft,elbow,side){
  const up=shaft.clone().normalize(),sideNormal=elbow.clone().sub(center);
  sideNormal.addScaledVector(up,-sideNormal.dot(up));
  if(sideNormal.lengthSq()<.002)sideNormal.set(side==='right'?1:-1,0,0).addScaledVector(up,-up.x*(side==='right'?1:-1));
  sideNormal.normalize();
  const across=up.clone().multiplyScalar(side==='right'?1:-1);
  const back=across.clone().cross(sideNormal).normalize();
  const forward=back.clone().negate();
  // Include the rubber sleeve and a small skin pad on the near surface.
  const point=center.clone().addScaledVector(sideNormal,.026);
  return {point,palm:anatomicalPalm(T,forward,sideNormal.clone().negate())};
}

// The prop owns the grip sockets. Both sides rotate with the actual
// sandwich, and a tilted glass keeps the same grip below its rim.
export function homeItemContact(T,prop,key,side){
  const sign=side==='left'?-1:1,drink=key==='drink';
  const bounds=prop.userData.contactBounds;
  if(!drink&&bounds){
    // The sandwich is supported from below by the right palm. Aim the
    // fingers across the bun, with the left hand free for the wipe gesture.
    const center=bounds.getCenter(new T.Vector3());
    const normal=new T.Vector3(0,-1,0).transformDirection(prop.matrixWorld);
    const forward=new T.Vector3(-.55,0,-.83).transformDirection(prop.matrixWorld);
    center.y=bounds.min.y;
    center.z+=.014;
    const surface=prop.localToWorld(center);
    return {surface,normal,point:surface.clone().addScaledVector(normal,.046),
      palm:anatomicalPalm(T,forward,normal.clone().negate())};
  }
  const q=prop.getWorldQuaternion(new T.Quaternion());
  const outward=new T.Vector3(sign,0,0).applyQuaternion(q);
  const sideAt=prop.localToWorld(new T.Vector3(sign*(drink?.054:.09),drink?-.028:-.018,drink?.008:.026));
  const point=sideAt.addScaledVector(outward,drink?.014:.057);
  const forward=new T.Vector3(sign*.12,drink?.18:.89,drink?-.95:-.19).applyQuaternion(q);
  return {point,palm:anatomicalPalm(T,forward,outward.clone().negate())};
}

// Use actual sink and lip coordinates. Never translate an axis-aligned
// sink mark through a pitched camera or aim both palms at the same point.
export function washHandContact(T,sink,lips,forward,side,phase,transfer){
  const sign=side==='right'?1:-1,up=new T.Vector3(0,1,0);
  const n=forward.clone().setY(0).normalize();
  const lateral=n.clone().cross(up).normalize();
  const water=sink.clone().addScaledVector(up,.155).addScaledVector(n,-.09)
    .addScaledVector(lateral,sign*(.076+.017*Math.sin(phase*46+sign)));
  const cheek=lips.clone().addScaledVector(n,.039).addScaledVector(up,.05)
    .addScaledVector(lateral,sign*.079);
  const point=water.lerp(cheek,transfer);
  const toward=up.clone().lerp(n.clone().negate(),transfer);
  const aim=n.clone().lerp(up,transfer);
  return {point,palm:anatomicalPalm(T,aim,toward),shape:transfer>.45?'open':'cup'};
}
