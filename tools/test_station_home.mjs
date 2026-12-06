import test from 'node:test';
import assert from 'node:assert/strict';
import {BUS_SERVICE,BUS_NPCS,busRideSegment,busPassengerCue,busNpcCabinFrame,busDoorAmount} from '../son-cikis/bus-passengers.mjs';
import {BUS_CABIN_FLOOR,BUS_PASSENGER_X,busSteeringAngle,makeBusRenderMaterials} from '../son-cikis/bus-cabin.mjs';
import {HOME_DURATIONS,HOME_ASSETS,homePlan,homeTravelState,startHomeBus,
  boardHomeBus,stepHomeBus,homeBusStopAt,homeBusSnapshot,syncHomeBusSnapshot,releaseHomeBusSeat,normalizeHomeNeeds,applyHomeAction,sleepFrame,HOME_SLEEP,completeHomeSleep,homeActivityFrame,HOME_BUS_SEATS,prepareBusActorCulling} from '../son-cikis/station-home.mjs';

test('station departures need night, closed shop and an actually loaded bus',()=>{
  const state=homeTravelState();
  assert.equal(startHomeBus(state,'station',{night:true,closed:true,modelReady:false}),'loading');
  assert.equal(startHomeBus(state,'station',{night:false,closed:true,modelReady:true}),'day');
  assert.equal(startHomeBus(state,'station',{night:true,closed:false,modelReady:true}),'open');
  assert.equal(state.phase,'idle');
  assert.equal(startHomeBus(state,'station',{night:true,closed:true,modelReady:true}),'waiting');
  assert.equal(startHomeBus(state,'home',{modelReady:true}),'busy');
  assert.equal(state.from,'station');
});
test('first boarding starts ten real seconds; next riders cannot shorten or restart it',()=>{
  const s=homeTravelState();
  startHomeBus(s,'station',{night:true,closed:true,modelReady:true});
  assert.equal(boardHomeBus(s,true,'host'),false);
  assert.equal(stepHomeBus(s,HOME_DURATIONS.approach-.25),null);
  assert.deepEqual(stepHomeBus(s,.25),{event:'ready',from:'station'});
  assert.equal(boardHomeBus(s,false,'host'),false);
  stepHomeBus(s,17);
  assert.equal(boardHomeBus(s,true,'host'),true);
  assert.equal(s.phase,'boarding');
  assert.equal(s.elapsed,0);
  assert.equal(stepHomeBus(s,9.75),null);
  assert.equal(boardHomeBus(s,true,'guest'),true);
  assert.equal(s.elapsed,9.75);
  assert.deepEqual(s.seats,['host','guest',null,null]);
  assert.deepEqual(stepHomeBus(s,.25),{event:'departed',from:'station'});
  assert.equal(boardHomeBus(s,true,'late'),false);
  assert.equal(stepHomeBus(s,HOME_DURATIONS.ride-.25),null);
  assert.deepEqual(stepHomeBus(s,.25),{event:'arrived',from:'station'});
  assert.equal(s.arrivedFrom,'station');
  assert.equal(stepHomeBus(s,1),null);
});
test('room mirror shares phase, elapsed time and distinct seat IDs, rejecting stale frames',()=>{
  const host=homeTravelState(),guest=homeTravelState();
  startHomeBus(host,'home',{modelReady:true});
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.equal(guest.phase,'approach');
  const old=homeBusSnapshot(host);
  stepHomeBus(host,HOME_DURATIONS.approach);
  boardHomeBus(host,true,'host');boardHomeBus(host,true,'guest');boardHomeBus(host,true,'third');boardHomeBus(host,true,'fourth');
  assert.equal(boardHomeBus(host,true,'full'),false);
  stepHomeBus(host,8);
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.equal(guest.elapsed,8);
  assert.deepEqual(guest.seats,['host','guest','third','fourth']);
  assert.equal(releaseHomeBusSeat(host,'host'),true);
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.deepEqual(guest.seats,[null,'guest','third','fourth']);
  assert.equal(syncHomeBusSnapshot(guest,old),false);
  stepHomeBus(host,2);
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.equal(guest.phase,'riding');
  stepHomeBus(host,HOME_DURATIONS.ride);
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.equal(guest.arrivedFrom,'home');
  assert.equal(syncHomeBusSnapshot(guest,old),false);
});
test('return works in daylight and a missed bus can be called again',()=>{
  const s=homeTravelState();const ready={modelReady:true};
  assert.equal(startHomeBus(s,'home',ready),'waiting');
  assert.equal(stepHomeBus(s,HOME_DURATIONS.approach).event,'ready');
  assert.deepEqual(stepHomeBus(s,HOME_DURATIONS.board),{event:'missed',from:'home'});
  assert.equal(startHomeBus(s,'home',ready),'waiting');
});
test('shelters are outside the highway carriageway and the home fits the extended map',()=>{
  const plan=homePlan({items:[
    {part:'road-tile',position:[-30,-.012,18]},{part:'road-tile',position:[30,-.012,18]},
  ]});
  assert.ok(plan.stationStop.x<-35&&plan.homeStop.x<=-200);
  assert.ok(plan.stationStop.x-plan.homeStop.x>=160);
  assert.ok(plan.stationStop.z<14&&plan.homeStop.z>22);
  assert.ok(Math.abs(plan.inside.x)<215&&Math.abs(plan.inside.z)<75);
  assert.deepEqual(plan.exterior,plan.inside);
  assert.match(HOME_ASSETS.bus,/replacement-bus\.glb$/);
  assert.match(HOME_ASSETS.house,/kenney-ranch-house\.glb$/);
  assert.match(HOME_ASSETS.houseFallback,/kenney-house\.glb$/);
  assert.match(HOME_ASSETS.shelter,/large-shelter\.glb$/);
  assert.equal(homeBusStopAt(plan,{x:plan.stationStop.x+4,z:plan.stationStop.z}), 'station');
  assert.equal(homeBusStopAt(plan,{x:plan.homeStop.x,z:plan.homeStop.z-2.3}), 'home');
  assert.equal(homeBusStopAt(plan,{x:plan.stationStop.x+6,z:plan.stationStop.z}), null);
});
test('rest, food, water, toilet and handwash affect their relevant needs',()=>{
  const n=normalizeHomeNeeds({energy:12,food:0,water:-5,toilet:94,clean:126});
  assert.deepEqual(n,{energy:12,food:0,water:0,toilet:94,clean:100});
  applyHomeAction(n,'sleep');applyHomeAction(n,'eat');applyHomeAction(n,'drink');
  assert.deepEqual(n,{energy:100,food:100,water:100,toilet:100,clean:100});
  applyHomeAction(n,'toilet');
  assert.equal(n.toilet,0);assert.equal(n.clean,25);
  applyHomeAction(n,'wash');assert.equal(n.clean,100);
});

test('daytime naps restore energy at the existing blackout beat and never request a clock change',()=>{
  const needs=normalizeHomeNeeds({energy:31});
  const attempts=[];
  const nap={seq:7,time:HOME_SLEEP.morning-.001,nightAtStart:false};
  const change=packet=>attempts.push(packet);
  assert.equal(completeHomeSleep(nap,needs,change),false);
  assert.equal(needs.energy,31);
  nap.time=HOME_SLEEP.morning;
  assert.equal(completeHomeSleep(nap,needs,change),true);
  assert.equal(needs.energy,100);
  nap.time=HOME_SLEEP.duration;
  assert.equal(completeHomeSleep(nap,needs,change),false);
  assert.deepEqual(attempts,[]);
});
test('a nighttime sleep requests dawn once and a denied skip still serves as rest',()=>{
  const needs=normalizeHomeNeeds({energy:37});
  const requests=[];
  const sleep={seq:8,time:HOME_SLEEP.morning,nightAtStart:true};
  const deny=payload=>{requests.push(payload);return false;};
  assert.equal(completeHomeSleep(sleep,needs,deny),true);
  assert.deepEqual(requests,[{seq:8}]);
  assert.equal(needs.energy,100);
  assert.equal(completeHomeSleep(sleep,needs,deny),false);
  assert.deepEqual(requests,[{seq:8}]);
});
test('sleep lies down first, advances only at complete eye closure, then opens eyes before standing',()=>{
  assert.deepEqual(sleepFrame(0),{lying:0,blink:0,morning:false});
  assert.ok(sleepFrame(.8).lying>0&&sleepFrame(.8).lying<1);
  assert.deepEqual(sleepFrame(HOME_SLEEP.black),{lying:1,blink:1,morning:false});
  assert.deepEqual(sleepFrame(HOME_SLEEP.morning),{lying:1,blink:1,morning:true});
  assert.deepEqual(sleepFrame(HOME_SLEEP.open),{lying:1,blink:0,morning:true});
  assert.ok(sleepFrame(HOME_SLEEP.stand+.85).lying<1);
  assert.deepEqual(sleepFrame(HOME_SLEEP.duration),{lying:0,blink:0,morning:true});
});


test('house activity frames show a pickup before the bite and a separate return',()=>{
  assert.equal(homeActivityFrame('eat',0).mouth,0);
  assert.equal(homeActivityFrame('eat',1.00).grip,1);
  assert.ok(homeActivityFrame('eat',1.64).mouth>.95);
  assert.ok(homeActivityFrame('eat',2.83).mouth>.95);
  assert.equal(homeActivityFrame('eat',4.1).grip,0);
  assert.equal(homeActivityFrame('drink',1.53).mouth,1);
  assert.equal(homeActivityFrame('drink',3.66).focus,0);
});
test('house water and toilet effects happen in a readable authored order',()=>{
  const scoop=homeActivityFrame('wash',1.52),rinse=homeActivityFrame('wash',2.78),spit=homeActivityFrame('wash',4.05);
  assert.ok(scoop.stream&&scoop.scooping===1&&scoop.mouth<.01);
  assert.ok(rinse.mouth>.98&&rinse.spit===0);
  assert.ok(spit.spit>0&&spit.spit<1&&spit.mouth<.01);
  assert.equal(homeActivityFrame('toilet',1.2).waste,0);
  assert.ok(homeActivityFrame('toilet',2.4).waste>0);
  assert.equal(homeActivityFrame('toilet',2.30).flush,0);
  assert.ok(homeActivityFrame('toilet',4.38).flush>0);
  assert.equal(homeActivityFrame('toilet',5.1).flush,1);
});

test('each passenger and eye has a distinct measured authored bus seat anchor',()=>{
  assert.deepEqual(HOME_BUS_SEATS.map(({x,z})=>[x,z]),[
    [-BUS_PASSENGER_X,.48],[BUS_PASSENGER_X,.48],[-BUS_PASSENGER_X,-.24],[BUS_PASSENGER_X,-.24]
  ]);
  for(const seat of HOME_BUS_SEATS){
    const rear=seat.z>0?.238:-.482;
    assert.ok(seat.z>rear+.17&&seat.z<rear+.46);
    assert.ok(seat.eyeY>1.853&&seat.eyeY<2.58);
    assert.ok(seat.floorY===BUS_CABIN_FLOOR&&seat.cushionY-seat.floorY>.35&&seat.cushionY<seat.eyeY);
  }
});

test('shared home actions accept only an active known activity at its own furniture',async()=>{
  const {sanitizeHomeActivity}=await import('../son-cikis/station-home.mjs');
  const points={eat:{x:12,z:9},drink:{x:13,z:9},sleep:{x:10,z:9},toilet:{x:16,z:9}};
  for(const [key,point] of Object.entries(points)){
    const packet={key,seq:2,elapsed:.35,remoteCamera:'not relayed'};
    assert.deepEqual(sanitizeHomeActivity(packet,point,points),{key,seq:2,elapsed:.35});
    assert.equal(sanitizeHomeActivity(packet,{...point,x:point.x-3},points),null);
    assert.equal(sanitizeHomeActivity({...packet,elapsed:70},point,points),null);
    assert.equal(sanitizeHomeActivity({...packet,seq:1.5},point,points),null);
  }
  assert.equal(sanitizeHomeActivity({key:'constructor',seq:1,elapsed:0},points.eat,points),null);
  assert.equal(sanitizeHomeActivity({key:'eat',seq:1,elapsed:NaN},points.eat,points),null);
});
test('remote observers sample bites, sips, seated toilet and lie/sleep/rise without restarts',async()=>{
  const {receiveHomeActivity,remoteHomeActivityFrame}=await import('../son-cikis/station-home.mjs');
  const receive=(key,elapsed,now=1000)=>receiveHomeActivity(null,{key,seq:4,elapsed},now);
  assert.ok(remoteHomeActivityFrame(receive('eat',1.64),1000).mouth>.9);
  assert.ok(remoteHomeActivityFrame(receive('drink',1.53),1000).mouth>.9);
  const toilet=remoteHomeActivityFrame(receive('toilet',2.40),1000);
  assert.ok(toilet.seat>.95&&toilet.waste>.6);
  assert.ok(remoteHomeActivityFrame(receive('toilet',4.42),1000).flush>.25);
  assert.ok(remoteHomeActivityFrame(receive('sleep',.7),1000).lying<.6);
  const asleep=remoteHomeActivityFrame(receive('sleep',2.8),1000);
  assert.equal(asleep.lying,1);assert.equal(asleep.blink,1);
  assert.ok(remoteHomeActivityFrame(receive('sleep',5.9),1000).lying<.9);
  const bite=receive('eat',1.2);
  assert.equal(receiveHomeActivity(bite,{key:'eat',seq:3,elapsed:0},1100),bite);
  const continued=receiveHomeActivity(bite,{key:'eat',seq:4,elapsed:1.31},1120);
  assert.ok(remoteHomeActivityFrame(continued,1120).elapsed>1.3);
  assert.equal(remoteHomeActivityFrame(continued,1800),null);
  assert.equal(receiveHomeActivity(continued,null,1800),null);
});


test('autonomous host bus runs with no player and mirrors NPC boarding at real stops',()=>{
  const host=homeTravelState(),guest=homeTravelState();
  assert.equal(startHomeBus(host,'station',{modelReady:true,automatic:true}),'waiting');
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.equal(busPassengerCue(guest,1,1).mode,'wait');
  assert.equal(stepHomeBus(host,HOME_DURATIONS.approach).event,'ready');
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.ok(busDoorAmount(guest,1)>.95);
  assert.equal(busPassengerCue(guest,2.3,1).mode,'board');
  assert.equal(busPassengerCue(guest,7,1).mode,'seated');
  assert.equal(stepHomeBus(host,BUS_SERVICE.originDwell).event,'departed');
  assert.ok(!host.seats.some(Boolean));
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.equal(busRideSegment(BUS_SERVICE.midStart+.1).key,'mid');
  assert.equal(busPassengerCue(guest,6,3).mode,'wait');
  assert.equal(busPassengerCue(guest,14,1).mode,'exit');
  assert.equal(busPassengerCue(guest,16.4,3).mode,'board');
  assert.equal(busPassengerCue(guest,21,3).mode,'seated');
  assert.equal(busPassengerCue(guest,22,1).mode,'walk-away');
  assert.equal(stepHomeBus(host,BUS_SERVICE.ride).event,'dock-arrived');
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.equal(busPassengerCue(guest,2,2).mode,'exit');
  assert.deepEqual(busPassengerCue(host,2,2),busPassengerCue(guest,2,2));
  assert.equal(stepHomeBus(host,BUS_SERVICE.alight).event,'final-departure');
  assert.equal(stepHomeBus(host,BUS_SERVICE.leave).event,'arrived');
  assert.equal(host.phase,'idle');
});

test('first passenger preserves exactly ten seconds even on autonomous service and NPC progress does not rewind',()=>{
  const state=homeTravelState();
  startHomeBus(state,'station',{modelReady:true,automatic:true});
  stepHomeBus(state,HOME_DURATIONS.approach);
  stepHomeBus(state,2.3);
  const before=busPassengerCue(state,state.elapsed,1);
  boardHomeBus(state,true,'a');assert.equal(state.elapsed,0);
  assert.deepEqual(busPassengerCue(state,0,1),before);
  assert.equal(stepHomeBus(state,9.95),null);
  boardHomeBus(state,true,'b');
  assert.deepEqual(state.seats.slice(0,2),['a','b']);
  assert.equal(stepHomeBus(state,.075).event,'departed');
});

test('NPC feet climb steps rather than crossing the closed wall and steering respects shortest heading delta',()=>{
  const seat=BUS_NPCS[1].seat;
  const pose=amount=>busNpcCabinFrame(seat,{mode:'board',amount},1);
  assert.equal(pose(0).at.y,0);
  assert.ok(pose(.50).at.y>.45&&pose(.50).at.y<1.01);
  assert.equal(pose(1).at.y,BUS_CABIN_FLOOR);
  assert.equal(pose(1).sit,1);
  assert.equal(Math.abs(busSteeringAngle(3.14,-3.14,0)),0);
  assert.ok(Math.abs(busSteeringAngle(3.14,-3.14))<.05);
  assert.notEqual(busSteeringAngle(0,.15),0);
});

test('opposite bus lanes can run concurrently with independent waits, reservations and host pauses',async()=>{
  const {busMarketPassengerCue}=await import('../son-cikis/bus-passengers.mjs');
  const toVillage=homeTravelState(),toStation=homeTravelState();
  const blue={modelReady:true,service:true,publicService:true};
  assert.equal(startHomeBus(toVillage,'station',blue),'waiting');
  assert.equal(startHomeBus(toStation,'home',blue),'waiting');
  stepHomeBus(toVillage,HOME_DURATIONS.approach);
  stepHomeBus(toStation,HOME_DURATIONS.approach);
  assert.equal(boardHomeBus(toVillage,true,'alice'),true);
  assert.equal(boardHomeBus(toStation,true,'bob'),true);
  toStation.marketMask=3;
  stepHomeBus(toVillage,HOME_DURATIONS.departure);
  stepHomeBus(toStation,9.25);
  assert.equal(toVillage.phase,'riding');assert.equal(toStation.phase,'boarding');
  assert.equal(busMarketPassengerCue(toStation,1.65,0).mode,'board');
  assert.equal(busMarketPassengerCue(toStation,6.0,1).mode,'seated');
  assert.equal(busPassengerCue(toStation,6.0,1).mode,'wait','ambient should wait while reserved actors use stairs');
  assert.equal(stepHomeBus(toStation,.75).event,'departed');
  toVillage.crossingHold=true;
  const guests=[homeTravelState(),homeTravelState()];
  for(const [guest,host] of [[guests[0],toVillage],[guests[1],toStation]])
    assert.ok(syncHomeBusSnapshot(guest,JSON.parse(JSON.stringify(homeBusSnapshot(host)))));
  assert.deepEqual(guests.map(g=>[g.from,g.seats[0],g.crossingHold,g.marketMask]),[
    ['station','alice',true,0],['home','bob',false,3]
  ]);
  assert.equal(stepHomeBus(toStation,BUS_SERVICE.ride).event,'dock-arrived');
  assert.equal(busMarketPassengerCue(toStation,1.1,0).mode,'exit');
  assert.equal(busMarketPassengerCue(toStation,4.1,0).mode,'complete');
  assert.equal(busMarketPassengerCue(toStation,4.1,1).mode,'exit');
  assert.equal(stepHomeBus(toStation,BUS_SERVICE.alight).event,'final-departure');
  assert.equal(stepHomeBus(toStation,BUS_SERVICE.leave).event,'arrived');
  assert.equal(busMarketPassengerCue(toStation,0,0),null);
});

test('mapped departure shelters and arrival shelters are on four safe shoulders',()=>{
  const road=[{part:'road-tile',position:[-30,-.012,18]},{part:'road-tile',position:[30,-.012,18]}];
  const p=homePlan({items:road});
  assert.deepEqual([p.stationStop.x,p.stationStop.z],[-40,10.9]);
  assert.deepEqual([p.homeStop.x,p.homeStop.z],[-201,25.1]);
  assert.ok(p.stationArrival.z>22&&p.homeArrival.z<14);
  assert.equal(homeBusStopAt(p,p.stationArrival),null,'alighting is not mistaken for same-side departure');
  assert.equal(homeBusStopAt(p,p.homeArrival),null);
  assert.equal(homeBusStopAt(p,null),null);
});


test('new bus rider clones reuse conservative anatomy-independent bounds before first render',()=>{
  let builds=0;
  const geo={computeBoundingSphere(){
    builds++;
    this.boundingSphere={radius:1,clone(){return {...this};}};
  }};
  const meshes=Array.from({length:2},()=>({isSkinnedMesh:true,geometry:geo}));
  const actorFor=mesh=>({traverse(fn){fn(mesh);}});
  for(const mesh of meshes)assert.ok(prepareBusActorCulling(actorFor(mesh)));
  assert.equal(builds,1);
  assert.equal(meshes[0].boundingSphere,meshes[1].boundingSphere);
  assert.equal(meshes[0].boundingSphere.radius,1.8);
  assert.equal(geo.boundingSphere.radius,1);
});


test('bus keeps its authored texture and single-pass window transparency without dynamic light shaders',()=>{
  class Basic{constructor(opts){Object.assign(this,opts);}}
  class Attribute{constructor(array){this.array=array;}}
  const T={MeshBasicMaterial:Basic,BufferAttribute:Attribute};
  const normal={count:2,getX:()=>0,getY:i=>i?1:-1,getZ:()=>0};
  const makeGeo=()=>{const attrs={normal};return {
    getAttribute:k=>attrs[k],setAttribute:(k,value)=>{attrs[k]=value;}
  };};
  const map={},original={map,color:{},side:2,opacity:1,transparent:false,depthWrite:true};
  const opaque={isMesh:true,material:original,geometry:makeGeo(),castShadow:true,receiveShadow:true};
  const window={isMesh:true,material:{...original,opacity:.265,transparent:true,depthWrite:false},geometry:makeGeo()};
  makeBusRenderMaterials(T,{traverse(fn){fn(opaque);fn(window);}});
  assert.equal(opaque.material.map,map);
  assert.equal(opaque.material.vertexColors,true);
  assert.ok(opaque.geometry.getAttribute('color').array[0]<opaque.geometry.getAttribute('color').array[4]);
  assert.equal(opaque.castShadow,false);
  assert.equal(window.material.opacity,.265);
  assert.equal(window.material.depthWrite,false);
  assert.equal(window.material.forceSinglePass,true);
});

test('player transit stages use real rising stairs, the aisle, each bench and distinct exit paths',async()=>{
  const {playerTransitFrame,playerTransitBones}=await import('../son-cikis/assets/station-home/player-transit-motion.mjs');
  for(const [slot,seat] of HOME_BUS_SEATS.entries()){
    const begin={x:-2.7,y:0,z:.7},duration=2.9;
    const frame=p=>playerTransitFrame(seat,'boarding',p*duration,slot,begin);
    assert.deepEqual(frame(0).at,begin);
    assert.equal(frame(.41).at.y,.36);
    assert.equal(frame(.49).at.y,.68);
    assert.equal(frame(.65).at.x,0);
    assert.ok(frame(.46).grip>.6&&frame(.52).duck>.6);
    assert.deepEqual(frame(1).at,{x:seat.x,y:seat.floorY,z:seat.z});
    assert.equal(frame(1).sit,1);
    assert.notDeepEqual(playerTransitBones(frame(.51)),playerTransitBones(frame(1)));
    const exit=playerTransitFrame(seat,'alighting',8.4,slot);
    assert.ok(exit.complete&&exit.at.x< -2.65&&exit.at.y===0&&exit.sit===0);
  }
});

test('second rider preserves the first countdown, snapshots each entry, then retains all exit slots through alight',()=>{
  const s=homeTravelState(),r=homeTravelState();
  startHomeBus(s,'station',{modelReady:true,automatic:true});
  stepHomeBus(s,HOME_DURATIONS.approach);
  assert.ok(boardHomeBus(s,true,'first',{x:-2.2,y:0,z:1.1}));
  stepHomeBus(s,4.5);
  assert.ok(boardHomeBus(s,true,'later',{x:-3.2,y:0,z:1.2}));
  assert.equal(s.elapsed,4.5);
  assert.ok(syncHomeBusSnapshot(r,JSON.parse(JSON.stringify(homeBusSnapshot(s)))));
  assert.deepEqual(r.boardStarts.slice(0,2),[
    {at:0,origin:{x:-2.2,y:0,z:1.1}},
    {at:4.5,origin:{x:-3.2,y:0,z:1.2}},
  ]);
  assert.equal(stepHomeBus(s,5.5).event,'departed');
  assert.equal(stepHomeBus(s,BUS_SERVICE.ride).event,'dock-arrived');
  assert.ok(syncHomeBusSnapshot(r,JSON.parse(JSON.stringify(homeBusSnapshot(s)))));
  assert.ok(r.seats.every(id=>id===null));
  assert.deepEqual(r.exitSeats.slice(0,2),['first','later']);
  assert.equal(stepHomeBus(s,BUS_SERVICE.alight).event,'final-departure');
  assert.ok(s.exitSeats.every(id=>id===null));
});
