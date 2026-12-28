import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlashlightEmergency,createFlashlightEmergencyView} from '../son-cikis/flashlight-emergency.mjs';
import {makeRescueTransportPlan,rescueTimings} from '../son-cikis/rescue-transport.mjs';
import {rescuePatientTransform,rescuePlayerNetworkPose} from '../son-cikis/rescue-rise.mjs';
import {readFileSync} from 'node:fs';
const host='rm-abcdef',guest='b9e2253a-8dd6-4717-a1db-65bca054eeca';
const road={z:-12,y:0,width:9},door={x:3,y:0,z:0,yaw:0},destination={x:3,y:0,z:-2};
const victim={x:30,y:0,z:-6};
const makeRescue=incident=>makeRescueTransportPlan({victim:incident.victim,road,door,destination,spaceAt:()=>0});
for(const source of ['traffic','dealer'])for(const casualty of [host,guest])test('host authority and both clients transport '+casualty+' on the same '+source+' route',()=>{
  const authority=createFlashlightEmergency({random:()=>0,makeRescue});
  const clocks=[5000,17000],views=clocks.map(()=>createFlashlightEmergencyView({road,listener:()=>victim,playAudio:()=>{}}));
  const hit=new Map([['fuel-driver:1',{target:casualty,driver:{x:30,y:1,z:-8},victim,voice:'m'}]]);
  if(source==='traffic'){for(let at=0;at<=600;at+=100)authority.tick(at,hit,()=>victim);}
  else assert(authority.triggerDealer(500,{target:casualty,driver:{x:30,y:1,z:-8},victim,destination,variant:'fakeout'}));
  const start=authority.snapshot(600);assert(start);assert.equal(start.target,casualty);
  views.forEach((view,i)=>view.sync(start,clocks[i]+600));
  authority.tick(2200,new Map(),()=>victim);
  const packet=authority.snapshot(2200);assert(packet.rescue);
  assert.equal(packet.source,source==='dealer'?'dealer':undefined);
  const timing=rescueTimings(packet);assert(timing);
  views.forEach((view,i)=>view.sync(packet,clocks[i]+2200));
  for(const [age,phase] of [[timing.reach+100,'treat'],[timing.load+600,'lift'],[(timing.board+timing.carry)/2,'carry'],[timing.leave+200,'ride'],[timing.unload+500,'unload'],[timing.getUp+300,'recover']]){
    const frames=views.map((view,i)=>view.state(casualty,clocks[i]+100*5+age));
    assert(frames.every(Boolean));assert.equal(frames[0].phase,frames[1].phase);assert.ok(Math.hypot(...['x','y','z'].map(k=>frames[0].position[k]-frames[1].position[k]))<1e-8);assert.equal(frames[0].phase,phase);
    for(let i=0;i<2;i++)assert.equal(views[i].state(casualty===host?guest:host,clocks[i]+500+age),null);
    const frame=frames[0],wire=rescuePlayerNetworkPose(frame);
    assert.deepEqual(wire.position,frame.position);assert.equal(wire.seated,false);assert.equal(wire.activity,'rescue');
    const self=rescuePatientTransform(frame),remote=rescuePatientTransform(frame,true);
    assert.deepEqual(self.position,remote.position);assert.equal(self.pitch,-remote.pitch);assert.equal(self.roll,-remote.roll);
    assert.equal(self.visible,remote.visible);assert.equal(self.visible,phase!=='ride');
    assert.ok(Math.abs(self.yaw-remote.yaw-Math.PI)<1e-8);
  }
  assert.equal(views[0].state(casualty,clocks[0]+500+timing.stand+100),null);
});
test('the actual client checks rescue before seat/boarding visibility and relay overrides stale guest pose',()=>{
  const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(page,/function getLocalOnlineActivity\(\)\{\s*const rescue=rescuePlayerNetworkPose\(localEmergencyDown\(\)\);/);
  assert.match(page,/const activeRescue=flashlightEmergencyView.state\(remote.id,now\);\s*const activeFlight=!activeRescue&&flyingPeers.has\(remote\);\s*const boarding=activeRescue\|\|activeFlight\?null:.*\s*remote.group.visible=activeRescue\?true:/);
  assert.match(page,/const patient=rescuePlayerNetworkPose\(flashlightEmergencyView.state\(connection.peer,performance.now\(\)\)\)/);
  assert.match(page,/remote.group.position.set\(pose.position.x,pose.position.y,pose.position.z\)/);
  assert.match(page,/const pose=rescuePatientTransform\(frame\)/);
});
