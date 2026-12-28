import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {registerMotor,createToonMotors,motorBeat,primeExhaustPop,popSound} from '../son-cikis/toon-motors.mjs?v=vehicle-rig2';
import {buildPlayerCarCabin,separateGlass} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs?v=glass1';

function rig(mobile=false){
  const scene=new T.Scene(),car=new T.Group(),view=new T.PerspectiveCamera(54,1.6,.02,110);
  scene.add(car);
  view.position.set(1,1.4,6);view.lookAt(0,.7,0);
  const motors=createToonMotors(T,scene,{mobile});
  registerMotor(car);
  return {scene,car,view,motors};
}
test('three spaced exhaust beats followed by a pause',()=>{
  for(const seed of [0,.15,.95]){
    const t=(5.6+seed*3.8)*(1-seed)+.001;
    const ids=[0,.18,.41,.85,3].map(dt=>motorBeat(t+dt,seed).id);
    assert.deepEqual(ids,[3,4,5,5,5]);
  }
});
test('parked vehicles breathe without pose drift, remove cleanly and respect reduced motion',()=>{
  const {car,view,motors}=rig(true);
  car.updateMatrixWorld();const base=car.matrix.clone();
  for(let i=0;i<150;i++){
    motors.draw(view,i/30,null);
    assert.ok(motors.batch.count>=8);
    assert.ok(!car.matrix.equals(base));
    motors.restore();
    assert.ok(car.matrixWorld.equals(base));assert.ok(car.matrixAutoUpdate);
  }
  motors.draw(view,6,null,true);assert.ok(car.matrix.equals(base));motors.restore();
  car.removeFromParent();motors.draw(view,10,null);assert.equal(motors.batch.count,0);
});
test('steering, moving hands and shifting stay in cockpit space in first and third person',()=>{
  const {car,view,motors}=rig();
  const cabin=buildPlayerCarCabin(T,car,false,null);
  const wheel=car.getObjectByName('Red car turning steering wheel'),gear=car.getObjectByName('Moving automatic gear lever');
  const palm=car.getObjectByName('Player hand');
  const sample=()=>[wheel.rotation.z,gear.rotation.x,...palm.position.toArray()];
  const update=age=>cabin.update(.016,{steering:age,gear:'N',shift:{age,from:'N',to:'D1'},windowsOpen:false,windowSerial:0},['driver'],()=>({}));
  update(0);const start=sample();update(.48);const turn=sample();
  assert.notEqual(start[0],turn[0]);assert.notEqual(start[1],turn[1]);assert.notDeepEqual(start.slice(2),turn.slice(2));
  const base=car.matrix.clone();
  motors.draw(view,1,null);assert.deepEqual(sample(),turn);motors.restore();
  view.position.set(.4,1.25,.1);motors.draw(view,1.016,null);
  assert.ok(car.matrix.equals(base));assert.deepEqual(sample(),turn);assert.equal(motors.batch.count,0);motors.restore();
});
test('nearby moving cars leave finite smoke puffs behind, with bounded draw cost',()=>{
  const {car,view,motors}=rig(true);
  view.position.set(1,1,-7);view.lookAt(0,.7,0);
  let puffs=0;
  for(let i=0;i<330;i++){
    car.position.z+=.007;
    motors.draw(view,i/30,null);
    puffs=Math.max(puffs,motors.batch.count-3);
    assert.ok(motors.batch.count<=640);
    motors.restore();
  }
  assert.ok(puffs>=9);car.visible=false;motors.draw(view,13,null);assert.equal(motors.batch.count,0);
});

function panel(vertices,swatch){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(Array.from({length:3},()=>[(swatch+.5)/32,.5]).flat(),2));
  g.setIndex([0,1,2]);g.computeVertexNormals();
  const root=new T.Group(),mesh=new T.Mesh(g,new T.MeshBasicMaterial());
  mesh.name='cabin';root.add(mesh);return {root,mesh};
}
test('side-only sedan gets one fixed front pane that stays up when the windows lower',()=>{
  const {root}=panel([.86,.96,-.8,.86,.96,-.4,.74,1.39,-.6],10);
  const cab=buildPlayerCarCabin(T,root,true,null),screen=root.getObjectByName('Clear windshield');
  assert.ok(screen?.visible&&screen.material.transparent&&!screen.material.depthWrite);
  const outside=screen.material.opacity;
  cab.setViewer(0);assert.ok(screen.material.opacity<.1);
  for(let i=0;i<45;i++)cab.update(1/30,{windowsOpen:true,windowSerial:1,steering:0,gear:'N'},[],()=>null);
  assert.ok(screen.visible);assert.equal(screen.position.y,0);
  cab.setViewer(-1);assert.equal(screen.material.opacity,outside);
  assert.equal(root.getObjectsByProperty('name','Clear windshield').length,1);
});
test('pickup upper pane uses slot 12, sedan roof stays solid, front is never assigned to a door',()=>{
  const v=[0,1.84,.92,-.89,1.84,.92,-.95,1.412,1.332];
  const {root,mesh}=panel(v,12),sides=[];
  separateGlass(T,mesh,'pickup',sides);
  assert.equal(sides.length,0);
  assert.equal(root.getObjectByName('Clear windshield and rear glass').geometry.index.count,3);
  assert.equal(root.getObjectByName('Clear windshield'),undefined);
  const sedan=panel(v,12);separateGlass(T,sedan.mesh,'cabin',[]);
  assert.equal(sedan.mesh.geometry.index.count,3);
});

// The actual bus mesh's grip frame comes from its separated steering wheel.
// A world-map sibling must receive precisely the same transient matrix as
// the bus, without moving walking riders or altering simulation transforms.
test('bus cabin palms follow the animated wheel at idle and while traveling',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const {installBusCabin,BUS_STEER_LIMIT}=await import('../son-cikis/bus-cabin.mjs');
  globalThis.self??=globalThis;
  globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
  const bytes=await readFile(new URL('../son-cikis/assets/station-home/replacement-bus.glb',import.meta.url));
  const bus=(await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')).scene;
  const scene=new T.Scene(),map=new T.Group(),car=new T.Group(),actor=new T.Group(),walker=new T.Group();
  scene.add(map);map.position.set(2,0,1);map.rotation.y=.17;
  map.add(car,actor,walker);car.add(bus);
  const cabin=installBusCabin(T,bus);assert.ok(cabin);
  const driverHands=[new T.Group(),new T.Group()];actor.add(...driverHands);
  actor.scale.setScalar(.94);actor.position.set(.3,1,1.2);actor.rotation.y=.37;
  walker.position.set(-4,0,1);
  const view=new T.PerspectiveCamera(64,1.6,.02,110);
  const motors=createToonMotors(T,scene,{mobile:true});
  registerMotor(car,'bus',{followers:()=>[actor]});
  const palmCenter=(hand,side)=>hand.localToWorld(new T.Vector3(side*.062/.94,0,0));
  let maxError=0,bodyChanged=0;
  for(let i=0;i<100;i++){
    const angle=Math.sin(i*.25)*BUS_STEER_LIMIT;
    car.position.z=i>=50?(i-50)*.04:0;car.rotation.y=Math.sin(i*.05)*.35;
    cabin.update(angle,0,i*.03);
    scene.updateMatrixWorld(true);
    view.position.copy(car.getWorldPosition(new T.Vector3()).add(new T.Vector3(4,2,6)));
    view.lookAt(car.getWorldPosition(new T.Vector3()).add(new T.Vector3(0,1,0)));
    for(const [index,side] of [1,-1].entries()){
      const frame=cabin.gripPose(side),hand=driverHands[index];
      hand.position.copy(actor.worldToLocal(frame.position));
      hand.quaternion.copy(actor.getWorldQuaternion(new T.Quaternion()).invert().multiply(frame.quaternion));
    }
    scene.updateMatrixWorld(true);
    const baseCar=car.matrix.clone(),baseActor=actor.matrix.clone(),baseWalker=walker.matrixWorld.clone();
    const handsBefore=driverHands.map((hand,index)=>palmCenter(hand,index===0?1:-1));
    motors.draw(view,i/30,null);
    if(!car.matrix.equals(baseCar))bodyChanged++;
    for(const [index,side] of [1,-1].entries()){
      const rim=cabin.grip(side,new T.Vector3());
      maxError=Math.max(maxError,palmCenter(driverHands[index],side).distanceTo(rim));
    }
    assert.ok(walker.matrixWorld.equals(baseWalker),'unseated actors stay in world coordinates');
    motors.restore();
    assert.ok(car.matrix.equals(baseCar));assert.ok(actor.matrix.equals(baseActor));
    assert.ok(actor.matrixAutoUpdate&&car.matrixAutoUpdate);
    for(const [index,side] of [1,-1].entries())assert.ok(handsBefore[index].distanceTo(palmCenter(driverHands[index],side))<1e-8);
    for(const hub of cabin.tyreHubs)assert.ok(Math.abs(hub.rotation.y-(/_f/.test(hub.name)?-angle*.31:0))<1e-10);
  }
  assert.ok(bodyChanged>90,'cartoon rocking still runs');
  assert.ok(maxError<1e-7,'palm contact must not drift: '+maxError);
});
test('route-driven wheels steer left and right, roll backwards and reset after spawn or teleport',async()=>{
  const {createRouteWheelMotion,buildRouteWheelRig}=await import('../son-cikis/route-wheel-visual.mjs');
  const car=new T.Group();
  for(const x of [-1,1])for(const z of [-1.4,1.4]){
    const hub=new T.Group();hub.position.set(x,.33,z);hub.name='wheel-'+(z>0?'front':'back')+'-'+(x>0?'left':'right');car.add(hub);
  }
  const rig=buildRouteWheelRig(T,car,.33),move=createRouteWheelMotion();assert.equal(rig.count,4);
  const check=(state,sign)=>{
    rig.apply(state);
    for(const hub of car.children){
      const axle=new T.Vector3(1,0,0).applyQuaternion(hub.quaternion);
      if(hub.position.z>0)assert.ok(sign*(-axle.z)>.01);
      else assert.ok(Math.abs(axle.z)<1e-8,'rear wheel rolls without yaw');
    }
  };
  move.sample(0,0,0,.05);
  let s=move.sample(.04,.25,.3,.05);assert.ok(s.steer>0&&s.meters>0);check(s,1);
  move.reset();move.sample(0,0,0,.05);
  s=move.sample(-.04,.25,-.3,.05);check(s,-1);
  move.reset();move.sample(0,0,0,.05);
  s=move.sample(.04,-.25,-.3,.05);assert.ok(s.meters<0);check(s,1);
  s=move.sample(40,30,2,.05);assert.equal(s.steer,0);assert.equal(s.meters,0);
  rig.apply(s);assert.ok(car.children.every(hub=>hub.quaternion.angleTo(new T.Quaternion())<1e-8));
});


test('original parked body waveform is exact even if optional driver pose fails',()=>{
  const scene=new T.Scene(),car=new T.Group(),view=new T.PerspectiveCamera(54,1.6,.02,110);
  view.position.set(1.5,1.6,6);view.lookAt(0,.7,0);scene.add(car);
  const failing=new T.Group();scene.add(failing);
  failing.updateWorldMatrix=()=>{throw new Error('stale optional driver');};
  const motors=createToonMotors(T,scene);
  registerMotor(car,'sedan',{inside:()=>false,followers:()=>[failing]});
  const seed=(car.id*.61803398875)%1,tau=Math.PI*2;
  for(let i=0;i<180;i++){
    const t=i/30, rhythm=t*(2.7+seed*.94)+seed*tau,b=motorBeat(t,seed);
    const bounce=.032*Math.sin(rhythm*2)+.012*Math.sin(rhythm)+b.pulse*.042;
    const expected=new T.Matrix4().makeRotationZ(.018*Math.sin(rhythm));
    expected.elements[5]*=1+bounce;expected.elements[0]*=1-.38*bounce;
    motors.draw(view,t,null,false);
    assert.ok(car.matrix.elements.every((v,j)=>Math.abs(v-expected.elements[j])<1e-12));
    assert.ok(motors.batch.count>0,'vehicle face/exhaust survives a stale driver');
    motors.restore();assert.ok(car.matrix.equals(new T.Matrix4()));
  }
});

test('explicit outside viewer does not lose cartoon motion when close to the car door',()=>{
  const scene=new T.Scene(),car=new T.Group(),view=new T.PerspectiveCamera(72,1.6,.02,110);scene.add(car);
  const motors=createToonMotors(T,scene);let inside=false;
  registerMotor(car,'sedan',{inside:()=>inside});view.position.set(.86,1.45,1.2);view.lookAt(0,.7,0);
  const base=car.matrix.clone();motors.draw(view,1.1,null);assert.notDeepEqual(car.matrix.elements,base.elements);motors.restore();
  inside=true;motors.draw(view,1.1,null);assert.deepEqual(car.matrix.elements,base.elements);motors.restore();
});

test('CC0 exhaust asset is compact PCM with two isolated source samples',async()=>{
  const {readFile}=await import('node:fs/promises');
  const dir=new URL('../son-cikis/assets/station-scenery/',import.meta.url);
  const wav=await readFile(new URL('exhaust-pop.wav',dir));
  assert.ok(wav.length<20000);
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.readUInt16LE(22),1);
  assert.equal(wav.readUInt32LE(24),24000);
  function peak(a,b){let peak=0;for(let i=Math.round(a*24000);i<Math.round(b*24000);i++)peak=Math.max(peak,Math.abs(wav.readInt16LE(44+i*2)));return peak;}
  assert.ok(peak(0,.145)>20000);assert.equal(peak(.146,.169),0);assert.ok(peak(.17,.36)>20000);
  const credits=await readFile(new URL('exhaust-pop-SOURCES.md',dir),'utf8');
  assert.match(credits,/freesound.org\/people\/modusmogulus\/sounds\/797835/);
  assert.match(credits,/CC0 1\.0 Universal/);
});
function audioMock(){
  const records=[],bus={name:'master'},node=(kind)=>{
    const n={kind,links:[],connect(dest){this.links.push(dest);},disconnect(){this.disconnected=true;}};
    records.push(n);return n;
  };
  const param=()=>({setValueAtTime(value){this.value=value;},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}});
  const ctx={state:'running',currentTime:1,decodeAudioData:async()=>({duration:.39}),
    createGain(){return Object.assign(node('gain'),{gain:param()});},
    createStereoPanner(){return Object.assign(node('pan'),{pan:param()});},
    createBufferSource(){return Object.assign(node('sample'),{playbackRate:param(),start(...a){this.args=a;}});},
    createOscillator(){return Object.assign(node('osc'),{frequency:param(),start(){},stop(){}});}
  };return {records,bus,ctx};
}
test('exhaust sprite is fetched once, both samples use existing volume/pan bus and disconnect',async()=>{
  const {ctx,bus,records}=audioMock();let fetches=0;
  const loader=async url=>{fetches++;assert.ok(url.pathname.endsWith('exhaust-pop.wav'));return {ok:true,arrayBuffer:async()=>new ArrayBuffer(8)};};
  await Promise.all([primeExhaustPop(ctx,loader),primeExhaustPop(ctx,loader)]);
  popSound(ctx,bus,.4,.7,.72);popSound(ctx,bus,.8,-.5,1);
  assert.equal(fetches,1);
  const samples=records.filter(n=>n.kind==='sample'),gains=records.filter(n=>n.kind==='gain'),pans=records.filter(n=>n.kind==='pan');
  assert.deepEqual(samples.map(n=>n.args),[[1,0,.145],[1,.17,.19]]);
  assert.ok(Math.abs(gains[0].gain.value-.036)<1e-8);
  assert.equal(gains[1].gain.value,.1);
  assert.deepEqual(pans.map(n=>n.pan.value),[.7,-.5]);
  assert.ok(pans.every(n=>n.links[0]===bus));
  samples.forEach(n=>n.onended());assert.ok(records.every(n=>n.disconnected));
});
test('sample download failure preserves procedural fallback without retries',async()=>{
  const {ctx,bus,records}=audioMock();let fetches=0;
  const loader=async()=>{fetches++;throw Error('offline');};
  assert.equal(await primeExhaustPop(ctx,loader),null);
  popSound(ctx,bus,.5,0,1);popSound(ctx,bus,.3,0,.72);
  assert.equal(fetches,1);assert.equal(records.filter(n=>n.kind==='osc').length,2);
  assert.equal(records.filter(n=>n.kind==='sample').length,0);
});
