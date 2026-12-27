import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createGasFlight,createGasVisuals,GAS,acceptGasEvent,gasEffectAlive,gasShakeFrame} from '../son-cikis/gas-comedy.mjs';
test('tap farts without taking flight, sustained hold rises vertically, release hovers then explodes and lands',()=>{
  const g=createGasFlight();assert.equal(g.press(),true);g.step(.1);g.release();assert.equal(g.active,false);
  assert.equal(g.press(),true);const events=[];for(let i=0;i<50;i++)events.push(...g.step(.05).events);
  assert.equal(g.phase,'rise');assert.ok(g.height>12);assert.ok(events.includes('lift'));assert.ok(events.filter(e=>e==='gas').length>=4);
  const altitude=g.height;g.release();for(let i=0;i<10;i++)g.step(.05);
  assert.equal(g.height,altitude);assert.equal(g.phase,'hover');
  for(let i=0;i<4;i++)events.push(...g.step(.05).events);
  assert.equal(g.phase,'fall');assert.equal(events.filter(e=>e==='boom').length,1);
  for(let i=0;i<150;i++)events.push(...g.step(.05).events);
  assert.equal(g.height,0);assert.equal(g.phase,'idle');assert.equal(events.filter(e=>e==='land').length,1);
});
test('long hold is stable at a safe scene altitude, restart and cancelled flight recover',()=>{
  const g=createGasFlight();g.press();for(let i=0;i<4000;i++)g.step(.1);
  assert.equal(g.height,GAS.maxHeight);assert.equal(g.phase,'rise');assert.equal(g.press(),false);
  g.reset();assert.equal(g.active,false);assert.equal(g.height,0);assert.equal(g.press(),true);
});
test('network event validation and rate limits prevent duplicate or abusive effects',()=>{
  const a=acceptGasEvent(null,{seq:1,kind:'poop'},0);assert.ok(a);
  assert.equal(acceptGasEvent(a,{seq:1,kind:'gas'},500),null);
  assert.equal(acceptGasEvent(a,{seq:2,kind:'boom'},80),null);
  assert.ok(acceptGasEvent(a,{seq:2,kind:'boom'},200));
  assert.equal(acceptGasEvent(a,{seq:3,kind:'invalid'},300),null);
  assert.equal(acceptGasEvent(a,{seq:Infinity,kind:'poop'},300),null);
});
test('poop vanishes automatically, repeated effects bounded, pooled objects cleared',()=>{
  const scene=new THREE.Scene(),v=createGasVisuals(THREE,scene);
  v.emit('poop',{x:1,y:0,z:2},0,0);v.tick(7000);assert.equal(scene.children.length,1);
  v.tick(8001);assert.equal(scene.children.length,1);
  v.tick(26001);assert.equal(scene.children.length,0);
  assert.equal(gasEffectAlive('poop',26),false);
  for(let i=0;i<100;i++)v.emit('gas',{x:1,y:0,z:2},0,i);
  assert.equal(v.count,32);assert.equal(scene.children.length,32);
  v.tick(2000);assert.equal(v.count,0);assert.equal(scene.children.length,0);
  v.emit('boom',{x:1,y:30,z:2},0,3000);v.clear();assert.equal(scene.children.length,0);
});

test('rapid gas taps also charge the rocket and a fresh press during hover resumes ascent',()=>{
  const g=createGasFlight();for(let i=0;i<3;i++){g.press();g.step(.03);if(i<2){g.release();g.step(.04);}}
  assert.equal(g.phase,'rise');const h=g.height;g.release();g.step(.1);assert.equal(g.phase,'hover');g.press();g.step(.1);assert.equal(g.phase,'rise');assert.ok(g.height>h);
});

test('green smoke is soft textured and rocket plume stays under the avatar without accumulating',()=>{
  const scene=new THREE.Scene(),v=createGasVisuals(THREE,scene);
  v.emit('gas',{x:1,y:0,z:2},0,0);
  const smoke=scene.getObjectByName('Green fart cloud');
  assert.ok(smoke.children.every(s=>s.isSprite&&s.material.color.g>s.material.color.r*.8));
  v.tick(500);assert.ok(smoke.children[0].material.opacity<.8);
  v.trail('host',{x:1,y:40,z:2},0,500);
  const plume=scene.getObjectByName('Green gas rocket plume');assert.ok(plume&&plume.children.length===9);
  assert.ok(plume.children.every(s=>s.position.y<0));
  for(let i=0;i<60;i++)v.trail('host',{x:1,y:40+i*.1,z:2},0,500+i*16);
  assert.equal(v.trailCount,1);assert.ok(plume.position.y>45);
  for(let i=0;i<20;i++)v.trail('guest'+i,{x:1,y:40,z:2},0,1500);
  assert.equal(v.trailCount,8);v.tick(1800);assert.equal(v.trailCount,0);
  v.clear();assert.equal(scene.children.length,0);
});
test('rocket shake is stronger than a single fart and never changes simulation state',()=>{
 const tap=gasShakeFrame(1000,1000,'idle'),rise=gasShakeFrame(1000,1000,'rise');
 assert.ok(rise.power>tap.power);assert.ok(Math.abs(rise.roll)<=.027);
 assert.ok(gasShakeFrame(5000,1000,'idle').power<.001);
});
