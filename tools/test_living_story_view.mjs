import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planStoryShot} from '../son-cikis/living-story-view.mjs';

const basis={center:{x:0,y:0,z:0},focus:{x:.8,y:1.4,z:0},listener:{x:0,y:0,z:7},actorA:{x:-1,z:0},actorB:{x:1,z:0}};
test('local story camera frames the pair before moving closer without crossing their dialogue axis',()=>{
  const wide=planStoryShot({...basis,elapsed:2});
  const close=planStoryShot({...basis,elapsed:9});
  assert.ok(wide.pos.z>0&&close.pos.z>0);
  assert.ok(wide.pos.z>close.pos.z);
  assert.ok(wide.fov>close.fov);
});
test('story camera shrinks shots around geometry and cancels when no safe shot exists',()=>{
  const shot=planStoryShot(basis,p=>p.z>3.0);
  assert.ok(shot.pos.z>0&&shot.pos.z<3);
  assert.equal(planStoryShot(basis,()=>true),null);
  assert.equal(planStoryShot({center:basis.center}),null);
});
