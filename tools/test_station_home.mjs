import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME_DURATIONS,HOME_ASSETS,homePlan,homeTravelState,startHomeBus,
  boardHomeBus,stepHomeBus,homeBusStopAt,homeBusSnapshot,syncHomeBusSnapshot,releaseHomeBusSeat,normalizeHomeNeeds,applyHomeAction,sleepFrame,HOME_SLEEP,homeActivityFrame,HOME_BUS_SEATS} from '../son-cikis/station-home.mjs';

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
  assert.match(HOME_ASSETS.house,/kenney-house\.glb$/);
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
  assert.equal(homeActivityFrame('eat',.8).grip,1);
  assert.ok(homeActivityFrame('eat',1.30).mouth>.95);
  assert.ok(homeActivityFrame('eat',2.20).mouth>.95);
  assert.equal(homeActivityFrame('eat',3.26).grip,0);
  assert.equal(homeActivityFrame('drink',1.2).mouth,1);
  assert.equal(homeActivityFrame('drink',2.4).focus,0);
});
test('house water and toilet effects happen in a readable authored order',()=>{
  const scoop=homeActivityFrame('wash',1.19),rinse=homeActivityFrame('wash',2.35),spit=homeActivityFrame('wash',3.20);
  assert.ok(scoop.stream&&scoop.scooping===1&&scoop.mouth<.01);
  assert.ok(rinse.mouth>.98&&rinse.spit===0);
  assert.ok(spit.spit>0&&spit.spit<1&&spit.mouth<.01);
  assert.equal(homeActivityFrame('toilet',1.2).waste,0);
  assert.ok(homeActivityFrame('toilet',1.8).waste>0);
  assert.equal(homeActivityFrame('toilet',2.30).flush,0);
  assert.ok(homeActivityFrame('toilet',3.13).flush>0);
  assert.equal(homeActivityFrame('toilet',4.15).flush,1);
});

test('each passenger and eye has a distinct measured authored bus seat anchor',()=>{
  assert.deepEqual(HOME_BUS_SEATS.map(({x,z})=>[x,z]),[
    [-.33,.48],[.33,.48],[-.33,-.24],[.33,-.24]
  ]);
  for(const seat of HOME_BUS_SEATS){
    const rear=seat.z>0?.238:-.482;
    assert.ok(seat.z>rear+.17&&seat.z<rear+.46);
    assert.ok(seat.eyeY>1.853&&seat.eyeY<2.58);
    assert.ok(seat.floorY<seat.cushionY&&seat.cushionY<seat.eyeY);
  }
});
