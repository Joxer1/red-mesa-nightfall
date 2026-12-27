// Independent owners for touch, keyboard and mouse. Only the owner that
// ended is cleared; animation/network cooldowns remain authoritative.
export function createGameInputHolds(){
  const held=new Map();
  return {
    press(source,action,now){if(held.has(source))return false;held.set(source,{action,at:now,next:now});return true;},
    release(source){return held.delete(source);},
    clear(){held.clear();},
    count(action){let n=0;for(const h of held.values())if(!action||h.action===action)n++;return n;},
    active(action){for(const h of held.values())if(h.action===action)return true;return false;},
    due(action,now,delay=0,interval=0){
      let ready=false;
      for(const h of held.values())if(h.action===action&&now>=h.at+delay&&now>=h.next){h.next=now+interval;ready=true;}
      return ready;
    }
  };
}
export function repeatableInteraction(label){
  return ['Ürünü okut','Ürünü rafa yerleştir','Koliden ürün al'].includes(label);
}
