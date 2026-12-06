import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createPoliceDispatch,primePoliceDispatchRoute,policeTransition,policeBeacon,createPoliceSirenSamples,warmPoliceSiren,POLICE_TIMING} from '../son-cikis/police-response.mjs';
import {createVehicleLampRig,bakeVehicleRoute,createArrivalWarmup} from "../son-cikis/vehicle-arrival.mjs";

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

test('dispatches share already-warmed authored curves, never state',()=>{
  let built=0,lengths=0;
  class CountedCurve extends TestCurve {
    constructor(points){super(points);built++;}
    getLengths(){lengths++;}
  }
  const T={Vector3:V,CatmullRomCurve3:CountedCurve},store=new V(-9,0,-15);
  primePoliceDispatchRoute(T,store,1.3);
  assert.deepEqual([built,lengths],[2,2]);
  const first=createPoliceDispatch(T,store,1.3,0),second=createPoliceDispatch(T,store,1.3,400);
  first.step(2);second.step(0);
  first.doors.driver=.4;
  assert.notEqual(first.snapshot(2000).x,second.snapshot(400).x);
  assert.equal(second.snapshot(400).driverDoor,0);
  assert.deepEqual([built,lengths],[2,2]);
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

test('inactive vehicle lamps remain in the same render tree and follow chassis when live',()=>{
  const tr=()=>({source:null,copy(value){this.source=value;return this;}});
  class Group{
    constructor(){this.children=[];this.visible=true;this.position=tr();this.quaternion=tr();this.scale=tr();}
    add(...items){for(const item of items){item.parent=this;this.children.push(item);}}
  }
  const scene=new Group(),body=new Group();scene.add(body);
  const rig=createVehicleLampRig({Group},body),target={},lamp={intensity:42,target},beacon={intensity:11};
  rig.add(lamp);rig.add(beacon);
  const lightCount=()=>scene.children.flatMap(n=>n.visible?n.children:[]).filter(n=>n===lamp||n===beacon).length;
  body.visible=false;rig.update(false);
  assert.equal(lightCount(),2);assert.equal(lamp.intensity,0);assert.equal(beacon.intensity,0);
  body.visible=true;rig.update(true,[undefined,2.1]);
  assert.equal(lightCount(),2);assert.equal(lamp.intensity,42);assert.equal(beacon.intensity,2.1);
  assert.equal(target.parent,rig.root);assert.equal(rig.root.position.source,body.position);
  body.visible=false;rig.update(false);
  assert.equal(lightCount(),2);assert.equal(lamp.intensity,0);
});

test('an authored route is read only at setup; interpolation crosses the heading wrap by the short route',()=>{
  class V{set(x,y,z){Object.assign(this,{x,y,z});return this;}}
  let evaluations=0;
  const curve={
    getPointAt(t,p){evaluations++;p.set(t,0,1-t);},
    getTangentAt(t,p){evaluations++;p.set(.50-t,0,-1);},
  };
  const baked=bakeVehicleRoute({Vector3:V},curve,16),p=new V();
  const before=evaluations;
  for(let t=0;t<=1;t+=.019){
    const direction=baked.sample(t,p);
    assert.ok(Math.abs(p.x-t)<1e-10);
    assert.ok(Math.abs(p.z-(1-t))<1e-10);
    assert.ok(Math.abs(direction)>2.6);
  }
  assert.equal(evaluations,before);
  baked.sample(1,p);assert.deepEqual([p.x,p.y,p.z],[1,0,0]);
});

test('arrival shader warmup is queued by idle slice, deduplicates textures and uses gameplay lighting',()=>{
  const queue=[],seen=[],targetScene={},camera={}, texture={isTexture:true};
  const a={traverse(fn){fn({material:{map:texture}});}}, b={traverse(fn){fn({material:[{map:texture}]});}};
  const warm=createArrivalWarmup({renderer:{
    initTexture:t=>seen.push(['texture',t]),
    compileAsync:(item,view,scene)=>{seen.push(['compile',item,view,scene]);return Promise.resolve();}
  },scene:targetScene,camera,schedule:fn=>queue.push(fn)});
  warm(a);warm(a);warm(b);assert.equal(queue.length,1);assert.deepEqual(seen,[]);
  const workPerSlice=[];
  while(queue.length){
    const work=seen.length;
    queue.shift()();
    workPerSlice.push(seen.length-work);
  }
  assert.deepEqual(seen,[['texture',texture],['compile',a,camera,targetScene],['compile',b,camera,targetScene]]);
  assert.ok(workPerSlice.every(count=>count<=1));
  assert.ok(workPerSlice.length>seen.length);
});

test('police siren samples are synthesized once per shared audio context, then reused on arrival',()=>{
  let buffers=0;
  const context={createBuffer(ch,frames,hz){
    buffers++;return {duration:frames/hz,copyToChannel(data,i){assert.equal(ch,1);assert.equal(i,0);assert.equal(data.length,57600);}};
  }};
  const first=warmPoliceSiren(context);
  assert.equal(first.duration,2.4);assert.equal(warmPoliceSiren(context),first);
  assert.equal(buffers,1);
});
