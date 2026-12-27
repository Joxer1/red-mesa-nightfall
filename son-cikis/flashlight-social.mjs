// Host-only reaction policy; guests consume bounded visual snapshots.
const REACTIONS=Object.freeze(['ignore','counter','call','attack']);
export const FLASHLIGHT_SOCIAL_TIMING=Object.freeze({
  gap:360,counterAt:850,counterFor:3250,counterCooldown:8000,
  callAt:1950,callFor:2750,callCooldown:23000,
  attackWindow:3200,attackCooldown:7500
});
const T=FLASHLIGHT_SOCIAL_TIMING,MAX_ACTORS=48;
const actorId=s=>typeof s==='string'&&/^[a-zA-Z0-9_:#.-]{1,96}$/.test(s);
const targetId=s=>typeof s==='string'&&/^[a-zA-Z0-9_:-]{1,96}$/.test(s);
const validMode=m=>typeof m==='string'&&REACTIONS.includes(m);
const lifetimes={counter:T.counterFor,call:T.callFor};
function mix(key,salt){
  let n=salt^2166136261;
  for(let i=0;i<key.length;i++)n=Math.imul(n^key.charCodeAt(i),16777619);
  n=Math.imul(n^(n>>>16),0x85ebca6b);
  n=Math.imul(n^(n>>>13),0xc2b2ae35);
  return ((n^(n>>>16))>>>0)/4294967296;
}
function reactionFrom(value){
  return value<.34?'ignore':value<.63?'counter':value<.80?'call':'attack';
}
export function createFlashlightSocial({random=Math.random,chooseMode}={}){
  const locks=new Map(),cooldowns=new Map(),actors=new Map();
  const roll=()=>Math.floor(Math.max(0,Math.min(.999999,Number(random())||0))*4294967296);
  let salt=roll();
  function mode(key){
    if(!actorId(key))return 'ignore';
    const forced=chooseMode?.(key);
    return validMode(forced)?forced:reactionFrom(mix(key,salt));
  }
  function currentActors(now){
    return Array.from(actors,([key,event])=>({
      key,target:event.target,mode:event.mode,remaining:event.until-now,
      age:lifetimes[event.mode]-(event.until-now)
    })).filter(event=>event.remaining>0).slice(0,MAX_ACTORS);
  }
  return {
    mode,
    tick(now,hits,opts={}){
      const attacks=new Map(),calls=[],counters=[];
      const allowCall=opts.allowCall||(()=>true),allowCounter=opts.allowCounter||(()=>true);
      const paceFor=typeof opts.paceFor==='function'?opts.paceFor:()=>1;
      const chargedQueue=typeof opts.chargedQueue==='function'?opts.chargedQueue:()=>false;
      if(!Number.isFinite(now))return {attacks,calls,counters};
      for(const [key,until] of cooldowns)if(now>=until)cooldowns.delete(key);
      for(const [key,event] of actors)if(now>=event.until)actors.delete(key);
      for(const [key,lock] of locks)if(now-lock.last>T.gap)locks.delete(key);
      if(!hits||typeof hits[Symbol.iterator]!=='function')return {attacks,calls,counters};
      for(const [key,target] of hits){
        if(!actorId(key)||!targetId(target))continue;
        const queue=chargedQueue(key),chosen=mode(key);
        // A completed queue ring always gets an existing seated reaction.
        // Ignore and reach-limited fist modes map to a harmless counterlight.
        const reaction=queue&&chosen!=='call'?'counter':chosen;
        if(reaction==='ignore')continue;
        let lock=locks.get(key);
        if(!lock){
          if(locks.size>=MAX_ACTORS)continue;
          lock={target,last:now,start:now,done:false,attack:false};locks.set(key,lock);
        }
        lock.last=now;
        if(lock.target!==target){
          if(lock.done)continue;
          lock.target=target;lock.start=now;
        }
        if(reaction==='attack'){
          if(!lock.done){
            lock.done=true;
            if(!cooldowns.has(key)){
              lock.attack=true;cooldowns.set(key,now+T.attackCooldown);
            }
          }
          // Preserve the game's existing attack checks and windup, but do not
          // keep feeding the attack detector for the entire exposure.
          if(lock.attack&&now-lock.start<=T.attackWindow)attacks.set(key,target);
          continue;
        }
        if(lock.done||cooldowns.has(key))continue;
        const counter=reaction==='counter';
        if(!queue&&now-lock.start<(counter?T.counterAt:T.callAt)*Math.max(.4,Math.min(1,Number(paceFor(key))||1)))continue;
        lock.done=true;
        cooldowns.set(key,now+(counter?T.counterCooldown:T.callCooldown));
        if(!(counter?allowCounter:allowCall)(key,target))continue;
        if(actors.size>=MAX_ACTORS)actors.delete(actors.keys().next().value);
        actors.set(key,{target,mode:reaction,until:now+lifetimes[reaction]});
        (counter?counters:calls).push({key,target});
      }
      return {attacks,calls,counters};
    },
    snapshot(now){return {actors:Number.isFinite(now)?currentActors(now):[]};},
    reset(){locks.clear();cooldowns.clear();actors.clear();salt=roll();}
  };
}
export function readFlashlightSocialPacket(packet){
  const input=Array.isArray(packet?.actors)?packet.actors:[];
  const seen=new Set(),actors=[];
  for(const value of input.slice(0,MAX_ACTORS)){
    const {key,target,mode,remaining}=value||{};
    if(!actorId(key)||!targetId(target)||seen.has(key)||
      (mode!=='counter'&&mode!=='call')||
      !Number.isFinite(remaining)||remaining<=0||remaining>lifetimes[mode])continue;
    actors.push({key,target,mode,remaining,age:lifetimes[mode]-remaining});
    seen.add(key);
  }
  return {actors};
}
