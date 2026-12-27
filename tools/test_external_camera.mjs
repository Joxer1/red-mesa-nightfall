import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {readFileSync} from 'node:fs';
import {cameraClearFraction,footChasePose,carChasePose,boardingChasePose} from '../son-cikis/external-camera.mjs';
import {LOCAL_BODY_LAYER,mountFirstPersonBody,withLocalBodyView} from '../son-cikis/local-player-body.mjs';
const body={x:0,y:0,z:0},eye={x:0,y:1.66,z:0},near=(a,b)=>Math.abs(a-b)<.001;
test('exterior walking view stays behind the body while aiming along the original eye',()=>{
 for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2])for(const pitch of [-.56,0,.49]){
   const pose=footChasePose(body,yaw,pitch,eye);
   assert(pose.usable);assert(near(pose.length,1));
   assert((pose.position.x-body.x)*Math.sin(yaw)+(pose.position.z-body.z)*Math.cos(yaw)>2.3);
   assert((pose.target.x-eye.x)*Math.sin(yaw)+(pose.target.z-eye.z)*Math.cos(yaw)<-3.2);
 }
});
test('a thin wall or furniture blocks an exact segment even without camera substeps',()=>{
 const nearWall={x:0,z:1,halfX:4,halfZ:.02,y0:0,y1:3};
 const farther={...nearWall,z:2.5};
 const wide=footChasePose(body,0,0,eye,[farther]);
 assert(wide.usable);assert(wide.position.z<farther.z-farther.halfZ);
 const tight=footChasePose(body,0,0,eye,[nearWall]);
 assert(tight.usable);assert(tight.position.z<nearWall.z-nearWall.halfZ);
 const trap=[nearWall,{...nearWall,z:-.4},{...nearWall,x:.4,z:0,halfX:.04,halfZ:4},{...nearWall,x:-.4,z:0,halfX:.04,halfZ:4}];
 assert(!footChasePose(body,0,0,eye,trap).usable);
 const tiny={...nearWall,y1:.35};
 assert.equal(footChasePose(body,0,0,eye,[tiny]).length,1);
 assert.equal(cameraClearFraction(eye,{x:0,y:1.66,z:-3},[nearWall]),1);
});
test('car chase is 25% nearer, own box ignored, adjacent car and wall prevent clipping',()=>{
 for(const yaw of [0,.52,1.57,3.14])for(const lookYaw of [0,-1.1,1.1]){
   const car={x:5,z:10,yaw};
   const pose=carChasePose(car,{yaw:lookYaw,pitch:0},[{x:5,z:10,halfX:2.5,halfZ:2.5,vehicleYaw:yaw}]);
   assert(pose.usable);assert(near(Math.hypot(pose.position.x-car.x,pose.position.z-car.z),4.95));
   assert(near(pose.position.y,2.55));
 }
 const car={x:0,z:0,yaw:0};
 const wall={x:0,z:-2,halfX:4,halfZ:.08,y0:0,y1:3.5};
 assert(!carChasePose(car,{yaw:0,pitch:0},[wall]).usable);
 const carBehind={x:0,z:-3.5,halfX:1,halfZ:1,vehicleYaw:0};
 const clipped=carChasePose(car,{yaw:0,pitch:0},[carBehind]);
 assert(clipped.position.z>-2.5);
});
test('complete avatar head and arms are rendered only by external presentation and always restored',()=>{
 const model=new THREE.Group();
 const mesh=n=>{const m=new THREE.Mesh(new THREE.BoxGeometry(.1,.1,.1));m.name=n;model.add(m);return m;};
 const head=mesh('head'),neck=mesh('neck'),arm=mesh('upperarm_L'),hips=mesh('hips');
 const hidden=mesh('hair');hidden.visible=false;
 const local=mountFirstPersonBody(THREE,model);
 local.pose({visible:true,handsBusy:true});
 assert(!head.visible&&!arm.visible&&!neck.visible);
 const third=new THREE.PerspectiveCamera(),original=third.layers.mask;
 assert.throws(()=>withLocalBodyView(third,true,()=>local.withExterior(()=>{
   assert(head.visible&&neck.visible&&arm.visible&&hips.visible&&!hidden.visible);
   assert(third.layers.test(head.layers));throw new Error('render failed');
 })),/render failed/);
 assert.equal(third.layers.mask,original);
 assert(!head.visible&&!arm.visible&&!neck.visible&&!hidden.visible);
 assert(head.layers.isEnabled(LOCAL_BODY_LAYER));
});
test('UI preserves crouch, car controls, dedicated first-person aim and override camera paths',()=>{
 const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 assert.match(html,/KeyP.*!event.repeat/);
 assert.match(html,/keys.KeyC\|\|keys.ControlLeft/);
 assert.match(html,/event.code==='KeyC'&&!event.repeat\)toggleRedCarCamera\(\)/);
 assert.match(html,/normalWalkRenderView\(\),timestamp/);
 assert.match(html,/if\(localBoarding\)setRedCarBoardCamera\(localBoarding\)/);
 assert.match(html,/!renderRescueCamera[\s\S]*?!showGasCamera[\s\S]*?!renderDealerShow/);
 assert.match(html,/id="desktop-view-camera"/);
 assert.match(html,/id="mobile-car-camera"[^>]*aria-pressed="false"/);
});

test('boarding shot starts at walking view, curves toward actual door, reaches lower chase view and reverses on exit',()=>{
 const car={x:0,z:0,yaw:0},move={x:1.85,y:0,z:0,yaw:Math.PI/2,pitch:0};
 const pose={x:move.x,y:0,z:move.z},foot=footChasePose(move,move.yaw,0,{...move,y:1.66});
 const chase=carChasePose(car,{yaw:0,pitch:0});
 const board=(t,exit=false)=>boardingChasePose(car,{t,exit,side:1,pose},move,{yaw:0,pitch:0});
 assert.deepEqual(board(0).position,foot.position);
 const last=board(1).position;
 assert(near(last.x,chase.position.x)&&near(last.y,chase.position.y)&&near(last.z,chase.position.z));
 assert(board(.5).position.x>board(0).position.x*.5);
 assert.deepEqual(board(0,true).position,chase.position);
 assert(Object.keys(foot.position).every(k=>near(board(1,true).position[k],foot.position[k])));
});
test('exterior pose uses actual local action state and existing actor pipeline; no network registration or duplicate first-person arm',()=>{
 const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 assert.match(html,/if\(!localVisual\)\{online.remotePlayers.set\(state.id,remote\)/);
 assert.match(html,/const state=localPlayerState\(\);[\s\S]*?actor.actionProgress=packet\?\.progress\|\|0/);
 assert.match(html,/if\(!remote.localVisual\)updateRemoteActionProgress\(remote\);/);
 assert.match(html,/}finally\{if\(remote.localVisual\)remote.group.visible=false;\}\s*\}\s*stationHome\?\.updateRemoteActivityEffects/);
 assert.match(html,/if\(!localVisual\)\{online.remotePlayers.set/);
 assert.match(html,/if\(model\)model.visible=false;if\(carton\)carton.visible=false;\s*localExteriorActor.group.visible=localExteriorActor.renderVisible/);
 assert.match(html,/\(!localBoarding\|\|!redCarCockpitView\)&&setFootExteriorCamera\(localBoarding/);
 assert.match(html,/if\(!connection\)\{redCarCockpitView=!footExteriorPreferred;resetFlashlight\(\)/);
});
