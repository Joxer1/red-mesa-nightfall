import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createQuaterniusInteractionLimbs} from '../son-cikis/quaternius-interaction-limbs.mjs';
import {poseFirstPersonMonitorTouch} from '../son-cikis/monitor-touch.mjs';
import {disposeBarcodeRig} from '../son-cikis/checkout-scanner.js';
import {prepareQuaterniusPlayerMesh} from '../son-cikis/quaternius-player-mesh.mjs';

const packed=process.env.SON_CIKIS_UBC_PACKED;
const three=process.env.THREE_MODULE_DIR;
const dep=(part,fallback)=>three?pathToFileURL(resolve(three,part)).href:fallback;
const THREE=await import(dep('build/three.module.js','three')).catch(()=>null);
const installed=Boolean(packed&&THREE);
async function load(sex){
  const {GLTFLoader}=await import(dep('examples/jsm/loaders/GLTFLoader.js','three/addons/loaders/GLTFLoader.js'));
  const buffer=await readFile(resolve(packed,'quaternius-'+sex+'.glb'));
  const l=buffer.readUInt32LE(12),data=JSON.parse(buffer.subarray(20,20+l).toString());
  delete data.images;delete data.textures;delete data.samplers;
  for(const m of data.materials)for(const row of [m,m.pbrMetallicRoughness??{}])
    for(const k of Object.keys(row).filter(k=>k.endsWith('Texture')))delete row[k];
  data.buffers[0].uri='data:application/octet-stream;base64,'+buffer.subarray(28+l).toString('base64');
  globalThis.ProgressEvent??=class {constructor(type,args){this.type=type;Object.assign(this,args);}};
  const {scene}=await new GLTFLoader().parseAsync(JSON.stringify(data),'');
  // Keep the native bones and weights; runtime's same renaming pass is
  // exercised through the full entrypoint in browser tests.
  const body={upperarm:'arm',lowerarm:'forearm',hand:'hand'};
  scene.traverse(b=>{
    if(!b.isBone)return;
    const m=/^(upperarm|lowerarm|hand)_([lr])$/.exec(b.name.toLowerCase());
    const d=/^(index|middle|ring|pinky|thumb)_0([1-4])(?:_leaf)?_([lr])$/.exec(b.name.toLowerCase());
    if(m)b.name=(m[2]==='l'?'left':'right')+body[m[1]];
    if(d)b.name=(d[3]==='l'?'left':'right')+'hand'+d[1]+d[2];
  });
  assert.ok(prepareQuaterniusPlayerMesh(THREE,scene));
  return scene;
}

const source=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
test('the character switch replaces the interaction sleeves, all hand slots and the scanner without swapping props',()=>{
  assert.match(source,/switchCameraAvatarLimbs\(gltf.interactionLimbs\)/);
  assert.match(source,/\['leftCleanupMopHand','left','flashlight'\],\['rightCleanupMopHand','right','flashlight'\]/);
  assert.match(source,/wrap=hudPlayerHand\(side,'flashlight'\)/);
  assert.match(source,/limbs.sleeve\(side\)/);
  assert.match(source,/scanner.scannerHand=replace\(scanner.scannerHand,limbs.hand\('right','scanner'\)\)/);
  assert.doesNotMatch(source,/createReadyHand\(|firstPersonHands\.native|installReadyHandRig\(/);
});
for(const sex of ['female','male'])test(sex+' actual wardrobe and fingers provide every interaction shape and a real screen contact',{skip:!installed},async()=>{
  const T=THREE,scene=await load(sex),sourceRight=scene.getObjectByName('hand_R');
  const factory=createQuaterniusInteractionLimbs(T,scene);
  assert.ok(factory);
  for(const [side,part] of [['left','L'],['right','R']]){
    const orig=scene.getObjectByName('hand_'+part);
    const sleeve=factory.sleeve(side);
    assert.equal(sleeve.geometry.parameters.height,.62);
    assert.ok(sleeve.geometry.attributes.uv);
    const sleeveBounds=new T.Box3().setFromObject(sleeve,true);
    assert.ok(sleeveBounds.max.y>.24&&sleeveBounds.min.y<-.18);
    assert.equal(sleeve.material,scene.getObjectByName('arm_'+part).material);
    for(const mode of ['grip','tap','open','fist','scanner','flashlight']){
      const h=factory.hand(side,mode);
      assert.ok(h.userData.quaterniusHand);
      assert.equal(h.material,orig.material);
      assert.equal(h.geometry.index.count,orig.geometry.index.count);
      assert.ok(h.geometry.attributes.uv);
      const box=h.geometry.boundingBox,size=box.getSize(new T.Vector3());
      assert.ok(size.x<.31&&size.y<.34&&size.z<.36,mode+' '+size.toArray());
      assert.ok(box.max.z>.005,mode+' reaches into the sleeve');
      assert.ok(h.geometry.attributes.position.array.every(Number.isFinite));
      if(mode==='scanner'||mode==='flashlight'){
        const delta=h.geometry.morphAttributes.position[0].array.some((n,i)=>
          Math.abs(n-h.geometry.attributes.position.array[i])>.0001);
        assert.ok(delta&&h.morphTargetInfluences.length===1);
      }
    }
  }
  let destroyed=0;
  const scanner=factory.hand('right','scanner'),rig=new T.Group();
  scanner.geometry.addEventListener('dispose',()=>destroyed++);
  sourceRight.material.addEventListener('dispose',()=>destroyed++);
  rig.add(scanner);disposeBarcodeRig(rig);
  assert.equal(destroyed,0,'another player or held prop can reuse the avatar asset');
  const camera=new T.PerspectiveCamera(70,1.5,.1,60),root=new T.Group(),anchor=new T.Group();
  camera.add(root);root.add(anchor);anchor.position.set(.31,-.32,-.62);
  const tap=factory.hand('right','tap');anchor.add(tap);
  root.add(factory.sleeve('right'));
  const point=new T.Vector3(.11,-.03,-.83),normal=new T.Vector3(0,0,1);
  const hands={rightAnchor:anchor,rightTapHand:tap,rightArm:root.children[1]};
  assert.ok(poseFirstPersonMonitorTouch(T,{hands,camera,point,normal,frame:{amount:1}}));
  camera.updateWorldMatrix(true,true);
  const pads=tap.userData.padSurface.map(p=>tap.localToWorld(p.clone()));
  const nearest=Math.min(...pads.map(p=>p.clone().sub(point).dot(normal)));
  assert.ok(Math.abs(nearest-.004)<.001,'start with the exact weighted index pad, not the wrist');
  const fingertip=firstPersonViewNearest(pads,point);
  assert.ok(fingertip<.030);
});
function firstPersonViewNearest(points,at){return Math.min(...points.map(p=>p.distanceTo(at)));}
