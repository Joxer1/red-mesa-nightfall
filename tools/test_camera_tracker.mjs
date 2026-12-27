import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCameraTracker,cameraWorkerGroups,cameraHardwareGPU,createTrackingFrameMerger} from '../son-cikis/camera-tracker.mjs';
import {compactFaceLandmarks,createTrackingEngine,readTrackingFrame} from '../son-cikis/camera-tracker-engine.mjs';

const flush=ms=>new Promise(r=>setTimeout(r,ms));
class FakeTrack extends EventTarget{
 readyState='live';stop(){this.readyState='ended';}
}
function makeStream(){
 const track=new FakeTrack();
 return {track,getTracks:()=>[track],getVideoTracks:()=>[track],getAudioTracks:()=>[]};
}
function makeEnv(getUserMedia){
 const doc=new EventTarget();doc.hidden=false;
 const env=new EventTarget();Object.assign(env,{document:doc,navigator:{mediaDevices:{getUserMedia}},performance,
  setTimeout,clearTimeout,Worker:function(){},createImageBitmap:async()=>({width:640,height:480,close(){}})});
 return env;
}
function preview(){
 return {currentTime:0,readyState:2,videoWidth:640,videoHeight:480,
  srcObject:null,muted:false,setAttribute(){},async play(){},pause(){}};
}
function mainEngine(counter={close:0,detect:0}){
 return async()=>({delegate:'CPU',detect(_image,time,kinds=['hands','face','pose']){counter.detect++;const result={};for(const kind of kinds)result[kind]={landmarks:[]};return readTrackingFrame(time,result);},
  close(){counter.close++;}});
}
const wait=async predicate=>{for(let i=0;i<40;i++){if(predicate())return;await flush(10);}throw Error('timed out');};

test('normalizes actual Tasks Vision parallel arrays, timestamps and matrix',()=>{
 const pose=[{x:.1,y:.2,z:.3,visibility:.9}];
 const frame=readTrackingFrame(214,{
  pose:{landmarks:[pose],worldLandmarks:[pose]},
  hands:{landmarks:[[{}]],worldLandmarks:[[{}]],handednesses:[[{categoryName:'Left',score:.95}]]},
  face:{faceLandmarks:[[{}]],faceBlendshapes:[{categories:[{categoryName:'jawOpen',score:.8}]}],facialTransformationMatrixes:[{data:new Float32Array(16).fill(1)}]}
 });
 assert.equal(frame.pose.length,1);assert.equal(frame.poseWorld.length,1);assert.equal(frame.poseTime,214);
 assert.equal(frame.handTime,214);assert.equal(frame.hands[0].handedness,'Left');assert.equal(frame.hands[0].score,.95);
 assert.equal(frame.blendshapes.jawOpen,.8);assert.equal(frame.faceMatrix.length,16);assert.equal(frame.faceTime,214);
 const absent=readTrackingFrame(215,{pose:{landmarks:[]},hands:{landmarks:[]},face:{faceLandmarks:[]}});
 assert.equal(absent.pose.length,0);assert.equal(absent.hands.length,0);assert.equal(absent.face.length,0);assert.equal(absent.faceMatrix,null);
});
test('delegate fallback cleans every partially initialized task before CPU retry',async()=>{
 const closed=[],init=[];
 const sdk={FilesetResolver:{forVisionTasks:async()=>({})}};
 for(const key of ['HandLandmarker','PoseLandmarker','FaceLandmarker']){
  sdk[key]={createFromOptions:async(_fileset,options)=>{
   const d=options.baseOptions.delegate;init.push(d+key);
   if(d==='GPU'&&key==='PoseLandmarker')throw Error('gpu unavailable');
   return {detectForVideo:()=>({}),close(){closed.push(d+key);}};
  }};
 }
 const engine=await createTrackingEngine({assets:'https://test.invalid/assets/',preferred:'GPU',loadSDK:async()=>sdk});
 assert.equal(engine.delegate,'CPU');assert.deepEqual(closed,['GPUHandLandmarker']);
 assert.equal(init.length,5);assert.equal(engine.detect({},10).time,10);
 assert.throws(()=>engine.detect({},10),/Eski kamera/);
 engine.close();engine.close();assert.equal(closed.length,4);
});
test('lazy start requests camera only, and stop tears down track/preview/engine',async()=>{
 const stream=makeStream(),video=preview(),requests=[],statuses=[],frames=[],counter={close:0,detect:0};
 const env=makeEnv(async constraint=>{requests.push(constraint);return stream;});
 const tracker=createCameraTracker({env,preferWorker:false,maxFps:10,loadEngine:mainEngine(counter),onStatus:s=>statuses.push(s),onFrame:f=>frames.push(f)});
 assert.equal(requests.length,0);assert.equal(tracker.state,'idle');
 assert.equal(await tracker.start({video}),true);
 await wait(()=>frames.length>0);
 assert.equal(requests[0].audio,false);assert.equal(requests.length,1);assert.equal(video.srcObject,stream);
 assert.ok(tracker.active);assert.equal(stream.track.readyState,'live');
 tracker.stop();const frameCount=frames.length;
 await flush(80);
 assert.equal(stream.track.readyState,'ended');assert.equal(video.srcObject,null);assert.equal(counter.close,1);assert.equal(frames.length,frameCount);
 assert.equal(tracker.state,'stopped');assert.equal(statuses.at(-1).camera,false);
});
test('ending or hiding page stops camera immediately; no auto restart',async()=>{
 const stream=makeStream(),env=makeEnv(async()=>stream),video=preview();
 const tracker=createCameraTracker({env,preferWorker:false,loadEngine:mainEngine()});
 await tracker.start({video});env.document.hidden=true;env.document.dispatchEvent(new Event('visibilitychange'));
 assert.equal(stream.track.readyState,'ended');assert.equal(tracker.active,false);assert.equal(video.srcObject,null);
 env.document.hidden=false;env.document.dispatchEvent(new Event('visibilitychange'));assert.equal(tracker.state,'stopped');
});
test('permission resolution after stop cannot reopen camera',async()=>{
 let resolveMedia;const stream=makeStream(),env=makeEnv(()=>new Promise(r=>{resolveMedia=r;})),video=preview();
 const tracker=createCameraTracker({env,preferWorker:false,loadEngine:mainEngine()});
 const p=tracker.start({video});tracker.stop();resolveMedia(stream);
 assert.equal(await p,false);assert.equal(stream.track.readyState,'ended');assert.equal(tracker.active,false);assert.equal(video.srcObject,null);
});
test('camera permission denial reports error and retry is possible',async()=>{
 const stream=makeStream(),env=makeEnv(async()=>{throw Object.assign(Error('denied'),{name:'NotAllowedError'});}),errors=[];
 const tracker=createCameraTracker({env,preferWorker:false,loadEngine:mainEngine(),onError:e=>errors.push(e)});
 assert.equal(await tracker.start({video:preview()}),false);assert.equal(tracker.state,'error');assert.equal(errors[0].name,'NotAllowedError');
 env.navigator.mediaDevices.getUserMedia=async()=>stream;
 assert.equal(await tracker.start({video:preview()}),true);tracker.stop();assert.equal(stream.track.readyState,'ended');
});
test('failed worker falls back to main engine; late model closes on stop',async()=>{
 const stream=makeStream(),env=makeEnv(async()=>stream),video=preview(),counter={close:0,detect:0};
 const tracker=createCameraTracker({env,loadEngine:mainEngine(counter),workerFactory:()=>{throw Error('unsupported');}});
 assert.equal(await tracker.start({video}),true);await wait(()=>counter.detect>0);
 tracker.stop();assert.equal(counter.close,1);
 let resolve;const next=makeStream(),env2=makeEnv(async()=>next);
 const tracker2=createCameraTracker({env:env2,preferWorker:false,loadEngine:()=>new Promise(r=>{resolve=r;})});
 const p=tracker2.start({video:preview()});
 await wait(()=>resolve);tracker2.stop();resolve({close(){counter.close++;}});
 assert.equal(await p,false);assert.equal(next.track.readyState,'ended');assert.ok(counter.close>=2);
});
test('inference errors release camera rather than silently freezing controls',async()=>{
 const stream=makeStream(),env=makeEnv(async()=>stream),errors=[];
 const tracker=createCameraTracker({env,preferWorker:false,onError:e=>errors.push(e),
  loadEngine:async()=>({delegate:'CPU',detect(){throw Error('model failed');},close(){}})});
 await tracker.start({video:preview()});
 await wait(()=>tracker.state==='error');
 assert.equal(stream.track.readyState,'ended');assert.equal(errors.length,1);assert.equal(tracker.active,false);
});

test('worker grouping avoids parallel overhead on small devices, isolates fast hands on mobile',()=>{
 const enabled={hands:true,pose:true,face:true};
 assert.deepEqual(cameraWorkerGroups(enabled,{mobile:true,hardwareConcurrency:2}),[['hands','face','pose']]);
 assert.deepEqual(cameraWorkerGroups(enabled,{mobile:true,hardwareConcurrency:8}),[['hands'],['face','pose']]);
 assert.deepEqual(cameraWorkerGroups(enabled,{mobile:false,hardwareConcurrency:8}),[['hands'],['face','pose']]);
 assert.deepEqual(cameraWorkerGroups({hands:false,pose:true,face:true},{hardwareConcurrency:4}),[['face'],['pose']]);
});
test('out of order partial detectors preserve each real timestamp and never fabricate new samples',()=>{
 const m=createTrackingFrameMerger(),hand={handedness:'Left'};
 let f=m.ingest({time:120,handTime:120,hands:[hand]},160);
 assert.equal(f.time,120);assert.deepEqual(f.updated,['hands']);assert.equal(f.handsTime,120);
 f=m.ingest({time:100,poseTime:100,pose:[{x:.1}]},200);
 assert.equal(f.time,120);assert.equal(f.arrivalTime,200);assert.equal(f.poseTime,100);assert.equal(f.handTime,120);assert.deepEqual(f.updated,['pose']);
 assert.equal(m.ingest({time:110,handTime:110,hands:[{}]},220),null);
 f=m.ingest({time:800,faceTime:800,face:[{}]},830);
 assert.equal(f.handTime,120);assert.deepEqual(f.hands,[]);assert.equal(f.poseTime,100);assert.deepEqual(f.pose,[]);assert.equal(f.faceTime,800);
 f=m.ingest({time:840,handTime:840,hands:[]},900);
 assert.equal(f.handTime,840);assert.deepEqual(f.hands,[]);
});
test('separate detector requests can reuse a capture timestamp without violating model time monotonicity',async()=>{
 const sdk={FilesetResolver:{forVisionTasks:async()=>({})}},calls=[];
 for(const key of ['HandLandmarker','PoseLandmarker','FaceLandmarker'])sdk[key]={createFromOptions:async()=>({
  detectForVideo(_image,time){calls.push([key,time]);return {};},close(){}
 })};
 const engine=await createTrackingEngine({assets:'https://test.invalid/assets/',preferred:'CPU',loadSDK:async()=>sdk});
 const hands=engine.detect({},10,['hands']),pose=engine.detect({},10,['pose']);
 assert.equal(hands.handTime,10);assert.equal(hands.poseTime,undefined);assert.equal(pose.poseTime,10);
 assert.throws(()=>engine.detect({},10,['hands']),/Eski kamera/);assert.deepEqual(calls,[['HandLandmarker',10],['PoseLandmarker',10]]);
 engine.close();
});

test('confirmed hardware GPU is preferred conservatively; software renderer stays CPU',()=>{
 const fake=(name)=>{let lost=false;
  const gl={getExtension:key=>key==='WEBGL_debug_renderer_info'?{UNMASKED_RENDERER_WEBGL:1}:key==='WEBGL_lose_context'?{loseContext(){lost=true;}}:null,getParameter:()=>name};
  return {OffscreenCanvas:class{getContext(){return gl;}},get lost(){return lost;}};
 };
 const soft=fake('ANGLE Vulkan SwiftShader'),real=fake('ANGLE NVIDIA GeForce');
 assert.equal(cameraHardwareGPU(soft),false);assert.equal(soft.lost,true);
 assert.equal(cameraHardwareGPU(real),true);assert.equal(real.lost,true);
 assert.equal(cameraHardwareGPU({}),false);
});

test('one stalled worker only disables its own detector and keeps the other camera input available',async()=>{
 const stream=makeStream(),env=makeEnv(async()=>stream),video=preview(),statuses=[],frames=[],workers=[];
 env.navigator.hardwareConcurrency=8;
 env.setTimeout=(fn,ms)=>setTimeout(fn,ms===12000?50:ms);
 const workerFactory=()=>{
  const worker={ended:false,enabled:{},terminate(){this.ended=true;},postMessage(msg){
   if(msg.type==='init'){
    this.enabled=msg.enabled;queueMicrotask(()=>this.onmessage({data:{type:'ready',delegate:'CPU'}}));
   }else if(msg.type==='frame'){
    if(this.enabled.hands){const time=msg.time;queueMicrotask(()=>this.onmessage({data:{type:'frame',frame:{time,handTime:time,hands:[],processingMs:4}}}));}
    // Face intentionally never responds.
   }
  }};
  workers.push(worker);return worker;
 };
 const tracker=createCameraTracker({env,face:true,pose:false,hands:true,workerFactory,onStatus:s=>statuses.push(s),onFrame:f=>frames.push(f)});
 const clock=setInterval(()=>video.currentTime+=.033,10);
 try{
  assert.equal(await tracker.start({video}),true);
  await wait(()=>statuses.some(s=>s.message.includes('kısmi')));
  assert.equal(tracker.active,true);assert.equal(stream.track.readyState,'live');
  assert.equal(workers.find(w=>w.enabled.face).ended,true);assert.equal(workers.find(w=>w.enabled.hands).ended,false);
  const count=frames.length;await wait(()=>frames.length>count);
  assert.ok(frames.at(-1).updated.includes('hands'));assert.equal(statuses.at(-1).rates.face,0);
 }finally{clearInterval(clock);tracker.stop();}
 assert.equal(stream.track.readyState,'ended');
});

test('face-only worker sends only the 24 landmarks actually used by expression reduction',()=>{
 const face=Array.from({length:478},(_,i)=>({x:i,y:i,z:i}));
 const reduced=compactFaceLandmarks(face);
 assert.equal(reduced.length,478);assert.equal(Object.keys(reduced).length,24);
 for(const i of [10,13,14,33,61,133,145,152,159,263,291,362,374,386,468,469,470,471,472,473,474,475,476,477])assert.equal(reduced[i],face[i]);
 assert.equal(reduced[100],undefined);assert.deepEqual(compactFaceLandmarks([]),[]);
});
