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
 assert.equal(look.length,1);assert.ok(Math.abs(look[0][0])<=.216001&&Math.abs(look[0][1])<=.104001);
 const packet=b.expression(140,true);assert.equal(packet.length,7);assert.ok(packet.every(Number.isInteger));
 b.feed({time:155,faceGood:false});b.tick(160,ctx);assert.equal(b.expression(160,true),null);
 b.feed({time:210,yaw:-.8});b.tick(220,ctx);assert.equal(look.length,1);
 b.tick(1300,ctx);assert.equal(b.expression(1300,true),null);
});
test('game preserves manual input and existing aimed interaction dispatch, validates room expression only',async()=>{
 const {readFile}=await import('node:fs/promises');const source=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 assert.match(source,/function cameraFocus\(\)\{[\s\S]*?mobileContextAction\(/);
 assert.match(source,/interact:focus=>\{const target=cameraFocus\(\);if\(target&&target\.key===focus\?\.key\)target\.run\(\);\}/);
 assert.match(source,/cameraWalking=!interfaceLocked&&Math\.hypot\(manualX,manualY\)<\.04/);
 assert.match(source,/readCameraExpression\(state\.cameraExpression\)\?state\.cameraExpression\.slice\(0,7\):null/);
 assert.match(source,/cameraExpressionAt<400/);
});
test('4 FPS target is consumed every render, with bounded partial deltas and manual priority',()=>{
 const {b,ctx,look}=setup();b.enable('face');b.configure({headGain:1,eyeGain:1,edgeTurn:false});b.calibrate();
 b.feed({time:100,faceTime:100},110);b.tick(112,ctx);
 b.feed({time:350,faceTime:350,yaw:.8,pitch:.4},365);
 for(let t=365;t<=590;t+=16)b.tick(t,ctx);
 assert.ok(look.length>8);assert.ok(look.reduce((n,p)=>n+p[0],0)>.48);
 const n=look.length;b.noteManualLook(600);b.feed({time:600,faceTime:600,yaw:1.1},610);
 for(let t=610;t<900;t+=16)b.tick(t,ctx);assert.equal(look.length,n);
});
test('slow inference receipt permits a fresh context action while stale capture and repeated face timestamps do not',()=>{
 const {b,ctx,actions,look}=setup();b.enable();b.calibrate();
 b.feed({time:100,poseTime:100,handsTime:100,faceTime:100},550);b.tick(560,ctx);
 b.feed({time:350,poseTime:350,handsTime:350,faceTime:100,yaw:1,command:{interact:true}},800);b.tick(805,ctx);
 assert.deepEqual(actions,['E']);assert.equal(look.length,0);
 b.tick(1301,ctx);assert.equal(b.expression(1301,true),null);
 b.feed({time:500,poseTime:500,handsTime:500,faceTime:100,command:{punch:true}},1500);b.tick(1505,ctx);
 assert.deepEqual(actions,['E']);
});
test('partial calibration cannot block a working hand while face waits',()=>{
 let count=0;
 const gestures={reset(){},calibrate(){return true;},sample(_,{context}){if(context.active)count++;return {interact:true};}};
 const face={reset(){},calibrate(){},sample(){return {valid:false,calibrated:false};}};
 let actions=0;const b=createCameraInputBridge({gestures,face});
 b.enable();b.calibrate();b.feed({time:10,faceTime:10,poseTime:10,handsTime:10},10);
 b.tick(12,{active:true,canMove:false,canInteract:()=>({key:'door',label:'Kapı'}),interact:()=>actions++});
 assert.equal(count,1);assert.equal(actions,1);assert.equal(b.expression(12,true),null);
});
