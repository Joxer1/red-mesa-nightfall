import {COLLAPSE_BONES,COLLAPSE_TRACKS,COLLAPSE_RIGS} from './stink-collapse-motion-data.mjs?v=1';
// Author-animated pose samples from the CC0 Quaternius library, retargeted
// offline. At runtime only 22 quaternion interpolations and one root lift;
// no new model, skin or animation mixer. Same phase on every client.
export const COLLAPSE_TIMING=Object.freeze({fall:1800,impact:930,rest:650,bridge:350,rise:1600,finish:300});
const clamp=(x)=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const decoded=new Map(),stride=3+4*COLLAPSE_BONES.length;
function samples(phase){
 if(decoded.has(phase))return decoded.get(phase);
 const t=COLLAPSE_TRACKS[phase],raw=atob(t.data),view=new DataView(Uint8Array.from(raw,x=>x.charCodeAt(0)).buffer);
 const vals=new Float32Array(view.byteLength/2);
 for(let i=0;i<vals.length;i++)vals[i]=view.getInt16(i*2,true)/32767;
 const offset=phase==='fall'?0:phase==='bridge'?COLLAPSE_TRACKS.fall.count:COLLAPSE_TRACKS.fall.count+COLLAPSE_TRACKS.bridge.count;
 const out={vals,count:t.count,offset};decoded.set(phase,out);return out;
}
export const collapseTrackInfo=Object.freeze(Object.fromEntries(Object.entries(COLLAPSE_TRACKS).map(([k,v])=>[k,v.count])));
export const collapseModels=Object.freeze(Object.keys(COLLAPSE_RIGS));
export function collapseMotionFrame(age,fallAt,lethal){
 if(age<fallAt)return null;
 const d=age-fallAt,t=COLLAPSE_TIMING;
 if(d<t.fall)return {phase:'fall',progress:clamp(d/t.fall),weight:smooth(d/220),down:d>=t.impact};
 if(lethal||d<t.fall+t.rest)return {phase:'fall',progress:1,weight:1,down:true};
 const up=d-t.fall-t.rest;
 if(up<t.bridge)return {phase:'bridge',progress:clamp(up/t.bridge),weight:1,down:false};
 if(up<t.bridge+t.rise)return {phase:'rise',progress:clamp((up-t.bridge)/t.rise),weight:1,down:false};
 return {phase:'rise',progress:1,weight:1-smooth((up-t.bridge-t.rise)/t.finish),down:false};
}
export function applyStinkCollapseMotion(T,rig,bones,frame,groundAt=null,modelId=null){
 if(!rig||!bones?.hips||!frame||frame.weight<=.001)return false;
 const s=samples(frame.phase),f=clamp(frame.progress)*(s.count-1),i=Math.floor(f),j=Math.min(s.count-1,i+1),u=f-i;
 const a=i*stride,b=j*stride,read=k=>s.vals[a+k]+(s.vals[b+k]-s.vals[a+k])*u;
 const model=COLLAPSE_RIGS[modelId]||COLLAPSE_RIGS[rig.userData?.characterId]||COLLAPSE_RIGS['office-worker'];
 const scale=model.hip[1],w=clamp(frame.weight);
 bones.hips.position.lerp(new T.Vector3(model.hip[0]+read(0)*scale,model.hip[1]+read(1)*scale,model.hip[2]+read(2)*scale),w);
 const qa=new T.Quaternion(),qb=new T.Quaternion();
 for(let k=0;k<COLLAPSE_BONES.length;k++){
  const joint=bones[COLLAPSE_BONES[k]],o=3+4*k;if(!joint)continue;
  qa.fromArray(s.vals,a+o).normalize();qb.fromArray(s.vals,b+o).normalize();qa.slerp(qb,u);
  joint.quaternion.slerp(qa,w);
 }
 // Exact per-rig precomputed skinned-mesh ground correction. Terrain hill
 // rise is sampled only at the horizontal contact points of the final pose.
 const c=(model.floor[s.offset+i]+(model.floor[s.offset+j]-model.floor[s.offset+i])*u)/1000;
 let dy=(c-(rig.userData?.characterGroundOffsetY||0))*w;
 if(groundAt){
  rig.updateWorldMatrix(true,true);
  const origin=rig.getWorldPosition(new T.Vector3()),floor=groundAt(origin.x,origin.z);
  if(Number.isFinite(floor)){
   let higher=0;const p=new T.Vector3();
   for(const tag of ['hips','head','leftfoot','rightfoot','lefthand','righthand'])if(bones[tag]){
    bones[tag].getWorldPosition(p);const y=groundAt(p.x,p.z);
    if(Number.isFinite(y))higher=Math.max(higher,Math.min(.35,y-floor));
   }
   dy+=higher*w;
  }
 }
 rig.position.y+=dy;
 return true;
}
