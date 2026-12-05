import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createPoliceDispatch,policeTransition,policeBeacon,createPoliceSirenSamples,POLICE_TIMING} from '../son-cikis/police-response.mjs';

class V {
  constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}
}
class TestCurve {
  constructor(points){this.points=points;}
  segments(t){const end=this.points.length-1,u=Math.min(end-1e-8,t*end),i=Math.floor(u);return [this.points[i],this.points[i+1],u-i];}
  getPointAt(t,out){const [a,b,f]=this.segments(t);for(const k of ['x','y','z'])out[k]=a[k]+(b[k]-a[k])*f;return out;}
  getTangentAt(t,out){const [a,b]=this.segments(t);for(const k of ['x','y','z'])out[k]=b[k]-a[k];return out;}
}
const fakeThree={Vector3:V,CatmullRomCurve3:TestCurve};

test('police route starts on road, parks facing the outbound route, and leaves past the shop',()=>{
  const unit=createPoliceDispatch(fakeThree,new V(-6,0,-16),0,0);
  unit.step(0);
  const start=unit.snapshot(0);
  assert.ok(start.x>30 && start.z>16);
  assert.equal(unit.step(1),false);
  const mid=unit.snapshot(1000);assert.notEqual(mid.x,start.x);
  assert.equal(unit.step(POLICE_TIMING.arrive/1000),true);
  const park=unit.snapshot(POLICE_TIMING.arrive);
  assert.ok(Math.abs(park.x+5.05)<.001 && Math.abs(park.z+7.35)<.001);
  assert.ok(Math.abs(park.yaw+Math.PI/2)<.001);
  assert.ok(unit.anchors.driverDoor.z<park.z-1.2 && unit.anchors.rearDoor.x>park.x);
  unit.set('departing',8000);unit.step(0);
  const departure=unit.snapshot(8000);
  assert.ok(Math.abs(departure.x-park.x)<.001 && Math.abs(departure.yaw-park.yaw)<.001);
  assert.equal(unit.step(POLICE_TIMING.leave/1000),true);
  assert.ok(unit.snapshot(14e3).x<-40);
});

test('officer door opens, holds through the step, and closes at the end',()=>{
  const unit=createPoliceDispatch(fakeThree,new V(),0,0);
  unit.set('officer-exit',400);
  assert.equal(unit.snapshot(400).driverDoor,0);
  assert.ok(unit.snapshot(750).driverDoor>.99);
  assert.ok(unit.snapshot(1130).driverDoor>.99);
  assert.equal(unit.snapshot(400+POLICE_TIMING.exit).driverDoor,0);
  assert.equal(policeTransition(-1),0);
  assert.equal(policeTransition(1000,240,630),1);
});

test('beacons alternate without overlapping and siren has an audible seamless loop',()=>{
  for(let t=0;t<830;t++) {
    const {red,blue}=policeBeacon(t);
    assert.ok(red>=0&&red<=1&&blue>=0&&blue<=1);
    assert.ok(!(red&&blue));
  }
  assert.ok(policeBeacon(52).red>.9);
  assert.ok(policeBeacon(468).blue>.9);
  const wave=createPoliceSirenSamples(24000);
  assert.equal(wave.length,57600);
  assert.ok(Math.abs(wave.at(-1)-wave[0])<.26);
  assert.ok(wave.some(sample=>sample>.52)&&wave.some(sample=>sample<-.52));
  assert.ok(wave.every(sample=>Number.isFinite(sample)&&Math.abs(sample)<=1));
});
