import {contactWindow} from './rig-contact.mjs';

export const CHECKOUT_CONTACT=.57;
export const CHECKOUT_SPEECH_RANGE=5;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const valid=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function local(p,c,yaw){
  const x=p.x-c.x,z=p.z-c.z,cf=Math.cos(yaw),s=Math.sin(yaw);
  return {x:x*cf-z*s,z:x*s+z*cf};
}
function world(p,c,yaw){
  const cf=Math.cos(yaw),s=Math.sin(yaw);
  return {x:c.x+p.x*cf+p.z*s,z:c.z-p.x*s+p.z*cf};
}
function dimensions(s){
  return s&&[s.minX,s.maxX,s.minZ,s.maxZ].every(Number.isFinite)&&s.maxX-s.minX>.3&&s.maxZ-s.minZ>.2?s:null;
}
export function checkoutApproachCandidates({queue,counter,surface,yaw,target}={}){
  surface=dimensions(surface);
  if(!valid(queue)||!valid(counter)||!valid(target)||!Number.isFinite(yaw)||!surface)return [];
  const q=local(queue,counter,yaw),t=local(target,counter,yaw);
  const side=q.z>=(surface.minZ+surface.maxZ)*.5?1:-1;
  const x=clamp(t.x,surface.minX+.26,surface.maxX-.26);
  const edge=side===1?surface.maxZ:surface.minZ;
  const out=[];
  for(const [dx,pad] of [[0,.38],[-.22,.38],[.22,.38],[0,.47],[-.37,.43],[.37,.43],[0,.56]]){
    const candidate=world({x:clamp(x+dx,surface.minX+.17,surface.maxX-.17),z:edge+pad*side},counter,yaw);
    if(dist(candidate,target)<=1.04&&!out.some(other=>dist(other,candidate)<.02))out.push(candidate);
  }
  return out;
}
export function checkoutStanceValid({person,queue,counter,surface,yaw}={}){
  surface=dimensions(surface);
  if(!valid(person)||!valid(queue)||!valid(counter)||!Number.isFinite(yaw)||!surface)return false;
  const q=local(queue,counter,yaw),p=local(person,counter,yaw);
  const side=q.z>=(surface.minZ+surface.maxZ)*.5?1:-1;
  const edge=side===1?surface.maxZ:surface.minZ;
  const clearance=(p.z-edge)*side;
  return clearance>=.19&&clearance<=.80&&p.x>=surface.minX-.14&&p.x<=surface.maxX+.14;
}
export function checkoutHandReachable(person,target,max=1.00){
  return valid(person)&&valid(target)&&dist(person,target)<=max;
}
export function checkoutVoiceCanHear(source,listener,clear=()=>true){
  return valid(source)&&valid(listener)&&dist(source,listener)<CHECKOUT_SPEECH_RANGE&&clear(source,listener);
}
export function checkoutPlacePose(t,reachGap=0){
  const reach=contactWindow(t,CHECKOUT_CONTACT,.075);
  const excess=clamp(Number.isFinite(reachGap)?reachGap:0,0,.55);
  return {
    reach,
    drop:reach*(.085+excess*.17),
    forward:reach*(.045+excess*.74),
    pitch:reach*(.16+excess*.36),
    head:-reach*(.06+excess*.16),
  };
}
