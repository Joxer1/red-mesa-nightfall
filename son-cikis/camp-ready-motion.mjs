// Existing authored motion, converted to the native camper rig; see companion credits.
import {CAMP_LIBRARY,CAMP_LIBRARY_BONES} from './assets/station-scenery/camp-motions/camp-library-data.mjs?v=1';
export const CAMP_READY_NAMES=Object.freeze({walk:'camp-library-walk',run:'camp-library-jog',sneak:'camp-library-crouch',
  pickup:'camp-library-pickup',carry:'carry'});
export const CAMP_READY_LIBRARY=CAMP_LIBRARY;
const clamp=n=>Math.max(0,Math.min(1,n));

function createCampClip(THREE,bones,key){
  if(!bones?.hips||CAMP_LIBRARY_BONES.some(name=>!bones[name]))return null;
  const {duration,samples}=CAMP_LIBRARY[key];
  const rest=bones.hips.position;
  const ratio=Math.min(1.2,Math.max(.78,rest.y/.917));
  const tracks=[],times=samples.map((_,i)=>duration*i/(samples.length-1));
  for(const [i,name] of CAMP_LIBRARY_BONES.entries()){
    const b=bones[name],out=[],a=new THREE.Quaternion(),last=new THREE.Quaternion();
    // Use the precise camper sequence, in each target rig's own bind axes.
    for(const row of samples){
      a.fromArray(row,3+i*4).normalize().multiply(b.quaternion);
      if(out.length&&last.dot(a)<0)a.set(-a.x,-a.y,-a.z,-a.w);
      last.copy(a);out.push(a.x,a.y,a.z,a.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(b.name+'.quaternion',times,out));
  }
  // Movement owns horizontal translation; retain only the source's local
  // sway, without a bind-pose jump or accumulated root displacement.
  const first=samples[0],last=samples.at(-1),loop=key!=='pickup';
  const positions=samples.flatMap((p,i)=>{
    const t=i/(samples.length-1);
    const x=loop?p[0]-first[0]-(last[0]-first[0])*t:p[0]-first[0];
    const z=loop?p[2]-first[2]-(last[2]-first[2])*t:p[2]-first[2];
    return [rest.x+x*.0001*ratio,rest.y+p[1]*.0001*ratio,rest.z+z*.0001*ratio];
  });
  tracks.push(new THREE.VectorKeyframeTrack(bones.hips.name+'.position',times,positions));
  return new THREE.AnimationClip(CAMP_READY_NAMES[key],duration,tracks);
}
const buildCamperWalk=new WeakMap();
export function createCampWalkClip(THREE,bones){
  if(!bones?.hips)return null;
  if(buildCamperWalk.has(bones.hips))return buildCamperWalk.get(bones.hips);
  const clip=createCampClip(THREE,bones,'walk');
  if(clip)buildCamperWalk.set(bones.hips,clip);
  return clip;
}

export function installCampReadyMotion(THREE,actor,bones){
  const controller=actor?.userData?.animationController;
  if(!controller||!bones?.hips||controller.campReady)return Boolean(controller?.campReady);
  if(CAMP_LIBRARY_BONES.some(key=>!bones[key]))return false;
  const animations=controller.animations??controller.clips??[];
  const authored=Object.keys(CAMP_LIBRARY).filter(key=>!animations.some(clip=>clip.name===CAMP_READY_NAMES[key]))
    .map(key=>key==='walk'?createCampWalkClip(THREE,bones):createCampClip(THREE,bones,key));
  // Keep the original character asset immutable; the actor owns its clips.
  controller.animations=[...animations,...authored];
  if(controller.clips)controller.clips=controller.animations;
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

export const CAMP_WALK_STRIDE=cadence.walk;
export function sampleSharedCampWalk(action,meters,index=0){
  const span=action?.getClip?.()?.duration;
  if(!(span>0))return false;
  action.time=campReadySample('walk',span,meters,0,index);
  return true;
}
// Real-distance phase, limited to the same maximum footstep rate as the
// player camera. Discontinuous network/cinematic moves never advance it.
export function stepSharedCampWalk(actor,mixer,action,delta,travelOverride){
  if(!actor?.position||!mixer)return;
  const p=actor.position,u=walkPhases.get(actor)??{x:p.x,z:p.z,meters:0,quiet:.28};
  const gap=Number.isFinite(travelOverride)?travelOverride:Math.hypot(p.x-u.x,p.z-u.z);
  const dt=Math.max(0,Math.min(.12,Number(delta)||0));
  u.x=p.x;u.z=p.z;
  walkPhases.set(actor,u);
  if(action&&gap>.0005&&gap<=Math.max(.48,dt*9.1)){
    if(u.quiet>.27)u.meters=.045*CAMP_WALK_STRIDE;
    u.meters=(u.meters+Math.min(gap,dt*3.16*CAMP_WALK_STRIDE*.5))%(CAMP_WALK_STRIDE*128);
    u.quiet=0;
  }else u.quiet+=dt;
  // Compensate for the ensuing mixer advance while leaving cross-fades on
  // their normal clock. This samples the exact same interpolation as campers.
  if(action&&sampleSharedCampWalk(action,u.meters))action.time-=delta*action.getEffectiveTimeScale();
  mixer.update(delta);
}
const walkPhases=new WeakMap();
