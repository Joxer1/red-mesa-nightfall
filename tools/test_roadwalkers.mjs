import {test} from 'node:test';
import assert from 'node:assert/strict';
import {statSync} from 'node:fs';
import {createRoadwalkers, planRoadwalkers, roadwalkerPose} from '../son-cikis/roadwalkers.mjs';
import {ROADWALKER_CLIP_BANK} from '../son-cikis/roadwalkers-clips.mjs';

const road={west:-215,east:215,z:18,width:8,y:-.012,approach:10};
const route=planRoadwalkers(road);
const listener={x:2,y:0,z:23.8};
function fixture(args={}){
  const made=[],clips=[],events=[];
  let enabled=true;
  const system=createRoadwalkers({road,createActor:ids=>{
    if(!enabled)return null;
    const actor={userData:{characterGroundOffsetY:.03},visible:false,rotation:{},position:{set(x,y,z){Object.assign(this,{x,y,z});}}};
    made.push({actor,ids});
    return actor;
  },setAnimation:(actor,state)=>clips.push([actor,state]),groundAt:()=>.12,play:e=>events.push(e),...args});
  return {system,made,clips,events,allow:value=>{enabled=value;}};
}
function step(system,duration,from=listener,options={}){
  for(let i=0;i<duration*4;i++)system.tick(.25,from,options);
}
test('roadway stays clear, walkers are separated, and the pair travels between distinct stops',()=>{
  for(let age=0;age<710;age+=.37){
    const a=roadwalkerPose(route,age),b=roadwalkerPose(route,age,1),c=roadwalkerPose(route,age,2);
    assert.ok([a,b,c].every(p=>p.z>road.z+road.width/2&&p.x>=road.west&&p.x<=road.east));
    assert.ok(Math.min(Math.hypot(a.x-b.x,a.z-b.z),Math.hypot(b.x-c.x,b.z-c.z),Math.hypot(a.x-c.x,a.z-c.z))>=1);
  }
  assert.ok(roadwalkerPose(route,4).walking);
  assert.equal(roadwalkerPose(route,24).walking,false);
  assert.equal(roadwalkerPose(route,24).scene,4);
  const inspecting=roadwalkerPose(route,19);
  assert.ok(Math.abs(inspecting.yaw-Math.atan2(route.rock.x-inspecting.x,route.rock.z-inspecting.z))<.001);
  assert.ok(roadwalkerPose(route,69).walking);
  assert.equal(roadwalkerPose(route,96).scene,1);
  assert.notEqual(roadwalkerPose(route,24).x,roadwalkerPose(route,96).x);
  for (const boundary of [17,54,72,92,131,147,169,211,226,243,287,306]) {
    const left=roadwalkerPose(route,boundary-.001),right=roadwalkerPose(route,boundary+.001);
    assert.ok(Math.hypot(left.x-right.x,left.z-right.z)<.02);
  }
});
test('mobile uses only two existing rigs, lazily retries and emits once during a nearby four-turn conversation',()=>{
  const {system,made,clips,events,allow}=fixture({mobile:true});
  allow(false);
  step(system,4);
  assert.equal(made.length,0);
  allow(true);
  step(system,13);
  assert.equal(made.length,2);
  assert.equal(events.length,0);
  const t=system.timeline(listener);
  assert.deepEqual(t.lines.map(x=>x.voice),['f','m','f','m']);
  assert.ok(t.lines.every(x=>x.anchor().y>1.7));
  assert.ok(clips.some(([,clip])=>clip==='idle'));
  step(system,10);
  assert.equal(system.timeline(listener).id,t.id);
  assert.equal(events.length,0);
  assert.equal(made[0].actor.position.y,.15);
  step(system,69,{x:route.stops[1].x,y:0,z:route.shoulder+2});
  assert.equal(events.length,1);
  assert.equal(events[0].lines[0].key,'roadwalkers_1_1');
  assert.equal(system.timeline(listener),null);
});
test('guest needs authoritative age; snapshots sync positions without relaying chat/audio',()=>{
  const host=fixture(),guest=fixture();
  step(guest.system,4,listener,{guest:true});
  assert.equal(guest.made.length,0);
  step(host.system,17);
  guest.system.sync(host.system.snapshot());
  guest.system.tick(0,listener,{guest:true});
  assert.deepEqual(guest.made.map(x=>[x.actor.position.x,x.actor.position.z]),
    host.made.map(x=>[x.actor.position.x,x.actor.position.z]));
  assert.equal(guest.system.timeline(listener).id,host.system.timeline(listener).id);
  assert.deepEqual(Object.keys(host.system.snapshot()),['age']);
});
test('four long Turkish scripted conversations have distinct recorded female/male turns',()=>{
  assert.equal(Object.keys(ROADWALKER_CLIP_BANK).length,16);
  for(let scene=1;scene<=4;scene++){
    const clips=Array.from({length:4},(_,i)=>ROADWALKER_CLIP_BANK['roadwalkers_'+scene+'_'+(i+1)][i%2===0?'f':'m'][0]);
    const seconds=clips.reduce((t,x)=>t+x.duration,0);
    assert.ok(seconds>=22&&seconds<38,'conversation duration fits the pause');
    assert.ok(clips.every(x=>x.text.length>=70));
    assert.ok(clips.every((x,i)=>!i||x.at>clips[i-1].at+clips[i-1].duration));
  }
  const audio=statSync(new URL('../son-cikis/assets/station-scenery/voices/roadwalkers-turkish.mp3',import.meta.url));
  assert.ok(audio.size>300000&&audio.size<700000);
  const rockAudio=statSync(new URL('../son-cikis/assets/station-scenery/voices/roadwalkers-stone.mp3',import.meta.url));
  assert.ok(rockAudio.size>120000&&rockAudio.size<220000);
  assert.match(ROADWALKER_CLIP_BANK.roadwalkers_4_1.f[0].text,/taşa bak/i);
});
test('stone is placed on terrain and inspection uses that exact visible location',()=>{
  let placed,ready=false;
  const {system,events}=fixture({roadRock:p=>{placed=p;},rockReady:()=>ready});
  assert.deepEqual(placed,{...route.rock,y:.12});
  step(system,16);
  assert.equal(events.length,0);
  const [first,second]=system.posePlans();
  assert.deepEqual(first.lookAt,{...placed,y:.24});
  assert.deepEqual(second.lookAt,first.lookAt);
  assert.ok(['point','inspect'].includes(first.gesture));
  assert.equal(system.timeline(listener),null);
  ready=true;step(system,1);
  const event=system.timeline(listener);
  assert.equal(event.lines[0].key,'roadwalkers_4_1');
  assert.ok(event.elapsed>=event.lines[0].at);
});
