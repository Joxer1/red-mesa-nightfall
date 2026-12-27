import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStinkState,readStinkPacket,stinkFrame,STINK,stinkLine,stinkTiming} from '../son-cikis/stink-comedy.mjs';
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
 s.step(4200+STINK.recoverAt,[],{onRetire:k=>retired.push(k)});assert.equal(s.snapshot(14200).reactions.length,0);
 s.step(14300,[actor('street:1',1)],{onRetire:k=>retired.push(k)});
 assert.equal(s.snapshot(14300).reactions.length,0);assert.equal(retired.length,1);
 assert.match(stinkLine('m'),/amına/);assert.match(stinkLine('f'),/sikeceğim/);
});
test('invalid and oversized network packets are filtered, no invalid coords',()=>{
 const s=createStinkState();for(let i=0;i<30;i++)s.add('a:'+i,{x:i,y:0,z:0},0,0);
 assert.equal(s.snapshot(10).zones.length,STINK.zoneCap);
 const p=readStinkPacket({zones:[{key:'bad',x:NaN,y:0,z:0,yaw:0,age:0}],reactions:[{id:1,key:'x',gender:'m',zone:'a',x:0,y:0,z:0,yaw:0,age:99999,lethal:true}]});
 assert.equal(p.zones.length,0);assert.equal(p.reactions.length,0);
});
