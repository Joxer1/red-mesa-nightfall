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

import fs from 'node:fs';
import {runInNewContext} from 'node:vm';
const page=fs.readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const functions=page.slice(page.indexOf('let vacuumFuelOpen=false;'),page.indexOf("vacuumFuelToggle.addEventListener('click',toggleVacuumFuelHud);"));
const visibility=page.slice(page.indexOf('const fuelHudAllowed=gameActive'),page.indexOf(' const fill=a.ready?'));
const harness=()=>{
 const attrs={},calls=[],toggle={hidden:false,setAttribute:(key,val)=>attrs[key]=val},hud={hidden:true};
 const context={vacuumFuelToggle:toggle,vacuumHud:hud,gameActive:true,forecourt:{driving:false},shiftState:{panelMode:''},roomChat:{isOpen:()=>false},worldMinimap:{isExpanded:()=>false},npcTalkPanel:{isOpen:()=>false},staffMonitorZoomActive:false,posZoomActive:false,occupiedHud:false,MOBILE_GPU_MODE:true,setShiftHudCollapsed:()=>calls.push('shift'),setNetHudCollapsed:()=>calls.push('room'),resetMobileInput:()=>calls.push('reset')};
 runInNewContext(functions+'\nfunction updateVisibility(){'+visibility+'}',context);
 return {context,attrs,calls,toggle,hud};
};
test('fuel indicator starts as a compact button and opens/closes without changing equipment or fuel',()=>{
 const {context,attrs,calls,toggle,hud}=harness();
 context.updateVisibility();
 assert.equal(toggle.hidden,false);assert.equal(hud.hidden,true);
 context.toggleVacuumFuelHud();context.updateVisibility();
 assert.equal(attrs['aria-expanded'],'true');assert.equal(hud.hidden,false);
 context.toggleVacuumFuelHud();context.updateVisibility();
 assert.equal(attrs['aria-expanded'],'false');assert.equal(hud.hidden,true);
 assert.deepEqual(calls,['shift','room','reset','reset']);
});
test('room/task and modal overlays close the indicator but it can be reopened afterwards',()=>{
 const {context,attrs,toggle,hud}=harness();
 context.toggleVacuumFuelHud();context.occupiedHud=true;context.updateVisibility();
 assert.equal(toggle.hidden,false);assert.equal(hud.hidden,true);assert.equal(attrs['aria-expanded'],'false');
 context.occupiedHud=false;context.toggleVacuumFuelHud();context.updateVisibility();
 assert.equal(hud.hidden,false);
 context.roomChat.isOpen=()=>true;context.updateVisibility();
 assert.equal(toggle.hidden,true);assert.equal(hud.hidden,true);assert.equal(attrs['aria-expanded'],'false');
 context.roomChat.isOpen=()=>false;context.updateVisibility();assert.equal(toggle.hidden,false);assert.equal(hud.hidden,true);
});
test('compact fuel toggle is in the existing mobile overlay dock and keyboard U does not replace equipment Y',()=>{
 assert.match(page,/<button id="vacuum-fuel-toggle" class="hud-dock-toggle"[^>]+aria-expanded="false"/);
 assert.match(page,/vacuumFuelToggle\.addEventListener\('click',toggleVacuumFuelHud\)/);
 assert.match(page,/event.code==='KeyU'[^\n]+toggleVacuumFuelHud\(\)/);
 assert.match(page,/event.code==='KeyY'[^\n]+toggleVacuumToy\(\)/);
 assert.match(page,/vacuumFuelMini\.textContent=vacuumFuelNodes\.pct\.textContent/);
});
