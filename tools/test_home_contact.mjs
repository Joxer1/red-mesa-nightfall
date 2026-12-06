import assert from 'node:assert/strict';
import test from 'node:test';
import {HOME_LEADING_LIPS,HOME_GLASS_RIM,HOME_VIEW_LIPS,homeContactBeat,homeHandheldPose,homeWashTargets} from '../son-cikis/home-contact.mjs';
import {homeActivityFrame,remoteHomeActivityFrame} from '../son-cikis/station-home.mjs';
const fixture={x:.15,y:1.105,z:-.62};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const add=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const durations={eat:3.25,drink:2.32,wash:4.1};
const at=(key,t)=>homeActivityFrame(key,t*durations[key]);
const near=(a,b,d=1e-7)=>assert(distance(a,b)<d);

test('the new female and male landmarks are measured on the head, not an arbitrary chest-height point',()=>{
  const f=HOME_LEADING_LIPS['player-female'],m=HOME_LEADING_LIPS['player-male'];
  assert(f.y>.02&&m.y>.01&&Math.abs(f.z-m.z)<.009);
  assert.notDeepEqual(f,m);
  assert(HOME_VIEW_LIPS.z<-.21);
});
test('the same held cup remains socketed to the wrist, meets the lips and then goes back upright at its old position',()=>{
  const mouth={x:0,y:1.55,z:-.12};
  const lo=homeHandheldPose('drink',fixture,mouth,at('drink',.22));
  assert(lo.taking);near(lo.center,fixture);
  for(const t of [.43,.51,.64]){
    const frame=at('drink',t),pose=homeHandheldPose('drink',fixture,mouth,frame);
    assert(pose.taking&&pose.angle>0&&pose.angle<Math.PI/2);
    near(add(pose.center,pose.contact),mouth);
    near(add(pose.wrist,pose.centerFromWrist),pose.center);
    assert(pose.contact.z>HOME_GLASS_RIM.z);
  }
  const ret=homeHandheldPose('drink',fixture,mouth,at('drink',.864));
  assert.equal(ret.angle,0);assert(!ret.taking);near(ret.center,fixture);
});
test('each food bite touches the face, shrinks after the bite and does not respawn in the hand',()=>{
  const m={x:0,y:1.57,z:-.195};
  let scale=1;
  for(const t of [.40,.70]){
    const pose=homeHandheldPose('eat',fixture,m,at('eat',t));
    assert(pose.taking);near(add(pose.center,pose.contact),m);
    assert(pose.scale<=scale);scale=pose.scale;
  }
  assert(!homeHandheldPose('eat',fixture,m,at('eat',.80)).taking);
});
test('the observer clock produces the same reach, water capture, hands to mouth and spit beats',()=>{
  const key='wash',m={x:0,y:1.60,z:-.238},start=4000;
  for(const t of [.12,.26,.51,.62,.73,.9]){
    const now=start+t*durations[key]*1000;
    const remote=remoteHomeActivityFrame({key,started:start,seen:now},now);
    const local=at(key,t);
    const a=homeWashTargets(fixture,m,local),b=homeWashTargets(fixture,m,remote);
    for(const k of ['left','right','water'])near(a[k],b[k]);
    assert.equal(a.catchWater,b.catchWater);
    assert.equal(a.water.z,b.water.z);
  }
  const held=homeWashTargets(fixture,m,at(key,.51));
  assert(held.transfer>.99&&held.water.y>1.5);
  assert(homeContactBeat(key,.26).catchWater);
  assert(homeContactBeat(key,.73).spit>0);
});
