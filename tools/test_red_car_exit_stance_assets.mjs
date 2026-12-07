// Verify that the real four seated avatars mirror player body channels without moving their seats or grips.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {poseRedCarExitStance} from '../son-cikis/assets/station-scenery/red-car-exit-stance.mjs';
import {makeRedCarExit,redCarBoardingFrame,RED_CAR_EXIT_MS} from '../son-cikis/assets/station-scenery/red-car-boarding.mjs';
import {redCarExitPosition} from '../son-cikis/player-car.mjs';
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {clone}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/utils/SkeletonUtils.js')):'three/addons/utils/SkeletonUtils.js');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
const clean=bytes=>{
  const end=20+bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,end));
  delete g.images;delete g.textures;delete g.samplers;
  for(const material of g.materials||[]){
    for(const key of Object.keys(material))if(key.endsWith('Texture'))delete material[key];
    for(const key of Object.keys(material.pbrMetallicRoughness||{}))if(key.endsWith('Texture'))delete material.pbrMetallicRoughness[key];
    for(const key of Object.keys(material.extensions||{}))
      for(const inner of Object.keys(material.extensions[key]))if(inner.endsWith('Texture'))delete material.extensions[key][inner];
  }
  const raw=JSON.stringify(g),json=Buffer.from(raw.padEnd((raw.length+3)&~3));
  const header=Buffer.from(bytes.subarray(0,20)),body=bytes.subarray(end);
  header.writeUInt32LE(json.length,12);header.writeUInt32LE(20+json.length+body.length,8);
  const b=Buffer.concat([header,json,body]);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
};
const characterPath=resolve(process.argv[2]||'son-cikis/assets/polymolly/characters');
const load=async path=>new GLTFLoader().parseAsync(clean(await readFile(path)),'');

const V=THREE.Vector3,car={x:11.1,z:14.3,yaw:.91};
const names=['gas-attendant-f','office-worker'];
const shared=await load(join(characterPath,'yard-worker.glb')).catch(()=>null);
for(const name of names){
  const data=await load(join(characterPath,name+'.glb'));
  for(let seat=0;seat<4;seat++){
    const root=new THREE.Group(),avatar=clone(data.scene);root.add(avatar);avatar.rotation.y=Math.PI;
    const b={};avatar.traverse(node=>{
      if(node.isBone)b[node.name.toLowerCase().replace(/^mixamorig:?/,'').replace(/[^a-z0-9]/g,'')]=node;
    });
    const mixer=new THREE.AnimationMixer(avatar);
    const clips=[...(data.animations||[]),...(shared?.animations||[])];
    const idle=clips.find(c=>/idle/i.test(c.name));
    const sit=clips.find(c=>/sit.?desk/i.test(c.name))||clips.find(c=>/sit/i.test(c.name));
    assert.ok(idle,name+' has Idle');
    const make=clip=>clip?mixer.clipAction(clip).play().setEffectiveTimeScale(0):null;
    const a=make(idle),z=make(sit);
    const base=Object.values(b).map(bone=>[bone,bone.position.clone(),bone.quaternion.clone()]);
    const move=makeRedCarExit(car,redCarExitPosition(car,seat,()=>true),seat,'tester',1,0);
    let min=.8, maxError=0,maxDelta=0,old=null,minT=0,maxT=0;
    for(let i=0;i<=100;i++){
      for(const [bone,p,q] of base){bone.position.copy(p);bone.quaternion.copy(q);}
      const t=i/100,f=redCarBoardingFrame(move,car,t*RED_CAR_EXIT_MS);
      a.time=.17*idle.duration;a.setEffectiveWeight(z?1-f.seated:1);
      if(z){z.time=.32*sit.duration;z.setEffectiveWeight(f.seated);}
      mixer.update(0);
      for(const [bone,p,q] of base){p.copy(bone.position);q.copy(bone.quaternion);}
      root.position.set(f.pose.x,0,f.pose.z);root.rotation.y=f.pose.yaw;
      avatar.updateWorldMatrix(true,true);
      const leg=(side)=>[b[side+'upleg'],b[side+'leg'],b[side+'foot']].map(x=>x.getWorldPosition(new V()));
      const length=which=>{const [u,k,foot]=leg(which);return u.distanceTo(k)+k.distanceTo(foot);};
      const lengths=['left','right'].map(length);
      b.spine?.rotateX(f.pitchBody);poseRedCarExitStance(THREE,avatar,b,f);
      for(const [index,side] of ['left','right'].entries())assert.ok(Math.abs(length(side)-lengths[index])<1e-6);
      const foot=(index)=>b[index===0?'leftfoot':'rightfoot'].getWorldPosition(new V());
      const feet=[foot(0),foot(1)];
      const mn=Math.min(...feet.map(v=>v.y));if(mn<min){min=mn;minT=t;}
      const lead=f.side>0?feet[0]:feet[1],trail=f.side>0?feet[1]:feet[0];
      if(t>=.45&&t<=.84)maxError=Math.max(maxError,Math.hypot(lead.x-f.stance.lead.x,lead.z-f.stance.lead.z));
      if(t>=.61&&t<=.84)maxError=Math.max(maxError,Math.hypot(trail.x-f.stance.trail.x,trail.z-f.stance.trail.z));
      if(old){const d=Math.max(old[0].distanceTo(feet[0]),old[1].distanceTo(feet[1]));if(d>maxDelta){maxDelta=d;maxT=t;}}old=feet;
    }
    console.log(name,seat,{min,maxError,maxDelta,minT,maxT,nativeSit:sit?.name??'not provided'});
    assert.ok(min>.03,name+' ankle must stay above road');
    assert.ok(maxError<.035,name+' anchors must be reachable');
    assert.ok(maxDelta<.16,name+' should not teleport feet');
  }
}
