import assert from 'node:assert/strict';
import {playfulStrikeScore} from '../son-cikis/player-action-score.mjs';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
const s=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
function source(name){
  const f=s.match(new RegExp('^function '+name+'\\([\\s\\S]*?^}', 'm'));
  assert.ok(f,name);
  return f[0];
}
const get=(name,scope={})=>runInNewContext('('+source(name)+')',scope);
test('punch winds up, reaches at impact and returns to the original pose',()=>{
  const pose=get('punchEnvelope',{playfulStrikeScore});
  assert.equal(pose(0).strike,0);assert.equal(pose(.25).windup,1);
  assert.ok(pose(.19/.46).strike>.99);
  assert.equal(pose(1).strike,0);assert.equal(pose(1).windup,0);
});
test('punch hits only an NPC close and in front of the camera direction',()=>{
  const arc=get('inPunchArc');
  assert.ok(arc(0,0,0,0,-1.7));
  assert.ok(arc(0,0,Math.PI/2,-1.7,0));
  assert.equal(arc(0,0,0,0,-3),false);
  assert.equal(arc(0,0,0,0,1),false);
  assert.equal(arc(0,0,0,1.5,0),false);
  assert.equal(arc(0,0,NaN,0,-1),false);
});
test('a world collider blocks the punch; the NPC own collider does not',()=>{
  const blocked=get('punchLineBlocked');
  const npc={x:0,z:-1.7,halfX:.3,halfZ:.3};
  const wall={x:0,z:-1,halfX:1.2,halfZ:.06};
  const off={x:2,z:-1,halfX:.1,halfZ:.5};
  assert.equal(blocked(0,0,0,-1.7,[off,npc],npc),false);
  assert.equal(blocked(0,0,0,-1.7,[off,wall,npc],npc),true);
});
test('host accepts one fresh animation token, rejects repetition and riders',()=>{
  let attempts=0, seat=-1;
  const remote={activity:'standing',target:{x:0,z:0},targetYaw:0,targetHeadYaw:0,
    actionToken:1,actionPacket:{type:'punch'}};
  const accept=get('applyGuestPunch',{online:{remotePlayers:new Map([['guest',remote]])},
    forecourt:{redCar:{seatOf:()=>seat}},PUNCH_INTERVAL:640,tryHitCustomer:()=>{attempts++;return true;}});
  assert.ok(accept('guest',{token:1},1000));
  assert.equal(accept('guest',{token:1},2000),false);
  remote.actionToken=2;
  assert.equal(accept('guest',{token:2},1010),false);
  seat=1;
  assert.equal(accept('guest',{token:2},2000),false);
  assert.equal(attempts,1);
});
