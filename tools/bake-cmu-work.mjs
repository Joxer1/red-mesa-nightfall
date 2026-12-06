// Consumes locally downloaded CMU BVH files. Do not bundle raw capture files.
import {readFileSync,writeFileSync} from 'node:fs';
import * as T from 'three';
import {BVHLoader} from 'three/addons/loaders/BVHLoader.js';
const keys=['Hips','Spine','Spine1','Neck','Head','LeftShoulder','LeftArm','LeftForeArm','RightShoulder','RightArm','RightForeArm','LeftUpLeg','LeftLeg','LeftFoot','RightUpLeg','RightLeg','RightFoot'];
function bake(file,times,baseline,center,path=false){
  const {skeleton,clip}=new BVHLoader().parse(readFileSync(file,'utf8'));
  const b=Object.fromEntries(skeleton.bones.map(j=>[j.name,j]));
  const root=new T.Group();root.add(b.Hips);
  const mixer=new T.AnimationMixer(root),action=mixer.clipAction(clip).play();action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;
  const point=name=>b[name].getWorldPosition(new T.Vector3());
  root.updateMatrixWorld(true);
  const leg=point('LeftUpLeg').distanceTo(point('LeftLeg'))+point('LeftLeg').distanceTo(point('LeftFoot'));
  const at=t=>{mixer.setTime(t);root.updateMatrixWorld(true);};
  at(baseline);
  const base=point('Hips');
  const axis=point('LeftArm').sub(point('RightArm')).setY(0).normalize();
  const yaw=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.atan2(axis.z,axis.x));
  const refs=keys.map(k=>b[k].getWorldQuaternion(new T.Quaternion()).invert());
  const grip=()=>point('LeftHand').lerp(point('RightHand'),.50).sub(point('Hips')).applyQuaternion(yaw).divideScalar(leg);
  const baseGrip=grip();
  return times.map(t=>{
    at(t);
    const h=point('Hips').sub(base).applyQuaternion(yaw).divideScalar(leg);
    if(center){h.x=0;h.z=0;}
    if(path){const hand=grip().sub(baseGrip);return [hand.x,hand.z].map(v=>Math.round(v*8000));}
    const frame=[h.x,h.y,h.z];
    keys.forEach((k,i)=>{
      const q=b[k].getWorldQuaternion(new T.Quaternion()).multiply(refs[i]).premultiply(yaw).multiply(yaw.clone().invert());
      if(q.w<0)q.set(-q.x,-q.y,-q.z,-q.w);
      frame.push(...q.normalize().toArray());
    });
    return frame.map(v=>Math.round(v*8000));
  });
}
const [box,mop,setdown]=process.argv.slice(2);
const frames=(n,f)=>Array.from({length:n},(_,i)=>f(i/(n-1)));
const boxTime=t=>t<=.43?.33+(.805-.33)*t/.43:.805+(1.31-.805)*(t-.43)/.57;
const clips={
  lift:bake(box,frames(31,boxTime),.33,false),
  mop:bake(mop,frames(41,t=>3.45+t*2.23),3.45,true),
  // 115_01 supplies a different waist-bend performance for setting down stock.
  lower:bake(setdown,frames(27,t=>.30+t*.83),.30,false)
};
const mopPath=bake(mop,frames(41,t=>3.45+t*2.23),3.45,true,true);
writeFileSync('son-cikis/cmu-work-motion-data.mjs','// CMU Graphics Lab capture 115_06, 14_13 and 115_01. See CMU-WORK-NOTICE.md.\nexport const workKeys='+JSON.stringify(keys)+';\nexport const workClips='+JSON.stringify(clips)+';\nexport const workMopPath='+JSON.stringify(mopPath)+';\n');
