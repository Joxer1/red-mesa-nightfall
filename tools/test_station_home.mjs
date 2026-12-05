import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME_DURATIONS,HOME_ASSETS,homePlan,homeTravelState,startHomeBus,
  boardHomeBus,stepHomeBus,normalizeHomeNeeds,applyHomeAction,sleepFrame,HOME_SLEEP} from '../son-cikis/station-home.mjs';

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
test('the bus must approach, wait for a nearby board action, and finish the ride once',()=>{
  const s=homeTravelState();
  startHomeBus(s,'station',{night:true,closed:true,modelReady:true});
  assert.equal(boardHomeBus(s,true),false);
  assert.equal(stepHomeBus(s,HOME_DURATIONS.approach-.25),null);
  assert.deepEqual(stepHomeBus(s,.25),{event:'ready',from:'station'});
  assert.equal(boardHomeBus(s,false),false);
  assert.equal(boardHomeBus(s,true),true);
  assert.equal(stepHomeBus(s,HOME_DURATIONS.ride-.25),null);
  assert.deepEqual(stepHomeBus(s,.25),{event:'arrived',from:'station'});
  assert.equal(stepHomeBus(s,1),null);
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
