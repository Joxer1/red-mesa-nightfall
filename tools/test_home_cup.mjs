import {test} from 'node:test';
import assert from 'node:assert/strict';
import {homeActivityFrame,homeCupSipPose,HOME_GLASS_RIM} from '../son-cikis/station-home.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);
test('glass starts upright then tilts its open end toward the drinker',()=>{
  const rest={x:.03,y:-.2,z:-.62},mouth={x:.02,y:-.151,z:-.238};
  assert.deepEqual(homeCupSipPose(rest,mouth,0).center,rest);
  const dip=homeCupSipPose(rest,mouth,1);
  assert.ok(dip.angle>0&&dip.angle<Math.PI*.5);
  const {y,z}=HOME_GLASS_RIM;
  near(dip.center.x,mouth.x);
  near(dip.center.y+y*Math.cos(dip.angle)-z*Math.sin(dip.angle),mouth.y);
  near(dip.center.z+y*Math.sin(dip.angle)+z*Math.cos(dip.angle),mouth.z);
  assert.ok(dip.wrist.y<dip.center.y+.08);
});
test('drink timeline returns glass upright and retains a lip contact hold',()=>{
  const duration=3.65;
  assert.equal(homeActivityFrame('drink',duration*.18).mouth,0);
  for(const t of [.418,.60,.63])assert.equal(homeActivityFrame('drink',duration*t).mouth,1);
  assert.equal(homeActivityFrame('drink',duration*.84).mouth,0);
});
