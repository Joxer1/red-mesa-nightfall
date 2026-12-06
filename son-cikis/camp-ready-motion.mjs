// Existing authored motion, converted to the native camper rig; see companion credits.
import {CAMP_LIBRARY,CAMP_LIBRARY_BONES} from './assets/station-scenery/camp-motions/camp-library-data.mjs?v=1';
export const CAMP_READY_NAMES=Object.freeze({walk:'camp-library-walk',run:'camp-library-jog',sneak:'camp-library-crouch',
  pickup:'camp-library-pickup',carry:'carry'});
export const CAMP_READY_LIBRARY=CAMP_LIBRARY;
const clamp=n=>Math.max(0,Math.min(1,n));

export function installCampReadyMotion(THREE,actor,bones){
  const controller=actor?.userData?.animationController;
  if(!controller||!bones?.hips||controller.campReady)return Boolean(controller?.campReady);
  if(CAMP_LIBRARY_BONES.some(key=>!bones[key]))return false;
  const rest=bones.hips.position;
  const ratio=Math.min(1.2,Math.max(.78,rest.y/.917));
  const authored=Object.entries(CAMP_LIBRARY).map(([key,{duration,samples}])=>{
    const tracks=[], times=samples.map((_,i)=>duration*i/(samples.length-1));
    for(const [i,key] of CAMP_LIBRARY_BONES.entries()){
      const b=bones[key],out=[],a=new THREE.Quaternion(),last=new THREE.Quaternion();
      // The published keyframes use the original rest-relative rotation. Move the
      // result into each of the two Mixamo rigs' own bind joint axes.
      for(const row of samples){
        a.fromArray(row,3+i*4).normalize().multiply(b.quaternion);
        if(out.length&&last.dot(a)<0)a.set(-a.x,-a.y,-a.z,-a.w);
        last.copy(a);out.push(a.x,a.y,a.z,a.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(b.name+'.quaternion',times,out));
    }
    // Gameplay owns horizontal travel. Keep the source weight shifts around
    // the original root; remove any endpoint displacement baked into a loop.
    const first=samples[0],last=samples.at(-1),loop=key!=='pickup';
    const positions=samples.flatMap((p,i)=>{
      const t=i/(samples.length-1);
      const x=loop?p[0]-first[0]-(last[0]-first[0])*t:p[0]-first[0];
      const z=loop?p[2]-first[2]-(last[2]-first[2])*t:p[2]-first[2];
      return [rest.x+x*.0001*ratio,rest.y+p[1]*.0001*ratio,rest.z+z*.0001*ratio];
    });
    tracks.push(new THREE.VectorKeyframeTrack(bones.hips.name+'.position',times,positions));
    return new THREE.AnimationClip(CAMP_READY_NAMES[key],duration,tracks);
  });
  // Never modify the shared character animation list used by avatars or NPCs.
  controller.animations=[...controller.animations,...authored];
  controller.campReady=true;
  return true;
}

export function campPickupProgress(frame,pose,elapsed,index){
  if(index!==0||pose.moving||!Number.isFinite(elapsed))return null;
  if(frame.activity==='hunt-end'&&frame.rabbit&&elapsed>=.08&&elapsed<2.66)
    return clamp((elapsed-.08)/2.58);
  if((frame.activity==='search'||frame.activity==='gather')&&(frame.discovery||pose.carrying)&&elapsed>=.12&&elapsed<3.08)
    return clamp((elapsed-.12)/2.96);
  return null;
}

export function campReadyMode(frame,pose,elapsed,index,enabled=true){
  const pickup=enabled?campPickupProgress(frame,pose,elapsed,index):null;
  if(pickup!==null)return {clip:CAMP_READY_NAMES.pickup,mode:'pickup',pickup};
  if(pose.moving){
    const mode=pose.run?'run':pose.sneak?'sneak':(pose.carrying&&!pose.stowed||pose.gameBag)?'carry':'walk';
    return {clip:enabled?CAMP_READY_NAMES[mode]:pose.run?'run':'walk',mode:enabled?mode:'fallback'};
  }
  return {clip:'idle',mode:'idle'};
}
const cadence=Object.freeze({walk:.94,run:3.2,sneak:.89,carry:.93});
export function campReadySample(mode,span,meters,age,index,pickup){
  if(!(span>0))return 0;
  if(mode==='pickup')return Math.min(span-.00005,span*clamp(pickup??0));
  if(cadence[mode])return ((Math.max(0,meters)/cadence[mode]+(index?.53:.12))%1)*span;
  return (age*.85+index*.31)%span;
}
