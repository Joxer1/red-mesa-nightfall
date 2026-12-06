import {MOP_RANGES,mopScrubFrame} from './mop-cleaning.mjs?v=cmu1';
const MAX_SPOTS = 32;
const RANGE = 1.75;
const MAX_DRIFT = .65;
const BIN_RANGE = 2.4;
export const CLEANUP_THROW_SECONDS = .60;
export const CLEANUP_MOP_RETURN_SECONDS=10;
const MOP_REACH=1.3;
const TRASH_REACH=.96;
const ACTOR = /^[\w.-]{1,100}$/;
const SPOT = /^[\w.-]{1,40}$/;
const RULES = Object.freeze({ trash: 1.6, mop: 3 });
const clamp = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
const finite = Number.isFinite;
const isId = (value, pattern) => typeof value === 'string' && pattern.test(value);
const hasKind = (value) => typeof value === 'string' && Object.hasOwn(RULES, value);
const validPoint = (p) => p && [p.x,p.y,p.z].every(n => finite(n) && Math.abs(n) <= 10000);
const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const close = (a,b) => validPoint(a) && Math.abs(a.y-b.y)<=1 && dist(a,b)<=(b.kind==='trash'?TRASH_REACH:RANGE);

export function marketCleanupPrompt(kind) {
  return kind === 'mop' ? 'Zemini paspasla' : 'Çöpü topla';
}

export function cleanupActionFrame(action, elapsed) {
  if (!hasKind(action?.kind) || !finite(elapsed)) return null;
  if (action.kind === 'trash' && action.phase === 'carry')
    return {progress:1, bend:0, contact:1, lift:1, carried:true, stroke:0};
  if (action.kind === 'trash' && action.phase === 'dispose') {
    const p = clamp(elapsed / CLEANUP_THROW_SECONDS);
    return {progress:p, bend:0, contact:1-smooth((p-.29)/.06), lift:1,
      carried:p<.34, throw:p>=1?1:clamp((p-.34)/.66), stroke:0};
  }
  const p = clamp(elapsed / RULES[action.kind]);
  if (action.kind === 'trash') {
    return { progress:p, bend: smooth(p/.33)*(1-smooth((p-.54)/.38)),
      contact: smooth((p-.16)/.23)*(1-smooth((p-.8)/.14)),
      lift: smooth((p-.43)/.32), carried: p>=.43, stroke:0 };
  }
  const work = clamp((p-.18)/.66);
  const contact = smooth((p-.1)/.13)*(1-smooth((p-.77)/.23));
  return { ...mopScrubFrame(p), bend:.18*contact, contact, lift:0, carried:false,
    stroke:contact ? Math.sin(work*6*Math.PI)*contact : 0 };
}

// Invalid or absent saves never introduce cleanup into a migrated world. Resuming an
// unfinished onboarding preserves completed spots, never a now-ownerless action.
export function createMarketCleanup({fresh=false, spots=[], saved=null, mopHome=null}={}) {
  const known = new Map();
  for (const s of Array.isArray(spots) ? spots.slice(0, MAX_SPOTS) : []) {
    if (validPoint(s) && isId(s.id,SPOT) && hasKind(s.kind) && !known.has(s.id))
      known.set(s.id,{id:s.id,kind:s.kind,x:s.x,y:s.y,z:s.z});
  }
  const activeWorld = fresh === true || saved?.version===1 && saved.enabled===true;
  const cleaned = new Set(activeWorld && Array.isArray(saved?.cleaned) ?
    saved.cleaned.slice(0, MAX_SPOTS).filter(id => known.has(id)) : []);
  const scrubHome=validPoint(mopHome)?{x:mopHome.x,y:mopHome.y,z:mopHome.z}:null;
  let toolMotion=null;
  let mop=scrubHome?{at:scrubHome,state:'home',owner:null,backAt:0}:null;
  const actions = new Map(), reserved = new Map(), cooldowns = new Map();
  let revision = 0;
  let priorTime = -Infinity;
  function time(now) {
    if (!finite(now)) return null;
    priorTime = Math.max(priorTime,now);
    return priorTime;
  }
  const mayAct = (pose,spot) => close(pose,spot) && (!mop||spot.kind!=='mop'||
    dist(pose,spot)>=MOP_RANGES.near-.08&&dist(pose,spot)<=MOP_RANGES.far+.04) && !pose.busy &&
    !pose.airborne && (pose.speed == null || finite(pose.speed) && pose.speed>=0 && pose.speed<=.8);
  function start(actorId,spotId,pose,now) {
    const spot=known.get(spotId);
    if (!activeWorld || !spot || cleaned.has(spotId) || !isId(actorId,ACTOR)) return {ok:false,reason:'unavailable'};
    if (mop&&((spot.kind==='mop'&&mop.owner!==actorId)||(spot.kind==='trash'&&mop.owner===actorId))) return {ok:false,reason:'mop'};
    if (!mayAct(pose,spot)) return {ok:false,reason:'position'};
    now=time(now);
    if (now===null || actions.has(actorId) || reserved.has(spotId) || (cooldowns.get(actorId)??-Infinity)>now)
      return {ok:false,reason:'busy'};
    const action={actorId,spotId,kind:spot.kind,token:revision+1,started:now,origin:{x:pose.x,y:pose.y,z:pose.z}};
    actions.set(actorId,action);
    reserved.set(spotId,actorId);
    revision++;
    return {ok:true,action:{actorId,spotId,kind:spot.kind,token:action.token,elapsed:0}};
  }
  function beginDispose(actorId, bin, pose, now) {
    const action=actions.get(actorId);
    if (action?.phase!=='carry') return {ok:false,reason:'not-carried'};
    if (!validPoint(bin) || !validPoint(pose) || pose.busy || pose.airborne ||
        Math.abs(pose.y-bin.y)>1.35 || dist(pose,bin)>BIN_RANGE)
      return {ok:false,reason:'position'};
    now=time(now);
    if (now===null) return {ok:false,reason:'position'};
    action.phase='dispose';
    action.bin={x:bin.x,y:bin.y,z:bin.z};
    action.origin={x:pose.x,y:pose.y,z:pose.z};
    action.started=now;
    revision++;
    return {ok:true};
  }
  function homeMop(){
    mop={at:scrubHome,state:'home',owner:null,backAt:0};revision++;
  }
  function useMop(actorId,verb,pose,now){
    if(!mop||!activeWorld||!isId(actorId,ACTOR)||!validPoint(pose)||pose.busy||pose.airborne||
       actions.has(actorId)||(!known.size)||cleaned.size>=known.size&&verb==='take')return false;
    now=time(now);if(now===null)return false;
    const near=target=>dist(pose,target)<MOP_REACH&&Math.abs(pose.y-target.y)<.65;
    if(verb==='take'&&!mop.owner&&near(mop.at)){
      toolMotion={kind:'take',from:{...mop.at},fromState:mop.state,started:now,actorId};
      mop={at:mop.at,state:'held',owner:actorId,backAt:0};revision++;return true;
    }
    if(mop.owner!==actorId)return false;
    if(verb==='return'&&near(scrubHome)){
      toolMotion={kind:'return',from:{x:pose.x,y:pose.y,z:pose.z},yaw:Number(pose.yaw)||0,started:now,actorId};
      homeMop();return true;
    }
    if(verb==='drop'){
      toolMotion={kind:'drop',from:{x:pose.x,y:pose.y,z:pose.z},yaw:Number(pose.yaw)||0,started:now,actorId};
      const drop=pose.dropTarget;
      const at=validPoint(drop)&&dist(pose,drop)<.65&&Math.abs(pose.y-drop.y)<.5?drop:pose;
      mop={at:{x:at.x,y:at.y,z:at.z},yaw:Number(pose.yaw)||0,state:'dropped',owner:null,backAt:now+CLEANUP_MOP_RETURN_SECONDS};
      revision++;return true;
    }
    return false;
  }
  function end(action,now,completed) {
    actions.delete(action.actorId);
    reserved.delete(action.spotId);
    cooldowns.set(action.actorId,now+.35);
    if (completed) cleaned.add(action.spotId);
    revision++;
    return {actorId:action.actorId,spotId:action.spotId,completed};
  }
  function tick(now,getActor) {
    now=time(now);
    if (now===null) return [];
    if(toolMotion&&now-toolMotion.started>1.04)toolMotion=null;
    for (const [actor,expiry] of cooldowns) if (expiry<=now) cooldowns.delete(actor);
    const changes=[];
    if(mop&&(mop.state==='dropped'&&now>=mop.backAt||
      mop.owner&&!validPoint(getActor(mop.owner)))){
      homeMop();changes.push({mop:true});
    }
    for (const action of actions.values()) {
      const pose=getActor(action.actorId);
      const spot=known.get(action.spotId);
      if (action.phase==='carry') {
        if (!validPoint(pose) || pose.busy) changes.push(end(action,now,false));
        continue;
      }
      if (action.phase==='dispose') {
        if (!validPoint(pose) || pose.busy || dist(pose,action.origin)>MAX_DRIFT ||
            Math.abs(pose.y-action.origin.y)>.4) changes.push(end(action,now,false));
        else if (now-action.started>=CLEANUP_THROW_SECONDS) changes.push(end(action,now,true));
        continue;
      }
      if (!mayAct(pose,spot) || dist(pose,action.origin)>(mop&&action.kind==='mop'?.28:MAX_DRIFT) ||
        Math.abs(pose.y-action.origin.y)>.4) {
        changes.push(end(action,now,false));
      } else if (now-action.started>=RULES[action.kind]) {
        if(action.kind==='trash'){
          action.phase='carry';
          revision++;
          changes.push({actorId:action.actorId,spotId:action.spotId,completed:false,pickedUp:true});
        }else changes.push(end(action,now,true));
      }
    }
    return changes;
  }
  function cancel(actorId,now) {
    const action=actions.get(actorId);
    now=time(now);
    const returned=mop?.owner===actorId&&now!==null;
    if(returned)homeMop();
    return action && now!==null ? end(action,now,false) : returned?{mop:true}:null;
  }
  function nearest(pose) {
    if (!activeWorld) return null;
    let best=null, min=Infinity;
    for (const spot of known.values()) if (!cleaned.has(spot.id) && !reserved.has(spot.id) && close(pose,spot)) {
      const distance=dist(pose,spot);
      if (distance<min) { best=spot; min=distance; }
    }
    return best ? {...best} : null;
  }
  const save=()=>({version:1,enabled:activeWorld,cleaned:[...cleaned]});
  function snapshot(now) {
    now=finite(now)?Math.max(priorTime,now):priorTime;
    return {version:1,revision,enabled:activeWorld,
      ...(mop&&activeWorld?{mop:{x:mop.at.x,y:mop.at.y,z:mop.at.z,state:mop.state,owner:mop.owner,
        remaining:mop.state==='dropped'?Math.max(0,mop.backAt-now):0,
        ...(mop.state==='dropped'?{yaw:mop.yaw}:{}),
        ...(toolMotion&&now-toolMotion.started<=1.04?{motion:{kind:toolMotion.kind,from:toolMotion.from,
          fromState:toolMotion.fromState,yaw:toolMotion.yaw,actorId:toolMotion.actorId,age:Math.max(0,now-toolMotion.started)}}:{})}}:{}),
      spots:activeWorld?[...known.values()].map(s=>({...s,clean:cleaned.has(s.id)})):[],
      actions:[...actions.values()].map(a=>({actorId:a.actorId,spotId:a.spotId,kind:a.kind,token:a.token,
        ...(a.kind==='mop'?{origin:a.origin}:{}),...(a.phase?{phase:a.phase}:{}),...(a.bin?{bin:{...a.bin}}:{}),
        elapsed:a.phase==='carry'?RULES.trash:Math.min(a.phase==='dispose'?CLEANUP_THROW_SECONDS:RULES[a.kind],Math.max(0,now-a.started))}))};
  }
  return {start,beginDispose,useMop,tick,cancel,nearest,save,snapshot};
}

// A room snapshot is presentation-only for guests. The host starts/ticks authority
// with its own known player ID and movement state, never a client-supplied position.
export function readMarketCleanup(raw) {
  if (raw?.version!==1 || !Number.isSafeInteger(raw.revision) || raw.revision<0) return null;
  if (raw.enabled!==true) return {version:1,revision:raw.revision,enabled:false,spots:[],actions:[]};
  if (!Array.isArray(raw.spots) || !Array.isArray(raw.actions)) return null;
  const spots=new Map(), actors=new Set(), reserved=new Set();
  const actions=[];
  for (const s of raw.spots.slice(0,MAX_SPOTS)) {
    if (validPoint(s) && isId(s.id,SPOT) && hasKind(s.kind) && !spots.has(s.id)) {
      spots.set(s.id,{id:s.id,kind:s.kind,x:s.x,y:s.y,z:s.z,clean:s.clean===true});
    }
  }
  for (const a of raw.actions.slice(0,MAX_SPOTS)) {
    if (!a || !isId(a.actorId,ACTOR) || !isId(a.spotId,SPOT)) continue;
    const s=spots.get(a.spotId);
    if (!s || s.clean || a.kind!==s.kind || actors.has(a.actorId) || reserved.has(a.spotId) ||
      !Number.isSafeInteger(a.token) || a.token<1 || a.token>raw.revision || !finite(a.elapsed) || a.elapsed<0) continue;
    const phase=a.phase;
    if (phase!==undefined && (s.kind!=='trash' || (phase!=='carry' && phase!=='dispose'))) continue;
    if (phase==='dispose' && !validPoint(a.bin)) continue;
    if(a.origin!==undefined&&(!validPoint(a.origin)||dist(a.origin,s)>RANGE||Math.abs(a.origin.y-s.y)>1))continue;
    if (a.elapsed>(phase==='dispose'?CLEANUP_THROW_SECONDS:RULES[s.kind])) continue;
    actors.add(a.actorId);reserved.add(a.spotId);
    actions.push({actorId:a.actorId,spotId:a.spotId,kind:s.kind,token:a.token,elapsed:a.elapsed,
      ...(a.origin?{origin:{...a.origin}}:{}),...(phase?{phase}:{}),...(phase==='dispose'?{bin:{x:a.bin.x,y:a.bin.y,z:a.bin.z}}:{})});
  }
  const m=raw.mop,kind=m?.state;
  const mop=validPoint(m)&&['home','held','dropped'].includes(kind)&&
    (kind!=='held'||isId(m.owner,ACTOR))?{x:m.x,y:m.y,z:m.z,state:kind,owner:kind==='held'?m.owner:null,
      remaining:kind==='dropped'?Math.min(CLEANUP_MOP_RETURN_SECONDS,Math.max(0,Number(m.remaining)||0)):0,
      ...(kind==='dropped'?{yaw:finite(m.yaw)?m.yaw:0}:{})}:null;
  const motion=m?.motion;
  if(mop&&motion&&['take','return','drop'].includes(motion.kind)&&validPoint(motion.from)&&
      isId(motion.actorId,ACTOR)&&finite(motion.age)&&motion.age>=0&&motion.age<=1.04){
    mop.motion={kind:motion.kind,from:{...motion.from},actorId:motion.actorId,age:motion.age,
      fromState:motion.fromState==='dropped'?'dropped':'home',yaw:finite(motion.yaw)?motion.yaw:0};
  }
  return {version:1,revision:raw.revision,enabled:true,spots:[...spots.values()],actions,...(mop?{mop}:{})};
}

export function syncMarketCleanup(previous, raw, receivedAt) {
  const next=readMarketCleanup(raw);
  if (!next || !finite(receivedAt) || previous && next.revision<previous.revision) return previous;
  if (previous) {
    if (receivedAt<previous.receivedAt) return previous;
    for (const a of next.actions) {
      const old=previous.actions.find(o=>o.actorId===a.actorId && o.spotId===a.spotId && o.token===a.token && o.phase===a.phase);
      if (old) a.elapsed=Math.max(a.elapsed,Math.min(a.phase==='dispose'?CLEANUP_THROW_SECONDS:RULES[a.kind],old.elapsed+receivedAt-previous.receivedAt));
    }
  }
  return {...next,receivedAt};
}
