// Host-only visual patience gate for gas-station queue customers.
// Input is the existing validated, visible and best-scoring flashlight target map.
export const QUEUE_FLASHLIGHT_MS=2400;
const queued=key=>typeof key==='string'&&/^queued-driver:[\w-]+$/.test(key);
export function createQueueFlashlightCharge({duration=QUEUE_FLASHLIGHT_MS}={}){
  const locks=new Map();
  const limit=Number.isFinite(duration)&&duration>0?duration:QUEUE_FLASHLIGHT_MS;
  return {
    get active(){return locks.size>0;},
    focus:key=>locks.get(key)?.target,
    tick(now,hits){
      const meters=new Map(),eligible=new Map();
      if(!Number.isFinite(now)){locks.clear();return {meters,eligible};}
      for(const key of locks.keys())if(!hits.has(key))locks.delete(key);
      for(const [key,target] of hits){
        if(!queued(key)){eligible.set(key,target);continue;}
        let lock=locks.get(key);
        // A lost/changed target or a suspended simulation never accumulates charge.
        if(!lock||lock.target!==target||now<lock.last||now-lock.last>350){
          lock={target,start:now,last:now};locks.set(key,lock);
        }
        lock.last=now;
        const progress=Math.min(1,Math.max(0,(now-lock.start)/limit));
        meters.set(key,Math.round(progress*100)/100);
        if(progress>=1)eligible.set(key,target);
      }
      return {meters,eligible};
    },
    reset(){locks.clear();}
  };
}
