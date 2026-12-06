import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stationRoadPlan,newHighwayState,stepHighway,highwaySnapshot} from '../son-cikis/station-traffic.mjs';
import {newCrossingSignal,stepCrossingSignal,crossingFrame,crossingRoadOccupied,crossingVehicleOccupies,
  crossingTrafficTravel,crossingVehicleNose,CROSSING_TIMING} from '../son-cikis/station-crossing.mjs';
const layout=JSON.parse(readFileSync(new URL('../son-cikis/assets/polymolly/gas-station-diner.json',import.meta.url)));
const road=stationRoadPlan(layout),zebra=road.crossing;
const makeCar=(id,x,direction,style='sedan',speed=13)=>({id,phase:'cruise',x,z:direction>0?road.far:road.near,direction,
  style,speed,roadSpeed:speed,yaw:direction*Math.PI/2,age:0,wait:0,join:false});
function highway(cars,phase){
  const state=newHighwayState();
  state.signal.phase=phase;state.nextWest=state.nextEast=Infinity;state.cars=cars;
  return state;
}
const ticks=(state,n,actors=[],extra)=>{for(let i=0;i<n;i++)stepHighway(state,road,1/30,()=>.99,()=>false,actors,null,1,extra);};
test('zebra runs between the two shoulders and puts the stop line before the stripe in either direction',()=>{
  assert.deepEqual([zebra.x,zebra.near.z,zebra.far.z],[-56,12.7,23.3]);
  assert.ok(zebra.westLine<zebra.x-zebra.halfX&&zebra.eastLine>zebra.x+zebra.halfX);
  assert.equal(crossingRoadOccupied(zebra,[zebra.near,zebra.far]),false);
  assert.equal(crossingRoadOccupied(zebra,[{x:zebra.x,z:road.z}]),true);
});
test('amber and all red precede walk; waits for traffic and then hikers to clear before green',()=>{
  const signal=newCrossingSignal();
  stepCrossingSignal(signal,CROSSING_TIMING.green+.05);
  assert.equal(crossingFrame(signal).vehicle,'amber');
  stepCrossingSignal(signal,CROSSING_TIMING.amber);
  assert.equal(crossingFrame(signal).pedestrian,'stop');
  stepCrossingSignal(signal,12,{vehiclesClear:false});
  assert.equal(signal.phase,'all-red');
  stepCrossingSignal(signal,.1);
  assert.equal(crossingFrame(signal).pedestrian,'walk');
  stepCrossingSignal(signal,8);
  assert.equal(crossingFrame(signal).pedestrian,'clearance');
  stepCrossingSignal(signal,12,{occupied:true});
  assert.equal(crossingFrame(signal).vehicle,'red');
  stepCrossingSignal(signal,.1);
  assert.equal(crossingFrame(signal).vehicle,'green');
});
test('both directions brake and queue without bumper overlap; later resume',()=>{
  const cars=[makeCar(1,zebra.x-18,1),makeCar(2,zebra.x-31,1,'truck'),makeCar(3,zebra.x+18,-1),makeCar(4,zebra.x+32,-1,'truck')];
  const state=highway(cars,'walk'),ped={id:'crossing:1',x:zebra.x,z:road.z};
  ticks(state,210,[ped]);
  for(const [lead,follow] of [[cars[0],cars[1]],[cars[2],cars[3]]]){
    assert.equal(lead.roadSpeed,0);
    const line=lead.direction>0?zebra.westLine:zebra.eastLine;
    assert.ok((line-lead.x)*lead.direction-crossingVehicleNose(lead)>=0);
    assert.ok(Math.abs(lead.x-follow.x)-crossingVehicleNose(lead)-crossingVehicleNose(follow)>=1.12);
  }
  assert.equal(state.horn,null,'legitimate waiting cars do not honk at protected pedestrians');
  ticks(state,280,[ped]);
  assert.equal(state.signal.phase,'clearance');
  assert.equal(highwaySnapshot(state).crossing.vehicle,'red');
  ticks(state,120);
  assert.ok(cars.every(c=>(c.x-zebra.x)*c.direction>0));
});
test('a vehicle already past the line clears rather than backing up; bus travel uses its own length',()=>{
  const lead=makeCar(1,zebra.x-2,1),state=highway([lead],'all-red');
  assert.equal(crossingVehicleOccupies(zebra,lead),true);
  ticks(state,8);
  assert.ok(lead.x>zebra.x);
  const bus={x:zebra.westLine-7,z:road.far,dir:1,halfLength:3.05,halfZ:1.33};
  assert.ok(Math.abs(crossingTrafficTravel(zebra,'walk',bus,19)-(7-3.05-.015))<1e-8);
  assert.equal(crossingTrafficTravel(zebra,'green',bus,19),19);
  assert.equal(crossingTrafficTravel(zebra,'walk',{...bus,z:zebra.far.z+2},19),19);
});
test('a long external vehicle keeps the host from admitting walkers while it clears',()=>{
  const state=highway([],'all-red');
  const vehicles=[{x:zebra.x+4,z:road.far,dir:1,halfLength:4,halfZ:1.33}];
  ticks(state,100,[],{vehicles});assert.equal(state.signal.phase,'all-red');
  vehicles[0].x+=3; ticks(state,1,[],{vehicles});assert.equal(state.signal.phase,'walk');
});
