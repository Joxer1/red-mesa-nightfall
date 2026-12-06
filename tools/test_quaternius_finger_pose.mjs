import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {createPlayerFingerPose} from '../son-cikis/quaternius-finger-pose.mjs';

test('pose and restoration are safe on missing/non-rig models',()=>{
  const notes=[];
  const create=createPlayerFingerPose({Quaternion:class {}});
  assert.equal(create.pose(null,'left','fist'),false);
  assert.equal(create.pose({traverse(fn){fn({name:'barrel',isBone:false});notes.push(1);}},'both','point'),false);
  assert.equal(notes.length,1);
  assert.doesNotThrow(()=>create.restore());
});

const root=process.env.QUATERNIUS_PLAYER_TEST_ASSETS;
const dep=process.env.THREE_MODULE_DIR;
async function load(loader,path){
  const bytes=await readFile(path);
  const end=20+bytes.readUInt32LE(12),document=JSON.parse(bytes.toString('utf8',20,end));
  for(const key of ['images','textures','samplers'])delete document[key];
  for(const material of document.materials??[])
    for(const p of [material,material.pbrMetallicRoughness??{}])
      for(const key of Object.keys(p))if(key.endsWith('Texture'))delete p[key];
  const string=JSON.stringify(document),json=Buffer.from(string.padEnd(Math.ceil(string.length/4)*4,' '));
  const head=Buffer.from(bytes.subarray(0,20)),body=bytes.subarray(end);
  head.writeUInt32LE(20+json.length+body.length,8);
  head.writeUInt32LE(json.length,12);
  const compact=Buffer.concat([head,json,body]);
  return (await loader.parseAsync(compact.buffer.slice(compact.byteOffset,compact.byteOffset+compact.length),'')).scene;
}

test('both real CC0 Avatars grasp toward the actual palm, oppose the thumb, point with the index, and restore exactly', {skip:!root},async()=>{
  const T=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')).href:'three');
  const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')).href:'three/addons/loaders/GLTFLoader.js');
  const digits=['index','middle','ring','pinky','thumb'];
  const wp=b=>b.getWorldPosition(new T.Vector3());
  for(const gender of ['female','male']){
    const file=join(root,'quaternius-'+gender+'.glb');
    const scene=await load(new GLTFLoader(),file),fingers=createPlayerFingerPose(T);
    // Native geometry first; rotate different parent/world axes across the
    // two assets to reject global X/Y signs and test geometry after arm pose.
    scene.rotation.set(gender==='female'?.43:-.36,.62,-.29);
    scene.position.set(6.1,2.2,-5.5);
    scene.updateMatrixWorld(true);
    const hands={};
    for(const [side,sfx] of [['left','l'],['right','r']]){
      const wrist=scene.getObjectByName('hand_'+sfx);
      const row=digits.map(name=>[1,2,3,4].map(i=>scene.getObjectByName(name+'_0'+i+(i===4?'_leaf':'')+'_'+sfx)));
      assert.ok(row.flat().every(Boolean));
      const center=row.slice(0,4).reduce((v,d)=>v.add(wp(d[0])),new T.Vector3()).multiplyScalar(.25);
      const long=center.clone().sub(wp(wrist)).normalize();
      const across=wp(row[0][0]).sub(wp(row[3][0]));
      across.addScaledVector(long,-across.dot(long)).normalize();
      const palm=long.clone().cross(across).normalize();
      if(wp(row[4][2]).sub(center).dot(palm)<0)palm.negate();
      // Canonical on one asset, raw on the other. Adapter re-bases axes, so
      // this additionally tests whatever axes each asset gives the module.
      if(gender==='male'){
        const prefix='mixamorig'+side[0].toUpperCase()+side.slice(1)+'Hand';
        wrist.name=prefix;
        row.forEach((chain,n)=>chain.forEach((b,i)=>{b.name=prefix+digits[n][0].toUpperCase()+digits[n].slice(1)+(i+1);}));
      }
      hands[side]={row,palm,across,center,tip:row.map(d=>wp(d[3])),
        base:row.map(d=>d.slice(0,3).map(b=>b.quaternion.clone())),
        lengths:row.map(d=>d.slice(0,3).map((b,i)=>wp(b).distanceTo(wp(d[i+1]))))};
    }
    assert.ok(fingers.pose(scene,'both','grip'));
    for(const [side,{row,palm,across,tip,lengths}] of Object.entries(hands)){
      for(let n=0;n<4;n++){
        const amount=wp(row[n][3]).sub(tip[n]).dot(palm);
        assert.ok(amount>.038,gender+' '+side+' '+digits[n]+' curls inward by '+amount+'m');
      }
      assert.ok(wp(row[4][3]).sub(tip[4]).dot(across)<-.024,'thumb opposes across the palm while gripping');
      row.forEach((d,n)=>d.slice(0,3).forEach((b,i)=>assert.ok(Math.abs(wp(b).distanceTo(wp(d[i+1]))-lengths[n][i])<1e-6)));
    }
    const gripL=wp(hands.left.row[1][3]),gripR=wp(hands.right.row[1][3]);
    assert.ok(fingers.pose(scene,'right','grip'),'new pose replaces rather than accumulates');
    assert.ok(gripR.distanceTo(wp(hands.right.row[1][3]))<1e-6);
    assert.ok(gripL.distanceTo(wp(hands.left.row[1][3]))<1e-6);
    assert.ok(fingers.pose(scene,'both','point'));
    for(const {row,tip,palm} of Object.values(hands)){
      assert.ok(wp(row[0][3]).distanceTo(tip[0])<.005,'point keeps index extended');
      for(let n=1;n<4;n++)assert.ok(wp(row[n][3]).sub(tip[n]).dot(palm)>.026,'other fingers fold');
    }
    assert.ok(fingers.pose(scene,'right','fist'));
    const R=hands.right;
    for(let n=0;n<4;n++){
      const flex=wp(R.row[n][3]).distanceTo(wp(R.row[n][0]));
      assert.ok(flex<.052,gender+' fist closes '+digits[n]+' toward knuckle; residual '+flex);
    }
    fingers.restore(scene,'right');
    assert.ok(R.tip.every((v,i)=>v.distanceTo(wp(R.row[i][3]))<1e-6));
    assert.ok(hands.left.tip[2].distanceTo(wp(hands.left.row[2][3]))>.035);
    assert.ok(fingers.pose(scene,'left','open',.43));
    assert.ok(hands.left.tip[0].distanceTo(wp(hands.left.row[0][3]))<.009);
    fingers.restore();
    for(const {row,base,tip} of Object.values(hands)){
      row.forEach((d,n)=>d.slice(0,3).forEach((b,i)=>assert.ok(b.quaternion.equals(base[n][i]))));
      assert.ok(tip.every((v,i)=>v.distanceTo(wp(row[i][3]))<1e-6));
    }
  }
});
