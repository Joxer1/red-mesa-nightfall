import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {CAMPERS,campSceneryClear,planCampMap,createCampDay,campFrame,readCampPacket,createCampRoutine} from '../son-cikis/desert-routines.mjs';
import {ROUTINE_CLIPS} from '../son-cikis/desert-routines-clips.mjs';
const road={z:18,width:8,approach:10};
const map=planCampMap(road);
const gap=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
test('identities are stable and the fallback camp is off the road on legal terrain',()=>{
  assert.deepEqual(CAMPERS.map(c=>c.name),['Selin','Mert']);
  const alternative=planCampMap(road,(x)=>x<0);
  assert.ok(alternative&&alternative.camp.x>=0);
  assert.ok(alternative.camp.z>road.z+road.width/2);
  assert.equal(planCampMap(road,()=>true),null);
  assert.equal(campSceneryClear(map,map.camp.x,map.camp.z),false);
  assert.equal(campSceneryClear(map,map.trail.x,map.trail.z),false);
  assert.equal(campSceneryClear(map,map.camp.x,map.camp.z+10),true);
});
test('characters run continuous, varied routes regardless of whether someone is nearby',()=>{
  const seen=new Set(), branches=new Set();
  for(let n=0;n<80;n++){
    const day=createCampDay(map,12345,n);
    const find=day.find(p=>p.activity==='search');
    branches.add(find.branch);seen.add(find.dialogue);
    for(let i=1;i<day.length;i++){
      const past=campFrame(map,day[i-1],day[i-1].duration);
      const next=campFrame(map,day[i],0);
      for(let a=0;a<2;a++)assert.ok(gap(past.actors[a].pos,next.actors[a].pos)<.025,day[i-1].activity+' > '+day[i].activity);
    }
    const hunt=day.find(p=>p.activity==='hunt-end');
    if(hunt)seen.add(hunt.dialogue);
  }
  assert.deepEqual([...branches].sort(),[0,1]);
  for(const k of ['find_a','find_b','empty','escaped','caught'])assert.ok(seen.has(k),k);
  const host=createCampRoutine({map,makeSeed:()=>12345});
  const initial=host.snapshot();
  for(let t=0;t<600;t++)host.tick(.5);
  assert.ok(host.snapshot().day>initial.day);
});
test('discovery stays in the world, is picked up, then is placed at the fire',()=>{
  const day=Array.from({length:12},(_,i)=>createCampDay(map,12345,i)).find(x=>x.find(y=>y.activity==='search').found);
  const find=day.find(p=>p.activity==='search'), fire=day.find(p=>p.activity==='light'),rest=day.find(p=>p.activity==='rest');
  assert.ok(campFrame(map,find,.3).discovery);
  assert.equal(campFrame(map,find,2.8).discovery,null);
  assert.match(campFrame(map,find,2.8).actors[0].carrying,/^find-/);
  assert.equal(campFrame(map,fire,2.3).deposit,find.branch);
  assert.equal(campFrame(map,fire,1).fire,0);
  assert.ok(campFrame(map,rest,7).actors.every(a=>a.resting===1));
  assert.equal(campFrame(map,rest,7).fire,1);
});
test('rabbit path, outcome and carried game follow shared state instead of viewer position',()=>{
  const day=Array.from({length:40},(_,i)=>createCampDay(map,74,i)).find(x=>x.some(y=>y.activity==='hunt-end'&&y.caught));
  const sneak=day.find(p=>p.activity==='sneak'), chase=day.find(p=>p.activity==='chase'),end=day.find(p=>p.activity==='hunt-end');
  assert.equal(campFrame(map,sneak,0).rabbit.mode,'alert');
  assert.equal(campFrame(map,chase,1).rabbit.mode,'flee');
  assert.ok(gap(campFrame(map,chase,chase.duration).rabbit.pos,campFrame(map,end,1).rabbit.pos)<.001);
  assert.equal(campFrame(map,end,2).rabbit,null);
  assert.ok(campFrame(map,end,2).actors[1].gameBag);
});
test('a late guest joins the actual host phase, with matching actions and words',()=>{
  const host=createCampRoutine({map,makeSeed:()=>555});
  const guest=createCampRoutine({map,makeSeed:()=>111});
  assert.equal(guest.tick(.1,{guest:true}),null);
  let f;
  for(let i=0;i<360;i++)f=host.tick(.25);
  const packet=host.snapshot();
  assert.equal(guest.sync(packet),true);
  assert.deepEqual(guest.tick(0,{guest:true}),f);
  assert.equal(guest.sync({seed:packet.seed,day:0,ageMs:-1}),false);
  assert.equal(readCampPacket({seed:2**32,day:0,ageMs:3}),null);
});
test('every action line uses a named and locally packaged Turkish recording',()=>{
  const scripts=JSON.parse(readFileSync(new URL('./desert-routines-script.json',import.meta.url),'utf8'));
  for(const [part,lines] of Object.entries(scripts))for(let i=0;i<lines.length;i++){
    const voice=CAMPERS[i%2].voice, clip=ROUTINE_CLIPS['routine_'+part+'_'+i][voice][0];
    assert.equal(clip.text,lines[i]);assert.ok(clip.duration>.2);
    assert.ok(readFileSync(new URL('../son-cikis/assets/station-scenery/voices/'+clip.bank+'.mp3',import.meta.url)).length>10000);
  }
  const doc=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(doc,/desertRoutine:desertRoutine\?\.snapshot/);
  assert.match(doc,/desertRoutine\?\.sync\(world\.desertRoutine\)/);
  assert.doesNotMatch(doc,/living-story-watch|createDesertStories\(/);
});
