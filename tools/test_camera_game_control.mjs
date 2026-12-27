import {test} from 'node:test';import assert from 'node:assert/strict';
import {createCameraExpressionBridge} from '../son-cikis/camera-game-control.mjs';
function fixture(){
 let calibrated=false,calls=0,states=[];
 const face={reset(){calibrated=false;},calibrate(){calibrated=true;},sample(f){calls++;return {valid:f.faceGood!==false,calibrated,jawOpen:f.jaw||0,smile:.3,blink:.1,browRaise:.2,mouthRound:.2,eyeYaw:0,eyePitch:0};}};
 const b=createCameraExpressionBridge({face,onStatus:v=>states.push(v)});
 return {b,states,get calls(){return calls;}};
}
test('camera solely emits opt-in face expression, no input dispatch or callbacks',()=>{
 const {b}=fixture();assert.equal(b.expression(100,true),null);
 b.feed({faceTime:90,time:90},95);assert.equal(b.expression(100,true),null);
 b.enable();b.feed({faceTime:100,time:100,pose:[1],hands:[1],command:{punch:true,moveY:1},jaw:.5},110);
 assert.equal(b.expression(120,true)[0],32);assert.equal(b.expression(120,false),null);
 assert.equal(b.tick,undefined);assert.equal(b.noteManualLook,undefined);
 b.disable();assert.equal(b.expression(130,true),null);
});
test('face sample timestamp must be unique and fresh; no stale expression after loss',()=>{
 const {b,calls}=fixture();b.enable();b.feed({faceTime:100,time:100,jaw:.8},110);
 assert.equal(b.expression(120,true)[0],50);
 b.feed({faceTime:100,time:300,jaw:0},310);assert.equal(b.expression(320,true)[0],50);
 b.feed({faceTime:200,time:200,faceGood:false},220);assert.equal(b.expression(230,true),null);
 b.feed({faceTime:400,time:400,jaw:.7},410);assert.equal(b.expression(1211,true),null);
 b.calibrate();assert.equal(b.expression(420,true),null);
});
test('actual game only uses keyboard/touch for movement and safe expression replication',async()=>{
 const {readFile}=await import('node:fs/promises');const source=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 const bridge=await readFile(new URL('../son-cikis/camera-game-control.mjs',import.meta.url),'utf8');
 for(const removed of ['cameraWalking','cameraMove','cameraFocus','sampleCameraGameInput','noteManualLook','fromCamera'])assert(!source.includes(removed),removed);
 for(const removed of ['camera-gestures.mjs','onLook','canPunch','canInteract','camera-control-mode','camera-head-gain'])assert(!bridge.includes(removed),removed);
 assert.match(bridge,/maxFps:30,hands:false,pose:false,face:true/);
 assert.match(source,/const strafe=interfaceLocked\?0:manualX/);assert.match(source,/const forward=interfaceLocked\?0:manualY/);
 assert.match(source,/readCameraExpression\(state\.cameraExpression\)\?state\.cameraExpression\.slice\(\):null/);
 assert.match(source,/cameraExpressionAt<400/);
 assert.match(source,/const trackedHead=cameraAvatarLook/);
 assert.match(source,/applyAvatarHeadLook\(THREE,remote,visualLook,lookBlend\)/);
});

test('face-only signal is rate bounded, validated, bound to peer and never modifies movement',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const {readCameraExpression}=await import('../son-cikis/camera-face-control.mjs');
 const source=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('let lastFaceSignalAt='),source.indexOf('function sendOnlineState(now'));
 const actor={position:[2,0,4],yaw:1},online={peer:{id:'me'},ready:true,isHost:true,remotePlayers:new Map([['guest',actor]])};
 const sent=[],packet=[32,12,0,0,0,0,0,...new Array(13).fill(0),20,10,-10];let local=packet;
 const ctx={online,gameActive:true,readCameraExpression,cameraInput:{expression:()=>local},flashlightEmergencyView:{isDown:()=>false},sendToAllGuests:m=>sent.push(m)};
 const f=runInNewContext(code+';({sendCameraExpressionFrame,acceptCameraExpressionFrame})',ctx);
 f.sendCameraExpressionFrame(0);for(let t=1;t<130;t++)f.sendCameraExpressionFrame(t);assert.equal(sent.length,1);
 f.sendCameraExpressionFrame(131);assert.equal(sent.length,2);
 local=null;f.sendCameraExpressionFrame(170);f.sendCameraExpressionFrame(210);assert.equal(sent.length,3);assert.equal(sent.at(-1).packet,null);
 assert.equal(f.acceptCameraExpressionFrame('guest',packet,100),true);
 assert.equal(f.acceptCameraExpressionFrame('guest',packet,110),false);
 assert.equal(f.acceptCameraExpressionFrame('intruder',packet,150),false);
 assert.equal(f.acceptCameraExpressionFrame('guest',[999],155),false);
 assert.equal(f.acceptCameraExpressionFrame('guest',null,160),true);
 assert.equal(actor.cameraExpression,null);assert.deepEqual(actor.position,[2,0,4]);assert.equal(actor.yaw,1);
 assert.match(source,/message.id===connection.peer&&acceptCameraExpressionFrame\(connection.peer/);
 assert.match(source,/online.connections.get\(connection.peer\)!==connection/);
});

test('external tracker stop reconciles capture state and avoids manual stop recursion',async()=>{
 const {readFile}=await import('node:fs/promises');
 const src=await readFile(new URL('../son-cikis/camera-game-control.mjs',import.meta.url),'utf8');
 assert.ok(src.includes("if(generation!==id)return;trackerMessage=s?.message||'';"));

/* Terminal status is handled before updating any active-session metrics. */
 assert.match(src,/if\(s\?\.state==='stopped'\)\{stop\(trackerMessage\|\|'Kamera kapalı\.'\);return;\}/);
 assert.match(src,/generation\+\+;const old=tracker;tracker=null;old\?\.stop\(\)/);
});
