import {buildPlayerWorkClips} from './player-authored-work-clips.mjs?v=1';
import {buildPlayerLocomotion} from './player-authored-locomotion.mjs?v=1';
// Quaternius Universal Base Characters 60-bone edition. Adapt its rest
// bases to the existing Poly Molly/Mixamo calling conventions without
// changing any vertex, weights, clothing materials, or finger hierarchy.
const CORE={
  pelvis:'Hips',spine_01:'Spine',spine_02:'Spine1',spine_03:'Spine2',neck_01:'Neck',head:'Head'
};
const SIDES={
  clavicle:'Shoulder',upperarm:'Arm',lowerarm:'ForeArm',hand:'Hand',thigh:'UpLeg',
  calf:'Leg',foot:'Foot',ball:'ToeBase',ball_leaf:'Toe_End'
};
const DIGITS={index:'Index',middle:'Middle',ring:'Ring',pinky:'Pinky',thumb:'Thumb'};
const KEY=name=>String(name??'').replace(/^mixamorig[:_]?/i,'').replace(/[^a-z0-9]/gi,'').toLowerCase();
export function quaterniusMixamoName(name){
  const key=String(name).toLowerCase();
  if(Object.hasOwn(CORE,key))return 'mixamorig'+CORE[key];
  const side=key.endsWith('_l')?'Left':key.endsWith('_r')?'Right':null;
  if(!side)return null;
  const part=key.slice(0,-2);
  if(Object.hasOwn(SIDES,part))return 'mixamorig'+side+SIDES[part];
  const finger=/^(thumb|index|middle|ring|pinky)_0([1-4])(?:_leaf)?$/.exec(part);
  return finger?'mixamorig'+side+'Hand'+DIGITS[finger[1]]+finger[2]:null;
}

function snapshotBones(T,scene,{library=false}={}){
  const bones=new Map();
  scene.updateWorldMatrix(true,false);scene.updateMatrixWorld(true);
  scene.traverse(b=>{
    const label=library?quaterniusMixamoName(b.name):b.name;
    if(!label||(!library&&!b.isBone))return;
    bones.set(KEY(label),{bone:b,rotation:b.getWorldQuaternion(new T.Quaternion()),
      parentRotation:b.parent.getWorldQuaternion(new T.Quaternion()),local:b.position.clone(),
      world:b.getWorldPosition(new T.Vector3())});
  });
  return bones;
}

function rebaseBindAxes(T,scene){
  const q=new T.Quaternion(),p=new T.Vector3(),s=new T.Vector3();
  const m=new T.Matrix4(),desired=new Map(),original=new Map(),skins=new Set();
  scene.updateWorldMatrix(true,false);scene.updateMatrixWorld(true);
  scene.traverse(node=>{
    if(node.isSkinnedMesh)skins.add(node.skeleton);
    if(node.isBone){
      original.set(node,node.matrixWorld.clone());
      node.matrixWorld.decompose(p,q,s);
      desired.set(node,new T.Matrix4().compose(p,new T.Quaternion(),s));
      const name=quaterniusMixamoName(node.name);
      if(name)node.name=name;
      else if(/^(hips|spine|neck|head|left|right)/i.test(node.name)&&!/^mixamorig/i.test(node.name))node.name='mixamorig'+node.name;
    }
  });
  scene.traverse(node=>{
    if(!node.isBone)return;
    const parent=desired.get(node.parent)??node.parent.matrixWorld;
    m.copy(parent).invert().multiply(desired.get(node));
    m.decompose(node.position,node.quaternion,node.scale);
    node.updateMatrix();
  });
  scene.updateMatrixWorld(true);
  // Preserve the exact original deformation matrices, including GLTF bind
  // conventions where a mesh carries a non-identity bind transform.
  for(const skin of skins){
    for(const [i,bone] of skin.bones.entries()){
      const old=original.get(bone);if(!old)continue;
      // newBoneMatrix * newInverse must equal oldBoneMatrix * oldInverse.
      const inverse=skin.boneInverses[i];
      m.copy(bone.matrixWorld).invert().multiply(old).multiply(inverse);
      inverse.copy(m);
    }
    skin.update();
  }
}

function legLength(bones){
  const p=bones.get('leftupleg')?.world,k=bones.get('leftleg')?.world,a=bones.get('leftfoot')?.world;
  return p&&k&&a?p.distanceTo(k)+k.distanceTo(a):0;
}

export function retargetQuaterniusClip(T,clip,source,target){
  const tracks=[];
  const prefix=clip.name||'idle';
  const srcLength=legLength(source),dstLength=legLength(target);
  // Signed hip travel should scale, but preserving input distances matters
  // more than matching the longer model's anatomical ratio by 100%.
  const hipScale=srcLength&&dstLength?Math.min(1.23,Math.max(.8,dstLength/srcLength)):1;
  for(const track of clip.tracks){
    const dot=track.name.lastIndexOf('.');
    if(dot<=0)continue;
    const node=track.name.slice(0,dot);
    const key=KEY(quaterniusMixamoName(node)??node),property=track.name.slice(dot+1);
    const from=source.get(key),to=target.get(key);
    if(!from||!to)continue;
    const name=to.bone.name+'.'+property;
    if(property==='quaternion'&&track.getValueSize()===4){
      const values=new Float32Array(track.values.length),a=new T.Quaternion(),prev=new T.Quaternion();
      const left=to.parentRotation.clone().invert().multiply(from.parentRotation);
      const right=from.rotation.clone().invert().multiply(to.rotation);
      for(let k=0;k<values.length;k+=4){
        a.fromArray(track.values,k).premultiply(left).multiply(right).normalize();
        if(k&&prev.dot(a)<0)a.set(-a.x,-a.y,-a.z,-a.w);
        a.toArray(values,k);prev.copy(a);
      }
      tracks.push(new T.QuaternionKeyframeTrack(name,track.times.slice(),values,track.getInterpolation()));
    }else if(property==='position'&&key==='hips'&&track.getValueSize()===3){
      const values=new Float32Array(track.values.length),v=new T.Vector3();
      const convert=to.parentRotation.clone().invert().multiply(from.parentRotation);
      for(let k=0;k<values.length;k+=3)
        v.fromArray(track.values,k).sub(from.local).applyQuaternion(convert).multiplyScalar(hipScale).add(to.local).toArray(values,k);
      tracks.push(new T.VectorKeyframeTrack(name,track.times.slice(),values,track.getInterpolation()));
    }
  }
  return tracks.length?new T.AnimationClip(prefix,clip.duration,tracks,clip.blendMode):null;
}

const REQUIRED=['hips','spine','neck','head','leftarm','rightarm','leftforearm','rightforearm',
  'lefthand','righthand','leftupleg','rightupleg','leftleg','rightleg','leftfoot','rightfoot','lefttoebase','righttoebase'];

const preparedPlayers=new WeakMap();
export function prepareQuaterniusPlayerRig(THREE,gltf,{height=1.73,motions=null}={}){
  if(!gltf?.scene)return null;
  if(preparedPlayers.has(gltf))return preparedPlayers.get(gltf);
  const scene=gltf.scene;
  // Prepare only the loaded asset instance, then clone the prepared scene
  // normally with SkeletonUtils for each player.
  rebaseBindAxes(THREE,scene);
  const target=snapshotBones(THREE,scene);
  if(!REQUIRED.every(k=>target.has(k)))return null;
  const box=new THREE.Box3().setFromObject(scene,true);
  const size=box.getSize(new THREE.Vector3()).y;
  const scale=Number.isFinite(height)&&height>1&&size>.01?height/size:1;
  // Apply the size to a wrapper, not the canonical bone translations. This
  // keeps animation units independent of camera/user-selected eye height.
  const outer=new THREE.Group(),meter=new THREE.Group();
  outer.name='Quaternius player rig';meter.name='Quaternius meter conversion';
  meter.scale.setScalar(scale);scene.position.y-=box.min.y;meter.add(scene);outer.add(meter);
  outer.updateMatrixWorld(true);
  outer.userData.genuineQuaterniusPlayer=true;
  const locomotion=motions?Object.entries(motions).map(([mode,motion])=>{
    const clip=retargetQuaterniusClip(THREE,motion.animations[0],snapshotBones(THREE,motion.scene,{library:true}),target);
    if(!clip)return null;
    clip.name='player-authored-'+mode;
    const hip=clip.tracks.find(track=>track.name==='mixamorigHips.position');
    if(hip)for(let i=0;i<hip.values.length;i+=3){
      hip.values[i]=target.get('hips').local.x;
      hip.values[i+2]=target.get('hips').local.z;
    }
    return clip;
  }):buildPlayerLocomotion(THREE,outer);
  const work=buildPlayerWorkClips(THREE,outer);
  if(locomotion.length!==3||locomotion.some(clip=>!clip)||work.length!==4)return null;
  const prepared={...gltf,scene:outer,animations:[...locomotion,...work]};
  preparedPlayers.set(gltf,prepared);
  return prepared;
}
