import {test} from 'node:test';
import assert from 'node:assert/strict';
import {manualDoorFrame,manualDoorRetreat,manualDoorRetreatFrame,readManualDoorMoves,MANUAL_DOOR_MS} from '../son-cikis/rig-contact.mjs';

test('house pull steps backwards on the original interior side before collision closes',()=>{
  const plan=manualDoorRetreat({x:.10,z:-.24},{x:0,z:0},{x:0,z:1},-1);
  assert.ok(plan);
  assert.equal(manualDoorRetreatFrame(plan,0).z,-.24);
  assert.equal(manualDoorRetreatFrame(plan,.17).moving,false);
  const motion={at:0,open:false};
  for(let i=0;i<=100;i++){
    const t=i/100,frame=manualDoorFrame('home',t*MANUAL_DOOR_MS.home,motion);
    const step=manualDoorRetreatFrame(plan,t);
    assert.ok(step.z<0);
    if(frame.progress<.57)assert.ok(step.z<-.43);
  }
  assert.equal(manualDoorRetreatFrame(plan,.35).moving,true);
  assert.equal(manualDoorRetreatFrame(plan,.90).moving,false);
  assert.ok(plan.z1<=-.55);
});

test('rotated staff doorway stays on the requested side; existing wall obstacles are never tunneled',()=>{
  const plane={x:10,z:20},normal={x:1,z:0};
  const across=manualDoorRetreat({x:10.12,z:20.20},plane,normal,1);
  assert.ok(across?.x1>10.60);
  assert.equal(across.z1,20.20);
  assert.equal(manualDoorRetreat({x:10.12,z:20.20},plane,normal,-1),null);
  assert.equal(manualDoorRetreat({x:10.12,z:20.20},plane,normal,1,x=>x>10.32),null);
  assert.equal(manualDoorRetreat({x:10.12,z:20.20},plane,normal,1,x=>x>10.34&&x<10.50),null);
  assert.ok(manualDoorRetreat({x:10.12,z:20.20},plane,normal,1,x=>x<10.20));
});

test('host snapshots preserve one bounded closing trajectory for all players',()=>{
  const retreat={x0:10,z0:10,x1:10.34,z1:10};
  const row={id:13,actor:'guest',open:false,side:1,elapsed:100,retreat};
  const first=readManualDoorMoves({staff:row},null,200);
  const repeated=readManualDoorMoves({staff:{...row,elapsed:250,retreat:{...retreat,x1:10.6}}},first,350);
  assert.deepEqual(repeated,first);
  assert.deepEqual(first.staff.retreat,retreat);
  assert.equal(readManualDoorMoves({staff:{...row,open:true}},null,350).staff.retreat,undefined);
  assert.equal(readManualDoorMoves({garage:row},null,350).garage.retreat,undefined);
  assert.equal(readManualDoorMoves({staff:{...row,retreat:{...retreat,x1:15}}},null,350).staff.retreat,undefined);
  assert.equal(readManualDoorMoves({staff:{...row,retreat:{...retreat,x1:NaN}}},null,350).staff.retreat,undefined);
});
