import {buildRouteWheelRig,createRouteWheelMotion} from './route-wheel-visual.mjs';
import {windscreenMaterial} from './auto-glass.mjs?v=1';
import {registerMotor} from './toon-motors.mjs?v=vehicle-rig2';
import {gameAudioDestination} from './game-master-audio.mjs?v=1';
import {PATROL_BODY_SIZE, PATROL_SEAT_MARKS, PATROL_ENTER_MS, PATROL_EXIT_MS, patrolSeatFrame, splitPatrolGlass} from './patrol-seating.mjs?v=1';
import {createVehicleLampRig} from './vehicle-arrival.mjs?v=1';
// Staged, host-owned police arrival. Forward is +Z in the vehicle group.
const clamp=(n,min=0,max=1)=>Math.max(min,Math.min(max,n));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const settle=t=>t*t*(2-t);
const inbound=[[39,32.65],[26,32.65],[19.1,31.1],[16.1,28.4],[14.2,24.2],
  [10,21.6],[7.3,17],[5.8,12.6],[4.4,9.7],[2.9,8.65],[.95,8.65]];
const outbound=[[.95,8.65],[-2,8.65],[-6,10.1],[-9,14.2],[-11.8,19.4],
  [-13.5,25.2],[-14.5,30],[-17.7,32.65],[-25,32.65],[-36.5,32.65]];
export const POLICE_TIMING=Object.freeze({arrive:5650,exit:PATROL_EXIT_MS,enter:PATROL_ENTER_MS,leave:5600});

// A map owns the route geometry, not a particular response. Warm both curves'
// arc-length tables before any arrest/citation dispatch needs to sample them.
const routesByThree=new WeakMap();
export function primePoliceDispatchRoute(THREE,position,rotation){
  const cached=routesByThree.get(THREE);
  if(cached&&cached.x===position.x&&cached.z===position.z&&cached.rotation===rotation)return cached;
  const c=Math.cos(rotation),s=Math.sin(rotation);
  const toPoint=([x,z])=>new THREE.Vector3(position.x+x*c+z*s,.025,position.z-x*s+z*c);
  const make=pts=>new THREE.CatmullRomCurve3(pts.map(toPoint),false,'centripetal');
  const inboundRoute=make(inbound),outboundRoute=make(outbound);
  inboundRoute.getLengths?.();outboundRoute.getLengths?.();
  const routes={x:position.x,z:position.z,rotation,inboundRoute,outboundRoute};
  routesByThree.set(THREE,routes);
  return routes;
}
export function createPoliceDispatch(THREE,position,rotation,now){
  const {inboundRoute,outboundRoute}=primePoliceDispatchRoute(THREE,position,rotation);
  const p=new THREE.Vector3(),d=new THREE.Vector3();
  function sample(path,t){
    path.getPointAt(clamp(t),p);path.getTangentAt(clamp(t),d);
    return {x:p.x,z:p.z,yaw:Math.atan2(d.x,d.z)};
  }
  const park=sample(inboundRoute,1);
  // Four fixed local anchors keep both doors and their actor transitions together.
  const at=(x,z)=>new THREE.Vector3(park.x+x*Math.cos(park.yaw)+z*Math.sin(park.yaw),.15,
    park.z-x*Math.sin(park.yaw)+z*Math.cos(park.yaw));
  const dm=PATROL_SEAT_MARKS.driver,rm=PATROL_SEAT_MARKS.rear;
  const anchors={driverDoor:at(dm.outsideX,dm.doorZ),driverSeat:at(dm.x,dm.z),rearDoor:at(rm.outsideX,rm.doorZ),rearSeat:at(rm.x,rm.z)};
  const unit={mode:'incoming',phaseAt:now,progress:0,park,anchors,x:park.x,z:park.z,yaw:park.yaw};
  const doors={driver:0,rear:0};
  return Object.assign(unit,{
    doors,
    set(mode,time){this.mode=mode;this.phaseAt=time;this.progress=0;},
    step(delta){
      const ms=1000*Math.max(0,delta);
      const duration=this.mode==='incoming'?POLICE_TIMING.arrive:this.mode==='departing'?POLICE_TIMING.leave:0;
      if(duration){
        this.progress=clamp(this.progress+ms/duration);
        Object.assign(this,this.mode==='incoming'?sample(inboundRoute,settle(this.progress)):
          sample(outboundRoute,this.progress*this.progress*(2-this.progress)));
      }else Object.assign(this,park);
      return this.progress>=1;
    },
    snapshot(now){
      const age=Math.max(0,now-this.phaseAt);
      const outside=this.mode==='officer-exit';
      // Hinge closes once the officer has cleared the sill.
      const opening=outside?patrolSeatFrame('exit','driver',age).door:0;
      return {x:this.x,z:this.z,yaw:this.yaw,mode:this.mode,age,
        driverDoor:outside?opening:clamp(doors.driver),rearDoor:clamp(doors.rear)};
    }
  });
}
export function policeTransition(ageMs,delayMs=0,spanMs=700){
  return smooth((ageMs-delayMs)/spanMs);
}
export function policeBeacon(phaseMs){
  const t=((phaseMs%830)+830)%830;
  const pulse=n=>n>=0&&n<105?Math.sin(Math.PI*n/105)**.5:0;
  return {red:Math.max(pulse(t),pulse(t-152)),blue:Math.max(pulse(t-416),pulse(t-568))};
}
export function createPoliceSirenSamples(sampleRate){
  const duration=2.4,buffer=new Float32Array(Math.round(duration*sampleRate));
  // Smooth loop: phase incorporates an integer number of base periods.
  const mean=730,sweep=235,w=2*Math.PI/duration;
  for(let i=0;i<buffer.length;i++){
    const t=i/sampleRate,phase=2*Math.PI*(mean*t+sweep*(1-Math.cos(w*t))/w);
    const tremolo=.92+.08*Math.sin(2*Math.PI*10*t);
    buffer[i]=tremolo*(Math.sin(phase)*.58+Math.sin(phase*2)*.17+Math.sin(phase*3)*.062);
  }
  return buffer;
}
const sirenBuffers=new WeakMap();
export function warmPoliceSiren(context){
  if(!context?.createBuffer)return null;
  if(sirenBuffers.has(context))return sirenBuffers.get(context);
  const sampleRate=24000; // Maximum overtone is below 3 kHz; browser resamples on playback.
  const wave=createPoliceSirenSamples(sampleRate),buffer=context.createBuffer(1,wave.length,sampleRate);
  buffer.copyToChannel(wave,0);sirenBuffers.set(context,buffer);
  return buffer;
}
const patrolUrl=new URL('./assets/police/patrol-kenney.glb?v=1',import.meta.url).href;
let patrolScene=null,patrolLoad=null;
function preloadPatrol(){
  if(patrolLoad)return patrolLoad;
  patrolLoad=import('three/addons/loaders/GLTFLoader.js')
    .then(({GLTFLoader})=>new GLTFLoader().loadAsync(patrolUrl))
    .then(gltf=>{patrolScene=gltf.scene;return patrolScene;})
    .catch(()=>null); // Keep the schematic fallback if the local asset is unavailable.
  return patrolLoad;
}
if(typeof window!=='undefined'&&typeof document!=='undefined'){
  // Prefetch without blocking the first load or parsing a 3D model in Node tests.
  if(window.requestIdleCallback)window.requestIdleCallback(preloadPatrol,{timeout:2300});
  else window.setTimeout(preloadPatrol,1350);
}
function policeLivery(THREE){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  ctx.fillStyle='#122238';ctx.fillRect(0,72,512,45);
  ctx.fillStyle='#edebab';ctx.fillRect(0,76,512,4);ctx.fillRect(0,109,512,4);
  ctx.font='900 66px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#14223a';ctx.fillText('POLİS',262,41);
  ctx.fillStyle='#e9edef';ctx.font='800 21px sans-serif';ctx.fillText('RED MESA  •  07',262,97);
  const shield=new Path2D('M40 23 L76 17 L106 22 L103 54 Q92 70 73 77 Q52 71 43 55 Z');
  ctx.fillStyle='#1c3450';ctx.fill(shield);
  ctx.strokeStyle='#b9a467';ctx.lineWidth=4;ctx.stroke(shield);
  ctx.fillStyle='#f5d888';ctx.font='26px sans-serif';ctx.fillText('★',73,46);
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;return tex;
}
export function createPoliceResponseVisual(THREE,{root,camera,getAudioContext,mobile=false,warmVisual=()=>{}}){
  const group=new THREE.Group();group.name='Red Mesa police response – patrol car';root.add(group);group.visible=false;
  registerMotor(group,'patrol');
  const placeholder=new THREE.Group();placeholder.name='Police patrol fallback';group.add(placeholder);
  const paint=new THREE.MeshStandardMaterial({color:0xe8ebed,roughness:.46,metalness:.20});
  const navy=new THREE.MeshStandardMaterial({color:0x131e35,roughness:.48,metalness:.23});
  const glass=new THREE.MeshStandardMaterial({color:0x8eafbd,transparent:true,opacity:.24,depthWrite:false,roughness:.31,metalness:.18,side:THREE.DoubleSide});
  const matte=new THREE.MeshStandardMaterial({color:0x17191c,roughness:.9});
  const wheels=new THREE.MeshStandardMaterial({color:0x87939b,roughness:.4,metalness:.52});
  const head=new THREE.MeshStandardMaterial({color:0xffeeca,emissive:0xffe9a3,emissiveIntensity:1.35});
  const tail=new THREE.MeshStandardMaterial({color:0xff532a,emissive:0xef3017,emissiveIntensity:.85});
  const red=new THREE.MeshStandardMaterial({color:0xc71926,emissive:0xff0d18,emissiveIntensity:.3});
  const blue=new THREE.MeshStandardMaterial({color:0x173abd,emissive:0x2657ff,emissiveIntensity:.3});
  const shape=(geometry,mat,x,y,z,parent=placeholder)=>{
    const mesh=new THREE.Mesh(geometry,mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  };
  const box=(w,h,l,mat,x,y,z,parent)=>shape(new THREE.BoxGeometry(w,h,l),mat,x,y,z,parent);
  box(1.86,.29,4.28,navy,0,.39,0);
  box(1.91,.37,4.19,paint,0,.66,.01);
  box(1.81,.18,1.54,paint,0,.91,1.34);
  box(1.76,.13,1.08,paint,0,.88,-1.56);
  // The fallback must also reveal its occupants; only windscreen planes and
  // thin pillars, never a solid glass box through the seats.
  for(const x of [-.71,.71])for(const z of [-.88,.68])
    box(.058,.61,.06,navy,x,1.13,z);
  for(const [z,angle] of [[.69,-.57],[-.89,.47]]){
    const window=box(1.51,.55,.085,glass,0,1.13,z);
    window.rotation.x=angle;
  }
  box(1.57,.125,1.46,paint,0,1.45,-.17);
  box(1.67,.11,.14,matte,0,.71,2.19);
  box(1.85,.14,.21,navy,0,.36,2.19);
  box(1.84,.14,.22,navy,0,.36,-2.2);
  box(.39,.105,.04,paint,0,.51,-2.29);
  for(const side of [-1,1]){
    box(.33,.17,.075,head,side*.685,.72,2.17);
    box(.28,.13,.08,tail,side*.72,.69,-2.15);
  }
  const liveryTexture=policeLivery(THREE);
  const labelMat=liveryTexture?new THREE.MeshBasicMaterial({map:liveryTexture,transparent:true,depthWrite:false}):null;
  const doors=[];
  for(const side of [-1,1])for(const z of [1.05,-.10]){
    const pivot=new THREE.Group();pivot.position.set(side*.963,.885,z);placeholder.add(pivot);
    box(.092,.43,1.073,paint,-side*.015,-.05,-.535,pivot);
    box(.092,.107,1.073,navy,-side*.013,-.215,-.535,pivot);
    box(.056,.348,.97,glass,-side*.055,.333,-.505,pivot);
    box(.054,.046,.95,navy,-side*.055,.518,-.535,pivot);
    box(.045,.07,.16,navy,side*.046,.14,-.745,pivot);
    if(labelMat&&z===1.05){
      const logo=shape(new THREE.PlaneGeometry(.925,.233),labelMat,side*.035,.006,-.505,pivot);
      logo.rotation.y=side*Math.PI/2;
    }
    if(side===-1)doors.push({pivot,front:z===1.05});
  }
  const tyres=[],tyreGeom=new THREE.CylinderGeometry(.35,.35,.225,14),capGeom=new THREE.CylinderGeometry(.186,.186,.239,10);
  for(const side of [-1,1])for(const z of [-1.427,1.427]){
    const hub=new THREE.Group();hub.position.set(side*.934,.345,z);hub.name='wheel-'+(z>0?'front':'back')+'-'+(side>0?'left':'right');placeholder.add(hub);
    const tyre=shape(tyreGeom,matte,0,0,0,hub),cap=shape(capGeom,wheels,0,0,0,hub);
    tyre.rotation.z=cap.rotation.z=Math.PI/2;
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3;
      const spoke=box(.026,.16,.039,navy,side*.13,Math.cos(a)*.08,Math.sin(a)*.08,hub);
      spoke.rotation.x=a;
    }
    tyres.push(hub);
  }
  box(1.13,.07,.29,navy,0,1.537,-.135);
  box(.54,.16,.29,red,-.285,1.617,-.135);box(.54,.16,.29,blue,.285,1.617,-.135);
  box(.055,.16,.29,paint,0,1.617,-.135);
  const fallbackWheelRig=buildRouteWheelRig(THREE,placeholder,.35),wheelMotion=createRouteWheelMotion();
  const lamps=mobile?null:createVehicleLampRig(THREE,group);
  const redLight=lamps?.add(new THREE.PointLight(0xff2738,0,7,1.8));
  const blueLight=lamps?.add(new THREE.PointLight(0x386bff,0,7,1.8));
  const lampPowers=[0,0];
  if(redLight){redLight.position.set(-.3,1.56,-.15);blueLight.position.set(.3,1.56,-.15);}
  let authored=null;
  function installPatrol(asset){
    if(!asset||authored)return;
    const model=asset.clone(true);model.name='Kenney police patrol (Car Kit 3.1, CC0)';
    const front=model.getObjectByName('PoliceDriverDoor'),rear=model.getObjectByName('PoliceRearDoor');
    const redLens=model.getObjectByName('PoliceBeaconRed'),blueLens=model.getObjectByName('PoliceBeaconBlue');
    if(!front||!rear||!redLens||!blueLens)return;
    const bounds=new THREE.Box3().setFromObject(model), size=bounds.getSize(new THREE.Vector3());
    if(size.x<=0||size.y<=0||size.z<=0)return;
    // Match the original collision box and boarding points instead of letting
    // the toy-sized upstream asset alter any gameplay geometry.
    const fitted=new THREE.Group();fitted.name='Ground-aligned authored police car';
    fitted.scale.set(PATROL_BODY_SIZE.x/size.x,PATROL_BODY_SIZE.y/size.y,PATROL_BODY_SIZE.z/size.z);
    const center=bounds.getCenter(new THREE.Vector3());
    model.position.set(-center.x,-bounds.min.y,-center.z);
    fitted.add(model);group.add(fitted);
    function authorDecal(parent,x,y,z,yaw){
      if(!labelMat)return;
      const decal=shape(new THREE.PlaneGeometry(.55,.139),labelMat,x,y,z,parent);
      decal.rotation.y=yaw;
    }
    authorDecal(front,-.013,-.184,-.308,-Math.PI/2);
    const body=model.getObjectByName('body');
    [front,rear].forEach(mesh=>splitPatrolGlass(THREE,mesh,glass));
    splitPatrolGlass(THREE,body,windscreenMaterial(THREE));
    if(body){
      authorDecal(body,.562,.436,.206,Math.PI/2);
      // The outside-only source mesh reveals its cabin when a door is opened.
      // Add compact interior seats, floor and steering wheel behind the sill.
      const floorBox=box(1.03,.044,1.44,matte,0,.064,-.105,body);
      floorBox.name='Patrol cabin floor';
      const seatMat=new THREE.MeshStandardMaterial({color:0x273141,roughness:.95});
      for(const x of [-.32,.30]){
        const frontSeat=box(.32,.092,.34,seatMat,x,.236,.096,body);frontSeat.name='Patrol front seat cushion';
        const back=box(.31,.36,.079,seatMat,x,.415,-.09,body);back.rotation.x=-.13;
      }
      const bench=box(.89,.086,.29,seatMat,0,.231,-.526,body);bench.name='Patrol rear seat cushion';
      const rearBack=box(.88,.32,.095,seatMat,0,.39,-.689,body);rearBack.rotation.x=-.15;
      const steering=shape(new THREE.TorusGeometry(.101,.016,6,12),matte,-.31,.535,.416,body);
      steering.rotation.x=-.24;
    }
    redLens.material=redLens.material.clone();blueLens.material=blueLens.material.clone();
    redLens.material.emissive.setHex(0xff0d18);blueLens.material.emissive.setHex(0x2657ff);
    if(redLight){redLight.position.set(.35,1.53,.16);blueLight.position.set(-.35,1.53,.16);}
    placeholder.visible=false;
    authored={front,rear,redLens,blueLens,wheelRig:buildRouteWheelRig(THREE,model,.35)};
    warmVisual(fitted,{urgent:true});
  }
  if(patrolScene)installPatrol(patrolScene);
  else {warmVisual(placeholder,{urgent:true});void preloadPatrol().then(installPatrol);}
  const camPos=new THREE.Vector3(),camRot=new THREE.Quaternion(),right=new THREE.Vector3();
  let siren=null,lastAt=null,shown=false,lastSirenContext=null;
  function stop(){
    if(!siren)return;
    try{siren.source.stop();siren.source.disconnect();siren.gain.disconnect();siren.pan?.disconnect();}catch{}
    siren=null;
  }
  function updateSiren(enabled,x,z,age){
    const context=getAudioContext?.();
    if(!enabled||!context||context.state!=='running'){stop();return;}
    if(lastSirenContext!==context){stop();lastSirenContext=context;}
    try{
      camera.getWorldPosition(camPos);camera.getWorldQuaternion(camRot);
      const dx=x-camPos.x,dz=z-camPos.z,distance=Math.hypot(dx,dz);
      if(distance>=69){stop();return;}
      if(!siren){
        const buffer=warmPoliceSiren(context);
        if(!buffer)return;
        const source=context.createBufferSource(),gain=context.createGain(),pan=context.createStereoPanner?.();
        source.buffer=buffer;source.loop=true;source.connect(gain);
        if(pan){gain.connect(pan);pan.connect(gameAudioDestination(context));}else gain.connect(gameAudioDestination(context));
        gain.gain.value=0;source.start(0,(age*.001)%buffer.duration);siren={source,gain,pan};
      }
      const volume=.16*(1-clamp((distance-3)/66))**1.5;
      siren.gain.gain.setTargetAtTime(volume,context.currentTime,.1);
      if(siren.pan){
        right.set(1,0,0).applyQuaternion(camRot);
        siren.pan.pan.setTargetAtTime(clamp((dx*right.x+dz*right.z)/Math.max(3,distance),-.85,.85),context.currentTime,.1);
      }
    }catch{stop();}
  }
  return {
    update(state,now,{liveAudio=true,mirror=false}={}){
      if(!state){group.visible=false;lamps?.update(false);shown=false;lastAt=null;stop();return;}
      const delta=lastAt===null?16:clamp(now-lastAt,0,80);lastAt=now;
      const f=mirror&&shown?1-Math.exp(-delta/47):1;
      const {x,z,yaw}=state;
      const beforeX=group.position.x,beforeZ=group.position.z;
      group.position.set(beforeX+(x-beforeX)*f,.025,beforeZ+(z-beforeZ)*f);
      group.rotation.y+=Math.atan2(Math.sin(yaw-group.rotation.y),Math.cos(yaw-group.rotation.y))*f;
      const wheelFrame=wheelMotion.sample(group.position.x,group.position.z,group.rotation.y,delta*.001,!shown);
      group.visible=true;shown=true;
      const flashing=policeBeacon(state.age);
      if(authored){
        authored.wheelRig.apply(wheelFrame);
        authored.front.rotation.y=1.13*state.driverDoor;
        authored.rear.rotation.y=1.13*state.rearDoor;
        authored.redLens.material.emissiveIntensity=.2+flashing.red*4.9;
        authored.blueLens.material.emissiveIntensity=.2+flashing.blue*4.9;
      }else{
        fallbackWheelRig.apply(wheelFrame);
        doors.forEach(({pivot,front})=>pivot.rotation.y=1.13*(front?state.driverDoor:state.rearDoor));
        red.emissiveIntensity=.26+flashing.red*6;blue.emissiveIntensity=.26+flashing.blue*6;
      }
      if(lamps){lampPowers[0]=flashing.red*11;lampPowers[1]=flashing.blue*11;lamps.update(true,lampPowers);}
      updateSiren(liveAudio&&['incoming','departing'].includes(state.mode),x,z,state.age);
    },
    occupantVehicle(){return group.visible?{x:group.position.x,y:group.position.y,z:group.position.z,yaw:group.rotation.y}:null;},
    silence:stop
  };
}
