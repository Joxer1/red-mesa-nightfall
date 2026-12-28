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
import {flightFrame,flightKind,flightLandingEvents,FLIGHT_DONE,poseFlight} from '../son-cikis/comic-impact.mjs';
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
 `,{RAGE_RECOVERY_SECONDS,flightKind,performance:{now:()=>now},online:{remotePlayers:peers},roadRageFx:{pulse:(...x)=>fx.push(x)},flyingPeers,playerBody:{position:{}},punchAudioContext:null,foley(){},flashlightActorId:()=> 'host',redCarSeat:()=>-1,stationHome:null,localEmergencyDown:()=>false,navigator:{},matchMedia:()=>({matches:false})});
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

test('different fictional impacts have separate readable flight arcs, two contacts and finite recovery',()=>{
 const fist=flightFrame(.53,'fist'),bat=flightFrame(.53,'bat');
 assert(fist.height<bat.height&&fist.distance<bat.distance);assert.equal(fist.spin,0);assert(bat.spin>3);
 for(const kind of ['fist','bat','blaster']){
  const first=flightFrame(0,kind);assert.equal(first.distance,0);assert.equal(first.height,0);
  const land=flightFrame(first.impactAge,kind);assert.equal(land.height,0);
  assert.equal(flightLandingEvents(land,first.impactAge,0).length,1);
  assert.equal(flightLandingEvents(land,first.bounceAge+.45,0).length,0);
  let previous=0,events=[];for(let i=1;i<=300;i++){
   const t=i/60,f=flightFrame(t,kind);events.push(...flightLandingEvents(f,t,previous));previous=t;
  }
  assert.deepEqual(events.map(e=>e.i),[0,1]);
  assert(flightFrame(3.23,kind).brace>.5);assert(flightFrame(3.65,kind).squat>.5);
  assert.equal(flightFrame(FLIGHT_DONE,kind).done,true);assert.equal(flightFrame(FLIGHT_DONE,kind).prone,0);
  assert(FLIGHT_DONE<5);
 }
 assert.equal(flightKind('unexpected'),'bat');
});

test('visual bursts, dazed stars and speed lines are pooled, released, and do not alter camera settings',async()=>{
 const {createTrafficImpactFeedback}=await import('../son-cikis/traffic-hit-feedback.mjs');
 const scene=new THREE.Scene(),view=new THREE.PerspectiveCamera(),p=new THREE.Vector3();
 const fx=createTrafficImpactFeedback(THREE,scene,{reduced:()=>true,documentRef:null});
 for(let n=0;n<25;n++)fx.pulse(p,0,n,true,n%2?'contact':'land','bat');
 assert.equal(fx.count,4);assert.equal(fx.camera(view,25),null);
 for(let i=0;i<20;i++)fx.flight('p'+i,p,p,0,flightFrame(2,'bat'),2,2000);
 assert(scene.children.length<=9);assert(scene.children.some(x=>x.visible&&x.name.includes('stars')));
 fx.tick(2500);assert.equal(fx.count,0);fx.clear();assert(scene.children.every(x=>!x.visible));
});

test('strike style is cosmetic metadata in the host snapshot; duplicate hit timing is unchanged',async()=>{
 const {issueTrafficRageHit,newHighwayState,highwaySnapshot}=await import('../son-cikis/station-traffic.mjs');const state=newHighwayState();
 assert(issueTrafficRageHit(state,'a',0,'fist'));assert(!issueTrafficRageHit(state,'a',0,'bat'));
 assert(issueTrafficRageHit(state,'b',0,'spiked'));
 assert.deepEqual(highwaySnapshot(state).rageHits.map(h=>[h.kind,h.remaining]),[['fist',5000],['bat',5000]]);
});
