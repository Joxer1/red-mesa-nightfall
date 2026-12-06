import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {READY_HANDS_URL,installReadyHandRig,createReadyHand,createCartoonSleeveGeometry} from '../son-cikis/ready-hand-rig.mjs?v=cartoon2';
import {monitorTouchPoint,monitorTouchFrame,poseFirstPersonMonitorTouch,MONITOR_TOUCH} from '../son-cikis/monitor-touch.mjs';
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
globalThis.self??=globalThis;
globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
const V=(...args)=>new THREE.Vector3(...args);
test('shipped WRAD index pad is the screen contact, without folded digits penetrating the glass',async()=>{
  const bytes=await readFile(new URL(READY_HANDS_URL));
  const real=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  assert.ok(installReadyHandRig(THREE,real));
  const tap=createReadyHand(THREE,'right','tap');
  assert.equal(tap.skeleton.bones.length,16);
  assert.equal(tap.material.map,null);
  assert.ok(tap.material.isMeshToonMaterial);
  const frame=monitorTouchFrame(MONITOR_TOUCH.approach+12);
  const cameras=[{width:1.13,height:.74,yaw:.85,pitch:-.16,aspect:2},{width:.988,height:.721,yaw:-1.01,pitch:0,aspect:1.66}];
  for(const [i,{width,height,yaw,pitch,aspect}] of cameras.entries()){
    const scene=new THREE.Scene(),screen=new THREE.Mesh(new THREE.PlaneGeometry(width,height));
    screen.position.set(7-i,1.5,-3+i);
    screen.rotation.set(pitch,yaw,0,'YXZ');
    const camera=new THREE.PerspectiveCamera(49,aspect,.1,220);scene.add(screen,camera);
    const outward=V(0,0,1).applyQuaternion(screen.quaternion);
    camera.position.copy(screen.position).addScaledVector(outward,1.15);camera.position.y+=.035;
    camera.lookAt(screen.position);
    const anchor=new THREE.Group(),arm=new THREE.Mesh(createCartoonSleeveGeometry(THREE));
    const fist=new THREE.Group(),grip=new THREE.Group(),opened=new THREE.Group();
    const scanner=new THREE.Group(),scannerHand=new THREE.Group();
    camera.add(anchor,arm);anchor.add(tap);
    const hands={rightAnchor:anchor,rightArm:arm,rightTapHand:tap,rightFist:fist,rightGripHand:grip,rightOpenHand:opened,
      scannerRoot:scanner,scannerRig:{userData:{scannerHand}}};
    for(const [u,v] of [[.55,.56],[.08,.2],[.86,.93],[.5,.5]]){
      anchor.position.set(.34,-.37,-.78);anchor.rotation.set(0,0,.02);
      const contact=monitorTouchPoint(THREE,screen,{kind:i?'cashier':'depot',u,v});
      assert.ok(poseFirstPersonMonitorTouch(THREE,{hands,camera,...contact,frame}));
      scene.updateMatrixWorld(true);
      const {position,skinIndex}=tap.geometry.attributes;
      let tip=Infinity,other=Infinity,depth=Infinity;
      for(let j=0;j<position.count;j++){
        const d=tap.getVertexPosition(j,V()).applyMatrix4(tap.matrixWorld).sub(contact.point);
        depth=Math.min(depth,d.dot(contact.normal));
        if(skinIndex.getX(j)>=1&&skinIndex.getX(j)<=3)tip=Math.min(tip,d.length());
        else other=Math.min(other,d.length());
      }
      assert.ok(tip<.007&&other>.026&&depth>-.007,JSON.stringify({tip,other,depth}));
      assert.ok(tap.visible&&![fist,grip,opened,scanner,scannerHand].some(n=>n.visible));
      const sleeveEnd=arm.localToWorld(V(0,.31,0));
      assert.ok(sleeveEnd.distanceTo(anchor.getWorldPosition(V()))<.00001);
    }
  }
});
