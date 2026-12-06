import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createPlayerCrouch} from '../son-cikis/local-player-body.mjs';
import {createCampWalkClip} from '../son-cikis/camp-ready-motion.mjs';
import {createCampBootGrounding} from '../son-cikis/camp-grounded-gait.mjs';
import {prepareQuaterniusPlayerRig} from '../son-cikis/quaternius-player-rig.mjs';
import {prepareQuaterniusPlayerMesh} from '../son-cikis/quaternius-player-mesh.mjs';

test('remote female and male share the visible local crouch before additive hand overlays',async()=>{
  const html=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(html,/remote\.nativeCrouch=gltf\.scene\.userData\.playableQuaternius\?createPlayerCrouch/);
  assert.match(html,/if\(!remote\.nativeCrouch\?\.\(crouch,moving\)\)/);
  const local=await readFile(new URL('../son-cikis/local-player-body.mjs',import.meta.url),'utf8');
  assert.match(local,/const crouch=createPlayerCrouch\(THREE,model,bones\)/);
  assert.doesNotMatch(local,/planted.?turn|turn-in-place|turn.gait/);
});

test('both real skinned rigs use forward knees and grounded boots on idle and moving crouch', {skip:!process.env.SON_CIKIS_CHARACTER_ASSETS},async()=>{
  const T=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const {clone}=await import('three/addons/utils/SkeletonUtils.js');
  const loader=new GLTFLoader();
  async function ready(path){
    const raw=await readFile(path),end=20+raw.readUInt32LE(12),g=JSON.parse(raw.subarray(20,end));
    for(const key of ['images','textures','samplers'])delete g[key];
    for(const material of g.materials||[])for(const block of [material,material.pbrMetallicRoughness||{}])
      for(const name of Object.keys(block))if(name.endsWith('Texture'))delete block[name];
    const str=JSON.stringify(g),buf=Buffer.from(str.padEnd(Math.ceil(str.length/4)*4,' '));
    const h=Buffer.from(raw.subarray(0,20)),binary=raw.subarray(end);
    h.writeUInt32LE(buf.length,12);h.writeUInt32LE(20+buf.length+binary.length,8);
    const glb=Buffer.concat([h,buf,binary]);
    return loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  }
  const boots=createCampBootGrounding(T,()=>0);
  for(const [sex,donor] of [['female','gas-attendant-f'],['male','office-worker']]){
    const asset=new URL('../son-cikis/assets/station-scenery/player-avatars/quaternius-'+sex+'.glb',import.meta.url);
    const primary=await ready(resolve(process.env.SON_CIKIS_CHARACTER_ASSETS,donor+'.glb'));
    const rig=prepareQuaterniusPlayerRig(T,await ready(asset),{primary});
    assert.ok(prepareQuaterniusPlayerMesh(T,rig.scene)?.parts.foot_L>0);
    for(const mode of ['idle','walk','run'])for(const phase of [0,.15,.31,.51,.71,.89]){
      const model=clone(rig.scene), bones={};
      model.traverse(b=>{if(b.isBone)bones[b.name.toLowerCase().replace(/^mixamorig/,'')]=b;});
      const group=new T.Group();group.rotation.y=1.35;group.add(model);
      const mixer=new T.AnimationMixer(model);
      const clip=mode==='walk'?createCampWalkClip(T,bones):rig.animations.find(c=>c.name===mode);
      const action=mixer.clipAction(clip).play();
      action.time=phase*clip.duration;mixer.update(0);model.updateWorldMatrix(true,true);
      const y=b=>b.getWorldPosition(new T.Vector3()).y;
      const gap=()=>Math.min(boots.soleDistance(model,'left'),boots.soleDistance(model,'right'));
      const prior=gap(),hipY=y(bones.hips),parentYaw=group.rotation.y;
      assert.ok(prior>-.019&&prior<(mode==='run'?.067:.023),sex+' '+mode+' starts with sane support');
      const solver=createPlayerCrouch(T,model,bones);
      assert.equal(solver(1,mode!=='idle'),true);
      model.updateWorldMatrix(true,true);
      assert.ok(hipY-y(bones.hips)>.36,sex+' '+mode+' does not float whole crouch up');
      assert.ok(gap()>prior-.013&&gap()<prior+.019,sex+' '+mode+' preserves support');
      const v=b=>b.getWorldPosition(new T.Vector3());
      const forward=new T.Vector3(Math.sin(parentYaw),0,Math.cos(parentYaw));
      for(const side of ['left','right']){
        const hip=v(bones[side+'upleg']),knee=v(bones[side+'leg']),foot=v(bones[side+'foot']);
        assert.ok(knee.sub(hip.lerp(foot,.5)).dot(forward)>.075,sex+' '+mode+' folds knee toward movement');
      }
      assert.equal(group.rotation.y,parentYaw,'no step-turn or yaw interference');
    }
  }
});
