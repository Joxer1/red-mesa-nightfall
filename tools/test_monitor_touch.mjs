import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MONITOR_TOUCH,makeMonitorTouch,readMonitorTouch,monitorTouchPoint,monitorTouchFrame,checkoutScreenDistance} from '../son-cikis/monitor-touch.mjs';
import {firstPersonHandData} from '../son-cikis/first-person-hand.mjs';

test('world contact derives just from bounded cashier/depot UV',()=>{
  for(const packet of [null,{kind:'guest',u:.5,v:.5},{kind:'cashier',u:NaN,v:.5},
    {kind:'depot',u:1.001,v:.5},{kind:'depot',u:.5,v:'0.5'}])assert.equal(readMonitorTouch(packet),null);
  assert.deepEqual(readMonitorTouch({...makeMonitorTouch('cashier',{x:.5,y:1}),x:7,y:-2,z:4}),{kind:'cashier',u:.5,v:1});
  class Vector3{
    constructor(x,y,z){Object.assign(this,{x,y,z});}
    applyQuaternion(){return this;}
    normalize(){return this;}
  }
  class Quaternion{}
  const screen={geometry:{parameters:{width:1.20,height:.80}},updateWorldMatrix(){},getWorldQuaternion(){},
    localToWorld(v){v.x+=2;v.y+=1;v.z+=5;return v;}};
  const {point,normal}=monitorTouchPoint({Vector3,Quaternion},screen,{kind:'depot',u:1,v:0});
  assert.deepEqual([point.x,point.y,point.z],[2.6,.6,5]);
  assert.deepEqual([normal.x,normal.y,normal.z],[0,0,1]);
});
test('tap arrives, makes brief contact and retracts',()=>{
  assert.equal(monitorTouchFrame(-1),null);
  assert.deepEqual(monitorTouchFrame(0),{amount:0,contact:false});
  assert.equal(monitorTouchFrame(MONITOR_TOUCH.approach/2).amount,.5);
  assert.deepEqual(monitorTouchFrame(MONITOR_TOUCH.approach),{amount:1,contact:true});
  assert.deepEqual(monitorTouchFrame(MONITOR_TOUCH.release),{amount:1,contact:true});
  assert.ok(monitorTouchFrame(360).amount<.7);
  assert.ok(MONITOR_TOUCH.release-MONITOR_TOUCH.approach>=80);
  assert.equal(monitorTouchFrame(MONITOR_TOUCH.duration),null);
});
test('pointing uses existing grip topology with only the index extended',()=>{
  const point=firstPersonHandData('right','tap'),grip=firstPersonHandData('right','grip');
  assert.deepEqual(point.index,grip.index);
  const changed=point.position.map((v,i)=>Math.abs(v-grip.position[i])>1e-8?i:null).filter(v=>v!==null);
  assert.ok(changed.length>15);
  const tipOf=path=>path.at(-1)[2];
  for(const finger of point.paths.slice(2))assert.ok(tipOf(finger)-tipOf(point.paths[1])>.05);
  const [x,y,z]=MONITOR_TOUCH.tipOffset;
  const vertices=point.position;
  assert.ok(vertices.some((v,i)=>i%3===0&&Math.abs(v-x)<1e-7&&Math.abs(vertices[i+1]-y)<1e-7&&Math.abs(vertices[i+2]-z)<1e-7));
});

test('larger checkout screen fits the monitor camera on phone and desktop',()=>{
  for(const aspect of [.75,1.33,1.78,2.32]){
    const w=.988,h=.721,fov=49;
    const d=checkoutScreenDistance(w,h,aspect,fov),span=2*d*Math.tan(fov*Math.PI/360);
    assert.ok(h/span<=.87+1e-8);
    assert.ok(w/(span*aspect)<=.89+1e-8);
    assert.ok(h/span>.47);
  }
});
