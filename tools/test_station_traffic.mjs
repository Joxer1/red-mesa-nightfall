import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stationRoadPlan,stationDriveBounds,newHighwayState,stepHighway,waitingHighwayDriver,
  claimHighwayDriver,highwaySnapshot,waitingDriverTarget,queueDriverFrame,QUEUE_MELTDOWN} from '../son-cikis/station-traffic.mjs';
import {createRedCar,redCarCollides} from '../son-cikis/player-car.mjs';
const input={items:[...Array.from({length:7},(_,i)=>({part:'road-tile',
  position:[10*i-30,-.012,18],params:{length:10,width:8},rotY:90})),
  {id:'road-sedan',position:[-4,0,16]}, {id:'road-pickup',position:[26,0,20]},
  {id:'kerb-4',position:[10,0,14]}]};
const road=stationRoadPlan(input);
const next=(state,seconds,rng=()=>.59)=>{for(let i=0;i<seconds*10;i++)stepHighway(state,road,.1,rng);};
test('the extended lanes use the authored tile transform, 43 slabs per end and the original station anchors',()=>{
  assert.deepEqual([road.west,road.east,road.near,road.far],[-465,465,16,20]);
  assert.deepEqual([road.stationWest,road.stationEast,road.first,road.last,road.approach],[-215,215,-30,30,10]);
  assert.equal(road.crossing.x,-56);
  assert.equal(road.tiles.length,86);
  assert.deepEqual([road.tiles[0],road.tiles[1],road.tiles.at(-2),road.tiles.at(-1)],[-40,40,-460,460]);
  assert.ok(road.tiles.every(x=>x<road.first||x>road.last));
  assert.ok(road.holdZ<road.near-2);
});
test('both directions are visible near the station in the first 12 seconds',()=>{
  const state=newHighwayState();
  let eastPassed=false,westPassed=false,firstPull=false;
  for(let i=0;i<120;i++){
    next(state,.1);
    for(const c of state.cars){
      if(Math.abs(c.x-road.approach)>33)continue;
      if(c.direction===1&&c.z===road.far)eastPassed=true;
      if(c.direction===-1&&c.z===road.near)westPassed=true;
      if(c.phase==='turning')firstPull=true;
    }
  }
  assert.ok(eastPassed&&westPassed&&firstPull);
  const visitor=waitingHighwayDriver(state,road);
  assert.deepEqual([visitor.x,visitor.z,visitor.yaw],[road.pullEnd,road.holdZ,-Math.PI/2]);
});
test('visible road traffic keeps flowing alongside an occupied off-road queue',()=>{
  const state=newHighwayState(),passed=[new Set(),new Set()];
  for(let i=0;i<720;i++){
    next(state,.1);
    for(const c of state.cars)if(c.phase==='cruise'&&Math.abs(c.x-road.approach)<14)passed[c.direction===1?0:1].add(c.id);
  }
  assert.ok(passed.every(s=>s.size>=3));
  assert.ok(state.eastTrips>=4&&state.westTrips>=5);
  assert.ok(state.cars.length<=13);
  assert.deepEqual(highwaySnapshot(state).queueCount,3);
  const waiting=state.queue.map(id=>state.cars.find(c=>c.id===id));
  assert.ok(waiting.every(c=>c.phase==='waiting'&&c.z<road.near-2));
  for(let i=1;i<waiting.length;i++)assert.ok(waiting[i].x-waiting[i-1].x>=6);
});
test('the queue admits only its head, remaining cars move forward one slot without a jump',()=>{
  const state=newHighwayState();next(state,70);
  assert.equal(state.queue.length,3);
  const [first,second,third]=state.queue;
  const prior=state.cars.find(c=>c.id===second);
  const x=prior.x;
  assert.equal(claimHighwayDriver(state,road).id,first);
  assert.equal(claimHighwayDriver(state,road),null);
  next(state,.1);
  assert.ok(prior.x<x&&x-prior.x<.4);
  next(state,4);
  assert.equal(waitingHighwayDriver(state,road).id,second);
  assert.equal(claimHighwayDriver(state,road).id,second);
  assert.equal(claimHighwayDriver(state,road),null);
  next(state,4);
  assert.equal(waitingHighwayDriver(state,road).id,third);
});
test('an impatient driver honks at separate intervals before leaving the queue',()=>{
  const state=newHighwayState();next(state,11);
  const visitor=waitingHighwayDriver(state,road);
  assert.ok(visitor);
  assert.equal(state.horn,null);
  while(visitor.wait<=10.8)next(state,.1);
  assert.equal(state.horn,null);
  next(state,1);
  assert.deepEqual(state.horn,{id:1,x:road.pullEnd,z:road.holdZ,repeat:false});
  let lastHorn=-Infinity,revision=0;
  for(let i=0;i<1200&&visitor.phase==='waiting';i++){
    next(state,.1);
    if(state.horn?.id!==revision){
      if(revision)assert.ok(state.clock-lastHorn>=4.6);
      revision=state.horn.id;lastHorn=state.clock;
    }
  }
  assert.equal(visitor.honks,3);
  assert.ok(visitor.phase==='merging'||visitor.phase==='cruise');
  assert.ok(state.queue[0]!==visitor.id);
});
test('blocked traffic cannot teleport through the player car',()=>{
  const state=newHighwayState();next(state,3.1);
  const [car]=state.cars,before=car.x;
  stepHighway(state,road,.25,()=>.5,()=>true);
  assert.equal(car.x,before);
  stepHighway(state,road,.25,()=>.5,()=>false);
  assert.ok(car.x<before);
});

test('only one deterministic driver-side player receives the impatient reaction',()=>{
  const state=newHighwayState();next(state,11);
  const visitor=waitingHighwayDriver(state,road);
  assert.equal(visitor.id%3,1);
  const near=(id,x=visitor.x,z=visitor.z-1.9)=>({id,x,z});
  assert.deepEqual(waitingDriverTarget(visitor,[near('wrong-side',visitor.x,visitor.z+1.5),near('b'),near('a')]),
    near('a'));
  assert.equal(waitingDriverTarget(visitor,[near('remote',visitor.x-8)]),null);
  while(visitor.wait<8.1)stepHighway(state,road,.1,()=>.59,()=>false,[near('b'),near('a')]);
  assert.equal(visitor.reaction.kind,'comic');
  assert.equal(visitor.reaction.target.id,'a');
  const packet=highwaySnapshot(state);
  assert.deepEqual(packet.cars.find(c=>c.id===visitor.id).reaction,visitor.reaction);
  assert.notEqual(packet.cars.find(c=>c.id===visitor.id).reaction,visitor.reaction);
  // Head turns, middle finger rises, and only the latter hand strike sounds.
  state.nextEast=state.nextWest=Infinity;
  for(let i=0;i<7;i++)stepHighway(state,road,.1,()=>.59,()=>false,[near('a')]);
  const gesture=queueDriverFrame(visitor.reaction);
  assert.ok(gesture.look>.9&&gesture.flip>.9&&gesture.hornPress===0);
  assert.equal(state.horn,null);
  while(!state.horn)stepHighway(state,road,.025,()=>.59,()=>false,[near('a')]);
  const honk=queueDriverFrame(visitor.reaction);
  assert.ok(honk.hornArm>.9&&honk.hornPress>.8&&honk.flip===0);
  assert.equal(state.horn.id,1);
  next(state,2);
  assert.equal(visitor.reaction,null);
  assert.equal(visitor.comicShown,true);
});

test('polite queued drivers can honk without making the rude gesture',()=>{
  const state=newHighwayState();next(state,11);
  const visitor=waitingHighwayDriver(state,road);
  state.queue=[3];visitor.id=3;visitor.wait=10.9;
  const actors=[{id:'near',x:visitor.x,z:visitor.z-1.8}];
  for(let i=0;i<5;i++)stepHighway(state,road,.1,()=>.59,()=>false,actors);
  assert.equal(visitor.reaction.kind,'horn');
  assert.equal(queueDriverFrame(visitor.reaction).flip,0);
  assert.equal(state.horn.id,1);
});

test('only a rare long-wait driver bonks the wheel once on its last scheduled horn',()=>{
  const ready=(id,wait)=>{
    const state=newHighwayState();next(state,11);
    const car=waitingHighwayDriver(state,road);
    state.queue=[id];car.id=id;car.honks=2;car.wait=wait;
    state.nextEast=state.nextWest=Infinity;
    return [state,car];
  };
  const [state,car]=ready(4,QUEUE_MELTDOWN.wait-.2);
  const near=[{id:'neighbor',x:car.x,z:car.z-1.8}];
  stepHighway(state,road,.1,()=>.59,()=>false,near);
  assert.equal(car.reaction,undefined);
  stepHighway(state,road,.11,()=>.59,()=>false,near);
  assert.equal(car.reaction.kind,'meltdown');
  assert.equal(state.horn,null);
  next(state,.6);
  assert.ok(queueDriverFrame(car.reaction).bonk>.5);
  assert.equal(state.horn,null);
  stepHighway(state,road,.13,()=>.59);
  const packet=highwaySnapshot(state);
  assert.equal(packet.cars.find(c=>c.id===4).reaction.kind,'meltdown');
  assert.ok(queueDriverFrame(car.reaction).bonk>.9);
  assert.equal(packet.horn.kind,'meltdown');
  assert.equal(packet.horn.repeat,false);
  assert.equal(packet.horn.id,1);
  stepHighway(state,road,.45,()=>.59);
  const recoil=queueDriverFrame(car.reaction);
  assert.ok(recoil.bonk<.01&&recoil.yell>.9);
  next(state,6);
  assert.equal(car.reaction,null);
  assert.equal(state.horn.id,1);

  const [ordinary,other]=ready(5,QUEUE_MELTDOWN.wait+.1);
  next(ordinary,.5);
  assert.equal(other.reaction.kind,'horn');
  assert.equal(ordinary.horn.kind,undefined);
});

function singleCruising(direction=1,style='sedan'){
  const state=newHighwayState(), z=direction>0?road.far:road.near;
  state.nextEast=state.nextWest=Infinity;
  const car={id:11,direction,join:false,phase:'cruise',age:0,x:0,z,
    yaw:direction>0?Math.PI/2:-Math.PI/2,speed:15,honks:0,style};
  state.cars=[car];
  return {state,car};
}
test('both lanes brake for a person directly ahead, honk, then mirror a tantrum and rant',()=>{
  for(const direction of [-1,1]){
    const {state,car}=singleCruising(direction);
    const player={id:'walker',x:direction*6,z:car.z+.08};
    const proceed=(actors=[player])=>stepHighway(state,road,.04,()=>.5,()=>false,actors);
    for(let t=0;t<48;t++)proceed();
    assert.equal(state.horn.kind,'road-warning');
    assert.equal(state.shout,null);
    assert.ok(direction*car.x>0);
    assert.ok(direction*(player.x-car.x)>=2.90,'stops before touching the player');
    const stopped=car.x;
    for(let t=0;t<22;t++)proceed();
    assert.equal(state.horn.kind,'road-rage');
    assert.ok(state.horn.repeat);
    assert.equal(state.shout?.id,undefined);
    for(let t=0;t<32&&!state.shout;t++)proceed();
    assert.ok(state.shout);
    const mirrored=highwaySnapshot(state);
    const reaction=mirrored.cars[0].reaction;
    assert.equal(reaction.target.id,'walker');
    assert.ok(queueDriverFrame(reaction).rage>.8);
    assert.ok(queueDriverFrame(reaction).yell>.5);
    assert.equal(mirrored.shout.id,state.horn.id+1);
    for(let t=0;t<94;t++)proceed();
    assert.equal(car.x,stopped);
    const lastShout=state.shout.id;
    for(let t=0;t<25;t++)proceed([]);
    assert.ok(direction*(car.x-stopped)>5);
    assert.equal(state.shout.id,lastShout,'one rant per road obstruction');
  }
});
test('sidewalk and rear pedestrians do not stop a car; briefly crossing only draws a horn',()=>{
  const {state,car}=singleCruising();
  for(let i=0;i<20;i++)stepHighway(state,road,.05,()=>.5,()=>false,[
    {id:'sidewalk',x:car.x+3.2,z:car.z+1.8},{id:'rear',x:car.x-1,z:car.z}]);
  assert.equal(state.horn,null);
  assert.equal(car.x,15);
  const person={id:'crossing',x:car.x+3,z:car.z};
  for(let i=0;i<18;i++)stepHighway(state,road,.05,()=>.5,()=>false,[person]);
  assert.equal(state.horn.kind,'road-warning');
  for(let i=0;i<38;i++)stepHighway(state,road,.05,()=>.5,()=>false,[]);
  assert.equal(state.shout,null);
  assert.ok(car.x>person.x+20);
});
test('only headlights pointed at a nearby oncoming vehicle honk and anger it; glare does not halt traffic',()=>{
  for(const direction of [-1,1]){
    const {state,car}=singleCruising(direction);
    const beam={x:direction*27,z:car.z+3,yaw:direction<0?Math.PI/2:-Math.PI/2};
    for(let i=0;i<33;i++)stepHighway(state,road,.02,()=>.5,()=>false,[],beam);
    assert.equal(state.horn.kind,'road-warning');
    assert.equal(car.reaction.kind,'road-rage');
    assert.equal(car.reaction.glare,true);
    for(let i=0;i<44;i++)stepHighway(state,road,.02,()=>.5,()=>false,[],beam);
    assert.ok(state.shout);
    assert.ok(direction*car.x>21,'glare does not brake a car');
    const other=singleCruising(direction);
    beam.yaw+=Math.PI;
    for(let i=0;i<42;i++)stepHighway(other.state,road,.03,()=>.5,()=>false,[],beam);
    assert.equal(other.state.horn,null);
    assert.equal(other.state.shout,null);
  }
});


test('a red car can drive beyond the old edge and reach the new sandy turnaround',()=>{
  const old={minX:-222,maxX:222,minZ:-121,maxZ:132};
  const bounds=stationDriveBounds(old,road);
  assert.deepEqual(bounds,{minX:-495,maxX:495,minZ:-121,maxZ:132});
  assert.equal(old.maxX,222);
  assert.equal(redCarCollides({x:470,z:20,yaw:Math.PI/2},bounds,[]),false);
  const car=createRedCar({x:150,z:road.far,yaw:Math.PI/2});
  car.activate();assert.equal(car.enter('driver',car.pose),'ok');
  for(let i=0;i<60*34;i++){
    const now=i*1000/60;
    car.input('driver',{gas:1,steer:0},now);
    car.step(1/60,now,bounds,[]);
  }
  assert.ok(car.pose.x>road.east+15&&car.pose.x<bounds.maxX-2);
  assert.ok(car.fuel>0);
});

test('only a nearby room observer activates distant road traffic; no latent offsite ticking',()=>{
  const state=newHighwayState(),host={id:'host',x:5,z:road.z},guest={id:'guest',x:338,z:road.z};
  const run=(observers,secs=4)=>{for(let i=0;i<secs*10;i++)stepHighway(state,road,.1,()=>.52,()=>false,[host],null,1,{observers});};
  run([host],15);
  assert.deepEqual(state.outerCars,[]);
  assert.equal(state.outerLanes.size,0);
  assert.ok(state.cars.length);
  run([host,{...guest,z:road.z+58}]);
  assert.equal(state.outerLanes.size,0);
  run([host,guest]);
  assert.equal(state.outerLanes.size,1);
  assert.equal(state.outerLanes.has('east'),true);
  assert.ok(state.outerCars.length<=2);
  assert.ok(state.outerCars.some(c=>c.direction===1)&&state.outerCars.some(c=>c.direction===-1));
  assert.ok(state.outerCars.every(c=>c.x>road.stationEast&&c.x<road.east&&!c.join));
  const view=highwaySnapshot(state);
  assert.equal(view.cars.filter(c=>c.outer).length,state.outerCars.length);
  assert.equal(view.queueCount,state.queue.length);
  run([host],.2);
  assert.equal(state.outerLanes.size,0);
  assert.equal(highwaySnapshot(state).cars.filter(c=>c.outer).length,0);
});

test('two remote observer areas share bounded outer traffic without spawns on top of players',()=>{
  const state=newHighwayState(),eyes=[{id:'west',x:-335,z:road.z},{id:'east',x:343,z:road.z}];
  const step=(observers,blocks=()=>false)=>stepHighway(state,road,.1,()=>.52,blocks,eyes,null,1,{observers});
  for(let i=0;i<120;i++)step(eyes);
  assert.ok(state.outerCars.some(c=>c.x<road.stationWest));
  assert.ok(state.outerCars.some(c=>c.x>road.stationEast));
  assert.ok(state.outerCars.length<=4);
  for(const car of state.outerCars){
    assert.ok(Math.min(...eyes.map(p=>Math.hypot(car.x-p.x,car.z-p.z)))>2.7);
    assert.ok(car.id>1e6);
  }
  const still=new Map(state.outerCars.map(c=>[c.id,c.x]));
  step(eyes,()=>true);
  assert.ok(state.outerCars.every(c=>still.get(c.id)===c.x));
});
