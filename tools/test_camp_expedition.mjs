import assert from 'node:assert/strict';
import test from 'node:test';
import {createCampDay,campFrame,campObserverNear,campPhaseNear,campSceneryClear,createCampRoutine,planCampMap,readCampPacket} from '../son-cikis/desert-routines.mjs';
const road={z:8,width:8,approach:4};
const bounds={minX:-130,maxX:135,minZ:-95,maxZ:98};
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const map=planCampMap(road,()=>false,(x,z)=>Math.sin(x*.05)+Math.sin(z*.03),{bounds});

test('the two daytime hikers walk to multiple genuine distant clearings and return; no placement jump at new bends',()=>{
  const seen=new Set();
  for(let day=0;day<65;day++){
    const phases=createCampDay(map,12345,day);
    assert.ok(phases.some(p=>p.expedition&&gap(p.point,map.camp)>65));
    for(const p of phases)if(p.expedition&&!p.from)seen.add(p.point.x.toFixed(1));
    for(let i=1;i<phases.length;i++){
      const a=phases[i-1],b=phases[i];
      assert.equal(a.end,b.start);
      const before=campFrame(map,a,a.duration),after=campFrame(map,b,0);
      assert(before.actors.every((actor,j)=>gap(actor.pos,after.actors[j].pos)<.025));
    }
    assert.equal(phases.at(-1).point,map.camp);
  }
  assert(seen.size>=4);
  assert(!createCampDay(map,12345,0,{profile:3}).some(p=>p.expedition),'night routines remain around camp');
});
test('far path candidates respect hard bounds/terrain/house reservations; fallback is original episode route',()=>{
  const reserve=(x,z)=>x>20;
  const narrow=planCampMap(road,()=>false,()=>0,{bounds,reserve});
  assert(narrow);
  assert.equal(narrow.expeditions[0].length,0,'reservation trims eastward routes');
  assert(narrow.expeditions[1].some(p=>gap(p.at(-1),narrow.camp)>70));
  for(const paths of narrow.expeditions)for(const path of paths)for(const point of path.slice(1)){
    assert(!reserve(point.x,point.z));
    assert(point.x>=bounds.minX+2&&point.x<=bounds.maxX-2);
    assert(!campSceneryClear(narrow,point.x,point.z));
  }
  const hold=planCampMap(road,()=>false,()=>0,{bounds,reserve:()=>true});
  const old=createCampDay(hold,12345,0);
  assert(old.some(p=>p.activity==='search'));
  assert(!old.some(p=>p.expedition));
});
test('a far-path guest wakes a remote host without computing host rig frames; pause/resume is the same timeline',()=>{
  const viewer=map.expeditions[0][0].at(-1);
  const far={x:0,z:-75};
  assert(campObserverNear(map,viewer));
  assert(!campObserverNear(map,far));
  const host=createCampRoutine({map,makeSeed:()=>3}),guest=createCampRoutine({map,makeSeed:()=>2});
  assert.equal(host.tick(.20,{observed:false}),null);assert.equal(host.snapshot(),null);
  const clockOnly=host.tick(.5,{observed:[far,viewer].some(p=>campObserverNear(map,p)),sample:false});
  assert.equal(clockOnly.frame,null);
  assert(host.snapshot().active);
  for(let i=0;i<45;i++)host.tick(1,{observed:true,sample:false});
  const before=host.tick(0,{observed:true});
  assert(guest.sync(host.snapshot()));
  const mirrored=guest.tick(0,{guest:true});
  assert.equal(mirrored.id,before.id);assert(Math.abs(mirrored.t-before.t)<.0011);
  for(let i=0;i<80;i++)assert.equal(host.tick(1,{observed:false}),null);
  const sleeping=host.snapshot();
  assert(!sleeping.active);assert.equal(sleeping.ageMs,Math.round(before.age*1000));
  assert(guest.sync(sleeping));assert.equal(guest.tick(1,{guest:true}),null);
  const after=host.tick(0,{observed:true});
  assert.equal(after.id,before.id);assert.deepEqual(after.frame.actors.map(a=>a.pos),before.frame.actors.map(a=>a.pos));
  assert(guest.sync(host.snapshot()));
  assert.deepEqual(guest.tick(0,{guest:true}).frame.actors.map(a=>a.pos),after.frame.actors.map(a=>a.pos));
  assert.equal(readCampPacket({...sleeping,active:1}),null);
});
test('phase-proximity sampling does not build a distant full pose even inside the expedition footprint',()=>{
  const host=createCampRoutine({map,makeSeed:()=>12345});
  const ridge=map.expeditions[0][0].at(-1);
  let frame=host.tick(0,{sample:(p,t)=>campPhaseNear(p,t,ridge,29)});
  assert.equal(frame.frame,null);assert.equal(frame.phase.activity,'pack');
  const props=host.tick(0,{sample:()=> 'props'});
  assert.deepEqual(props.frame.actors,[]);assert.equal(props.frame.activity,'pack');
  frame=host.tick(.5,{sample:(p,t)=>campPhaseNear(p,t,map.camp,29)});
  assert.equal(frame.frame.actors.length,2);
});
