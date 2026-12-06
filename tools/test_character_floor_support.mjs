import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {characterFloorLevel,createFittedSoleDistance,solePenetrationLift,createOriginalSoleSupport}
  from '../son-cikis/character-floor-support.mjs';

test('visible slab and slope win over the lower path/collider height',()=>{
  assert.equal(characterFloorLevel(0,-.16,.162),.162);
  assert.equal(characterFloorLevel(0,-.16,.020),.020);
  assert.equal(characterFloorLevel(.311,.38,null,NaN),.38);
  assert.equal(characterFloorLevel(-.09,-.12),-.09);
  assert.equal(solePenetrationLift(.012-.162),.152);
  assert.equal(solePenetrationLift(.15),0,'a swinging shoe does not get stuck to the floor');
  assert.equal(solePenetrationLift(-4),.29,'skeletal fix is not a teleport');
});

test('fitted shoe checks its actual transformed edge on a step, not only the root center',async()=>{
  const THREE=await import('three');
  const group=new THREE.Group();
  const sole=new THREE.Mesh(new THREE.BoxGeometry(.20,.02,.30));
  group.add(sole);group.position.set(-.08,.032,0);group.rotation.y=Math.PI*.25;
  group.updateMatrixWorld(true);
  const distance=createFittedSoleDistance(THREE);
  const support=x=>x>.01?.162:.020;
  assert(support(group.position.x)<sole.getWorldPosition(new THREE.Vector3()).y);
  const gap=distance(sole,support);
  assert(gap<-.13);
  group.position.y+=solePenetrationLift(gap);group.updateMatrixWorld(true);
  assert(Math.abs(distance(sole,support)-.002)<1e-8);
});

test('native sole sample keys are wired for local and normal NPCs, not seated remote actors',()=>{
  const source=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(source,/const groundY=characterVisibleFloorAt\(p\.x,p\.z\)/);
  assert.match(source,/if\(visible[^\n]*\)activeCharacterFootSupport\.apply\(playerRig\.model\)/);
  assert.match(source,/if\(!seatedVisual&&!busSeat&&!depotChair\)\{\s*if\(remote\.footwear/);
  assert.match(source,/if\(!actor\.userData\.marketWalkingFootSupport\)\{\s*poseBusServiceActor/);
  assert.match(source,/resetContactRoot\(remote\);[\s\S]{0,600}remote\.avatar\.position\.y=remote\.footwearBaseY/);
  assert.match(source,/activeCharacterFootSupport\.restoreAll\(\);/);
});

test('native skinned soles align on a raised floor and restore unchanged before the next animation', {skip:!process.env.SON_CIKIS_CHARACTER_ASSETS},async()=>{
  const T=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const {readFile}=await import('node:fs/promises');const {resolve}=await import('node:path');
  const buf=await readFile(resolve(process.env.SON_CIKIS_CHARACTER_ASSETS,'gas-attendant-f.glb'));
  const end=20+buf.readUInt32LE(12),glTF=JSON.parse(buf.subarray(20,end));
  for(const key of ['images','textures','samplers'])delete glTF[key];
  for(const material of glTF.materials)for(const params of [material,material.pbrMetallicRoughness||{}])
    for(const key of Object.keys(params))if(key.endsWith('Texture'))delete params[key];
  const raw=JSON.stringify(glTF),json=Buffer.from(raw.padEnd(Math.ceil(raw.length/4)*4,' '));
  const header=Buffer.from(buf.subarray(0,20)),binary=buf.subarray(end);
  header.writeUInt32LE(20+json.length+binary.length,8);header.writeUInt32LE(json.length,12);
  const glb=Buffer.concat([header,json,binary]);
  const {scene,animations}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  const mixer=new T.AnimationMixer(scene),idle=animations.find(a=>a.name==='idle');mixer.clipAction(idle).play();mixer.setTime(.25);
  const original=scene.position.y,v=new T.Vector3();
  const support=(x,z)=>x>0?.162+.10*z:.020+.10*z;
  const gap=()=>{
    let min=Infinity;
    scene.updateMatrixWorld(true);
    scene.traverse(m=>{
      if(!m.isSkinnedMesh||!/^(foot|toe)_/i.test(m.name))return;
      for(let i=0;i<m.geometry.attributes.position.count;i++){
        m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld);min=Math.min(min,v.y-support(v.x,v.z));
      }
    });return min;
  };
  assert(gap()<-.12,'real idle boot intersects the raised surface without correction');
  const fixer=createOriginalSoleSupport(T,support);
  const correction=fixer.apply(scene);
  assert(correction>.12&&correction<.25);
  assert(gap()>-.008);
  assert.equal(fixer.apply(scene),correction);
  fixer.restoreAll();assert.equal(scene.position.y,original);
});
