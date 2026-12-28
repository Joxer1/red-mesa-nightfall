import test from 'node:test';
import assert from 'node:assert/strict';
import {createFuelSlosh,fuelSurface} from '../son-cikis/vacuum-fuel-hud.mjs';
test('liquid rises in proportion to actual charge and ammo, never above glass',()=>{
 assert.equal(fuelSurface(0,99,99).mean,119);assert.equal(fuelSurface(1,99,99).mean,17);
 for(let n=0;n<=100;n++){const p=fuelSurface(n/100,99,99);assert.ok(Number.isFinite(p.mean));assert.ok(Math.abs(p.tilt)<=13);assert.match(p.path,/^M 8 .* V 122 H 8 Z$/);}
});
test('local movement tilts liquid, reverses and settles after stopping',()=>{
 const s=createFuelSlosh();let now=0;let f=s.sample(now,{x:0,z:0,yaw:0},.6);assert.equal(f.tilt,0);
 for(let i=0;i<18;i++)f=s.sample(now+=16,{x:0,z:0,yaw:(i+1)*.07},.6);
 assert.ok(f.tilt < -3);
 for(let i=0;i<18;i++)f=s.sample(now+=16,{x:0,z:0,yaw:1.26-(i+1)*.07},.6);
 assert.ok(f.tilt > 2);
 for(let i=0;i<150;i++)f=s.sample(now+=16,{x:0,z:0,yaw:0},.6);
 assert.ok(Math.abs(f.tilt)<.02);
});
test('long pause, teleport, reduced motion reset safely',()=>{
 const s=createFuelSlosh();s.sample(0,{x:0,z:0,yaw:0},.6);s.sample(16,{x:1,z:0,yaw:0},.6);
 assert.equal(s.sample(32,{x:100,z:0,yaw:0},.6).tilt,0);
 assert.equal(s.sample(2000,{x:100,z:0,yaw:0},.6).tilt,0);
 assert.equal(s.sample(2016,{x:100,z:0,yaw:2},.6,true).tilt,0);
});
