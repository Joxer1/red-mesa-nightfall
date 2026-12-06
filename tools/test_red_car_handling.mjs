import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRedCar,redCarRackRequest,redCarCollides,RED_CAR_HANDLING as H} from '../son-cikis/player-car.mjs';
import {redCarSteeringWheelAngle} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs';

const origin={x:0,z:0,yaw:0};
const bounds={minX:-220,maxX:220,minZ:-220,maxZ:220};
function runAt(speed=0,gear='D1'){
  const car=createRedCar(origin),id='driver';
  car.activate();assert.equal(car.enter(id,origin),'ok');
  car.sync({...car.snapshot(),ready:true,speed,gear});
  let clock=0;
  function advance(seconds,{gas=0,steer=0,brake=false,blocks=[]}={},rate=60){
    const frames=Math.round(seconds*rate);
    for(let n=0;n<frames;n++){
      clock+=1000/rate;
      car.input(id,{gas,steer,brake},clock);
      car.step(1/rate,clock,bounds,blocks);
    }
    return {...car.pose};
  }
  return {car,advance};
}
test('parking rack, analog stick and high-speed steering all share the visible wheel',()=>{
  assert.equal(redCarRackRequest(1,0),1);
  assert.ok(redCarRackRequest(1,16)<.55);
  assert.ok(redCarRackRequest(.4,4)>redCarRackRequest(.18,4));
  assert.equal(redCarRackRequest(0,16),0);
  for(const dir of [-1,1]){
    const {car,advance}=runAt(4.0);
    const first=advance(1/60,{gas:4/17,steer:dir});
    assert.ok(dir*first.steering>.13&&Math.abs(first.steering)<=H.rackTurn/60+1e-6,'rack responds quickly but does not snap to full lock');
    assert.ok(Math.sign(redCarSteeringWheelAngle(car.render(1/60,false).steering))===-dir);
    const lower=advance(.5,{gas:4/17,steer:dir});
    assert.ok(dir*lower.yaw>.25&&dir*lower.x>.12);
    const inputFlip=advance(1/60,{gas:4/17,steer:-dir});
    assert.ok(dir*inputFlip.steering>0&&dir*inputFlip.steering<dir*lower.steering);
    const center=advance(.42,{gas:4/17,steer:0});
    assert.ok(Math.abs(center.steering)<.00001);
  }
});
test('a fast evasive turn is wider than a parking turn while speed stays plausible',()=>{
  const slow=runAt(3),fast=runAt(15,'D4');
  const a=slow.advance(1,{gas:3/17,steer:1}),b=fast.advance(1,{gas:15/17,steer:1});
  assert.ok(a.steering>b.steering+.25);
  assert.ok(b.z>a.z*4.5);
  const slowCurvature=a.yaw/Math.hypot(a.x,a.z);
  const fastCurvature=b.yaw/Math.hypot(b.x,b.z);
  assert.ok(slowCurvature>fastCurvature*3.1);
  assert.ok(fastCurvature*15**2<=H.lateralGrip+.1);
  assert.ok(b.speed>14.7);
  const parked=runAt(0);
  const p=parked.advance(.5,{steer:1});
  assert.equal(p.yaw,0);assert.equal(p.x,0);assert.equal(p.z,0);
  assert.equal(p.steering,1,'the wheel can turn while stopped, the chassis cannot');
});
test('release coasts, pedal ramps then stops with a bounded distance and no reverse jitter',()=>{
  const speed=15.5;
  const coast=runAt(speed,'D4'),service=runAt(speed,'D4');
  const first=service.advance(1/60,{brake:true});
  assert.ok(first.braking>0&&first.braking<.2&&first.speed>15.3);
  const early=service.advance(.4,{brake:true});
  assert.ok(early.speed<12.9&&early.speed>11.5&&early.braking>.99);
  const stopping=service.advance(1.65,{brake:true});
  const stable=service.advance(1,{brake:true});
  assert.equal(stopping.speed,0);assert.equal(stopping.z,stable.z);
  assert.ok(stopping.z>10&&stopping.z<14,JSON.stringify(stopping));
  assert.ok(coast.advance(1,{gas:0}).speed>12.5);
  const reverse=runAt(7,'D2');
  assert.ok(reverse.advance(.32,{gas:-1}).speed>3);
  const backing=reverse.advance(2.4,{gas:-1});
  assert.ok(backing.speed<-.25&&backing.gear==='R');
});
test('touch input at 30Hz and keyboard sampling at 60Hz preserve direction and stop at blocked hull',()=>{
  const mobile=runAt(8,'D2'),desk=runAt(8,'D2');
  for(const [secs,input] of [
    [1.0,{gas:.5,steer:-.34}],[.65,{gas:.66,steer:.39}],[1.4,{brake:true,steer:-.36}]
  ]){
    mobile.advance(secs,input,30);desk.advance(secs,input,60);
  }
  const a=mobile.car.pose,b=desk.car.pose;
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.25);
  assert.ok(Math.abs(a.yaw-b.yaw)<.045);
  assert.ok(Math.abs(a.speed-b.speed)<.10);
  const blocked=runAt(14,'D4'),walls=[{x:0,z:8,halfX:8,halfZ:.33}];
  blocked.advance(1.1,{gas:1,blocks:walls});
  assert.equal(blocked.car.pose.speed,0);
  assert.equal(redCarCollides(blocked.car.pose,bounds,walls),false);
});
test('host snap and guest dampening replicate the physical wheel and service-brake pressure',()=>{
  const host=runAt(12,'D3');
  host.advance(.52,{gas:.76,steer:-.65});
  host.advance(.44,{steer:-.44,brake:true});
  const snap=JSON.parse(JSON.stringify(host.car.snapshot()));
  const guest=createRedCar(origin);guest.sync(snap);
  guest.render(1/60,true);
  assert.equal(host.car.render(1/60,false).steering,snap.steering);
  assert.equal(guest.shown.braking,1);
  assert.equal(redCarSteeringWheelAngle(guest.shown.steering),redCarSteeringWheelAngle(host.car.shown.steering));
  assert.equal(guest.seatOf('driver'),0);
});
