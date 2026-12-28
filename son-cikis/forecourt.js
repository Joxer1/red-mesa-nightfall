import {createRouteWheelMotion} from './route-wheel-visual.mjs';
import {registerMotor} from './toon-motors.mjs?v=vehicle-rig2';
import {gameAudioDestination,registerGameAudioContext,setGameMediaVolume} from './game-master-audio.mjs?v=1';
// Vehicles face local +Z in the station kit. Paths and bay markings use its layout coordinates.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createRedCarRecovery,TOW_TRUCK_URL} from './red-car-recovery.mjs?v=durability1';
import {createTowTruckView} from './tow-truck-view.mjs?v=vehicle-rig2';
import {clone as cloneSkinned} from 'three/addons/utils/SkeletonUtils.js';
import {buildRoadExtension,createStationTraffic,stationRoadPlan} from './station-traffic.mjs?v=vehicle-rig2';
import {crossingTrafficTravel} from './station-crossing.mjs?v=1';
import {spatialBatches} from './frame-optimization.mjs?v=1';
import {PUMP_WORKER_SLOTS,pumpWorkerActor,isPumpWorker,tickPumpWorker} from './pump-workers.mjs?v=1';
import {createRedCar,redCarExtent,redCarFuelPump,redCarOffset,redCarWheelAngles,redCarStationBay,DEFAULT_PLAYER_VEHICLE} from './player-car.mjs?v=easy-steering4';
import {loadDealershipAsset} from './dealership-assets.mjs?v=1';
import {adaptDealershipCarAsync} from './assets/station-scenery/dealership-car-rig.mjs?v=glass1';
import {createRedCarSound} from './assets/station-scenery/red-car-audio.mjs?v=masteraudio1';
import {buildPlayerCarCabin} from './assets/station-scenery/player-car-cabin.mjs?v=glass1';
import {createRedCarHornCue,createRedCarDoorCues,createRedCarDoorAudio,RED_CAR_HORN_RELEASE} from './assets/station-scenery/red-car-controls-cues.mjs?v=masteraudio1';
import {CUSTOMER_FUEL_PRICE,customerFuelSale,customerFuelAction,releaseCustomerPump,tickCustomerFuel,nextCustomerPump,startFuelConversation,fuelConversationLines} from './fuel-service.mjs?v=fuel-dialogue1';
import {createFuelCustomerCar,createTrafficDriverRig,fuelWindowInteraction,fuelDriverRoster,fuelDriverForSale} from './fuel-customer-car.mjs?v=vehicle-rig2';

import {selectNpcClip} from './assets/station-scenery/npc-dialogue.mjs?v=masteraudio1';
import {compileFuelSpeech} from './station-speech.mjs?v=road3';

const point = (x, z) => new THREE.Vector3(x, 0, z);
const route = (...points) => new THREE.CatmullRomCurve3(points);

const introDuration = 26;
const stations = [
  ['88.2 FM · Mesa Gece', '“Son şarkımız gece vardiyasına gidenlere. Red Mesa sapağı hemen sağınızda.”'],
  ['103.7 FM · Yol bülteni', '“Eski köprü iki yıldır kapalı. Köprü yönünden gelen trafik ihbarlarını merkeze bildirin.”'],
  ['91.4 FM · İstasyon telsizi', '“Anahtar sende kalsın. Pompaya biri yanaşırsa önce kaç litre istediğini sor.”']
];

function positionOnRoute(car, path, progress) {
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  path.getPointAt(t, car.position);
  const direction = path.getTangentAt(t);
  car.rotation.y = Math.atan2(direction.x, direction.z);
}

function sedan(model, color) {
  if (model) return model.scene.clone(true);
  const car = new THREE.Group();
  const box = (x, y, z, w, h, d, tint) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:tint}));
    mesh.position.set(x,y,z);
    car.add(mesh);return mesh;
  };
  box(0,.63,0,1.85,.65,4.4,color).name='Solid car body fallback';
  box(0,1.12,-.1,1.55,.52,2.05,0x34464a).name='Opaque car cabin fallback';
  const rubber=new THREE.MeshStandardMaterial({color:0x17191a,roughness:.95});
  let number=0;
  for(const x of [-.795,.795])for(const z of [-1.33,1.42]){
    const wheel=new THREE.Group();wheel.name='wheel_'+(++number);wheel.position.set(x,.33,z);
    const tire=new THREE.Mesh(new THREE.CylinderGeometry(.33,.33,.20,14),rubber);
    tire.rotation.z=Math.PI/2;wheel.add(tire);car.add(wheel);
  }
  for (const x of [-.64,.64]) box(x,.72,2.21,.34,.17,.04,0xffe3ae);
  return car;
}

export function buildRedCarWheelRig(car){
  const wheels=[],axisX=new THREE.Vector3(1,0,0),axisY=new THREE.Vector3(0,1,0);
  const wheelYaw=new THREE.Quaternion(),wheelSpin=new THREE.Quaternion();
  car.traverse(node=>{
    if(/^wheel_[1-4]$/.test(node.name)){
      wheels.push({node,base:node.quaternion.clone(),front:node.position.z>0,left:node.position.x>0});
    }
  });
  let spin=0;
  return (steering,meters)=>{
    const angles=redCarWheelAngles(steering);
    spin=(spin+(Number.isFinite(meters)?meters:0)/.33)%(2*Math.PI);
    wheelSpin.setFromAxisAngle(axisX,spin);
    for(const {node,base,front,left} of wheels){
      const angle=front?(left?angles.left:angles.right):0;
      wheelYaw.setFromAxisAngle(axisY,angle);
      node.quaternion.copy(wheelYaw).multiply(wheelSpin).multiply(base);
    }
  };
}

// Build repeated roadside details in batches so the desert also fits the mobile renderer.
function dressApproach(root, models, highway, collisionBoxes) {
  const {last:lastX,z,length,width,east,west}=highway;
  const shapes = {
    box: new THREE.BoxGeometry(1,1,1),
    stone: new THREE.CylinderGeometry(.74,1,1,7),
    leaf: new THREE.ConeGeometry(.5,1,4)
  };
  const batches = {box:[], stone:[], leaf:[]};
  const pose = new THREE.Object3D();
  function put(shape,x,h,depth,sx,sy,sz,color,rx=0,ry=0,rz=0) {
    pose.position.set(x,h,depth); pose.rotation.set(rx,ry,rz); pose.scale.set(sx,sy,sz);
    pose.updateMatrix();
    batches[shape].push([pose.matrix.clone(),color]);
  }
  function block(x,depth,halfX,halfZ) { collisionBoxes.push({x,z:depth,halfX,halfZ}); }

  buildRoadExtension(THREE,root,models.get('road-tile')?.scene,highway);
  for(const x of highway.tiles)put('box',x,.009,z,2.8,.014,.1,0xd0bc82);
  // The waiting lane is now a paved pull-off, not cars perched on the curb.
  const apronStart=highway.approach-4,apronEnd=highway.pullStart+15;
  put('box',(apronStart+apronEnd)*.5,.002,highway.holdZ,apronEnd-apronStart,.014,3.12,0x53504a);
  for(let i=0;i<3;i++){
    const slot=highway.pullEnd+i*6.4;
    put('box',slot-2.72,.016,highway.holdZ,.07,.012,2.38,0xe4c573);
    put('box',slot-1,.016,highway.holdZ-1.24,2.7,.012,.08,0xdeb973);
    put('box',slot+1.6,.016,highway.holdZ-1.24,1.82,.012,.08,0xdeb973);
  }
  for (const side of [-1,1]) {
    const start = side<0 ? lastX+length/2 : west;
    const shoulderZ=z+side*(width/2+.8);
    for (let x=start+5;x<east-1;x+=10) {
      put('box',x,.38,shoulderZ,.11,.91,.13,0xc1ac8b);
      put('box',x+.064,.68,shoulderZ,.025,.15,.095,0xffb462);
    }
  }

  // Red sandstone shelves, with the nearest cut visible from the highway.
  for (const [x,depth,r,h] of [[101,-6,10,5],[79,-13,15,8],[57,-8,7,4],
    [60,44,9,5],[28,53,12,7],[-31,42,11,5],[-48,-14,9,5],[15,-51,12,8]]) {
    put('stone',x,h*.33-.15,depth,r,h*.66,r*.57,0x98583e,0,.25);
    put('stone',x-.3,h*.74-.15,depth,r*.78,h*.18,r*.44,0xc38a5c,0,.25);
    put('stone',x-.55,h*.91-.15,depth,r*.65,h*.18,r*.37,0x9c624a,0,.25);
    block(x,depth,r*.80,r*.44);
  }
  // Yucca clusters and loose stones. Keep both carriageways and the parking apron clear.
  for (let i=0;i<37;i++) {
    const x=(highway.stationWest??west)+4+i*5.4;
    const depth=i%2===0 ? z+10+(i*7%13) : (x>35 ? z-9-(i*3%7) : z+16+(i*3%7));
    const size=.68+(i*11%7)*.09;
    put('stone',x+.83,.11,depth+.3,.65,.53,.45,0x926e54,0,i);
    for (let j=0;j<6;j++) {
      const a=j*Math.PI/3+i;
      put('leaf',x+Math.sin(a)*.27,.29,depth+Math.cos(a)*.27,.23,size,.19,
        j%2===0?0x6c7852:0x8b905b,0,a,-.66);
    }
  }

  const poleZ=z+14;
  for(let x=-60;x<=108;x+=24) {
    put('box',x,3.5,poleZ,.24,7.3,.24,0x805b40);
    put('box',x,6.68,poleZ,.19,.22,2.5,0x836c50);
    block(x,poleZ,.16,.16);
    for(const side of [-1,1]){
      const wireZ=poleZ+side*.94;
      put('box',x,6.89,wireZ,.15,.26,.15,0xb1af99);
      if(x===108) continue;
      for(let j=0;j<4;j++) {
        const height=t=>6.99-2.4*t*(1-t);
        const a=height(j/4),b=height((j+1)/4);
        put('box',x+j*6+3,(a+b)/2,wireZ,Math.hypot(6,b-a),.045,.045,0x393639,0,0,Math.atan2(b-a,6));
      }
    }
  }

  // A fenced rest stop beside the shop, clear of the marked bays and rear delivery door.
  put('box',9,-.022,-17,7,.07,5.2,0xa18b6d);
  for (const x of [5.7,9,12.3]) {
    put('box',x,.50,-19.5,.19,1.04,.19,0x806148);
  }
  for (const height of [.40,.84]) put('box',9,height,-19.5,6.6,.12,.13,0x977653);
  block(9,-19.5,3.4,.12);
  const table=models.get('picnic-table')?.scene;
  if (table) {
    for (const x of [7.3,10.6]) {
      const bench=table.clone(true);
      bench.position.set(x,.03,-17.3); bench.rotation.y=.13;
      root.add(bench); block(x,-17.3,.96,.81);
    }
  }
  const tree=models.get('tree')?.scene;
  if (tree) {
    for (const [x,depth,scale] of [[4,-20.7,.92],[13.8,-21.3,1.25],[23,-27,.94],[-22,-22,1.1]]) {
      const plant=tree.clone(true);
      plant.position.set(x,0,depth); plant.scale.setScalar(scale); plant.rotation.y=x;
      root.add(plant); block(x,depth,.25*scale,.25*scale);
    }
  }
  const lamp=new THREE.PointLight(0xffc78e,15,10,2);
  lamp.position.set(9,2.76,-19.22); root.add(lamp);
  put('box',9,1.37,-19.5,.13,2.8,.13,0x55483d);
  const globe=new THREE.Mesh(new THREE.BoxGeometry(.32,.36,.32),
    new THREE.MeshBasicMaterial({color:0xffd899}));
  globe.position.copy(lamp.position); root.add(globe);
  put('box',9,2.98,-19.22,.42,.09,.42,0x4b4941);

  // An enamel service sign faces the driver's lane.
  const signX=lastX+40, signZ=z-width/2-2.3;
  const canvas=document.createElement('canvas'); canvas.width=512; canvas.height=256;
  const c=canvas.getContext('2d');
  c.fillStyle='#21413b'; c.fillRect(0,0,512,256);
  c.strokeStyle='#e4d7ad'; c.lineWidth=9; c.strokeRect(10,10,492,236);
  c.fillStyle='#ffe3a0'; c.font='bold 64px sans-serif'; c.fillText('RED MESA',28,99);
  c.font='bold 34px sans-serif'; c.fillText('BENZİN  •  MARKET',30,153);
  c.fillStyle='#e5c27c'; c.fillRect(32,186,96,12);
  c.beginPath(); c.moveTo(127,168); c.lineTo(157,192); c.lineTo(127,215); c.fill();
  const tex=new THREE.CanvasTexture(canvas); tex.colorSpace=THREE.SRGBColorSpace;
  const face=new THREE.Mesh(new THREE.PlaneGeometry(3.6,1.8),new THREE.MeshBasicMaterial({map:tex}));
  face.position.set(signX+.095,2.24,signZ); face.rotation.y=Math.PI/2; root.add(face);
  put('box',signX,2.24,signZ,.16,1.84,3.64,0x55605a);
  for (const d of [-1.25,1.25]) {
    put('box',signX,.94,signZ+d,.12,2.25,.12,0x8a8c82);
    block(signX,signZ+d,.09,.09);
  }
  const material=new THREE.MeshStandardMaterial({roughness:1,flatShading:true});
  for(const [shape,instances] of Object.entries(batches)){
    const poses=instances.map(([matrix,color])=>({matrix,color,x:matrix.elements[12],z:matrix.elements[14]}));
    for(const rows of spatialBatches(poses,62)){
      const mesh=new THREE.InstancedMesh(shapes[shape],material,rows.length);mesh.name='Roadside details '+shape;
      rows.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new THREE.Color(color));});
      mesh.computeBoundingSphere();mesh.matrixAutoUpdate=false;
      root.add(mesh);
    }
  }
}

const RADIO_NOTES = [[196,247,294,247,220,262,330,262],[440,330,0,0],[247,0,247,330,0,0]];
const RADIO_BEAT_SECONDS = 0.45;
const MOBILE_RADIO_SEGMENT_SECONDS = 32.4;

function radio(output=context=>context.destination) {
  let context, bus, pendingNote;
  function note(channel, beat) {
    if (!context) return;
    if (context.state !== 'running') {
      pendingNote = [channel,beat];
      return;
    }
    const hz = RADIO_NOTES[channel][beat % RADIO_NOTES[channel].length];
    if (!hz) return;
    const t = context.currentTime, osc = context.createOscillator(), gain = context.createGain();
    osc.type = channel === 0 ? 'triangle' : 'sine';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(.001,t);
    gain.gain.exponentialRampToValueAtTime(.65,t+.015);
    gain.gain.exponentialRampToValueAtTime(.001,t+.25);
    osc.connect(gain); gain.connect(bus);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    osc.start(t); osc.stop(t+.27);
  }
  function resume() {
    const active = context;
    if (!active || active.state === 'closed') return;
    const flush = () => {
      if (context !== active || active.state !== 'running' || !pendingNote) return;
      const queued = pendingNote;
      pendingNote = null;
      note(...queued);
    };
    if (active.state === 'running') { flush(); return; }
    // Call resume synchronously inside the Play, rotate, or radio button tap.
    // WebKit may stay suspended/interrupted until the next trusted gesture.
    try { Promise.resolve(active.resume()).then(flush,()=>{}); } catch {}
  }
  return {
    start() {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      if (context) { resume(); return; }
      try {
        context = new AudioContext();
        bus = context.createGain();
        bus.gain.value = .07;
        bus.connect(output(context));
        resume();
      } catch { context = null; bus = null; }
    },
    resume,
    note,
    stop() {
      const active = context;
      context = null; bus = null; pendingNote = null;
      if (active) void active.close().catch(()=>{});
    }
  };
}

function mobileIntroRadio(media,fallback,session,onUnlockRequired) {
  let active=false,mediaFailed=!media,blocked=false,channel=0,beat=0;
  let pendingChannel=null,epoch=0,previousSession,savedSession=false;
  function showBlocked(value){
    blocked=value;
    onUnlockRequired(value);
  }
  function preferPlaybackSession(){
    if(!session||savedSession)return;
    try{
      previousSession=session.type;
      session.type='playback';
      savedSession=true;
    }catch{}
  }
  function seekStation(next){
    pendingChannel=next;
    if(!media||media.readyState<1)return;
    try{
      media.currentTime=next*MOBILE_RADIO_SEGMENT_SECONDS;
      pendingChannel=null;
    }catch{}
  }
  function useFallback(){
    if(mediaFailed)return;
    mediaFailed=true;epoch++;
    media.pause();
    if(active){fallback.start();fallback.note(channel,beat);}
  }
  function resume(){
    if(!active)return;
    preferPlaybackSession();
    if(mediaFailed){fallback.start();fallback.note(channel,beat);return;}
    if(!media.paused&&!blocked)return;
    const token=++epoch;
    // Directly inside the user's Play or Radio event, not a load callback.
    // Media playback does not behave like Web Audio's Ambient session on iOS.
    const rejected=error=>{
      if(!active||epoch!==token)return;
      if(error?.name==='NotSupportedError'||media.error){
        useFallback();
        return;
      }
      showBlocked(true);
    };
    try{
      Promise.resolve(media.play()).then(()=>{
        if(active&&epoch===token&&!mediaFailed)showBlocked(false);
      },rejected);
    }catch(error){rejected(error);}
  }
  media?.addEventListener('loadedmetadata',()=>{
    if(active&&pendingChannel!==null&&!mediaFailed)seekStation(pendingChannel);
  });
  media?.addEventListener('playing',()=>{if(active&&!mediaFailed)showBlocked(false);});
  media?.addEventListener('pause',()=>{
    if(active&&!mediaFailed&&media.paused)showBlocked(true);
  });
  media?.addEventListener('error',useFallback);
  return {
    get waitingForGesture(){return blocked;},
    start(){active=true;resume();},
    resume,
    note(next,nextBeat){
      beat=nextBeat;
      if(next!==channel){
        channel=next;
        if(!mediaFailed)seekStation(next);
      }
      if(mediaFailed)fallback.note(channel,beat);
    },
    stop(){
      active=false;epoch++;pendingChannel=null;
      if(media){
        media.pause();
        if(media.readyState>=1){try{media.currentTime=0;}catch{}}
      }
      if(mediaFailed)fallback.stop();
      if(savedSession){try{session.type=previousSession||'auto';}catch{}}
      savedSession=false;
      showBlocked(false);
    }
  };
}

function createMobileRadioMedia(){
  try{
    const media=new Audio();
    if(typeof media.canPlayType==='function'&&!media.canPlayType('audio/mpeg'))return null;
    media.preload='auto';
    setGameMediaVolume(media,1);
    media.src=new URL('./assets/sfx/mobile-intro-radio.mp3?v=media1',import.meta.url).href;
    return media;
  }catch{return null;}
}

export function createForecourt({layout, models, root, collisionBoxes, credit, notice, onPark, handPosition=()=>null, getFuelCharacters=()=>null, getPumpWorkers=()=>null, getUnlockedPumps=()=>null, trafficAudio=()=>null, trafficListener=()=>null, trafficListenerYaw=()=>0, surfaceAt, makeCrashDriver=()=>null, setCrashDriverAnimation=()=>{}, getPlayerCarOccupant=()=>null, clonePlayerCarOccupant=()=>null, evacuateRedCar=()=>{}, warmVisual=()=>{}, mobile=false}) {
  const redCarSound=createRedCarSound({getContext:trafficAudio,getListener:trafficListener,getYaw:trafficListenerYaw,surfaceAt});
  const items = new Map(layout.items.map(item => [item.id,item]));
  const at = id => new THREE.Vector3().fromArray(items.get(id).position);
  const bay = at('bay-patio-0'), adjacent = at('bay-patio-1');
  const spacing = adjacent.x - bay.x;
  const paint = new THREE.MeshBasicMaterial({color:0xe6d7a5});
  const stripe = new THREE.BoxGeometry(.12,.018,5.5);
  for (let i=0; i<3; i++) {
    const line = new THREE.Mesh(stripe,paint);
    line.position.set(bay.x + spacing*(i-.5),.025,bay.z);
    root.add(line);
  }

  const highway=stationRoadPlan(layout);
  const roadZ=highway.near;
  const entryX = at('kerb-4').x;
  const exitX = at('kerb-1').x;
  const startX = at('road-6').x;
  const approachStart = startX+68;
  dressApproach(root,models,highway,collisionBoxes);
  const drive = route(point(approachStart,roadZ),point(startX+8,roadZ),point(entryX+6,roadZ),point(entryX,roadZ-2),
    point(entryX-1,9),point(bay.x,1),point(bay.x,bay.z));
  const fuelStops=new Map();
  for(const item of layout.items.filter(item=>item.part==='fuel-pump')){
    const pump=new THREE.Vector3().fromArray(item.position);
    const dockSide=/^pump-[ab]2$/.test(item.id)?-1:1;
    const dock=point(pump.x,pump.z+dockSide*2.65);
    const lane=dock.z;
    // The same car first slows and stops in the road pocket; the bay
    // approach begins at that exact pose with the same west-facing tangent.
    const approach=item.id==='pump-a2'
      ?[point(5.4,11.4),point(2.5,9),point(2.5,lane+5.15),point(1.75,lane+2.35),point(1.35,lane+.55),point(-1.25,lane),point(-3.45,lane)]
      :[point(4.5,11.4),point(3.9,Math.max(7.8,lane+2.2)),point(3.4,lane+.43),point(2,lane),point(-1.65,lane)];
    const inbound=route(point(highway.pullEnd,highway.holdZ),point(entryX+.4,highway.holdZ),...approach,dock);
    const outbound=route(dock,point(exitX+5,lane),point(exitX,lane+2),
      point(exitX,roadZ-3),point(exitX-4,highway.near),point(highway.first-48,highway.near));
    outbound.getLengths();
    fuelStops.set(item.id,{id:item.id,label:item.id.slice(5).toUpperCase(),pump,dock,inbound,outbound,
      rack:new THREE.Vector3(pump.x+.57,1.11,pump.z+.39),monitor:new THREE.Vector3(pump.x-.10,1.83,pump.z+.44)});
  }
  const pumpOrder=['pump-b1','pump-a1','pump-b2','pump-a2'].filter(id=>fuelStops.has(id));
  for(const id of fuelStops.keys())if(!pumpOrder.includes(id))pumpOrder.push(id);
  const playerPumps=[...fuelStops.values()].map(({id,pump})=>({id,x:pump.x,z:pump.z}));
  function availablePlayerPumps(){
    // Commercial unlocks control NPC admission only. The player's red sedan
    // may use any idle station pump at any fuel level, including before opening.
    return playerPumps.filter(p=>sites.get(p.id)?.sale.phase==='idle');
  }
  const rescueFuelPump=()=>redCar.pose.recoveryHold?
    redCarFuelPump(redCar.pose,redCar.pose,playerPumps):null;
  function usablePlayerPumps(){
    const reserved=rescueFuelPump();
    const available=availablePlayerPumps();
    // After roadside assistance has set the car down, keep the chosen pump
    // reserved for the red car until its own fill starts or it drives away.
    return reserved?[reserved,...available.filter(p=>p.id!==reserved.id)]:available;
  }

  const owner = sedan(models.get('passenger-car'),0x814334);
  const updateOwnerWheels=buildRedCarWheelRig(owner),introWheelMotion=createRouteWheelMotion();
  let introWheelDistance=0;
  const cockpit=buildPlayerCarCabin(THREE,owner,Boolean(models.get('passenger-car')),clonePlayerCarOccupant);
  // One stable, shadowless projected beam serves both the intro and the
  // drivable sedan. Intensity 0 is the off state; adding/removing a SpotLight
  // would invalidate the already-warmed service-vehicle shaders.
  const playerLampRig=new THREE.Group();
  playerLampRig.name='Player car stable headlight slot';
  const playerLamp=new THREE.SpotLight(0xffe6b5,0,29,.49,.68,1.32);
  playerLamp.name='Player car projected headlights';
  playerLamp.position.set(0,.72,2.31);
  playerLampRig.add(playerLamp,playerLamp.target);root.add(playerLampRig);
  function followPlayerLamp(){
    playerLampRig.position.copy(owner.position);
    playerLampRig.quaternion.copy(owner.quaternion);
    playerLampRig.scale.copy(owner.scale);
  }
  function beginIntroBeam(){
    playerLamp.color.setHex(0xffe5ac);
    playerLamp.intensity=110;playerLamp.distance=38;
    playerLamp.angle=.4;playerLamp.penumbra=.65;playerLamp.decay=1.25;
    playerLamp.position.set(0,.8,2.2);
    playerLamp.target.position.set(0,.02,22);
  }
  const lampMat=new THREE.MeshStandardMaterial({
    color:0xffecbc,emissive:0xffe2a2,emissiveIntensity:0,roughness:.34,metalness:0
  });
  const lampGeo=new THREE.BoxGeometry(.47,.09,.017);
  const authoredLamps=Boolean(models.get('passenger-car'));
  const lamps=[-.62,.62].map(x=>{
    const part=new THREE.Mesh(lampGeo,lampMat);
    part.name='Player car emissive headlight';
    part.position.set(x,authoredLamps?.69:.72,authoredLamps?2.328:2.235);
    part.visible=false;owner.add(part);return part;
  });
  let previousBeam=-1;
  const hornCue=createRedCarHornCue(),doorCues=createRedCarDoorCues();
  const playerDoorAudio=createRedCarDoorAudio(trafficAudio,trafficListener,trafficListenerYaw);
  function setPlayerBeam(mode){
    if(mode===previousBeam)return;
    previousBeam=mode;
    for(const lens of lamps)lens.visible=mode!==0;
    if(!mode){playerLamp.intensity=0;return;}
    const high=mode===2;
    playerLamp.color.setHex(0xffe6b5);
    playerLamp.position.set(0,.72,2.31);
    playerLamp.penumbra=.68;playerLamp.decay=1.32;
    playerLamp.intensity=high?170:89;
    playerLamp.distance=high?55:26;
    playerLamp.angle=high?.29:.48;
    playerLamp.target.position.set(0,high?.54:.03,high?36:11);
    lampMat.emissiveIntensity=high?3.2:1.7;
  }
  function playPlayerHorn(event,age){
    if(!event)return;
    const context=trafficAudio(),listener=trafficListener();
    if(!context||context.state!=='running')return;
    const d=listener?Math.hypot(listener.x-event.x,listener.z-event.z):13;
    if(d>62)return;
    const t=context.currentTime,level=.12/(1+(d/12)**2);
    const duration=Math.max(.028,(RED_CAR_HORN_RELEASE-age)/1000);
    const peak=Math.min(.022,duration*.3),hold=duration*.72;
    // A short two-tone horn with distance falloff. Nodes release on sound end.
    const gain=context.createGain();
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.linearRampToValueAtTime(level,t+peak);
    gain.gain.setValueAtTime(level*.84,t+hold);
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    const pan=context.createStereoPanner?.();
    if(pan&&listener){
      const yaw=trafficListenerYaw()||0,dx=event.x-listener.x,dz=event.z-listener.z;
      pan.pan.value=Math.max(-1,Math.min(1,(dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(3,d)));
      gain.connect(pan);pan.connect(gameAudioDestination(context));
    }else gain.connect(gameAudioDestination(context));
    const voices=[352,470].map(hz=>{
      const osc=context.createOscillator();
      osc.type='triangle';osc.frequency.value=hz;
      osc.connect(gain);osc.start(t);osc.stop(t+duration+.018);return osc;
    });
    voices.at(-1).onended=()=>{for(const osc of voices)osc.disconnect();gain.disconnect();pan?.disconnect();};
  }
  owner.name="Player sedan · intro and parked";
  owner.visible=false;
  root.add(owner);
  positionOnRoute(owner,drive,1);
  const redPark={x:owner.position.x,z:owner.position.z,yaw:owner.rotation.y};
  const otherRedParks=layout.items.filter(i=>/^bay-patio-[1-9]$/.test(i.id))
    .map(i=>({x:i.position[0],z:i.position[2],yaw:redPark.yaw}));
  const redCar=createRedCar(redPark,otherRedParks);
  const vehicleLoader=new GLTFLoader(),ownedViews=new Map();
  const originalView={root:owner,cockpit,wheels:updateOwnerWheels};
  let drawnCar=originalView,viewerSeat=-1;
  registerMotor(owner,'sedan',{inside:()=>viewerSeat>=0,front:authoredLamps?2.33:2.23,rear:authoredLamps?2.32:2.2});
  const pendingModels=new Map(),modelRetryAt=new Map();
  function prepareGarageVehicle(id){
    if(id===DEFAULT_PLAYER_VEHICLE)return Promise.resolve(originalView);
    if(ownedViews.has(id))return Promise.resolve(ownedViews.get(id));
    if(performance.now()<(modelRetryAt.get(id)||0))return Promise.resolve(null);
    if(!pendingModels.has(id))pendingModels.set(id,loadDealershipAsset(vehicleLoader,id).then(async gltf=>{
      const adapted=gltf&&await adaptDealershipCarAsync(THREE,gltf,id);
      if(!adapted?.root){modelRetryAt.set(id,performance.now()+2500);return null;}
      const variant=adapted.root;
      variant.name='Purchased player car · '+id;variant.visible=false;
      root.add(variant);registerMotor(variant,id,{inside:()=>viewerSeat>=0});
      const cab=buildPlayerCarCabin(THREE,variant,false,clonePlayerCarOccupant,
        {externalShell:true,sidePanes:adapted.sidePanes,automatic:true});
      const view={root:variant,cockpit:cab,wheels:buildRedCarWheelRig(variant)};
      ownedViews.set(id,view);warmVisual(variant);
      return view;
    }).catch(error=>{modelRetryAt.set(id,performance.now()+2500);console.warn("Araç hazırlanamadı",id,error);return null;}).finally(()=>pendingModels.delete(id)));
    return pendingModels.get(id);
  }
  const garageSelectResult=(id,park,bounds,players=[])=>{
    if(id===redCar.vehicle.id)return 'active';
    if(!redCar.canSelectVehicle())return 'busy';
    if(id!==DEFAULT_PLAYER_VEHICLE&&!ownedViews.has(id)){
      void prepareGarageVehicle(id);return 'loading';
    }
    if(!redCarStationBay([park],bounds,collisionBoxes,ownerBlock,players))return 'blocked';
    if(!redCar.selectVehicle(id)||!redCar.placeAtGarage(park,bounds,collisionBoxes,ownerBlock,players))return 'busy';
    return 'selected';
  };
  const traffic=createStationTraffic({THREE,root,models,plan:highway,collisionBoxes,
    makeRoadDriver:appearance=>{
      const id=fuelDriverForSale(appearance),gltf=getFuelCharacters()?.get(id);
      return gltf&&createTrafficDriverRig(THREE,gltf,id);
    },
    makeVisitor:()=>createFuelCustomerCar(THREE,{getCharacters:getFuelCharacters}),
    getAudioContext:trafficAudio,getListener:trafficListener,makeCrashDriver,setCrashDriverAnimation,
    isBlocked:(_car,x,z)=>{
      if(!redCar.ready)return false;
      const p=redCar.pose,b=redCarExtent(p.yaw);
      return Math.abs(x-p.x)<b.halfX+1.4&&Math.abs(z-p.z)<b.halfZ+.95;
    }});
  let trafficFrameAt=null;

  const ownerBlock={x:bay.x,z:bay.z,...redCarExtent(owner.rotation.y),vehicleYaw:owner.rotation.y};
  const towView=createTowTruckView(THREE,root,{warmVisual});
  let towBounds=null,towReady=false;
  const recovery=createRedCarRecovery({redCar,bounds:()=>towBounds,blocks:()=>collisionBoxes,ignored:ownerBlock,
    evacuate:evacuateRedCar,announce:notice,targets(){
      const fuel=[];
      for(const pump of availablePlayerPumps()){
        for(const z of [2.65,-2.65])for(const yaw of [-Math.PI/2,Math.PI/2]){
          fuel.push({x:pump.x,z:pump.z+z,yaw,pumpId:pump.id});
        }
      }
      return {fuel,parking:[redPark,...otherRedParks]};
    }});
  new GLTFLoader().loadAsync(TOW_TRUCK_URL).then(async gltf=>{towView.install(gltf);towReady=true;})
    .catch(error=>console.warn('Çekici modeli yüklenemedi:',error));

  const playerHose=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial({color:0x292a2e,roughness:.9}));
  playerHose.visible=false;
  let hookedPump=null;
  root.add(playerHose);
  function updatePlayerHose(pose){
    const pump=playerPumps.find(candidate=>candidate.id===redCar.fueling);
    playerHose.visible=Boolean(pump);
    if(!pump){hookedPump=null;return;}
    if(hookedPump===pump.id)return;
    hookedPump=pump.id;
    const side=Math.sign(Math.cos(pose.yaw)*(pump.x-pose.x)-Math.sin(pose.yaw)*(pump.z-pose.z))||1;
    const cap=redCarOffset(pose,side*.94,-1.28);
    const dx=cap.x-pump.x,dz=cap.z-pump.z;
    const line=route(new THREE.Vector3(pump.x+dx*.09,1.13,pump.z+dz*.09),
      new THREE.Vector3(pump.x+dx*.28,.32,pump.z+dz*.28),
      new THREE.Vector3(pump.x+dx*.71,.24,pump.z+dz*.71),
      new THREE.Vector3(cap.x,.64,cap.z));
    playerHose.geometry.dispose();
    playerHose.geometry=new THREE.TubeGeometry(line,12,.04,5,false);
  }
  function updateRedCar(dt,guest,bounds,now,players=[],boardingFrames=[]){
    if(intro!=='parked')return;
    towBounds=bounds;
    if(!guest&&!(towReady&&recovery.tick(dt,now,players)))redCar.step(dt,now,bounds,collisionBoxes,ownerBlock,players);
    const pose=redCar.render(dt,guest);
    redCarSound.update(dt,redCar.pose,pose,redCar.ready,redCar.occupants()[0]!==null);
    const roof=1.49*(1-Math.cos(pose.roll))*.5+.91*Math.abs(Math.sin(pose.roll));
    owner.position.set(pose.x,roof+(redCar.pose.recoveryBusy?pose.lift:0),pose.z);
    owner.rotation.set(0,pose.yaw,pose.roll,'YXZ');
    towView.update(dt,redCar.pose.tow,pose,guest);
    setPlayerBeam(pose.headlights);
    if(pose.headlights)followPlayerLamp();
    const next=pose.vehicleId===DEFAULT_PLAYER_VEHICLE?originalView:ownedViews.get(pose.vehicleId);
    if(!next&&pose.vehicleId&&pose.vehicleId!==DEFAULT_PLAYER_VEHICLE)void prepareGarageVehicle(pose.vehicleId);
    const view=next||originalView;
    if(drawnCar!==view){
      drawnCar.root.visible=false;
      drawnCar.cockpit.update(0,pose,[],getPlayerCarOccupant);
      drawnCar=view;drawnCar.cockpit.setViewer(viewerSeat);
    }
    drawnCar.root.visible=redCar.ready;
    if(drawnCar!==originalView){
      owner.visible=false;
      drawnCar.root.position.copy(owner.position);
      drawnCar.root.rotation.copy(owner.rotation);
    }
    const seats=redCar.occupants(),driver=Boolean(seats[0]&&!boardingFrames[0]&&!pose.recoveryBusy);
    const horn=hornCue(redCar.horn,now,driver);
    drawnCar.cockpit.update(dt,pose,seats,getPlayerCarOccupant,boardingFrames,driver?horn:null);
    if(horn.sound)playPlayerHorn(redCar.horn,horn.age);
    const listener=trafficListener();
    if(listener&&Math.hypot(listener.x-pose.x,listener.z-pose.z)<22)playerDoorAudio.warm();
    doorCues(boardingFrames,(slot,kind)=>{
      const position=drawnCar.cockpit.boarding.grip(slot);
      if(position)playerDoorAudio.play(kind,position);
    });
    drawnCar.wheels(pose.steering,pose.recoveryBusy?0:pose.speed*Math.min(dt,.10));
    Object.assign(ownerBlock,{x:pose.x,z:pose.z,...redCarExtent(pose.yaw),vehicleYaw:pose.yaw});
    // Use the exact host position so a just-received guest fill cannot hook
    // the hose to the car's last interpolated driving position.
    updatePlayerHose(redCar.pose);
  }
  const shot = new THREE.PerspectiveCamera(57,1,.1,220);
  const eye = new THREE.Vector3(), aim = new THREE.Vector3();
  const radioButton=document.getElementById('drive-radio');
  const audio=mobile?mobileIntroRadio(createMobileRadioMedia(),radio(registerGameAudioContext),navigator.audioSession,blocked=>{
    if(radioButton)radioButton.textContent=blocked?'RADYO SESİNİ AÇ':'RADYO';
  }):radio(registerGameAudioContext);
  const caption = document.getElementById('drive-caption'), dial = document.getElementById('drive-dial');
  let intro = 'new', elapsed = 0, channel = 0, beat = -1, cue = 0;
  const tune = n => {
    channel = n; dial.textContent = stations[n][0]; caption.textContent = stations[n][1];
    audio.note(n,0);
  };
  function finish() {
    if (intro !== 'driving') return;
    intro = 'parked'; owner.visible=true; audio.stop();
    playerLamp.intensity=0;previousBeam=-1;
    positionOnRoute(owner,drive,1);
    if(!collisionBoxes.includes(ownerBlock))collisionBoxes.push(ownerBlock);
    document.body.classList.remove('driving');
    onPark(point(bay.x-1.72,bay.z+.35));
  }
  function updateDrive(dt,aspect) {
    elapsed += dt;
    const t = Math.min(elapsed/introDuration,1);
    const travel = 1-(1-Math.min(elapsed/(introDuration-1),1))**1.35;
    positionOnRoute(owner,drive,travel);followPlayerLamp();
    const motion=introWheelMotion.sample(owner.position.x,owner.position.z,owner.rotation.y,dt);
    updateOwnerWheels(motion.steer/.86,motion.meters-introWheelDistance);introWheelDistance=motion.meters;
    // Cut on route distance so the geography reads the same at any frame rate.
    if (travel<.29) {
      eye.set(-2.8,3.45,-8.8).applyQuaternion(owner.quaternion).add(owner.position);
      aim.copy(owner.position); aim.x-=4; aim.y+=.9;
    } else if (travel<.52) {
      eye.copy(owner.position); eye.x-=4.3; eye.y=1.2; eye.z+=7.7;
      aim.copy(owner.position); aim.y=.9;
    } else if (travel<.81) {
      // Forward bonnet view, above the windscreen rather than inside the opaque cabin.
      eye.set(0,1.51,.8).applyQuaternion(owner.quaternion).add(owner.position);
      aim.set(.8,.83,14).applyQuaternion(owner.quaternion).add(owner.position);
    } else {
      // One continuous high shot shows the entrance, all three lines and the final stop.
      eye.set(bay.x+9.5,6.6,bay.z+8.5);
      aim.copy(owner.position); aim.y=.6;
    }
    shot.position.copy(eye); shot.lookAt(aim);
    if (shot.aspect !== aspect) { shot.aspect=aspect; shot.updateProjectionMatrix(); }
    const nextCue = travel>=.77 ? 2 : travel>=.35 ? 1 : 0;
    if (nextCue !== cue) { cue=nextCue; tune(cue); }
    const nextBeat = Math.floor(elapsed/RADIO_BEAT_SECONDS);
    if (nextBeat !== beat) { beat=nextBeat; audio.note(channel,beat); }
    if (t===1) finish();
  }

  collisionBoxes.push(ownerBlock);
  const voiceSession=(Math.random().toString(36).slice(2,11)||'station');
  function createBay(firstStop){
    const customerCar=createFuelCustomerCar(THREE,{getCharacters:getFuelCharacters}),visitor=customerCar.root;
    root.add(visitor);visitor.visible=false;registerMotor(visitor,'visitor');
    const visitorBlock={x:firstStop.dock.x,z:firstStop.dock.z,halfX:2.35,halfZ:.96};
    const cap=new THREE.Vector3(),windowPoint=new THREE.Vector3(),nozzleToTank=new THREE.Vector3();
    let rack,monitor,cableBase,capYaw=0,currentStop;
    function loadStop(stop){
      if(stop===currentStop)return;
      currentStop=stop;rack=stop.rack;monitor=stop.monitor;
      cableBase=new THREE.Vector3(rack.x+.08,.80,rack.z-.06);
      positionOnRoute(visitor,stop.inbound,1);
      const localPump=visitor.worldToLocal(stop.pump.clone());
      const side=Math.sign(localPump.x||-1);
      cap.copy(visitor.localToWorld(new THREE.Vector3(side*.95,.76,-1.32)));
      windowPoint.copy(visitor.localToWorld(new THREE.Vector3(...fuelWindowInteraction)));
      Object.assign(visitorBlock,{x:stop.dock.x,z:stop.dock.z,...redCarExtent(visitor.rotation.y)});
      nozzleToTank.copy(cap).sub(rack).setY(0).normalize();
      capYaw=Math.atan2(-nozzleToTank.x,-nozzleToTank.z);
      tankMarker.position.copy(cap);
    }
    const tint=(color,metalness=0)=>new THREE.MeshStandardMaterial({color,metalness,roughness:.78});
    const green=tint(0x287953),steel=tint(0xa2b3a8,.45),dark=tint(0x222826);
    const nozzle=new THREE.Group();nozzle.name='Removable customer fuel nozzle';nozzle.visible=false;root.add(nozzle);
    function block(parent,x,y,z,w,h,d,material){
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
      mesh.position.set(x,y,z);parent.add(mesh);return mesh;
    }
    block(nozzle,0,0,0,.116,.108,.22,green);
    block(nozzle,0,-.10,.025,.076,.16,.078,green).rotation.x=-.30;
    block(nozzle,0,-.064,-.04,.047,.075,.047,steel).rotation.x=-.35;
    block(nozzle,0,-.01,-.17,.051,.05,.18,steel).rotation.x=.11;
    block(nozzle,0,-.009,-.265,.035,.037,.05,dark);
    const cableLength=10;
    const cable=new THREE.InstancedMesh(new THREE.CylinderGeometry(.028,.028,1,6),dark,cableLength);
    cable.name='Low-poly fuel hose';cable.frustumCulled=false;cable.visible=false;root.add(cable);
    const cableSegment=new THREE.Object3D();
    const up=new THREE.Vector3(0,1,0),end=new THREE.Vector3(),dir=new THREE.Vector3(),pa=new THREE.Vector3(),pb=new THREE.Vector3();
    const cableTarget=new THREE.Vector3();
    const rackYaw=Math.PI*.52;
    const tankMarker=new THREE.Mesh(new THREE.SphereGeometry(.060,8,5),
      new THREE.MeshBasicMaterial({color:0x85f2ba}));
    root.add(tankMarker);
    let lastCableAt=-99,cableInitialized=false;
    const workerVisuals=new Map();
    const workerRoster=['gas-attendant-f','yard-worker','office-worker','cashier'];
    // Fictional cast-specific voices. Match the same asset wherever it appears.
    function castVoice(id){return id==='gas-attendant-f'||id==='office-worker'?'f':'m';}
    let speechId=null,speechLines=[];
    function pumpWorkerVoice(pumpId=sale.pumpId){
      return castVoice(workerRoster[PUMP_WORKER_SLOTS.findIndex(slot=>slot.id===pumpId)]);
    }
    function pumpDriverVoice(){
      return castVoice(fuelDriverRoster[sale.driverIndex]||fuelDriverForSale(sale.roadDriverId||sale.id));
    }
    function fuelSpeech(){
      const event=sale.dialogue;
      if(!docked()||!event||typeof event.id!=='string'||
         !/^fuel:[a-z0-9]{1,20}:\d{1,12}:\d{1,8}$/.test(event.id)||
         !Number.isFinite(event.elapsed)||event.elapsed<0||event.elapsed>=9)return null;
      if(speechId!==event.id){
        speechId=event.id;
        const pumpId=sale.pumpId,saleId=sale.id;
        const anchorPoint=new THREE.Vector3(),driverStart=windowPoint.clone(),workerStart=currentStop.pump.clone();
        const lines=fuelConversationLines(event.kind,sale.request,pumpWorkerVoice(),pumpDriverVoice()).map(line=>{
          const driver=line.name==='Sürücü';
          const anchor=()=>{
            if(driver){
              if(sale.id===saleId&&visitor.visible)customerCar.flashlightFace(anchorPoint);
              else anchorPoint.copy(driverStart).setY(1.37);
            }else{
              const unit=workerVisuals.get(pumpId);
              if(unit?.head&&unit.rig.visible)unit.head.getWorldPosition(anchorPoint);
              else anchorPoint.copy(workerStart).add(new THREE.Vector3(1.17,1.55,Math.sign(firstStop.dock.z-firstStop.pump.z)*.83));
            }
            anchorPoint.y+=.23;
            return anchorPoint;
          };
          const speaker=()=>sale.id!==saleId?null:driver
            ?(visitor.visible?customerCar.setDialogueFace:null):workerVisuals.get(pumpId)?.rig;
          return {...line,anchor,speaker};
        });
        speechLines=compileFuelSpeech(lines,event.id,selectNpcClip);
      }
      if(!speechLines.length)return null;
      const last=speechLines.at(-1);
      return event.elapsed>last.at+last.clip.duration+.05?null:event;
    }
    function dialogueTimeline(listener){
      const event=fuelSpeech();
      if(!event||!listener||Math.hypot(listener.x-windowPoint.x,listener.z-windowPoint.z)>=13)return null;
      return {id:event.id,lines:speechLines,x:windowPoint.x,z:windowPoint.z,listener,elapsed:event.elapsed};
    }
    const workerGoal=new THREE.Vector3(),workerLook=new THREE.Vector3(),workerRight=new THREE.Vector3();
    const workerHandPose={position:new THREE.Vector3(),rotation:new THREE.Quaternion()};
    let lastWorkerAt=-1;
    function updateWorkers(now){
      const elapsed=lastWorkerAt<0?0:Math.max(0,Math.min(.07,(now-lastWorkerAt)/1000));
      lastWorkerAt=now;
      const workers=getPumpWorkers();
      for(const [index,slot] of PUMP_WORKER_SLOTS.entries()){
        const stop=fuelStops.get(slot.id);
        if(stop!==firstStop)continue;
        let unit=workerVisuals.get(slot.id);
        const operating=sale.pumpId===slot.id&&sale.operator===pumpWorkerActor(slot.id);
        if((workers?.[slot.id]!==true||!enabledPumps().includes(slot.id))&&!operating){
          if(unit)unit.rig.visible=false;
          continue;
        }
        if(!unit){
          const models=getFuelCharacters();
          const gltf=models?.get(workerRoster[index])||models?.get('gas-attendant-f');
          if(!gltf)continue;
          const rig=cloneSkinned(gltf.scene);
          rig.name='Pompacı '+slot.label;
          rig.userData.characterId=models.get(workerRoster[index])===gltf?workerRoster[index]:'gas-attendant-f';
          rig.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=true;}});
          const mixer=new THREE.AnimationMixer(rig);
          const clip=name=>gltf.animations?.find(c=>c.name.toLowerCase()===name)||gltf.animations?.find(c=>c.name.toLowerCase().includes(name));
          const idle=clip('idle'),walk=clip('walk');
          const idleAction=idle?mixer.clipAction(idle):null,walkAction=walk?mixer.clipAction(walk):null;
          idleAction?.play();
          const home=new THREE.Vector3(stop.pump.x+1.17,.014,stop.pump.z+Math.sign(stop.dock.z-stop.pump.z)*.83);
          rig.position.copy(home);
          let hand,head;
          rig.traverse(o=>{
            if(!o.isBone)return;
            const key=o.name.toLowerCase().replace(/[^a-z]/g,'');
            if(key.endsWith('righthand'))hand=o;
            else if(key==='head'||key==='mixamorighead')head=o;
          });
          root.add(rig);
          unit={rig,home,mixer,idleAction,walkAction,active:idleAction,hand,head};
          workerVisuals.set(slot.id,unit);
        }
        unit.rig.visible=true;
        if(unit.rig.userData.shockUntil>performance.now()||unit.rig.userData.witnessUntil>performance.now())continue;
        workerGoal.copy(unit.home);
        workerLook.copy(stop.dock);
        if(operating&&sale.phase!=='arriving'){
          // Stop on the pump side of the car; the attendant never traverses
          // the parked sedan. Animate nozzle travel from its rack to its cap.
          workerRight.copy(rack).sub(cap).setY(0).normalize();
          if(sale.nozzle==='hand'||sale.nozzle==='tank'){
            workerGoal.copy(cap).addScaledVector(workerRight,.47);workerGoal.y=.014;
            workerLook.copy(cap);
            if(sale.phase==='filled'&&sale.nozzle==='hand'){
              workerGoal.copy(cap).lerp(unit.home,Math.min(1,sale.time/1.4));workerGoal.y=.014;
              workerLook.copy(rack);
            }
          }
        }
        const p=unit.rig.position,dist=p.distanceTo(workerGoal);
        const moving=dist>.065;
        if(moving&&elapsed>0){p.lerp(workerGoal,Math.min(1,elapsed*2.5/Math.max(dist,.002)));}
        const angle=moving?Math.atan2(workerGoal.x-p.x,workerGoal.z-p.z):
          Math.atan2(workerLook.x-p.x,workerLook.z-p.z);
        const delta=angle-unit.rig.rotation.y;
        unit.rig.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,elapsed*11);
        const next=moving?(unit.walkAction||unit.idleAction):unit.idleAction;
        if(next&&next!==unit.active){
          unit.active?.fadeOut(.16);next.reset().fadeIn(.16).play();unit.active=next;
        }
        unit.mixer.update(elapsed);
      }
    }
    function attendantGrip(actor){
      if(!isPumpWorker(actor))return null;
      const unit=workerVisuals.get(sale.pumpId);
      if(!unit?.rig.visible)return null;
      if(unit.hand){
        unit.hand.getWorldPosition(workerHandPose.position);
        unit.hand.getWorldQuaternion(workerHandPose.rotation);
        root.worldToLocal(workerHandPose.position);
        return workerHandPose;
      }
      workerHandPose.position.copy(unit.rig.position);workerHandPose.position.y+=.86;
      workerHandPose.rotation.setFromAxisAngle(up,unit.rig.rotation.y);
      return workerHandPose;
    }
    function updateServiceVisual(now){
      updateWorkers(now);
      nozzle.visible=cable.visible=enabledPumps().includes(firstStop.id)||sale.phase!=='idle';
      if(visitor.visible)customerCar.update(docked(),sale.roadDriverId||sale.id,sale.windowAge,false,sale.driverIndex);
      if(sale.nozzle==='tank'){
        nozzle.position.copy(cap).addScaledVector(nozzleToTank,-.27);
        nozzle.rotation.set(-.08,capYaw,0);
      }else if(sale.nozzle==='hand'){
        const hand=attendantGrip(sale.operator)||handPosition(sale.operator);
        if(hand){
          nozzle.position.copy(hand.position);
          if(hand.rotation)nozzle.quaternion.copy(hand.rotation);
          else nozzle.rotation.set(0,rackYaw,0);
        }else{nozzle.position.copy(rack);nozzle.rotation.set(0,rackYaw,0);}
      }else{nozzle.position.copy(rack);nozzle.rotation.set(.65,rackYaw,0);}
      if(now-lastCableAt<32)return;
      lastCableAt=now;
      end.set(0,-.13,.064).applyQuaternion(nozzle.quaternion).add(nozzle.position);
      if(cableInitialized&&end.distanceToSquared(cableTarget)<.00014)return;
      cableTarget.copy(end);cableInitialized=true;
      const slack=Math.min(.68,.22+cableBase.distanceTo(end)*.22);
      const sample=(vec,t)=>{
        vec.lerpVectors(cableBase,end,t);
        vec.y=Math.max(.16,vec.y-Math.sin(Math.PI*t)*slack);
        vec.x+=Math.sin(Math.PI*t)*.10;
      };
      sample(pa,0);
      for(let i=0;i<cableLength;i++){
        sample(pb,(i+1)/cableLength);const piece=cableSegment;
        dir.subVectors(pb,pa);const length=dir.length();
        piece.position.lerpVectors(pa,pb,.5);piece.scale.y=Math.max(.005,length+.015);
        if(length>.001)piece.quaternion.setFromUnitVectors(up,dir.multiplyScalar(1/length));
        piece.updateMatrix();cable.setMatrixAt(i,piece.matrix);pa.copy(pb);
      }
      cable.instanceMatrix.needsUpdate=true;
    }

    const sale=customerFuelSale();
    const docked=()=>['waiting','filling','filled'].includes(sale.phase);
    const gap=(position,point)=>position?Math.hypot(position.x-point.x,position.z-point.z):Infinity;
    const close=(position,point,radius=1.55)=>gap(position,point)<=radius;
    function renderSale() {
      const stop=firstStop;
      loadStop(stop);visitor.visible=sale.phase!=='idle';
      tankMarker.visible=docked()&&(sale.nozzle==='hand'||sale.nozzle==='tank');
      const idx=collisionBoxes.indexOf(visitorBlock);
      if(visitor.visible&&idx<0)collisionBoxes.push(visitorBlock);
      if(!visitor.visible&&idx>=0)collisionBoxes.splice(idx,1);
      if(!visitor.visible){customerCar.updateWheels(0,true);return;}
      if(sale.phase==='leaving')positionOnRoute(visitor,stop.outbound,sale.time/7);
      else positionOnRoute(visitor,stop.inbound,sale.phase==='arriving'?sale.time/8:1);
      customerCar.updateWheels();
      Object.assign(visitorBlock,{x:visitor.position.x,z:visitor.position.z,...redCarExtent(visitor.rotation.y)});
    }
    const departureStart=new THREE.Vector3(),departureEnd=new THREE.Vector3();
    function crossingFuelTime(dt,leaders=[]){
      if(sale.phase!=='leaving'||!highway.crossing||!traffic.crossingSignal)return dt;
      const path=(fuelStops.get(sale.pumpId)||firstStop)?.outbound;
      if(!path)return dt;
      const before=sale.time;
      const at=time=>path.getPointAt(Math.min(1,Math.max(0,time/7)),departureEnd);
      departureStart.copy(at(before));
      const proposed=Math.max(0,departureStart.x-at(before+dt).x);
      if(proposed<.0001)return dt;
      let allowed=crossingTrafficTravel(highway.crossing,traffic.crossingSignal,
        {x:departureStart.x,z:departureStart.z,direction:-1,halfX:2.36,halfZ:1.11},proposed);
      for(const lead of leaders){
        const ahead=departureStart.x-lead.x;
        if(ahead>0&&Math.abs(lead.z-departureStart.z)<2.25)
          allowed=Math.min(allowed,Math.max(0,ahead-5.7));
      }
      if(allowed>=proposed-.0001)return dt;
      let low=0,high=dt;
      for(let i=0;i<10;i++){
        const mid=(low+high)*.5;
        if(departureStart.x-at(before+mid).x<=allowed)low=mid;else high=mid;
      }
      return low;
    }
    function interaction(position,actor){
      if(!docked())return null;
      const atRack=close(position,rack),atScreen=close(position,monitor,1.7),atTank=close(position,cap);
      const atWindow=sale.windowAge>=.34&&close(position,windowPoint,1.35);
      if(!atRack&&!atScreen&&!atTank&&!atWindow)return null;
      if(isPumpWorker(sale.operator)&&sale.phase!=='filling')return {label:'POMPACI MÜŞTERİYLE İLGİLENİYOR'};
      if(sale.phase==='waiting'&&!sale.orderKnown){
        if(atWindow)return {action:'talk',target:windowPoint,label:'AÇIK CAMDAN SÜRÜCÜYLE KONUŞ'};
        return {label:'ÖNCE AÇIK CAMDAN SÜRÜCÜYE KAÇ LİTRE İSTEDİĞİNİ SOR'};
      }
      if(sale.phase==='filling')return {label:'DOLUM · '+sale.litres.toFixed(1)+' / '+sale.amount+' L'};
      if(sale.operator&&sale.operator!==actor)return {label:'POMPA BAŞKA BİR OYUNCUDA'};
      if(sale.nozzle==='rack'&&atRack)return {action:'take',target:rack,label:'TABANCAYI AL · '+sale.request+' L İSTENİYOR'};
      if(sale.nozzle==='hand'){
        if(atTank&&sale.phase==='waiting'&&(!atRack||gap(position,cap)<gap(position,rack)))
          return {action:'attach',target:cap,label:'TABANCAYI DEPOYA TAK'};
        if(atRack)return {action:'return',target:rack,label:'TABANCAYI POMPAYA AS'};
      }
      if(sale.nozzle==='tank'){
        if(sale.phase==='filled'&&atTank)return {action:'detach',target:cap,label:'DOLUM TAMAM · TABANCAYI ÇIKAR'};
        if(sale.phase==='waiting'&&atScreen)return {action:'screen',target:monitor,label:'POMPA EKRANINI KULLAN'};
        if(sale.phase==='waiting'&&atTank)return {label:'TABANCA TAKILI · POMPA EKRANINA GİT'};
      }
      if(atWindow&&sale.phase==='waiting')return {action:'talk',target:windowPoint,label:'SÜRÜCÜYE SİPARİŞİ TEKRAR SOR'};
      return null;
    }
    function act(id,actor,action,position,litres){
      if(isPumpWorker(sale.operator))return 'busy';
      const target={take:rack,attach:cap,start:monitor,detach:cap,return:rack,talk:windowPoint};
      const location={take:'rack',attach:'tank',start:'screen',detach:'tank',return:'rack',talk:'window'};
      if(!target[action]||!close(position,target[action],action==='start'?1.7:action==='talk'?1.35:1.55))return 'far';
      if(action==='talk'&&sale.windowAge<.34)return 'ask';
      const result=customerFuelAction(sale,{id,actor,action,location:location[action],litres});
      if(result==='ok'&&action==='talk')startFuelConversation(sale,'manual-order',voiceSession);
      renderSale();return result;
    }

    renderSale();
    return {sale,visitor,docked,renderSale,interaction,act,dialogueTimeline,updateServiceVisual,
      driverTarget:()=>docked()&&sale.windowAge>=.34?{object:visitor,collider:visitorBlock,active:true,id:sale.id}:null,
      flashlight:()=>[...Array.from(workerVisuals,([id,unit])=>unit.rig.visible?{key:'pump-worker:'+id,rig:unit.rig,freeArm:unit.hand?'left':null,voice:pumpWorkerVoice(id)}:null),
        docked()&&sale.windowAge>=.34&&visitor.visible?{key:'fuel-driver:'+sale.id,vehicle:customerCar,collider:visitorBlock,voice:pumpDriverVoice()}:null].filter(Boolean),
      travelTime:crossingFuelTime,fuelSpeech,windowPoint};
  }
  const sites=new Map(pumpOrder.map(id=>[id,createBay(fuelStops.get(id))]));
  const serviceList=[...sites.values()];
  function enabledPumps(){
    const raw=getUnlockedPumps();
    return Array.isArray(raw)?pumpOrder.filter(id=>raw.includes(id)):pumpOrder;
  }
  for(const stop of fuelStops.values()){
    const display=document.createElement('canvas');display.width=300;display.height=164;
    const ctx=display.getContext('2d'),texture=new THREE.CanvasTexture(display);
    texture.colorSpace=THREE.SRGBColorSpace;
    const frame=new THREE.Group();frame.name=stop.label+' customer pump screen';frame.position.copy(stop.monitor);root.add(frame);
    const housing=new THREE.Mesh(new THREE.BoxGeometry(.59,.36,.076),new THREE.MeshStandardMaterial({color:0x222826,roughness:.78}));
    frame.add(housing);
    const screen=new THREE.Mesh(new THREE.PlaneGeometry(.55,.30),new THREE.MeshBasicMaterial({map:texture}));
    screen.position.z=.041;frame.add(screen);
    stop.display={ctx,texture,last:''};
  }
  function drawPumpDisplays(){
    const unlocked=enabledPumps(),reserved=rescueFuelPump()?.id;
    const personal=redCar.ready&&!redCar.pose.recoveryBusy&&!redCar.pose.roll&&redCar.fuel<redCar.tank-.001?
      redCarFuelPump(redCar.pose,redCar.pose,availablePlayerPumps())?.id:null;
    for(const stop of fuelStops.values()){
      const sale=sites.get(stop.id).sale;
      const {ctx,texture}=stop.display;
      const active=stop.id===sale.pumpId&&sale.phase!=='idle';
      const ownFill=redCar.fueling===stop.id;
      const rescue=stop.id===reserved;
      const tag=ownFill?'ARACIN DOLUYOR':rescue?'ARACINA AYRILDI':stop.id===personal?'OYUNCU ARACI':active&&sale.phase==='filling'?'DOLUM':active&&sale.complete?'DOLUM TAMAM':
        active&&sale.phase==='waiting'&&sale.nozzle==='tank'?'LİTRE GİR':active?'MÜŞTERİ':unlocked.includes(stop.id)?'HAZIR':'KİLİTLİ';
      const line=ownFill||stop.id===personal?Math.floor(redCar.fuel)+' L':active&&sale.phase==='filling'?sale.litres.toFixed(1)+' / '+sale.amount+' L':
        active&&sale.complete?sale.litres.toFixed(1)+' L':'0 L';
      const key=tag+'|'+line;
      if(stop.display.last===key)continue;
      stop.display.last=key;
      ctx.fillStyle='#10211e';ctx.fillRect(0,0,300,164);
      ctx.textAlign='center';ctx.fillStyle='#a1dec4';ctx.font='bold 21px monospace';ctx.fillText(stop.label+' · '+tag,150,49);
      ctx.fillStyle='#e0fff1';ctx.font='bold 33px monospace';ctx.fillText(line,150,109);
      texture.needsUpdate=true;
    }
  }

  let heldEmergencyDriver=null,nextAdmission=0,forecourtTime=0,lastPump=null,serial=0,laneOwner=null;
  const activeBay=id=>serviceList.find(({sale})=>sale.id===id&&sale.phase!=='idle');
  const primary=()=>serviceList.find(({sale})=>sale.phase!=='idle')||serviceList[0];
  function saleDetails(id){
    const unit=id==null?primary():activeBay(id);
    return unit?{...unit.sale,label:fuelStops.get(unit.sale.pumpId)?.label??'–'}:null;
  }
  function interaction(position,actor){
    let best=null,dist=Infinity;
    for(const unit of serviceList){
      const action=unit.interaction(position,actor);
      if(!action)continue;
      const distance=Math.hypot(position.x-unit.windowPoint.x,position.z-unit.windowPoint.z);
      if(distance<dist){dist=distance;const s=unit.sale;best={...action,id:s.id,request:s.request,pumpLabel:fuelStops.get(s.pumpId).label};}
    }
    return best;
  }
  function act(id,actor,action,position,litres){
    const unit=activeBay(id);
    if(!unit)return 'stale';
    if(action==='take'&&serviceList.some(other=>other!==unit&&other.sale.operator===actor))return 'busy';
    return unit.act(id,actor,action,position,litres);
  }
  function dialogueTimeline(listener){
    if(!listener)return null;
    return serviceList.map(unit=>unit.dialogueTimeline(listener)).filter(Boolean).sort((a,b)=>
      Math.hypot(a.x-listener.x,a.z-listener.z)-Math.hypot(b.x-listener.x,b.z-listener.z))[0]??null;
  }
  function updateServiceVisual(now){
    if(Number.isFinite(now)){
      traffic.interpolate(Math.min(.1,Math.max(0,(now-(trafficFrameAt??now))/1000)));
      trafficFrameAt=now;
    }
    const unlocked=enabledPumps();
    for(const [id,unit] of sites)if(unlocked.includes(id)||unit.sale.phase!=='idle')unit.updateServiceVisual(now);
  }
  function selectPump(unlocked){
    const workers=getPumpWorkers(),pose=redCar.pose,extent=redCarExtent(pose.yaw);
    const reserved=recovery.reservedPump??rescueFuelPump()?.id;
    const isFree=id=>{
      if(sites.get(id).sale.phase!=='idle'||redCar.fueling===id||reserved===id)return false;
      const {dock}=fuelStops.get(id);
      return !redCar.ready||Math.abs(pose.x-dock.x)>=2.20+extent.halfX||Math.abs(pose.z-dock.z)>=1.02+extent.halfZ;
    };
    return nextCustomerPump(unlocked,lastPump,id=>workers?.[id]===true&&isFree(id))||nextCustomerPump(unlocked,lastPump,isFree);
  }
  function tick(dt,actors,day,crossingContext={}){
    forecourtTime+=dt;
    const unlocked=enabledPumps(),vehicles=[...(crossingContext.vehicles||[])];
    for(const unit of serviceList)if(unit===laneOwner||(unit.sale.phase==='leaving'&&unit.visitor.position.x<exitX-8)){
      const {visitor}=unit;
      vehicles.push({x:visitor.position.x,z:visitor.position.z,direction:-1,halfX:2.36,halfZ:1.11});
    }
    if(redCar.ready){
      const pose=redCar.pose,extent=redCarExtent(pose.yaw);
      vehicles.push({x:pose.x,z:pose.z,direction:Math.sin(pose.yaw)>=0?1:-1,halfX:extent.halfX,halfZ:extent.halfZ});
    }
    traffic.tick(dt,actors,redCar.ready&&redCar.pose.headlights===2?redCar.pose:null,day,{occupied:crossingContext.occupied,vehicles,fuelPumps:unlocked.length,observers:crossingContext.observers});
    if(!laneOwner)laneOwner=serviceList.find(unit=>unit.sale.phase==='arriving'||(unit.sale.phase==='leaving'&&unit.visitor.position.x>=exitX-8))??null;
    const waiting=!laneOwner?traffic.waiting():null;
    if(waiting&&'queued-driver:'+waiting.id!==heldEmergencyDriver&&forecourtTime>=nextAdmission){
      const id=selectPump(unlocked),driver=id&&traffic.claim();
      if(driver){
        const unit=sites.get(id),s=unit.sale;
        s.time=Math.max(s.time,11);
        tickCustomerFuel(s,0,Math.random,()=>id);
        s.id=++serial;s.roadDriverId=driver.id;s.driverIndex=(driver.id-1)%4;
        laneOwner=unit;lastPump=id;
        nextAdmission=forecourtTime+Math.max(5,12-(unlocked.length-1)*1.6);
      }
    }
    for(const unit of serviceList){
      const {sale}=unit,origin=sale.phase;
      if(origin==='idle')continue;
      if((origin==='arriving'||(origin==='leaving'&&unit.visitor.position.x>=exitX-8))&&laneOwner!==unit){unit.renderSale();continue;}
      const finishing=origin==='filled'&&sale.nozzle==='hand'&&sale.dialogue?.kind==='thanks'&&Boolean(unit.fuelSpeech());
      const workerAction=finishing?null:tickPumpWorker(sale,getPumpWorkers());
      const leaders=serviceList.filter(other=>other!==unit&&other.sale.phase==='leaving'&&other.visitor.position.x<exitX-8).map(other=>other.visitor.position);
      const events=tickCustomerFuel(sale,unit.travelTime(dt,leaders),Math.random,()=>null);
      if(laneOwner===unit&&(origin!==sale.phase||(origin==='leaving'&&unit.visitor.position.x<exitX-8)))laneOwner=null;
      if(origin==='leaving'&&sale.phase==='idle'&&sale.roadDriverId){
        traffic.release(highway.first-48,highway.near,sale.roadDriverId);
        sale.roadDriverId=null;
      }
      if(workerAction==='take')startFuelConversation(sale,'order',voiceSession);
      if(events?.arrived){
        const staffed=getPumpWorkers()?.[sale.pumpId]===true;
        notice('Pompa '+fuelStops.get(sale.pumpId).label+' · '+(staffed?'Pompacı sürücüyü karşılıyor.':'Sürücünün yanına git, kaç litre istediğini sor.'));
      }
      if(events?.departed)notice('Bekleyen sürücü yakıt almadan ayrıldı.');
      if(events?.paid){
        if(isPumpWorker(sale.operator))startFuelConversation(sale,'thanks',voiceSession);
        credit(events.paid,true);
        notice('Yakıt fişi · '+events.litres+' L · ₺'+events.paid+' kasaya girdi.');
      }
      unit.renderSale();
    }
    drawPumpDisplays();
  }
  const playerHits=new Map(),driverProbe=new THREE.Vector3();
  function driverTarget(actor,inArc,lineBlocked){
    if(!actor||typeof inArc!=='function'||typeof lineBlocked!=='function')return null;
    const queued=traffic.waitingVisuals;
    const targets=[];
    for(const unit of serviceList){const target=unit.driverTarget();if(target)targets.push(target);}
    for(const car of queued)targets.push({...car,active:false,id:car.target.id});
    let best=null,distance=Infinity;
    for(const target of targets){
      target.object.updateWorldMatrix(true,false);
      target.object.worldToLocal(driverProbe.set(actor.x,1.23,actor.z));
      if(driverProbe.x>-.54)continue; // driver-side window only
      const p=target.object.localToWorld(new THREE.Vector3(-1.01,1.23,.22));
      const d=Math.hypot(p.x-actor.x,p.z-actor.z);
      if(d>=distance||!inArc(actor.x,actor.z,actor.yaw+(actor.headYaw||0),p.x,p.z)||
        lineBlocked(actor.x,actor.z,p.x,p.z,collisionBoxes,target.collider))continue;
      distance=d;best={...target,point:p};
    }
    return best;
  }
  function hitFuelDriver(actor,now,inArc,lineBlocked){
    const hit=driverTarget(actor,inArc,lineBlocked);
    if(!hit)return false;
    const key=(hit.active?'pump':'queue')+':'+hit.id;
    if(now<(playerHits.get(key)||0)+420)return false;
    if(playerHits.size>12)playerHits.clear();
    playerHits.set(key,now);
    if(hit.active){
      const sale=activeBay(hit.id)?.sale;if(sale)sale.speechLeft=Math.max(sale.speechLeft,1.35);
      traffic.soundAt(hit.point.x,hit.point.z);
    }else traffic.agitate(hit.id);
    notice('Sürücü tepki gösterdi!');
    return true;
  }
  drawPumpDisplays();
  updateServiceVisual(0);
  return {
    get driving() { return intro==='driving'; },
    get parked() { return intro==='parked'; },
    get crossingCars(){return traffic.crossingCars;},
    get crossingSignal(){return traffic.crossingSignal;},
    get camera() { return shot; },
    redCar,updateRedCar,redCarBoardGrip:(slot,inside)=>drawnCar.cockpit.boarding.grip(slot,inside),clearRedCarTow:recovery.clear,
    setRedCarViewer(slot){viewerSeat=slot;drawnCar.cockpit.setViewer(slot);},
    prepareGarageVehicle,selectGarageVehicle:garageSelectResult,
    restoreRedCar(saved,bounds,players=[]){recovery.clear();return redCar.restore(saved,bounds,collisionBoxes,ownerBlock,players);},
    playerFuelPump(position){return redCarFuelPump(redCar.pose,position,usablePlayerPumps());},
    playerRescueFuelPrompt(position){
      const pump=rescueFuelPump();
      return Boolean(pump&&redCarFuelPump(redCar.pose,position,[pump]));
    },
    startPlayerFuel(id,position){return redCar.startFuel(id,position,usablePlayerPumps());},
    begin() {
      if (intro!=='new') return;
      intro='driving';
      owner.visible=true;
      beginIntroBeam();
      const ownerIndex=collisionBoxes.indexOf(ownerBlock);
      if(ownerIndex>=0)collisionBoxes.splice(ownerIndex,1);
      document.body.classList.add('driving'); audio.start(); tune(0); updateDrive(0,innerWidth/innerHeight);
    },
    resumeRadio() { if(intro==='driving')audio.resume(); },
    tune() {
      if(intro!=='driving')return;
      const retryAudio=audio.waitingForGesture;
      audio.resume();
      if(!retryAudio)tune((channel+1)%stations.length);
    },
    finish, updateDrive, tick,
    resumeParked() {
      if(intro==='parked')return;
      // Loading a saved shift skips the cinematic and never starts its radio.
      intro='driving';
      finish();
    },
    get activeService(){return serviceList.some(({sale})=>sale.phase!=='idle');},
    get saleId(){return primary().sale.id;},
    get pumpLabel(){return saleDetails().label;},
    saleDetails,
    trafficCheckpoint:()=>traffic.checkpoint(serviceList.filter(({sale})=>['arriving','waiting','filling'].includes(sale.phase)&&!sale.complete).length),
    restoreTraffic:(checkpoint,day,actors)=>traffic.restore(checkpoint,day,actors,enabledPumps().length),
    trafficRageHit:()=>traffic.rageHit(),
    trafficRageHits:()=>traffic.rageHits(),
    setQueueFlashlightMeters:(meters,holding)=>traffic.setQueueFlashlightMeters(meters,holding),
    angryDrivers:()=>traffic.angryActors(),
    vacuumCapture:(id,dest)=>traffic.vacuumCapture(id,dest),vacuumVehicles:()=>traffic.vacuumVehicles(),vacuumHit:(id,shot)=>traffic.vacuumHit(id,shot),
    stopAngryDriver:(id,kind)=>traffic.stopAnger(id,kind),
    lateTrafficPose:()=>traffic.latePose?.(),
    get status(){
      const unit=primary(),sale=unit.sale,currentStop=fuelStops.get(sale.pumpId);
      let text='';
      if(isPumpWorker(sale.operator)&&sale.phase!=='filling'&&unit.docked())text='Pompa '+currentStop.label+' · Pompacı görevde';
      else if(sale.phase==='waiting')text='Pompa '+currentStop.label+' · '+(sale.orderKnown?sale.request+' L bekleniyor':'Sürücüyle konuş');
      else if(sale.phase==='filling')text='Dolum · '+sale.litres.toFixed(1)+' / '+sale.amount+' L';
      else if(sale.phase==='filled')text='Pompa '+currentStop.label+' · Tabancayı geri as';
      const count=traffic.queueCount;
      return text+(count?(text?' · ':'')+'Yakıt sırasında '+count+' araç':'');
    },
    interaction,act,updateServiceVisual,hitFuelDriver,dialogueTimeline,
    holdEmergencyDriver(key){heldEmergencyDriver=typeof key==='string'?key:null;},
    retireEmergencyDriver(key){
      if(heldEmergencyDriver===key)heldEmergencyDriver=null;
      const unit=typeof key==='string'&&key.startsWith('fuel-driver:')?activeBay(Number(key.slice(12))):null;
      if(unit){
        const {sale}=unit;if(laneOwner===unit)laneOwner=null;
        const {id,driverIndex,dialogueSeq}=sale;
        Object.assign(sale,customerFuelSale(),{id,driverIndex,dialogueSeq});
        unit.renderSale();
        return true;
      }
      if(typeof key==='string'&&key.startsWith('queued-driver:'))return traffic.retireEmergencyDriver(key.slice(14));
      return false;
    },
    flashlightActors(){
      const actors=[];
      for(const unit of serviceList)actors.push(...unit.flashlight());
      for(const entry of traffic.waitingVisuals){
        if(entry.vis&&entry.target.age>=0)
          actors.push({key:'queued-driver:'+entry.target.id,vehicle:entry.vis,collider:entry.collider,
            voice:['gas-attendant-f','office-worker'].includes(fuelDriverRoster[(Number(entry.target.appearance||entry.target.id)-1)%4])?'f':'m'});
      }
      return actors;
    },
    driverPunchPoint(actor,inArc,lineBlocked){return driverTarget(actor,inArc,lineBlocked)?.point||null;},
    holdsNozzle(actor){return serviceList.some(({sale})=>sale.nozzle==='hand'&&sale.operator===actor);},
    releaseCustomerPump(actor){for(const unit of serviceList){releaseCustomerPump(unit.sale,actor);unit.renderSale();}},
    snapshot:()=>({...primary().sale,bays:serviceList.filter(unit=>unit.sale.phase!=='idle').map(unit=>({...unit.sale})),traffic:traffic.snapshot()}),
    sync(snapshot){
      if(!snapshot)return;
      const {traffic:packet,bays,...fuel}=snapshot;
      const incoming=new Map((Array.isArray(bays)?bays.slice(0,4):[fuel]).map(s=>[s?.pumpId,s]));
      for(const [id,unit] of sites){
        const next=incoming.get(id);Object.assign(unit.sale,customerFuelSale(),next||{});
        serial=Math.max(serial,unit.sale.id||0);
        unit.renderSale();
      }
      traffic.sync(packet);drawPumpDisplays();
    }
  };
}
