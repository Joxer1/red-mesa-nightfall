import {validatedTowVisual} from './red-car-recovery.mjs?v=1';

// Artist-authored tow truck, small fixed scene cost. All moving parts are
// from the GLB; the only extra drawable is a two-point animated cable.
export function createTowTruckView(THREE,root){
  const carrier=new THREE.Group();
  carrier.name='Station roadside assistance tow truck';
  carrier.visible=false;root.add(carrier);
  const scale=.68;
  const anchor=new THREE.Vector3(),front=new THREE.Vector3(),holder=new THREE.Vector3();
  const curve=new THREE.BufferGeometry();
  curve.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3));
  const cable=new THREE.Line(curve,new THREE.LineBasicMaterial({color:0x30282b}));
  cable.name='Towing cable';cable.visible=false;cable.frustumCulled=false;root.add(cable);
  let model=null,lift=null,extension=null,boom=null,hook=null,beacons=[],wheels=[],active=null,lastX=0,lastZ=0,wheelTravel=0,clock=0;
  function install(gltf){
    model=gltf.scene;
    model.scale.setScalar(scale);
    carrier.add(model);
    const pick=s=>model.getObjectByName(s);
    lift=pick('underlift');extension=pick('underlift_extension');boom=pick('boom');hook=pick('hook');
    for(const bone of [lift,extension,boom,hook])if(bone){bone.userData.basePosition=bone.position.clone();bone.userData.baseRotation=bone.rotation.clone();}
    wheels=['wheel_FL','wheel_FR','wheel_RL','wheel_RR'].map(pick).filter(Boolean);
    model.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=false;o.receiveShadow=false;
      if(o.material?.name==='beacon'){o.material=o.material.clone();beacons.push(o.material);}
    });
    return carrier;
  }
  function update(dt,raw,car,guest){
    const state=validatedTowVisual(raw);
    carrier.visible=Boolean(model&&state);
    cable.visible=Boolean(carrier.visible&&(state.stage==='hook'||state.stage==='carry'||state.stage==='release')&&state.loading>.07);
    if(!carrier.visible){active=null;return;}
    const snap=active!==state.id;
    const t=!guest||snap?1:1-Math.exp(-17*Math.max(dt,0));
    const spin=state.stage==='arrive'?-1:1;
    carrier.position.x+=(state.x-carrier.position.x)*t;
    carrier.position.z+=(state.z-carrier.position.z)*t;
    const d=state.yaw-carrier.rotation.y;
    carrier.rotation.y+=Math.atan2(Math.sin(d),Math.cos(d))*t;
    if(snap){lastX=carrier.position.x;lastZ=carrier.position.z;wheelTravel=0;}
    wheelTravel+=spin*Math.hypot(carrier.position.x-lastX,carrier.position.z-lastZ);
    lastX=carrier.position.x;lastZ=carrier.position.z;active=state.id;
    for(const wheel of wheels)wheel.rotation.x=wheelTravel/.31;
    const f=state.loading;
    if(lift)lift.rotation.x=lift.userData.baseRotation.x-.29*f;
    if(extension)extension.position.z=extension.userData.basePosition.z-.54*f;
    if(boom)boom.rotation.x=boom.userData.baseRotation.x+.17*f;
    if(hook)hook.position.y=hook.userData.basePosition.y-.33*f;
    clock+=Math.max(0,dt);
    for(const mat of beacons)mat.emissiveIntensity=Math.sin(clock*14)>.1?2.2:.35;
    if(cable.visible){
      carrier.updateWorldMatrix(true,true);
      root.updateWorldMatrix(true,false);
      if(hook)root.worldToLocal(hook.getWorldPosition(anchor));
      else anchor.copy(carrier.localToWorld(holder.set(0,.83,-2.65))),root.worldToLocal(anchor);
      front.set(car.x+Math.sin(car.yaw)*2.08,.50+car.lift,car.z+Math.cos(car.yaw)*2.08);
      const attr=curve.attributes.position;
      attr.setXYZ(0,anchor.x,anchor.y,anchor.z);attr.setXYZ(1,front.x,front.y,front.z);attr.needsUpdate=true;
    }
  }
  return {install,update,carrier};
}
