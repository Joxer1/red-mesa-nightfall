import assert from 'node:assert/strict';
import test from 'node:test';
import {HOME_SLEEP,sleepFrame,remoteHomeActivityFrame,receiveHomeActivity} from '../son-cikis/station-home.mjs';
import {homeBedMotion,homeBedEye} from '../son-cikis/home-bed-motion.mjs';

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
  assert(local(1.07).feet[0].y>local(1.07).feet[1].y,'asymmetric swing');
  for(let i=0;i<100;i++){
    const f=local(HOME_SLEEP.lying*i/100);
    assert(f.lean<=Math.PI/2+.001&&Math.abs(f.asym)<.21);
    assert(f.pivot.y>=bed.mattress&&f.pivot.y<=bed.mattress+.281);
    assert(f.feet.every(p=>p.y>from.y));
  }
});
test('local eye and observer sample the same shape through fade and a reversible wake',()=>{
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
    assert.ok(Math.abs(frame.lean-rising.lean)<1e-6);
    const camera=homeBedEye(frame,start,0,-.1);
    highest=Math.max(camera.eye.y,highest);
  }
  assert(highest<=start.y+.0001);
  assert.equal(sleepFrame(HOME_SLEEP.black).blink,1);
  assert.equal(sleepFrame(HOME_SLEEP.open).blink,0);
  const end=homeBedEye(local(HOME_SLEEP.duration),start,0,-.1);
  assert.deepEqual(end.eye,{x:bed.edge+.48,y:from.y+1.66,z:bed.hipZ});
  assert.equal(end.pitch,0);
});

test('actual Poly Molly hips, head and boots stay near the mattress instead of flying', {skip:!process.env.SON_CIKIS_CHARACTER_ASSETS},async()=>{
  const {createHomeBedRig}=await import('../son-cikis/home-bed-motion.mjs');
  const {readFile,readdir}=await import('node:fs/promises');
  const {mountFirstPersonBody}=await import('../son-cikis/local-player-body.mjs');
  const {resolve}=await import('node:path');
  const {pathToFileURL}=await import('node:url');
  const dep=process.env.THREE_MODULE_DIR;
  const T=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
  const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
  const mode=process.env.SON_CIKIS_ALL_BED_MODELS;
  const chars=mode?(await readdir(process.env.SON_CIKIS_CHARACTER_ASSETS)).filter(x=>x.endsWith('.glb')).map(x=>x.slice(0,-4)):
    ['gas-attendant-f','office-worker','trucker'];
  for(const character of chars){
    const buf=await readFile(resolve(process.env.SON_CIKIS_CHARACTER_ASSETS,character+'.glb'));
    const jsonEnd=20+buf.readUInt32LE(12);
    const gltf=JSON.parse(buf.subarray(20,jsonEnd));
    for(const p of ['images','textures','samplers'])delete gltf[p];
    for(const material of gltf.materials)for(const params of [material,material.pbrMetallicRoughness||{}])
      for(const key of Object.keys(params))if(key.endsWith('Texture'))delete params[key];
    const str=JSON.stringify(gltf),json=Buffer.from(str.padEnd(Math.ceil(str.length/4)*4,' '));
    const header=Buffer.from(buf.subarray(0,20)),binary=buf.subarray(jsonEnd);
    header.writeUInt32LE(json.length+20+binary.length,8);header.writeUInt32LE(json.length,12);
    const glb=Buffer.concat([header,json,binary]);
    const {scene:actor,animations}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
    const group=new T.Group();group.add(actor);actor.rotation.y=Math.PI;
    group.position.set(from.x,from.y,from.z);
    const boneMap={};
    actor.traverse(b=>{if(b.isBone)boneMap[b.name.toLowerCase().replace('mixamorig','')]=b;});
    const mapped={hips:boneMap.hips,spine:boneMap.spine,spine1:boneMap.spine1,neck:boneMap.neck,head:boneMap.head};
    for(const side of ['left','right'])for(const key of ['UpLeg','Leg','Foot','Arm','ForeArm','Hand'])mapped[side+key]=boneMap[(side+key).toLowerCase()];
    const clip=animations.find(a=>a.name==='idle'),mixer=new T.AnimationMixer(actor);
    mixer.clipAction(clip).play();mixer.setTime(.27);
    const driver=createHomeBedRig(T,()=>mapped), hips=()=>mapped.hips.getWorldPosition(new T.Vector3()),
      head=()=>boneMap.head.getWorldPosition(new T.Vector3());
    // Inspect actual mesh visibility separately from a remote clone. The
    // game never sends the local first-person mesh mask to peers.
    const localAvatar=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
    const mask=mountFirstPersonBody(T,localAvatar.scene);
    mask.pose({visible:true});
    mask.setBedView(true);
    const part=(root,name)=>{let obj;root.traverse(n=>{if(n.isMesh&&n.name===name)obj=n;});return obj;};
    for(const partName of ['chest','upperChest','head','upperArm_L']){
      assert.equal(part(localAvatar.scene,partName)?.visible,false,character+' local '+partName);
      assert.equal(part(actor,partName)?.visible,true,character+' remote '+partName);
    }
    assert.equal(part(localAvatar.scene,'foot_L')?.visible,true);
    mask.restore();
    assert.equal(part(localAvatar.scene,'chest')?.visible,true);
    assert.equal(part(localAvatar.scene,'head')?.visible,false);
    const localGroup=new T.Group();localGroup.position.copy(group.position);
    localGroup.add(localAvatar.scene);localAvatar.scene.rotation.y=Math.PI;
    const localBones={};
    localAvatar.scene.traverse(n=>{if(n.isBone)localBones[n.name]=n;});
    const localMap=Object.fromEntries(Object.entries(mapped).map(([name,b])=>[name,b&&localBones[b.name]]));
    const localMixer=new T.AnimationMixer(localAvatar.scene);
    localMixer.clipAction(localAvatar.animations.find(a=>a.name==='idle')).play();localMixer.setTime(.27);
    const localDriver=createHomeBedRig(T,()=>localMap);

    function checkRestPose(model,bones){
      model.updateWorldMatrix(true,false);model.updateMatrixWorld(true);
      const minY=name=>new T.Box3().setFromObject(part(model,name),true).min.y;
      const torso=Math.min(minY('hips'),minY('chest'),minY('upperChest'));
      assert(Math.abs(torso-bed.mattress)<.015,character+' torso supported by blanket');
      const p=(side,j)=>bones[side+j].getWorldPosition(new T.Vector3());
      const center=bones.hips.getWorldPosition(new T.Vector3());
      assert(p('left','Foot').x-center.x>.060&&p('right','Foot').x-center.x<-.060,character+' ankles are never crossed');
      for(const [side,mesh] of [['left','L'],['right','R']]){
        const sideSign=side==='left'?1:-1;
        for(const limb of ['Hand','ForeArm']){
          const offset=(p(side,limb).x-center.x)*sideSign;
          assert(offset>.19,character+' '+side+limb+' stays outside the torso');
        }
        const a=p(side,'UpLeg'),k=p(side,'Leg'),boot=p(side,'Foot');
        const kneeAngle=k.clone().sub(a).angleTo(boot.clone().sub(k))*180/Math.PI;
        assert(kneeAngle<13,character+' knee bends only slightly while resting');
        const heelY=minY('foot_'+mesh);
        assert(heelY-bed.mattress>-.018&&heelY-bed.mattress<.019,character+' visible heel rests on the blanket');
        assert(boot.z>center.z+.48,character+' ankle toward the footboard');
      }
      const skull=bones.head.getWorldPosition(new T.Vector3());
      assert(Math.abs(skull.y-(bed.pillowY+.128))<.024,character+' neck supported by the pillow height');
    }
    const before=hips(),standingRotation=actor.rotation.toArray();
    const headRest=mapped.head.quaternion.clone(),neckRest=mapped.neck.quaternion.clone(),headPosition=mapped.head.position.clone();
    let previousHip=null;
    for(let i=0;i<=120;i++){
      const t=i*.057, f=local(t);
      driver.apply(actor,f,{headYaw:1.1,headPitch:-.24});actor.updateMatrixWorld(true);
      const h=hips(),g=head();
      assert(h.y<=Math.max(before.y+.061,bed.mattress+.29),character+' hips should never launch upward');
      if(previousHip)assert(Math.abs(h.y-previousHip.y)<.12,character+' hip height jumped');
      previousHip=h;
      if(t>1.62&&t<HOME_SLEEP.stand){
        assert(h.y>=bed.mattress+.075&&h.y<=f.pivot.y+.02);
        assert(g.z<h.z-.25&&g.y<.89,character+' head stays at the pillow');
        assert(Math.abs(g.x-bed.x)<.18);
        for(const side of ['left','right']){
          const foot=mapped[side+'Foot'].getWorldPosition(new T.Vector3());
          assert(foot.z>h.z+.32&&foot.y>.43);
        }
      }
      if(i===42){
        checkRestPose(actor,mapped);
        // The local mask does not change the pose contacts anybody sees.
        localDriver.apply(localAvatar.scene,f,{local:true});
        checkRestPose(localAvatar.scene,localMap);
        assert(localMap.head.getWorldPosition(new T.Vector3()).distanceTo(g)<.001);
        localDriver.restore(localAvatar.scene);
      }
      driver.restore(actor);
      assert.deepEqual(actor.rotation.toArray(),standingRotation,character+" restores the original upright yaw axes");
      assert(hips().distanceTo(before)<1e-5);
      assert(mapped.head.quaternion.angleTo(headRest)<1e-6);
      assert(mapped.head.position.distanceTo(headPosition)<1e-6);
      assert(mapped.neck.quaternion.angleTo(neckRest)<1e-6);
    }
  }
});

test('wake faces into the room without returning to the original backwards or downward aim',()=>{
  const start={...from,y:1.681};
  const diff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
  const tolerance=1e-11;
  for(let deg=-180;deg<=180;deg+=3)for(const headDeg of [-74,-35,0,35,74]){
    const bodyYaw=deg*Math.PI/180,headYaw=headDeg*Math.PI/180;
    const viewYaw=Math.atan2(Math.sin(bodyYaw+headYaw),Math.cos(bodyYaw+headYaw));
    let last=null;
    for(let i=0;i<=120;i++){
      const t=HOME_SLEEP.stand+(HOME_SLEEP.duration-HOME_SLEEP.stand)*i/120;
      const body=homeBedMotion(t,HOME_SLEEP,bed,from,bodyYaw);
      const camera=homeBedEye(body,start,viewYaw,-.26);
      assert(Math.abs(diff(camera.yaw,body.yaw))<tolerance);
      if(last)assert(Math.abs(diff(camera.yaw,last.yaw))<.18,'camera spun in a single frame');
      last=camera;
    }
    assert(Math.abs(diff(last.yaw,-Math.PI/2))<tolerance);
    assert.equal(last.pitch,0);
    assert(last.eye.x>bed.edge+.29);
  }
});

test('observer holds the upright bed exit while waiting for the standing packet',()=>{
  const packet=receiveHomeActivity(null,{key:'sleep',seq:2,elapsed:6.85},10000);
  const hold=remoteHomeActivityFrame(packet,10400);
  assert.equal(hold.key,'sleep');
  assert.ok(hold.elapsed<HOME_SLEEP.duration,'relay must carry a valid elapsed time');
  const exit=local(hold.elapsed);
  assert.ok(Math.abs(exit.root.x-(bed.edge+.48))<.001);
  assert.equal(exit.lean,0);
  assert.equal(remoteHomeActivityFrame(packet,11801),null,'stale actions still expire');
  assert.equal(remoteHomeActivityFrame(receiveHomeActivity(packet,null,10500),10500),null);
});
