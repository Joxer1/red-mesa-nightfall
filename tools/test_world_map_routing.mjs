import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planWorldMapRoute,worldMapRouteProgress,worldMapDirections,worldMapDistanceText} from '../son-cikis/world-map-routing.mjs';
const road={west:-440,east:450,width:8,z:18,crossing:{x:-62}};
test('long drives follow the authored road and the workshop access rather than cutting through the desert',()=>{
  const start={x:0,z:18},workshop={x:-345,z:31.8,access:[[{x:-345,z:24.6},{x:-345,z:22.7}]]};
  const route=planWorldMapRoute(start,workshop,road,{mode:'vehicle'});
  assert.ok(route.segments.some(s=>s.road&&s.length>320));
  assert.deepEqual(route.path[1],{x:-345,z:16.08});
  assert.deepEqual(route.path.at(-1),{x:-345,z:31.8});
  assert.deepEqual(route.path.at(-2),{x:-345,z:24.6});
});
test('a vehicle arriving at the plot uses the parking target while a pedestrian goes to the door',()=>{
  const target={x:70,z:6,vehicle:{x:74,z:10}};
  assert.deepEqual(planWorldMapRoute({x:0,z:18},target,road,{mode:'vehicle'}).path.at(-1),{x:74,z:10});
  assert.deepEqual(planWorldMapRoute({x:0,z:18},target,road).path.at(-1),{x:70,z:6});
});
test('left/right cues use the world heading, increase urgency, and do not depend on the render tilt',()=>{
  const build=x=>({mode:'vehicle',segments:[{a:{x:0,z:80},b:{x:0,z:18},start:0,length:62},
    {a:{x:0,z:18},b:{x,z:18},start:62,length:60}],total:122});
  const far={index:0,progress:18,offset:0},close={index:0,progress:56,offset:0};
  assert.equal(worldMapDirections(build(60),far,{}).cue,'right-ahead');
  assert.equal(worldMapDirections(build(60),close,{}).cue,'right');
  assert.equal(worldMapDirections(build(-60),close,{}).cue,'left');
  assert.equal(worldMapDirections(build(-60),far,{heading:Math.PI,speed:7}).cue,'u-turn');
});
test('remaining distance does not skip the turn at a nearby parallel lane and reports off-route distance',()=>{
  const route=planWorldMapRoute({x:0,z:18},{x:100,z:25},road,{mode:'vehicle'});
  const first=worldMapRouteProgress(route,{x:13,z:18});
  const next=worldMapRouteProgress(route,{x:34,z:18},first.progress);
  assert.ok(next.remaining<first.remaining);
  assert.ok(worldMapRouteProgress(route,{x:28,z:-30},next.progress).offset>30);
  assert.equal(worldMapDistanceText(1200),'1,2 km');
});
