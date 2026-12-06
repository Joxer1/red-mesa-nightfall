import {MOP_GRIPS,MOP_RANGES} from './mop-cleaning.mjs?v=cmu1';

const HALF_WIDTH=MOP_RANGES.padWidth/2, HALF_DEPTH=MOP_RANGES.padDepth/2;
export function buildSpongeMop(T,model){
  const root=new T.Group(),head=new T.Group(),shaft=new T.Group();
  root.name='Shared hinged floor sponge mop';
  head.name='Sponge and roller · floor-contact hinge';
  shaft.name='Independently articulated mop shaft';
  root.add(head,shaft);shaft.position.y=.076;
  const clone=name=>(model.getObjectByName(name)||model.getObjectByProperty('name',name.replace(/ /g,'_')))?.clone(true);
  const skin=clone('Wide absorbent sponge'),clamp=clone('Mop head clamp'),roller=clone('Squeeze roller');
  const tube=clone('Mop handle'),grip=clone('Rubber hand grip'),lever=clone('Squeeze control lever');
  if(!skin||!tube||!grip||!roller||!clamp||!lever)return null;
  const headScale=MOP_RANGES.padWidth/.28;
  head.scale.set(headScale,1,MOP_RANGES.padDepth/.075);head.add(skin,clamp,roller);
  tube.rotation.set(0,0,0);tube.position.set(0,.644,0);tube.scale.set(1.15,1.157,1.15);shaft.add(tube);
  const top=grip.clone(),lower=grip.clone();
  for(const [mesh,seat] of [[top,MOP_GRIPS.right],[lower,MOP_GRIPS.left]]){
    mesh.rotation.set(0,0,0);mesh.position.set(0,seat,0);
    mesh.scale.setScalar(MOP_RANGES.shaftRadius/.015);
    shaft.add(mesh);
  }
  top.name='Upper padded mop grip';lower.name='Lower padded mop grip';
  lever.position.set(0,.52,.040);shaft.add(lever);
  root.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=true;}});
  // Sample the actual bottom corners and shaft cap for sideways drops.
  const samples=[];
  for(const x of [-HALF_WIDTH,0,HALF_WIDTH])for(const z of [-HALF_DEPTH,0,HALF_DEPTH])samples.push(new T.Vector3(x,0,z));
  samples.push(new T.Vector3(0,1.38,0));
  root.userData.floorSamples=samples;
  return {root,head,shaft,skin,top,lower,lever};
}

// Same frame for the owner's cockpit view and for all remote player rigs.
// The finger model uses a horizontal cylinder along local X, and (-Z)
// extends away from the wrist. Both grasps are mirrored with proper rotation.
export function mopHandFrame(T,shaft,center,elbow,side,gripCenter){
  const axis=shaft.clone().normalize().multiplyScalar(side==='right'?1:-1);
  const back=elbow.clone().sub(center);
  back.addScaledVector(axis,-back.dot(axis));
  if(back.lengthSq()<1e-7){
    back.set(0,0,1).addScaledVector(axis,-axis.z);
    if(back.lengthSq()<1e-7)back.set(1,0,0).addScaledVector(axis,-axis.x);
  }
  back.normalize();
  const up=back.clone().cross(axis).normalize();
  const rotation=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(axis,up,back));
  const wrist=center.clone().sub(new T.Vector3(...gripCenter).applyQuaternion(rotation));
  return {wrist,rotation};
}
