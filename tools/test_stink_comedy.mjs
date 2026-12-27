import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStinkState,readStinkPacket,stinkFrame,STINK,stinkLine,stinkTiming,planStinkEscape,stinkEscapeFrame,stinkEnd,FLEE} from '../son-cikis/stink-comedy.mjs';
const stool={x:0,y:0,z:0},actor=(key,x,lethal=true,gender='m')=>({key,x,y:0,z:0,lethal,gender});
test('stool persists for 26s, triggers only nearby eligible bystanders and bounded active reactions',()=>{
 const s=createStinkState();assert.equal(s.add('host:1',stool,0,0),true);assert.equal(s.add('host:1',stool,0,0),false);
 s.step(100,[actor('street:1',1)]);assert.equal(s.snapshot(100).reactions.length,0);
 const entries=[actor('street:1',1),actor('parking:2',2,true,'f'),actor('shop:3',2.5,false),actor('street:4',4),{...actor('walker:5',1),busy:true},actor('walker:6',1.5),actor('walker:7',2.2)];
 s.step(300,entries,{blocked:(_z,e)=>e.key==='parking:2'});
 const packet=s.snapshot(300);assert.equal(packet.zones.length,1);assert.equal(packet.reactions.length,1);
 s.step(1000,entries);assert.equal(s.snapshot(1000).reactions.length,1);
 s.step(4000,entries,{blocked:(_z,e)=>e.key==='parking:2'});assert.equal(s.snapshot(4000).reactions.length,2);
 s.step(7700,entries,{blocked:(_z,e)=>e.key==='parking:2'});assert.ok(s.snapshot(7700).reactions.length<=STINK.reactionCap);
 assert.ok(!s.snapshot(7700).reactions.some(r=>['street:4','parking:2','walker:5'].includes(r.key)));
 assert.deepEqual(readStinkPacket(packet).reactions.map(r=>r.key),packet.reactions.map(r=>r.key));
 assert.equal(s.snapshot(25000).zones.length,1);s.step(26001,[]);assert.equal(s.snapshot(26001).zones.length,0);
});
test('comic spoken reaction precedes fall, critical NPC recovers, ambient NPC retires once',()=>{
 const s=createStinkState();s.add('host:1',stool,0,0);
 s.step(500,[actor('street:1',1),actor('shop:2',2,false,'f')]);
 s.step(4200,[actor('street:1',1),actor('shop:2',2,false,'f')]);
 assert.ok(stinkFrame(1000,true).caption);assert.equal(stinkFrame(1000,true).fall,0);
 assert.ok(stinkFrame(STINK.downAt+10,true).down);
 assert.ok(stinkFrame(STINK.recoverAt-100,false).fall<.2);
 const retired=[];s.step(500+stinkTiming('m').retireAt,[],{onRetire:k=>retired.push(k)});
 assert.deepEqual(retired,['street:1']);assert.ok(s.snapshot(8500).reactions.some(r=>r.key==='shop:2'));
 s.step(4200+STINK.recoverAt,[],{onRetire:k=>retired.push(k)});assert.equal(s.snapshot(4200+STINK.recoverAt).reactions.length,0);
 s.step(4300+STINK.recoverAt,[actor('street:1',1)],{onRetire:k=>retired.push(k)});
 assert.equal(s.snapshot(4300+STINK.recoverAt).reactions.length,0);assert.equal(retired.length,1);
 assert.match(stinkLine('m'),/amına/);assert.match(stinkLine('f'),/sikeceğim/);
});
test('invalid and oversized network packets are filtered, no invalid coords',()=>{
 const s=createStinkState();for(let i=0;i<30;i++)s.add('a:'+i,{x:i,y:0,z:0},0,0);
 assert.equal(s.snapshot(10).zones.length,STINK.zoneCap);
 const p=readStinkPacket({zones:[{key:'bad',x:NaN,y:0,z:0,yaw:0,age:0}],reactions:[{id:1,key:'x',gender:'m',zone:'a',x:0,y:0,z:0,yaw:0,age:99999,lethal:true}]});
 assert.equal(p.zones.length,0);assert.equal(p.reactions.length,0);
});

test('escape chooses safe outward alternative when straight route is blocked, never crosses a wall or enters smell',()=>{
 const e=actor('street:2',1,true,'m');
 const p=planStinkEscape(e,stool,(_a,b)=>Math.abs(b.z)>2);
 assert.ok(p&&Math.abs(p.z)>2&&Math.hypot(p.x,p.z)>STINK.radius+2);
 assert.equal(planStinkEscape(e,stool,()=>false),null);
 assert.equal(planStinkEscape(e,stool,()=>true,()=>10),null);
});
test('some ambient NPCs flee upright with network-verified route and others collapse',()=>{
 const s=createStinkState(),rows=[{...actor('walker:1',1),fleeEligible:true},{...actor('street:2',2),fleeEligible:true}];
 s.add('host:1',stool,0,0);const opts={escapeRoute:planStinkEscape};
 s.step(250,rows,opts);s.step(3850,rows,opts);
 const packet=s.snapshot(3850),mirror=readStinkPacket(packet);
 assert.equal(mirror.reactions.length,2);
 const death=mirror.reactions.find(r=>r.lethal),r=mirror.reactions.find(r=>r.escape);
 assert.equal(death.key,'walker:1');assert.equal(r.key,'street:2');assert.ok(r.escape.retire);
 assert.equal(r.lethal,false);assert.equal(stinkEscapeFrame(r,100).run,false);
 const f=stinkEscapeFrame(r,1800);assert.equal(f.run,true);assert.ok(Math.hypot(f.x-r.x,f.z-r.z)>3);
 assert.ok(stinkEscapeFrame(r,stinkEnd(r)-100).fade<1);
 const retired=[];s.step(3850+stinkEnd(r)+1,[],{onRetire:k=>retired.push(k)});
 assert.ok(retired.includes(r.key));assert.equal(s.snapshot(3850+stinkEnd(r)+1).reactions.some(x=>x.key===r.key),false);
 for(const patch of [{x:99999},{x:r.x,z:r.z},{retire:false},{x:r.x+20}]){
   assert.equal(readStinkPacket({reactions:[{...r,escape:{...r.escape,...patch}}]}).reactions.length,0);
 }
});
test('shop or parking escape is nonlethal and returns after odor expired without retirement',()=>{
 const s=createStinkState(),rows=[{...actor('walker:1',1),fleeEligible:true},{...actor('shop:2',2,false,'f'),fleeEligible:true}];
 s.add('host:1',stool,0,0);const opts={escapeRoute:planStinkEscape};
 s.step(300,rows,opts);s.step(3900,rows,opts);
 const r=readStinkPacket(s.snapshot(3900)).reactions.find(x=>x.key==='shop:2');
 assert.ok(r.escape&&!r.escape.retire);assert.equal(r.lethal,false);
 const wait=stinkEscapeFrame(r,r.escape.returnAt-1000);assert.ok(wait&&!wait.run&&!wait.returning&&wait.travel===1);
 const walk=stinkEscapeFrame(r,stinkEnd(r)-200);assert.ok(walk.returning&&walk.travel<.1&&walk.fade===1);
 const retired=[];s.step(3900+stinkEnd(r)+1,[],{onRetire:k=>retired.push(k)});
 assert.ok(!retired.includes('shop:2'));
 assert.equal(s.snapshot(40000).reactions.length,0);
});

test('authored collapse has anticipation, impact, rest, brace and gradual stand; lethal actor stays down',()=>{
 const t=stinkTiming('m');
 assert.equal(stinkFrame(t.fallAt-1,false,'m').motion,null);
 assert.equal(stinkFrame(t.fallAt+430,false,'m').motion.phase,'fall');
 assert.equal(stinkFrame(t.downAt+1,false,'m').down,true);
 assert.equal(stinkFrame(t.fallAt+2200,false,'m').motion.phase,'fall');
 assert.equal(stinkFrame(t.fallAt+2600,false,'m').motion.phase,'bridge');
 assert.equal(stinkFrame(t.fallAt+3450,false,'m').motion.phase,'rise');
 assert.ok(stinkFrame(t.recoverAt-20,false,'m').motion.weight<.02);
 assert.equal(stinkFrame(t.recoverAt,false,'m'),null);
 const lethal=stinkFrame(t.retireAt-10,true,'m');
 assert.equal(lethal.motion.phase,'fall');assert.equal(lethal.motion.progress,1);assert.equal(lethal.motion.weight,1);
});
