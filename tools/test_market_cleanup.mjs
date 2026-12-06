import {strict as a} from 'node:assert';
import {test} from 'node:test';
import {createMarketCleanup,cleanupActionFrame,readMarketCleanup,syncMarketCleanup,CLEANUP_THROW_SECONDS} from '../son-cikis/market-cleanup.mjs';
const spots=[{id:'cup',kind:'trash',x:0,y:0,z:0},{id:'stain',kind:'mop',x:1,y:0,z:1}];
const at=(x=0,z=0)=>({x,y:0,z,speed:0});
const world=()=>createMarketCleanup({fresh:true,spots});
const bin={x:4,y:.8,z:1};
test('migrated worlds remain clean and resumed onboarding preserves completed spots',()=>{
  const old=createMarketCleanup({spots,saved:{}});
  a.equal(old.snapshot(0).enabled,false);
  a.deepEqual(old.snapshot(0).spots,[]);
  a.equal(old.start('host','cup',at(),0).ok,false);
  const w=world();
  w.start('host','cup',at(),0);
  w.tick(1.6,()=>at());
  w.beginDispose('host',bin,at(3,1),2);
  w.tick(2.7,()=>at(3,1));
  w.start('guest','stain',at(1,1),3);
  const resumed=createMarketCleanup({spots,saved:w.save()});
  a.equal(resumed.snapshot(0).spots[0].clean,true);
  a.deepEqual(resumed.snapshot(0).actions,[]);
  a.equal(resumed.snapshot(0).spots[1].clean,false);
});
test('rejects impossible actors and positions; exclusively reserves spot',()=>{
  const w=world();
  a.equal(w.start('host','cup',at(0,7),0).ok,false);
  a.equal(w.start('host','cup',{...at(),y:2},0).ok,false);
  a.equal(w.start('host','cup',{...at(),speed:NaN},0).ok,false);
  a.equal(w.start('host','cup',{...at(),busy:true},0).ok,false);
  a.equal(w.start('host','cup',at(),0).ok,true);
  a.equal(w.start('guest','cup',at(),0).ok,false);
  a.equal(w.nearest(at()).id,'stain');
  a.equal(w.start('host','stain',at(),0).ok,false);
  a.equal(w.start('guest','stain',at(1,1),0).ok,true);
  a.equal(w.tick(1.6,id=>id==='host'?at():at(1,1))[0].pickedUp,true);
  a.equal(w.tick(3,()=>at(1,1))[0].completed,true);
});
test('movement, disconnect, cooldown, and stale clock cannot complete a dirty spot',()=>{
  const w=world();
  w.start('guest','cup',at(),10);
  a.equal(w.tick(9,()=>at()).length,0);
  a.equal(w.tick(12,()=>at(.8))[0].completed,false);
  a.equal(w.start('guest','cup',at(),12.1).ok,false);
  a.equal(w.start('guest','cup',at(),12.36).ok,true);
  a.equal(w.tick(12.4,()=>undefined)[0].completed,false);
  a.equal(w.snapshot(20).spots[0].clean,false);
});
test('snapshot revision and per-actor animation progress never move backward',()=>{
  const w=world();w.start('guest','cup',at(),100);
  const first=syncMarketCleanup(null,w.snapshot(100.25),3);
  const later=syncMarketCleanup(first,w.snapshot(100.2),3.1);
  a.ok(later.actions[0].elapsed>first.actions[0].elapsed);
  w.start('host','stain',at(1,1),100.3);
  const change=syncMarketCleanup(later,w.snapshot(100.3),3.2);
  a.ok(change.actions[0].elapsed>later.actions[0].elapsed);
  a.equal(syncMarketCleanup(change,w.snapshot(100.3),3.1),change);
  a.equal(syncMarketCleanup(change,w.snapshot(100.3),Infinity),change);
  const cancel=w.cancel('guest',101);
  a.equal(cancel.completed,false);
  const after=syncMarketCleanup(change,w.snapshot(101),4);
  a.equal(syncMarketCleanup(after,w.snapshot(100),4.1).actions.length,1);
  a.equal(readMarketCleanup({version:1,revision:0,enabled:true}),null);
});
test('native cues are bounded and retain distinct contact phases',()=>{
  a.equal(cleanupActionFrame({kind:'trash'},0).carried,false);
  a.equal(cleanupActionFrame({kind:'trash'},1).carried,true);
  a.equal(cleanupActionFrame({kind:'trash',phase:'carry'},3).carried,true);
  a.equal(cleanupActionFrame({kind:'trash',phase:'dispose'},CLEANUP_THROW_SECONDS).throw,1);
  a.equal(cleanupActionFrame({kind:'mop'},3).stroke,0);
  a.ok(Math.abs(cleanupActionFrame({kind:'mop'},.9).stroke)>.1);
  a.equal(cleanupActionFrame({kind:'bogus'},.9),null);
});


test('pickup reserves but does not clean; host accepts a nearby disposal exactly once at arrival',()=>{
  const w=world();
  a.equal(w.start('host','cup',at(),0).ok,true);
  a.equal(w.tick(1.6,()=>at())[0].pickedUp,true);
  const carried=w.snapshot(2);
  a.equal(carried.spots[0].clean,false);
  a.equal(carried.actions[0].phase,'carry');
  a.equal(w.tick(3,()=>at(3,1)).length,0);
  a.equal(w.start('guest','cup',at(),3).ok,false);
  a.equal(w.beginDispose('guest',bin,at(3,1),3).ok,false);
  a.equal(w.beginDispose('host',bin,at(1,1),3).ok,false);
  a.equal(w.beginDispose('host',bin,{...at(3,1),busy:true},3).ok,false);
  a.equal(w.beginDispose('host',bin,at(3,1),3).ok,true);
  a.equal(w.beginDispose('host',bin,at(3,1),3.1).ok,false);
  a.equal(w.tick(3.59,()=>at(3,1)).length,0);
  a.equal(w.tick(3.61,()=>at(3,1))[0].completed,true);
  a.deepEqual(w.save().cleaned,['cup']);
  a.equal(w.tick(4,()=>at(3,1)).length,0);
});

test('unfinished held trash returns to the floor on disconnect or saved game reload',()=>{
  const w=world();
  w.start('guest','cup',at(),0);w.tick(2,()=>at());
  a.deepEqual(w.save().cleaned,[]);
  a.equal(createMarketCleanup({spots,saved:w.save()}).nearest(at()).id,'cup');
  a.equal(w.tick(3,()=>null)[0].completed,false);
  a.equal(w.nearest(at()).id,'cup');
  a.equal(w.start('newbie','cup',at(),3).ok,true);
});

test('guest mirrors carry and throw at different clock phases, rejecting impossible packets',()=>{
  const w=world();w.start('guest','cup',at(),0);
  const work=syncMarketCleanup(null,w.snapshot(.45),30);
  w.tick(1.7,()=>at());
  const carryRaw=w.snapshot(2),carry=syncMarketCleanup(work,carryRaw,31.55);
  a.equal(carry.actions[0].elapsed,1.6);
  a.equal(carry.actions[0].phase,'carry');
  a.equal(w.beginDispose('guest',bin,at(3,1),2).ok,true);
  const throwingRaw=w.snapshot(2.1),throwing=syncMarketCleanup(carry,throwingRaw,31.65);
  a.ok(throwing.actions[0].elapsed<.12);
  a.deepEqual(throwing.actions[0].bin,bin);
  a.equal(readMarketCleanup({...throwingRaw,actions:[{...throwingRaw.actions[0],bin:{...bin,x:Infinity}}]}).actions.length,0);
  a.equal(syncMarketCleanup(throwing,carryRaw,31.7),throwing);
});

test('one host-owned mop starts at the bucket, must be held, then returns manually or after 10 seconds',()=>{
  const at={x:1,y:0,z:0},home={x:2,y:0,z:0},p={x:5,y:0,z:0};
  const w=createMarketCleanup({fresh:true,spots,mopHome:home});
  a.equal(w.snapshot(0).mop.state,'home');
  a.equal(w.start('guest','stain',at,.1).reason,'mop');
  a.equal(w.useMop('guest','take',p,.2),false);
  a.equal(w.useMop('guest','take',home,.3),true);
  a.equal(w.useMop('host','take',home,.31),false);
  a.equal(w.start('host','stain',at,.32).reason,'mop');
  a.equal(w.useMop('guest','return',p,.4),false);
  a.equal(w.useMop('guest','return',home,.5),true);
  a.equal(w.useMop('guest','take',home,.6),true);
  a.equal(w.useMop('guest','drop',p,1),true);
  const dropped=w.snapshot(1);
  a.equal(dropped.mop.remaining,10);
  a.equal(syncMarketCleanup(null,dropped,30).mop.state,'dropped');
  w.tick(10.999,()=>p);
  a.equal(w.snapshot(10.999).mop.state,'dropped');
  w.tick(11,()=>p);
  a.equal(w.snapshot(11).mop.state,'home');
  a.equal(w.useMop('guest','take',home,11.2),true);
  a.ok(w.cancel('guest',11.4));
  a.equal(w.snapshot(11.4).mop.state,'home');
  const roundTrip=createMarketCleanup({spots,mopHome:home,saved:w.save()});
  a.equal(roundTrip.snapshot(0).mop.state,'home');
});
