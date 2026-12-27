import {windscreenMaterial} from './auto-glass.mjs?v=1';
import {registerMotor} from './toon-motors.mjs?v=glass1';
import {validatedTowVisual} from './red-car-recovery.mjs?v=fuel-tow1';

// Artist-authored tow truck, small fixed scene cost. All moving parts are
// from the GLB; the only extra drawable is a two-point animated cable.
export function createTowTruckView(THREE,root,{warmVisual=()=>{}}={}){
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
    const bounds=new THREE.Box3().setFromObject(model);
    registerMotor(carrier,'tow',{front:bounds.max.z,rear:-bounds.min.z});
    const pick=s=>model.getObjectByName(s);
    lift=pick('underlift');extension=pick('underlift_extension');boom=pick('boom');hook=pick('hook');
    for(const bone of [lift,extension,boom,hook])if(bone){bone.userData.basePosition=bone.position.clone();bone.userData.baseRotation=bone.rotation.clone();}
    wheels=['wheel_FL','wheel_FR','wheel_RL','wheel_RR'].map(pick).filter(Boolean);
    // Use the licensed painted geometry, but give the moving tow model
    // baked, softly quantized lighting. It looks modeled without introducing
    // a fresh PBR program when a truck first comes into view at night.
    model.updateWorldMatrix(true,true);
    const palette=new Map();
    const shadeDirection=new THREE.Vector3(-.42,.84,.33).normalize(),n=new THREE.Vector3();
    const matrix=new THREE.Matrix3();
    function paint(material){
      if(palette.has(material))return palette.get(material);
      if(material.name==='glass'){
        const pane=windscreenMaterial(THREE);palette.set(material,pane);return pane;
      }
      const glow=material.name==='beacon';
      const color=material.color.clone();
      if(!glow&&material.emissive?.getHex())color.lerp(material.emissive,.38);
      const m=new THREE.MeshBasicMaterial({name:material.name,color,side:material.side,
        vertexColors:!glow,toneMapped:!glow});
      if(glow)beacons.push({material:m,base:color.clone()});
      palette.set(material,m);return m;
    }
    model.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=false;o.receiveShadow=false;
      const a=o.geometry?.attributes?.normal;
      if(a&&o.material.name!=='beacon'){
        // Geometry can be instanced by more than one wheel or fixture.
        o.geometry=o.geometry.clone();
        const color=new Float32Array(a.count*3);
        matrix.getNormalMatrix(o.matrixWorld);
        for(let i=0;i<a.count;i++){
          n.set(a.getX(i),a.getY(i),a.getZ(i)).applyNormalMatrix(matrix);
          const dot=n.dot(shadeDirection);
          const light=dot<-.15?.49:dot<.37?.72:.95;
          color.fill(light,i*3,i*3+3);
        }
        o.geometry.setAttribute('color',new THREE.BufferAttribute(color,3));
      }
      if(o.material?.color&&!Array.isArray(o.material))o.material=paint(o.material);
    });
    // Compile with map lights and prepare visual resources in an idle slice;
    // hooking the cable later uses the same already-prepared line material.
    warmVisual(carrier,{urgent:true});warmVisual(cable,{urgent:true});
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
    const pulse=Math.sin(clock*14)>.1?1:.28;
    for(const {material,base} of beacons)material.color.copy(base).multiplyScalar(pulse);
    if(cable.visible){
      // These conversion helpers already refresh the ancestors they use.
      // Do not walk every carrier mesh to place a two-point cable.
      if(hook)root.worldToLocal(hook.getWorldPosition(anchor));
      else anchor.copy(carrier.localToWorld(holder.set(0,.83,-2.65))),root.worldToLocal(anchor);
      front.set(car.x+Math.sin(car.yaw)*2.08,.50+car.lift,car.z+Math.cos(car.yaw)*2.08);
      const attr=curve.attributes.position;
      attr.setXYZ(0,anchor.x,anchor.y,anchor.z);attr.setXYZ(1,front.x,front.y,front.z);attr.needsUpdate=true;
    }
  }
  return {install,update,carrier};
}
