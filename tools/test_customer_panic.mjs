import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {panicWithinStore,panicSegmentClear,pickPanicTarget,panicPoseFrame} from '../son-cikis/customer-panic.mjs';
const bounds={min:{x:-7,z:-5},max:{x:7,z:6}};
test('panicking customers must be inside the transformed shop, not on the road or past an open door',()=>{
 const store={x:10,z:20};
 assert.equal(panicWithinStore({x:10,z:20},store,Math.PI/2,bounds),true);
 assert.equal(panicWithinStore({x:14.45,z:20},store,Math.PI/2,bounds),false);
 assert.equal(panicWithinStore({x:10,z:27},store,Math.PI/2,bounds),false);
});
test('run waypoints avoid shelves even when both ends of a segment are clear',()=>{
 const check=p=>!(p.x>.5&&p.x<1.5&&Math.abs(p.z)<.8);
 assert.equal(panicSegmentClear({x:0,z:0},{x:2,z:0},check),false);
 const target=pickPanicTarget({x:0,z:0},Math.PI/2,null,(a,b)=>panicSegmentClear(a,b,check));
 assert.ok(target);
 assert.equal(panicSegmentClear({x:0,z:0},target,check),true);
 assert.equal(pickPanicTarget({x:0,z:0},0,null,()=>false),null);
});
test('both arms blend upwards then ease while customers return',()=>{
 assert.equal(panicPoseFrame(0,false).lift,0);
 assert.equal(panicPoseFrame(400,false).lift,1);
 assert.ok(panicPoseFrame(400,true).lift<1);
});
test('actual police arrival starts host panic, replicated guests pose it and shelf reach is paused',()=>{
 const s=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 assert.match(s,/phase==='police-vehicle-arrival'&&marketPolice.step\(delta\)\)\{\s*startCustomerPanic\(shiftState.customer,now\)/);
 assert.match(s,/!guestMirror&&tickCustomerPanic/);
 assert.match(s,/current.panic=incoming.panic/);
 assert.match(s,/for\(const hand of \['left','right'\]\)/);
 assert.match(s,/applyCustomerPanicPose\(shiftState.customer,now\);\s*else applyCustomerShoppingVisual/);
});
