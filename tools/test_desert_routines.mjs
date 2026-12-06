import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {CAMPERS,campProfile,campSceneryClear,planCampMap,createCampDay,campFrame,readCampPacket,createCampRoutine} from '../son-cikis/desert-routines.mjs';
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
  assert.equal(host.snapshot(),null);
  host.tick(.1,{hour:10});const initial=host.snapshot();
  for(let t=0;t<950;t++)host.tick(.5,{hour:10});
  assert.ok(host.snapshot().day>initial.day);
});
test('discovery stays in the world, is picked up, then is placed at the fire',()=>{
  const day=Array.from({length:12},(_,i)=>createCampDay(map,12345,i)).find(x=>x.find(y=>y.activity==='search').found);
  const find=day.find(p=>p.activity==='search'), fire=day.find(p=>p.activity==='light'),rest=day.find(p=>p.activity==='rest');
  assert.ok(campFrame(map,find,.3).discovery);
  assert.equal(campFrame(map,find,3.08).discovery,null);
  assert.match(campFrame(map,find,2.8).actors[0].carrying,/^find-/);
  assert.equal(campFrame(map,fire,2.99).deposit,find.branch);
  assert.equal(campFrame(map,fire,1).fire,0);
  assert.ok(campFrame(map,rest,7).actors.every(a=>a.resting===1));
  assert.equal(campFrame(map,rest,7).fire,1);
});
test('hare really moves from cover to a continuous chase and eases into palm contact',()=>{
  const day=Array.from({length:40},(_,i)=>createCampDay(map,74,i)).find(x=>x.some(y=>y.activity==='hunt-end'&&y.caught));
  const tracks=day.find(p=>p.activity==='tracks'),sneak=day.find(p=>p.activity==='sneak'),chase=day.find(p=>p.activity==='chase'),end=day.find(p=>p.activity==='hunt-end');
  for(const [a,b] of [[tracks,sneak],[sneak,chase],[chase,end]]){
    assert.ok(gap(campFrame(map,a,a.duration).rabbit.pos,campFrame(map,b,0).rabbit.pos)<.002);
  }
  const first=campFrame(map,chase,.85).rabbit,second=campFrame(map,chase,2.3).rabbit;
  assert.equal(first.mode,'bolt');assert.ok(first.run>.7);assert.ok(gap(first.pos,second.pos)>1.4);
  assert.equal(campFrame(map,end,1.01).actors[0].gameBag,false);
  assert.ok(campFrame(map,end,1.03).actors[0].gameCarry<.01);
  assert.ok(campFrame(map,end,2.4).actors[0].gameBag);
  assert.equal(campFrame(map,end,2.4).actors[0].gameCarry,1);
});
test('escape reaches the burrow, continued steps visibly descend before the rabbit is hidden',()=>{
  const day=Array.from({length:40},(_,i)=>createCampDay(map,74,i)).find(x=>x.some(y=>y.activity==='hunt-end'&&!y.caught));
  const chase=day.find(p=>p.activity==='chase'),end=day.find(p=>p.activity==='hunt-end');
  assert.ok(gap(campFrame(map,chase,chase.duration).rabbit.pos,campFrame(map,end,0).rabbit.pos)<.002);
  const low=campFrame(map,end,1.14).rabbit;
  assert.ok(low.rise<-.40);
  assert.ok(gap(low.pos,campFrame(map,end,0).rabbit.pos)>.27);
  assert.equal(campFrame(map,end,1.15).rabbit,null);
});
test('a true obstacle plants a toe and drives an asymmetric recovery rather than a stock falling loop',()=>{
  const day=Array.from({length:40},(_,i)=>createCampDay(map,74,i)).find(x=>x.some(y=>y.activity==='trip'));
  const trip=day.find(p=>p.activity==='trip'),hit=campFrame(map,trip,1.09).actors;
  assert.ok(hit[0].trip.toeLock>.9);
  assert.ok(hit[0].trip.lean>.35);
  assert.ok(hit[1].companionTrip.hit>.55);
  assert.ok(map.obstacle.x<map.tripTo.x);
});
test('time and equipment select a visible torch or no-torch alternatives and remain synchronized',()=>{
  const plans=Array.from({length:30},(_,day)=>createCampDay(map,78,day));
  for(const torch of [false,true]){
    const day=plans.find(day=>day[0].torch===torch);
    const phase=day.find(p=>p.activity==='survey');
    assert.equal(campFrame(map,phase,2,{dark:true}).actors[0].lamp,Number(torch));
    assert.equal(campFrame(map,phase,2,{dark:true}).actors[1].darkSearch,!torch);
    assert.equal(campFrame(map,phase,2,{dark:false}).actors[0].lamp,0);
  }
  const host=createCampRoutine({map,makeSeed:()=>74});
  let step;for(let i=0;i<150;i++){step=host.tick(.7,{hour:22});if(step.phase.activity==='survey')break;}
  const guest=createCampRoutine({map,makeSeed:()=>333});
  assert.ok(guest.sync(host.snapshot()));
  const copy=guest.tick(0,{guest:true,hour:12});
  assert.equal(step.id,copy.id);assert.ok(host.snapshot().mode===1||host.snapshot().mode===2);
  assert.equal(copy.frame.actors[0].lamp,step.frame.actors[0].lamp);
});
test('daytime explores, evening gathers and night tells a separate story from the campsite',()=>{
  assert.deepEqual([9,18,23].map(campProfile),[1,2,3]);
  for(const profile of [1,2,3]){
    const activities=new Set();
    for(let day=0;day<15;day++){
      const d=createCampDay(map,78,day,{profile});
      for(const p of d)activities.add(p.activity);
      for(let i=1;i<d.length;i++){
        const a=campFrame(map,d[i-1],d[i-1].duration),b=campFrame(map,d[i],0);
        assert.ok(a.actors.every((v,j)=>gap(v.pos,b.actors[j].pos)<.035));
      }
    }
    for(const a of ({1:['chart','chase','search'],2:['dusk-prep','gather','rest'],3:['night-pause','night-listen','stargaze']}[profile]))assert.ok(activities.has(a));
    if(profile!==1)assert.equal(activities.has('chase'),false);
  }
});
test('initial host clock locks the correct profile before guests start',()=>{
  const host=createCampRoutine({map,makeSeed:()=>1}),guest=createCampRoutine({map,makeSeed:()=>2});
  assert.equal(host.snapshot(),null);
  assert.equal(guest.tick(.2,{guest:true}),null);
  const night=host.tick(.3,{hour:22});
  assert.equal(night.phase.activity,'night-pause');
  assert.ok(guest.sync(host.snapshot()));
  assert.equal(guest.tick(0,{guest:true,hour:9}).phase.activity,'night-pause');
});
test('a late guest joins the actual host phase, with matching actions and words',()=>{
  const host=createCampRoutine({map,makeSeed:()=>555});
  const guest=createCampRoutine({map,makeSeed:()=>111});
  assert.equal(guest.tick(.1,{guest:true}),null);
  let f;
  for(let i=0;i<360;i++)f=host.tick(.25);
  const packet=host.snapshot();
  assert.equal(guest.sync(packet),true);
  const mirrored=guest.tick(0,{guest:true});
  assert.equal(mirrored.id,f.id);
  assert.ok(gap(mirrored.frame.actors[0].pos,f.frame.actors[0].pos)<.005);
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
  const view=readFileSync(new URL('../son-cikis/desert-routines-view.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(view,/if\([^\n]*rabbit[^\n]*pos[^\n]*hypot/);
});

test('all nine camp episodes vary by time of day and the room packet recreates their props and poses',()=>{
  const observed=new Set();
  for(const [profile,hour] of [[1,11],[2,18],[3,23]]){
    for(let day=0;day<6;day++){
      for(const phase of createCampDay(map,122,day,{profile}).filter(p=>p.episode)){
        observed.add(phase.activity);
        const actors=campFrame(map,phase,3).actors;
        assert.ok(actors.some(a=>a.scene.item&&a.scene.weight>.8));
      }
    }
    const host=createCampRoutine({map,makeSeed:()=>122}),guest=createCampRoutine({map,makeSeed:()=>999});
    let episode=null;
    for(let t=0;t<400;t++){
      const step=host.tick(.5,{hour});
      if(step.phase.episode&&step.t>2){episode=step;break;}
    }
    assert.ok(episode);
    guest.sync(host.snapshot());
    const mirrored=guest.tick(0,{guest:true});
    assert.equal(mirrored.id,episode.id);
    assert.deepEqual(mirrored.frame.actors.map(a=>a.scene),episode.frame.actors.map(a=>a.scene));
  }
  assert.equal(observed.size,9);
});
