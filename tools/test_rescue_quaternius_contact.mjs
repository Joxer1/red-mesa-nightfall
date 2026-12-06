// Asset-backed regression; generate/fetch the game's Poly Molly asset folder as in Pages deploy.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js';
import {makeRescueTransportPlan,sharedRescueFrame,rescueTimings} from '../son-cikis/rescue-transport.mjs';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {readFileSync} from 'node:fs';
import {prepareQuaterniusPlayerRig as prepare} from '../son-cikis/quaternius-player-rig.mjs';
import {prepareQuaterniusPlayerMesh} from '../son-cikis/quaternius-player-mesh.mjs';
import {createRescuePatientPose,createRescuePatientSupport} from '../son-cikis/rescue-stretcher-view.mjs';
import {createRescueRiseRig,rescueRisePose} from '../son-cikis/rescue-rise.mjs';
import {contactTriangle} from '../son-cikis/rig-contact.mjs';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),q=()=>new T.Quaternion();
async function load(file){
  const b=readFileSync(file),original=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)).trim()), at=20+b.readUInt32LE(12);
  original.buffers[0].uri='data:application/octet-stream;base64,'+b.subarray(at+8).toString('base64');
  delete original.images;delete original.textures;
  for(const m of original.materials||[]){
    delete m.normalTexture;delete m.emissiveTexture;delete m.occlusionTexture;
    delete m.pbrMetallicRoughness?.baseColorTexture;delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
  }
  original.extensionsUsed=(original.extensionsUsed||[]).filter(a=>a!=='KHR_materials_pbrSpecularGlossiness');
  return new GLTFLoader().parseAsync(JSON.stringify(original),'');
}
function bonesOf(actor){
  const b={};actor.traverse(o=>{if(o.isBone)b[o.name.toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z]/g,'')]=o;});return b;
}
function swing(bone,child,target,weight){
  const origin=bone.getWorldPosition(v()),d=child.getWorldPosition(v()).sub(origin),w=target.clone().sub(origin);
  const rot=q().setFromUnitVectors(d.normalize(),w.normalize()).multiply(bone.getWorldQuaternion(q())).premultiply(bone.parent.getWorldQuaternion(q()).invert());
  bone.quaternion.slerp(rot,weight);bone.updateWorldMatrix(true,true);
}
function solve(root,up,fore,hand,target,weight=1,side=1,poleLocal=v(side,-.32,.14)){
  const a=up.getWorldPosition(v()),b=fore.getWorldPosition(v()),c=hand.getWorldPosition(v()),ray=target.clone().sub(a),d=ray.length();
  const tri=contactTriangle(a.distanceTo(b),b.distanceTo(c),d);if(!tri)return;
  ray.normalize();const pole=poleLocal.clone().applyQuaternion(root.getWorldQuaternion(q()));
  pole.addScaledVector(ray,-pole.dot(ray)).normalize();
  swing(up,fore,a.clone().addScaledVector(ray,tri.along).addScaledVector(pole,tri.bend),weight);
  swing(fore,hand,a.clone().addScaledVector(ray,tri.distance),weight);
}
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,options){this.type=type;Object.assign(this,options);}};
const femaleSource='gas-attendant-f',maleSource='office-worker';
const transportDir=process.env.RESCUE_ASSETS_DIR??fileURLToPath(new URL('../son-cikis/assets',import.meta.url));
const road={z:18,width:8,y:0},door={x:-6,y:.06,z:-11.52,yaw:0},destination={x:-6,y:.06,z:-13.8};
for(const sex of ['female','male']){
  const avatarPath=transportDir+'/station-scenery/player-avatars/quaternius-'+sex+'.glb';
  const nativePath=transportDir+'/polymolly/characters/'+(sex==='female'?femaleSource:maleSource)+'.glb';
  const available=existsSync(avatarPath)&&existsSync(nativePath);
  test(sex+' rescue mesh stays on floor, stretcher and recovery contact in both viewing hierarchies',{skip:!available},async()=>{
    const model=await load(avatarPath),native=await load(nativePath);
    const a=prepare(T,model,{primary:native,height:1.73});
    assert.ok(prepareQuaterniusPlayerMesh(T,a.scene));
    const clip=a.animations.find(x=>/^idle$/i.test(x.name));assert.ok(clip);
    const avatarLocal=a.scene,avatarRemote=clone(a.scene),remoteGroup=new T.Group();
    remoteGroup.add(avatarRemote);
    const idleRig=actor=>{actor.userData.playableQuaternius=true;const m=new T.AnimationMixer(actor);m.clipAction(clip).play();return m;};
    const baseA=idleRig(avatarLocal),baseB=idleRig(avatarRemote);
    const pat=createRescuePatientPose(T),rise=createRescueRiseRig(T,bonesOf,solve),support=createRescuePatientSupport(T);
    const victim={x:54,y:.07,z:12.4};
    const rescue=makeRescueTransportPlan({victim,road,door,destination,spaceAt:()=>0});
    const packet={source:'dealer',victim,rescue},times=rescueTimings(packet);
    const phases=[['half-way fall',times.first+295],['floor',times.reach+200],['load',times.load+295],
      ['carry',times.carry+200],['unload',times.unload+400],['slide',times.place+900],['lower',times.place+1370],
      ['grounded',times.grounded+30],...[.15,.22,.35,.48,.6,.75,.9,1].map(p=>['get-up '+p,times.getUp+(times.upright-times.getUp)*p])];
    for(const [label,age] of phases){
      const frame=sharedRescueFrame(packet,age),shape=rescueRisePose(frame);
      rise.restore();pat.restore();
      baseA.setTime(clip.duration*.24);baseB.setTime(clip.duration*.24);
      avatarLocal.position.set(frame.position.x,frame.position.y,frame.position.z);
      avatarLocal.rotation.set(-shape.pitch,frame.yaw,-shape.roll,'YXZ');
      remoteGroup.position.copy(avatarLocal.position);
      remoteGroup.rotation.set(shape.pitch,frame.yaw-Math.PI,shape.roll,'YXZ');
      avatarRemote.rotation.y=Math.PI;
      const bones=[],boxes=[];
      for(const [actor,root] of [[avatarLocal,avatarLocal],[avatarRemote,remoteGroup]]){
        root.updateMatrixWorld(true);
        pat.apply(actor,shape.tuck);rise.pose(actor,frame,shape);support.align(actor,root,frame);
        if(rise.braceAfterSupport(actor,frame,shape))support.align(actor,root,frame);
        root.updateMatrixWorld(true);
        const box=new T.Box3().setFromObject(actor,true);
        assert.ok(Math.abs(box.min.y-frame.surfaceY-.005)<.013,label+': skinned support at '+(box.min.y-frame.surfaceY)+' m');
        const b=bonesOf(actor),point=k=>b[k].getWorldPosition(v());
        assert.ok(point('head').distanceTo(point('hips'))>.48,label+': torso not collapsed');
        assert.ok(point('lefthand').distanceTo(point('leftarm'))<.56,label+': no extended bind-pose arm');
        bones.push(['head','hips','leftfoot','rightfoot','lefthand','righthand'].map(point));
        boxes.push(box.min.y);
      }
      assert.ok(bones[0].every((p,i)=>p.distanceTo(bones[1][i])<.002),label+': local and observer use the same contacts');
      assert.ok(Math.abs(boxes[0]-boxes[1])<.002);
    }
  });
}
