import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {PATROL_ENTER_MS,PATROL_EXIT_MS,patrolSeatFrame,patrolLocalToWorld,patrolWorldToLocal,readPatrolSeatMotion} from '../son-cikis/patrol-seating.mjs';
const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
test('doors open before the first step and close only after contact and turn settle',()=>{
  for(const name of ['driver','rear']){
    const f=age=>patrolSeatFrame('enter',name,age);
    assert.equal(f(0).door,0);
    assert.ok(f(440).door>.99&&f(440).stepping<.02);
    assert.ok(f(820).door>.99&&f(820).stepping>.35&&f(820).pose>0);
    assert.ok(f(1390).pose>.99&&f(1390).stepping>.99);
    assert.equal(f(PATROL_ENTER_MS).door,0);
    assert.equal(f(PATROL_ENTER_MS).yaw,0);
    assert.ok(f(PATROL_ENTER_MS).x>-.5);
    assert.deepEqual(patrolSeatFrame('ride',name,400).seat,f(PATROL_ENTER_MS).seat);
  }
});
test('riding is an unchanged, car-relative seat pose and exit reverses from that same pose',()=>{
  const f=patrolSeatFrame('ride','driver',5000),exit=patrolSeatFrame('exit','driver',0);
  for(const k of ['x','y','z','yaw','pose'])assert.equal(f[k],exit[k]);
  const ground=patrolSeatFrame('exit','driver',PATROL_EXIT_MS);
  assert.ok(ground.x<-1.2&&ground.pose<.08&&ground.hand===0&&ground.door===0);
  const car={x:12,z:7,y:.025,yaw:2.01};
  const point=patrolLocalToWorld(car,f.x,f.y,f.z);
  const round=patrolWorldToLocal(car,point,car.yaw+f.yaw);
  assert.ok(Math.abs(f.x-round.x)<1e-8&&Math.abs(f.z-round.z)<1e-8&&Math.abs(f.yaw-round.yaw)<1e-8);
  assert.equal(patrolLocalToWorld({...car,x:car.x+4},f.x,f.y,f.z).x-point.x,4);
});
test('late guests can reconstruct continuous entry ages and view the car, not stale actor scale',()=>{
  const m={kind:'enter',seat:'rear',age:742,from:{x:-1.31,z:-.077,yaw:3.1}};
  const f=readPatrolSeatMotion(JSON.parse(JSON.stringify(m)));
  assert.deepEqual(f,m);
  assert.deepEqual(patrolSeatFrame(f.kind,f.seat,f.age,f.from),patrolSeatFrame(m.kind,m.seat,m.age,m.from));
  assert.equal(readPatrolSeatMotion({...m,seat:'roof'}),null);
  assert.match(html,/function renderPatrolOccupants.*?drawPatrolSeat\(marketThief,car,now\);.*?drawPatrolSeat\(marketOfficer,car,now\);/s);
  assert.doesNotMatch(html,/\.visible=(?:rear|driver|progress)<\.91/);
  assert.match(html,/floorContact\?\.correct\(bones\.hips,thiefSupportAt,settle\)/);
});
