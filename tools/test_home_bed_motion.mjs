import assert from 'node:assert/strict';
import test from 'node:test';
import {HOME_SLEEP,sleepFrame,remoteHomeActivityFrame,receiveHomeActivity} from '../son-cikis/station-home.mjs';
import {homeBedMotion,homeBedEye,depotChairMotion} from '../son-cikis/home-bed-motion.mjs';

const bed={x:0,edge:.765,mattress:.5,pillowY:.55,pillowZ:-.657,footZ:.72,hipZ:.021};
const from={x:1.18,y:.021,z:.09};
const local=t=>homeBedMotion(t,HOME_SLEEP,bed,from,0);
test('bed trajectory steps, plants, sits and then lies, without pivot inversion',()=>{
  assert.deepEqual(local(0).root,from);
  assert.equal(local(.34).step,true);
  assert.equal(local(.7).recline,0);
  assert.ok(local(.7).sit>.5);
  assert.equal(local(1.68).sit,1);
  assert.equal(local(1.68).lean,Math.PI/2);
  assert.equal(local(1.68).pivot.x,bed.x);
  assert(local(1.07).feet[1].y>local(1.07).feet[0].y,'asymmetric swing');
  for(let i=0;i<100;i++){
    const f=local(HOME_SLEEP.lying*i/100);
    assert(f.lean<=Math.PI/2+.001&&Math.abs(f.asym)<.25);
    assert(f.pivot.y>=bed.mattress&&f.pivot.y<=bed.mattress+.281);
    assert(f.feet.every(p=>p.y>from.y));
  }
});
test('local eye and observer sample the same shape through fade and a separately timed wake',()=>{
  const start={...from,y:1.681};
  let highest=0;
  const range=HOME_SLEEP.duration-HOME_SLEEP.stand;
  for(let i=0;i<=10;i++){
    const ratio=i/10,t=HOME_SLEEP.lying*ratio;
    const packet=receiveHomeActivity(null,{key:'sleep',seq:8,elapsed:t},10000);
    const remote=remoteHomeActivityFrame(packet,10000);
    const frame=local(t),r=local(remote.elapsed);
    assert.ok(Math.abs(frame.lean-r.lean)<1e-6);
    const rising=local(HOME_SLEEP.stand+range*(1-ratio));
    assert.ok(rising.waking);
    if(i>1&&i<9)assert.notEqual(frame.lean,rising.lean);
    const camera=homeBedEye(frame,start,0,-.1);
    highest=Math.max(camera.eye.y,highest);
  }
  assert(highest<=start.y+.0001);
  assert.equal(sleepFrame(HOME_SLEEP.black).blink,1);
  assert.equal(sleepFrame(HOME_SLEEP.open).blink,0);
  const end=homeBedEye(local(HOME_SLEEP.duration),start,0,-.1);
  assert.deepEqual(end.eye,start);
  assert.equal(end.pitch,-.1);
});

test('sleep and wake keep one continuous heading even when entering from behind the bed',()=>{
  for(const yaw of [0,Math.PI/2,Math.PI*.59,Math.PI,.3-Math.PI,-Math.PI/2,Math.PI*8+.3]){
    const start={...from,y:1.681};
    let lastYaw=yaw;
    for(let t=0;t<=HOME_SLEEP.duration;t+=.007){
      const f=homeBedMotion(t,HOME_SLEEP,bed,from,yaw);
      const look=homeBedEye(f,start,yaw,.11);
      assert.ok(Math.abs(look.yaw-lastYaw)<.09,'no wrap or sudden backwards jump on the way up');
      assert.ok(Math.abs(look.yaw-f.yaw)<1e-8,'camera and actor use the same heading');
      lastYaw=look.yaw;
    }
    const finish=homeBedEye(homeBedMotion(HOME_SLEEP.duration,HOME_SLEEP,bed,from,yaw),start,yaw,.11);
    assert.equal(finish.yaw,yaw);
    assert.equal(finish.pitch,.11);
  }
});

test('real playable and legacy rigs rest face up with straight legs in their own lanes', {skip:!process.env.SON_CIKIS_CHARACTER_ASSETS&&!process.env.QUATERNIUS_PLAYER_TEST_ASSETS},async()=>{
  const {createHomeBedRig}=await import('../son-cikis/home-bed-motion.mjs');
  const {readFile}=await import('node:fs/promises');
  const {resolve}=await import('node:path');
  const {pathToFileURL}=await import('node:url');
  const dep=process.env.THREE_MODULE_DIR;
  const T=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
  const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
  const native=process.env.QUATERNIUS_PLAYER_TEST_ASSETS,legacy=process.env.SON_CIKIS_CHARACTER_ASSETS;
  const characters=[...(legacy?['gas-attendant-f','office-worker','trucker'].map(id=>[id,legacy,false]):[]),
    ...(native?['quaternius-female','quaternius-male'].map(id=>[id,native,true]):[])];
  for(const [character,dir,playable] of characters){
    const buf=await readFile(resolve(dir,character+'.glb'));
    const jsonEnd=20+buf.readUInt32LE(12);
    const gltf=JSON.parse(buf.subarray(20,jsonEnd));
    for(const p of ['images','textures','samplers'])delete gltf[p];
    for(const material of gltf.materials)for(const params of [material,material.pbrMetallicRoughness||{}])
      for(const key of Object.keys(params))if(key.endsWith('Texture'))delete params[key];
    const str=JSON.stringify(gltf),json=Buffer.from(str.padEnd(Math.ceil(str.length/4)*4,' '));
    const header=Buffer.from(buf.subarray(0,20)),binary=buf.subarray(jsonEnd);
    header.writeUInt32LE(json.length+20+binary.length,8);header.writeUInt32LE(json.length,12);
    const glb=Buffer.concat([header,json,binary]);
    let asset=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
    if(playable){
      const {prepareQuaterniusPlayerRig}=await import('../son-cikis/quaternius-player-rig.mjs');
      asset=prepareQuaterniusPlayerRig(T,asset,{height:1.73});
      asset.scene.userData.playableQuaternius=true;
    }
    const {scene:actor,animations}=asset;
    const group=new T.Group();group.add(actor);actor.rotation.y=Math.PI;
    group.position.set(from.x,from.y,from.z);
    const boneMap={};
    actor.traverse(b=>{if(b.isBone)boneMap[b.name.toLowerCase().replace('mixamorig','')]=b;});
    const mapped={hips:boneMap.hips,spine:boneMap.spine,spine1:boneMap.spine1,head:boneMap.head};
    for(const side of ['left','right'])for(const key of ['UpLeg','Leg','Foot','Arm','ForeArm','Hand'])mapped[side+key]=boneMap[(side+key).toLowerCase()];
    const clip=animations.find(a=>/idle$/i.test(a.name)),mixer=new T.AnimationMixer(actor);
    mixer.clipAction(clip).play();mixer.setTime(.27);
    const driver=createHomeBedRig(T,()=>mapped), hips=()=>mapped.hips.getWorldPosition(new T.Vector3()),
      head=()=>boneMap.head.getWorldPosition(new T.Vector3());
    // Simulate a strong inherited avatar-head look; a sleeping playable
    // head must still face up, then restore this mixer state on exit.
    if(playable)boneMap.head.rotateY(.73);
    const before=hips(),headBefore=boneMap.head.quaternion.clone();
    for(let i=0;i<=120;i++){
      const t=i*.057, f=local(t);
      driver.apply(actor,f);actor.updateMatrixWorld(true);
      const h=hips(),g=head();
      assert(h.y<=before.y+.061,character+' hips should never launch upward');
      const kneeAngles=[],boots=[];
      for(const side of ['left','right']){
        const where=(part)=>boneMap[side+part].getWorldPosition(new T.Vector3());
        const thigh=where('upleg'),knee=where('leg'),ankle=where('foot'),toe=where('toebase');
        kneeAngles.push(knee.clone().sub(thigh).angleTo(ankle.clone().sub(knee))*180/Math.PI);
        boots.push({thigh,knee,ankle,toe:toe.sub(ankle).normalize()});
      }
      if(f.t>.56&&f.t<.94){
        assert(kneeAngles.every(deg=>deg<106),character+' avoids the old reversed knee fold during the swing');
      }
      if(t>1.62&&t<HOME_SLEEP.stand){
        assert(Math.abs(h.y-f.pivot.y)<.002);
        assert(g.z<h.z-.42&&g.y<.81);
        assert(Math.abs(g.x-bed.x)<.18);
        assert(new T.Vector3(0,0,1).applyQuaternion(boneMap.head.getWorldQuaternion(new T.Quaternion())).y>.90,
          character+' face points up, never toward the mattress');
        assert(boots[0].ankle.x-boots[1].ankle.x>.11,character+' left ankle stays on its thigh side');
        assert(boots[0].knee.x-boots[1].knee.x>.11,character+' knees do not cross');
        assert(kneeAngles.every(deg=>deg<12),character+' both knees rest nearly straight');
        for(const {thigh,ankle,toe} of boots){
          assert(Math.abs(ankle.x-thigh.x)<.05);
          assert(ankle.z>h.z+.32&&ankle.y>.43);
          assert(toe.y>.76&&toe.z>0&&Math.abs(toe.x)<.18,character+' toes point up and slightly toward bed foot');
        }
      }
      driver.restore(actor);
      assert(hips().distanceTo(before)<1e-5);
      assert(boneMap.head.quaternion.angleTo(headBefore)<1e-5);
    }
  }
});

test('office chair loads hips after the approach and unloads them before stepping away',()=>{
 const enter=[0,.25,.6,1].map(p=>depotChairMotion(p));
 assert.equal(enter[0].seat,0);assert.equal(enter[1].seat,0);
 assert(enter[1].stance>.5);
 assert(enter[2].seat>.25&&enter[2].brace>.75);
 assert.equal(enter[3].seat,1);
 const lift=[0,.33,.65,1].map(p=>depotChairMotion(p,true));
 assert.equal(lift[0].seat,1);
 assert(lift[1].brace>.9&&lift[1].step===0);
 assert(lift[2].seat<.23&&lift[2].stance===1);
 assert.equal(lift[3].seat,0);assert.equal(lift[3].stance,0);
});
