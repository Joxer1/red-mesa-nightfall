import {test} from 'node:test';import assert from 'node:assert/strict';
import {createCameraInputBridge} from '../son-cikis/camera-game-control.mjs';
function setup(){
 let look=[],actions=[],last={};let calibrated=false;
 const gestures={reset(){},calibrate(){return true;},sample(frame,{context}){if(!context.active)return {};return frame?.command||{};}};
 const face={reset(){calibrated=false;},calibrate(){calibrated=true;},sample(frame){return {valid:frame.faceGood!==false,calibrated,headYaw:frame.yaw||0,headPitch:frame.pitch||0,eyeYaw:0,eyePitch:0,jawOpen:.4,smile:.3,blink:.1,browRaise:.2,mouthRound:.2};}};
 const b=createCameraInputBridge({gestures,face,onLook:(a,z)=>look.push([a,z]),onStatus:v=>last=v});
 const ctx={active:true,canLook:true,canMove:true,canPunch:true,canInteract:()=>true,interact:()=>actions.push('E'),punch:()=>actions.push('V')};
 return {b,ctx,look,actions,get status(){return last;}};
}
test('camera input cannot act before explicit opt-in and calibration',()=>{
 const {b,ctx,actions}=setup(),f={time:100,command:{interact:true,moveY:1}};
 b.feed(f);assert.equal(b.tick(110,ctx).moveY,0);assert.deepEqual(actions,[]);
 b.enable();b.feed(f);assert.equal(b.tick(110,ctx).moveY,0);assert.deepEqual(actions,[]);
 assert.equal(b.expression(110,true),null);
});
test('context action fires once, gated and separate from movement',()=>{
 const {b,ctx,actions}=setup();b.enable();b.calibrate();b.feed({time:100,command:{interact:true,moveY:1}});
 assert.equal(b.tick(100,ctx).moveY,0);assert.deepEqual(actions,['E']);
 b.tick(120,ctx);assert.deepEqual(actions,['E']);
 b.feed({time:170,command:{interact:true,punch:true,moveY:1}});
 b.tick(180,{...ctx,canInteract:()=>false,canPunch:false});assert.deepEqual(actions,['E']);
 b.feed({time:210,command:{punch:true}});b.tick(220,ctx);assert.deepEqual(actions,['E','V']);
});
test('camera movement releases on missing/stale frames, pause, or disable',()=>{
 const {b,ctx}=setup();b.enable();b.calibrate();b.feed({time:200,command:{moveY:1,sprint:true,moveX:.7}});
 assert.equal(b.tick(220,ctx).moveY,1);assert.equal(b.tick(350,ctx).sprint,true);
 assert.equal(b.tick(800,ctx).moveY,0);
 b.feed({time:900,command:{moveY:1}});assert.equal(b.tick(920,ctx).moveY,1);assert.equal(b.tick(930,{...ctx,active:false}).moveY,0);
 b.feed({time:980,command:{moveY:1}});assert.equal(b.tick(990,ctx).moveY,1);b.disable();assert.equal(b.tick(1000,ctx).moveY,0);
});
test('bounded camera turns, no jumps on reacquisition or pause; only 7 expression values',()=>{
 const {b,ctx,look}=setup();b.enable('face');b.calibrate();b.feed({time:100});b.tick(100,ctx);
 b.feed({time:130,yaw:1.2,pitch:.9});b.tick(140,ctx);
 assert.equal(look.length,1);assert.ok(Math.abs(look[0][0])<=.19&&Math.abs(look[0][1])<=.14);
 const packet=b.expression(140,true);assert.equal(packet.length,7);assert.ok(packet.every(Number.isInteger));
 b.feed({time:155,faceGood:false});b.tick(160,ctx);assert.equal(b.expression(160,true),null);
 b.feed({time:210,yaw:-.8});b.tick(220,ctx);assert.equal(look.length,1);
 b.tick(800,ctx);assert.equal(b.expression(800,true),null);
});
test('game preserves manual input and existing aimed interaction dispatch, validates room expression only',async()=>{
 const {readFile}=await import('node:fs/promises');const source=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 assert.match(source,/function cameraFocus\(\)\{[\s\S]*?mobileContextAction\(/);
 assert.match(source,/interact:focus=>\{const target=cameraFocus\(\);if\(target&&target\.key===focus\?\.key\)target\.run\(\);\}/);
 assert.match(source,/cameraWalking=!interfaceLocked&&Math\.hypot\(manualX,manualY\)<\.04/);
 assert.match(source,/readCameraExpression\(state\.cameraExpression\)\?state\.cameraExpression\.slice\(0,7\):null/);
 assert.match(source,/cameraExpressionAt<400/);
});
