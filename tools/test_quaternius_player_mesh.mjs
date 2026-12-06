import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareQuaterniusPlayerMesh} from '../son-cikis/quaternius-player-mesh.mjs';
import {mountFirstPersonBody,LOCAL_BODY_LAYER} from '../son-cikis/local-player-body.mjs';

const realAssets=process.env.SON_CIKIS_UBC_SOURCE;
const threeRoot=process.env.THREE_MODULE_DIR;
const target=threeRoot?pathToFileURL(resolve(threeRoot,'build/three.module.js')).href:'three';
const THREE=await import(target).catch(()=>null);
const bootNames=['foot_L','foot_R'],handNames=['hand_L','hand_R'];
const expected=['body','head','arm_L','arm_R',...handNames,...bootNames];
const bodyPattern=/^superhero_(male|female)(?:_fullbody)?$/i;
const attrs=['getX','getY','getZ','getW'];

async function loadReal(sex){
  const url=threeRoot?pathToFileURL(resolve(threeRoot,'examples/jsm/loaders/GLTFLoader.js')).href:'three/addons/loaders/GLTFLoader.js';
  const {GLTFLoader}=await import(url);
  const file=await readFile(resolve(realAssets,sex+'.gltf'),'utf8').catch(()=>readFile(resolve(realAssets,'Superhero_'+sex+'_FullBody.gltf'),'utf8'));
  const source=JSON.parse(file);
  const bin=await readFile(resolve(realAssets,sex+'.bin')).catch(()=>readFile(resolve(realAssets,'Superhero_'+sex+'_FullBody.bin')));
  globalThis.ProgressEvent??=class ProgressEvent{constructor(type,options){this.type=type;Object.assign(this,options);}};
  source.buffers[0].uri='data:application/octet-stream;base64,'+bin.toString('base64');
  // Node needs no browser image decoder; low-level source UV and material
  // slot data remain in the geometry, preserving the actual binary model.
  delete source.images;delete source.textures;
  for(const m of source.materials){
    for(const target of [m,m.pbrMetallicRoughness??{}]){
      for(const k of Object.keys(target).filter(k=>k.endsWith('Texture')))delete target[k];
    }
  }
  return new GLTFLoader().parseAsync(JSON.stringify(source),'');
}

function multiset(meshes,posed=false){
  const T=THREE,data=new Map(),v=new T.Vector3();
  for(const {geometry:g,material,skeleton} of meshes){
    const mesh=meshes.find(o=>o.geometry===g);
    const attrList=Object.entries(g.attributes).sort(([a],[b])=>a.localeCompare(b));
    const signatures=Array.from({length:g.attributes.position.count},(_,i)=>{
      const raw=attrList.flatMap(([,a])=>Array.from({length:a.itemSize},(_,c)=>a[attrs[c]](i)));
      if(posed){mesh.getVertexPosition(i,v);raw.push(...mesh.localToWorld(v).toArray().map(x=>Math.round(x*1e6)));}
      return raw.join('/');
    });
    for(let i=0;i<g.index.count;i+=3){
      const s=[signatures[g.index.getX(i)],signatures[g.index.getX(i+1)],signatures[g.index.getX(i+2)]].join('|');
      data.set(s,(data.get(s)||0)+1);
    }
    assert.ok(material&&skeleton);
  }
  return data;
}

function canon(name){
  const direct={head:'Head',neck_01:'Neck',root:'Reference',pelvis:'Hips',spine_01:'Spine',spine_02:'Spine1',spine_03:'Spine2'};
  const each={upperarm:'Arm',lowerarm:'ForeArm',hand:'Hand',thigh:'UpLeg',calf:'Leg',foot:'Foot',ball:'ToeBase'};
  const prefix=(name.endsWith('_l')?'Left':'Right');
  const matched=/^(\w+)_[lr]$/.exec(name);
  if(direct[name.toLowerCase()])return 'mixamorig'+direct[name.toLowerCase()];
  if(matched&&each[matched[1]])return 'mixamorig'+prefix+each[matched[1]];
  const finger=/^(index|middle|ring|pinky|thumb)_(\d+)(?:_leaf)?_([lr])$/.exec(name);
  if(finger)return 'mixamorig'+prefix+'Hand'+finger[1][0].toUpperCase()+finger[1].slice(1)+Number(finger[2]);
  return name;
}

for(const sex of ['Male','Female'])test(sex+' keeps all indexed triangles, the authored skin, and independently hidden head/boots',{skip:!realAssets||!THREE},async()=>{
  const T=THREE,gltf=await loadReal(sex),root=gltf.scene;
  let source;
  root.traverse(o=>{if(o.isSkinnedMesh&&bodyPattern.test(o.name))source=o;});
  assert.ok(source);
  // Both the raw joint names and the canonical Joint adapter names are supported.
  if(sex==='Female')for(const bone of source.skeleton.bones)bone.name=canon(bone.name);
  const bodyCopy=new T.SkinnedMesh().copy(source,false);
  bodyCopy.name='Reference clone';source.parent.add(bodyCopy);
  root.position.set(-2,.53,8);root.rotation.y=.79;root.scale.setScalar(.95);
  root.updateMatrixWorld(true);
  const original=multiset([source]);
  const n=source.geometry.index.count/3;
  const prepared=prepareQuaterniusPlayerMesh(T,root);
  assert.ok(prepared);assert.equal(prepared.triangles,n);
  assert.equal(prepareQuaterniusPlayerMesh(T,root),prepared,'idempotent shared preparation');
  const nodes=expected.map(part=>root.getObjectByName(part));
  for(const mesh of nodes){
    assert.ok(mesh?.isSkinnedMesh&&mesh.parent===bodyCopy.parent);
    assert.equal(mesh.material,source.material);assert.equal(mesh.skeleton,source.skeleton);
    assert.deepEqual(mesh.bindMatrix.elements,source.bindMatrix.elements);
    assert.equal(mesh.geometry.index.count/3,prepared.parts[mesh.name]);
  }
  assert.deepEqual(multiset(nodes),original,'exact original indices/attributes, same triangle orientations and counts');
  for(const bone of source.skeleton.bones){
    if(/head|upperarm|mixamorigLeftArm|thigh|upleg/i.test(bone.name))bone.rotateZ(.17);
  }
  root.updateMatrixWorld(true);
  assert.deepEqual(multiset(nodes,true),multiset([bodyCopy],true),'transformed and posed world vertices equal original skin');
  bodyCopy.removeFromParent();
  // Strip the test world offset before measuring authored physical bounds.
  root.position.set(0,0,0);root.rotation.set(0,0,0);root.scale.set(1,1,1);root.updateMatrixWorld(true);
  const head=new T.Box3().setFromObject(nodes[1],true);
  assert.ok(head.min.y>1.35&&head.max.y<1.95);
  for(const id of bootNames){
    const boot=new T.Box3().setFromObject(root.getObjectByName(id),true);
    assert.ok(boot.max.y-boot.min.y<.3);
  }
  const firstPerson=mountFirstPersonBody(T,root);
  for(const id of ['head','Eyebrows','Eyes'])assert.equal(root.getObjectByName(id)?.visible,false,id+' does not occlude the camera');
  assert.ok(firstPerson);
  for(const id of ['body',...bootNames])assert.ok(root.getObjectByName(id).layers.isEnabled(LOCAL_BODY_LAYER));
});

test('non-Quaternius and malformed meshes return without mutation',{skip:!THREE},()=>{
  const T=THREE,root=new T.Group(),mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());
  mesh.name='head';root.add(mesh);
  assert.equal(prepareQuaterniusPlayerMesh(T,root),null);assert.deepEqual(root.children,[mesh]);
  assert.equal(prepareQuaterniusPlayerMesh(T,null),null);
});
