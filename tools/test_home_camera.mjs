import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stationViewMode,createBusHeadLook,relocateLegacyHomeSave} from '../son-cikis/home-camera.mjs';

test('bus movement never selects the player car chase camera',()=>{
  assert.equal(stationViewMode({sleeping:false,bus:true,redCar:false}),'bus');
  assert.equal(stationViewMode({sleeping:false,bus:false,redCar:true}),'red-car');
  assert.equal(stationViewMode({sleeping:true,bus:false,redCar:false}),'sleep');
  assert.equal(stationViewMode({sleeping:false,bus:false,redCar:false}),'walk');
});
test('bus look smooths the next input sample within physically sensible limits',()=>{
  const head=createBusHeadLook();
  for(let i=0;i<60;i++)head.move(-1000,1000,.005);
  assert.deepEqual(head.step(0),{yaw:0,pitch:0});
  const a=head.step(.05),b=head.step(2);
  assert.ok(a.yaw>0&&a.yaw<b.yaw&&b.yaw<=67*Math.PI/180);
  assert.ok(a.pitch<0&&b.pitch>=-28*Math.PI/180);
  head.move(NaN,0,1);head.reset();
  assert.deepEqual(head.step(.5),{yaw:0,pitch:0});
});
test('only old off-map home saves are relocated into the new neighborhood',()=>{
  const legacy={x:-119,y:0,z:-10.2},entry={x:-208,y:0,z:8};
  assert.deepEqual(relocateLegacyHomeSave(legacy,undefined,entry),{x:-208,y:0,z:8.43});
  assert.equal(relocateLegacyHomeSave(legacy,2,entry),legacy);
  const outside={x:25,y:0,z:4};
  assert.equal(relocateLegacyHomeSave(outside,undefined,entry),outside);
});
