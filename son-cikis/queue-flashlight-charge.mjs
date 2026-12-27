// Host-only visual patience gate for gas-station queue customers.
// Input is the existing validated, visible and best-scoring flashlight target map.
export const QUEUE_FLASHLIGHT_MS=2400;
export const queuedFlashlightDriver=key=>typeof key==='string'&&/^queued-driver:[\w-]+$/.test(key);
const RESPONSE_HOLD_MS=3250, FULL_RING_MS=300, COOLDOWN_MS=24000;
export function createQueueFlashlightCharge({duration=QUEUE_FLASHLIGHT_MS}={}){
  const locks=new Map(),holds=new Map(),cooldowns=new Map();
  const limit=Number.isFinite(duration)&&duration>0?duration:QUEUE_FLASHLIGHT_MS;
  return {
    get active(){return locks.size>0||holds.size>0;},
    focus:key=>locks.get(key)?.target,
    tick(now,hits){
      const meters=new Map(),eligible=new Map(),holding=new Set();
      if(!Number.isFinite(now)){locks.clear();holds.clear();cooldowns.clear();return {meters,eligible,holding};}
      for(const [key,until] of holds)if(now>=until)holds.delete(key);
      for(const [key,until] of cooldowns)if(now>=until)cooldowns.delete(key);
      for(const key of locks.keys())if(!hits.has(key))locks.delete(key);
      for(const [key,target] of hits){
        if(!queuedFlashlightDriver(key)){eligible.set(key,target);continue;}
        let lock=locks.get(key);
        // A lost/changed target or a suspended simulation never accumulates charge.
        if(!lock||lock.target!==target||now<lock.last||now-lock.last>350){
          if(cooldowns.has(key)){locks.delete(key);continue;}
          lock={target,start:now,last:now};locks.set(key,lock);
        }
        lock.last=now;
        const progress=Math.min(1,Math.max(0,(now-lock.start)/limit));
        if(progress>=1&&lock.complete===undefined){
          lock.complete=now;holds.set(key,now+RESPONSE_HOLD_MS);cooldowns.set(key,now+COOLDOWN_MS);
        }
        if(lock.complete===undefined||now-lock.complete<FULL_RING_MS)meters.set(key,Math.round(progress*100)/100);
        if(lock.complete===undefined)holding.add(key);
        if(progress>=1)eligible.set(key,target);
      }
      for(const key of holds.keys())holding.add(key);
      return {meters,eligible,holding};
    },
    reset(){locks.clear();holds.clear();cooldowns.clear();}
  };
}
