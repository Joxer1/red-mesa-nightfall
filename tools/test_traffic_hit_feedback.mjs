import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {trafficImpactFrame,IMPACT_MS} from '../son-cikis/traffic-hit-feedback.mjs';
test('contact effect is brief, decays and never shakes reduced-motion players',()=>{
 const first=trafficImpactFrame(0),middle=trafficImpactFrame(180),last=trafficImpactFrame(IMPACT_MS-1);
 assert.ok(first.flash>middle.flash&&middle.flash>last.flash);
 assert.ok(first.ring<middle.ring&&middle.ring<last.ring);
 assert.equal(trafficImpactFrame(180,true).shake,0);
 assert.equal(trafficImpactFrame(180,true).tilt,0);
 assert.equal(trafficImpactFrame(IMPACT_MS),null);
 assert.equal(trafficImpactFrame(-1),null);
 assert.equal(trafficImpactFrame(NaN),null);
});
test('authored sports prop is embedded, low poly, and does not expand on impact',()=>{
 const asset=readFileSync(new URL('../son-cikis/assets/station-scenery/traffic-bat/baseball-bat.glb',import.meta.url));
 assert.equal(asset.toString('utf8',0,4),'glTF');assert.equal(asset.readUInt32LE(8),asset.length);
 const json=JSON.parse(asset.toString('utf8',20,20+asset.readUInt32LE(12)));
 assert.equal(json.accessors[0].count/3,320);assert.equal(json.images[0].mimeType,'image/png');assert.ok(asset.length<50000);
 const src=readFileSync(new URL('../son-cikis/traffic-skid-crash.mjs',import.meta.url),'utf8');
 assert.match(src,/bat\.scale\.setScalar\(1\)/);
 assert.match(src,/batSource\.clone\(true\)/);
});
test('late traffic pose is applied after guest interpolation, so remote held props remain visible',()=>{
 const src=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 const begin=src.indexOf('forecourt?.updateServiceVisual(now);'),late=src.indexOf('forecourt?.lateTrafficPose?.();');
 assert.ok(begin>=0&&late>begin);
 assert.equal(src.match(/forecourt\?\.lateTrafficPose\?\.\(\);/g)?.length,1);
});

import {runInNewContext} from 'node:vm';
import * as THREE from 'three';
import {makeCartoonShockProp} from '../son-cikis/traffic-skid-crash.mjs';
import {flightFrame} from '../son-cikis/comic-impact.mjs';
import {RAGE_RECOVERY_SECONDS} from '../son-cikis/station-traffic.mjs';
test('fantasy spark mesh has rounded silhouette, palette, comic emblem and short bounded effect',()=>{
 const model=makeCartoonShockProp(THREE);assert.equal(model.name,'Cartoon spark wand');
 assert.ok(model.getObjectByName('Floating fantasy orb').material.emissiveIntensity>0);
 assert.ok(model.getObjectByName('Lightning emblem'));
 assert.equal(model.userData.pop.visible,false);assert.equal(model.userData.pop.children.length,4);
 let triangles=0;model.traverse(o=>{
  if(o.isMesh)triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;
 });
 assert.ok(triangles>150&&triangles<2500,triangles);
 const box=new THREE.Box3().setFromObject(model);assert.ok(box.max.y-box.min.y<1.1);
});

test('receiver rejects duplicate, overlapping, stale impacts and regains full movement before another reaction',()=>{
 const src=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 const start=src.indexOf('function applyRoadRageHit('),end=src.indexOf('function flashlightActorId()',start);
 assert.ok(start>=0&&end>start);
 const peers=new Map(),remote={group:{position:{distanceTo:()=>4}}};peers.set('guest',remote);
 const fx=[],flyingPeers=new Map();let now=0;
 const vm=runInNewContext(`
  let roadRageLastStun=0,roadRageStunUntil=0,roadRageRecoveryUntil=0,flashlightStunUntil=0,flight=null,localPunch=null;
  ${src.slice(start,end)}
  ({applyRoadRageHits,flashlightStunned,state:()=>({roadRageLastStun,roadRageStunUntil,roadRageRecoveryUntil,flight})})
 `,{RAGE_RECOVERY_SECONDS,performance:{now:()=>now},online:{remotePlayers:peers},roadRageFx:{pulse:(...x)=>fx.push(x)},flyingPeers,playerBody:{position:{}},punchAudioContext:null,foley(){},flashlightActorId:()=> 'host',redCarSeat:()=>-1,stationHome:null,localEmergencyDown:()=>false,navigator:{},matchMedia:()=>({matches:false})});
 const hit=(id,target='host',remaining=5000)=>({id,target,yaw:0,remaining});
 vm.applyRoadRageHits([hit(1),hit(2,'guest')],now);
 const first=vm.state();assert.equal(first.roadRageStunUntil,5000);assert.equal(first.roadRageRecoveryUntil,9500);
 assert.equal(remote.lastBat,2);assert.equal(flyingPeers.size,1);
 now=3000;vm.applyRoadRageHits([hit(1),hit(3),hit(2,'guest')],now);
 assert.equal(vm.state().roadRageLastStun,3);assert.equal(vm.state().roadRageStunUntil,first.roadRageStunUntil);
 assert.equal(vm.state().flight.at,first.flight.at);
 assert.equal(vm.flashlightStunned(now),true);
 now=5100;vm.applyRoadRageHits([hit(4)],now);
 assert.equal(vm.flashlightStunned(now),false);assert.equal(flightFrame(5.1).done,true);
 now=9499;vm.applyRoadRageHits([hit(5)],now);assert.equal(vm.flashlightStunned(now),false);
 now=9501;vm.applyRoadRageHits([hit(5)],now);assert.equal(vm.flashlightStunned(now),false,'already rejected event cannot reappear');
 vm.applyRoadRageHits([hit(6)],now);assert.equal(vm.flashlightStunned(now),true);
 assert.equal(vm.state().roadRageStunUntil,14501);
 assert.equal(fx.length,3,'exactly two local and one remote visual pulse');
});
