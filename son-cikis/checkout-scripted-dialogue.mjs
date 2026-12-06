// Pre-recorded fictional conversations; no camera, microphone or model calls.
import {CHECKOUT_SCRIPTED_CLIPS} from './assets/station-scenery/voices/checkout-scripted-clips.mjs';
const LABELS=Object.freeze({
  'soğuk su':'water',sandviç:'sandwich',kahve:'coffee',çikolata:'chocolate',
  'enerji içeceği':'energy',cips:'chips',bisküvi:'biscuit',soda:'soda',
  süt:'milk',ekmek:'bread',sakız:'gum','özel soğuk kahve':'special-coffee',
  'özel çikolata':'special-chocolate','gurme bisküvi':'gourmet-biscuit',
});
const KINDS=Object.freeze({
  'premium-bottle':'special-coffee','premium-bag':'special-chocolate','premium-box':'gourmet-biscuit',
});
const TOPICS=new Set([...Object.values(LABELS),'basket']);
const normalize=str=>typeof str==='string'?str.toLocaleLowerCase('tr-TR').normalize('NFC')
  .replace(/^\s*\d+\s*[×x]\s*/iu,'').trim():'';
function topicOf(item){
  const label=normalize(item?.label??item);
  if(Object.hasOwn(LABELS,label))return LABELS[label];
  const kind=normalize(item?.kind??item);
  return Object.hasOwn(KINDS,kind)?KINDS[kind]:null;
}
export function checkoutProductTopic(items,seed=''){
  if(!Array.isArray(items)||!items.length)return null;
  const topics=[...new Set(items.slice(0,25).map(topicOf).filter(Boolean))].sort();
  if(!topics.length)return 'basket';
  let hash=2166136261;
  const id=String(seed).slice(0,96);
  for(let i=0;i<id.length;i++)hash=Math.imul(hash^id.charCodeAt(i),16777619);
  // The same order picks the same actual product across all room clients.
  return topics[(hash>>>0)%topics.length];
}
const speaker=v=>v==='f'?'f':'m';
export function checkoutConversation(items,seed,shopperVoice='m',cashierVoice='f'){
  return checkoutConversationForTopic(checkoutProductTopic(items,seed),shopperVoice,cashierVoice);
}
export function checkoutConversationForTopic(topic,shopperVoice='m',cashierVoice='f'){
  if(!TOPICS.has(topic))return [];
  const shopper=part=>({key:'checkout_scene_'+topic+'_'+part,voice:speaker(shopperVoice),name:'Müşteri'});
  const cashier=part=>({key:'checkout_scene_'+part,voice:speaker(cashierVoice),name:'Kasiyer'});
  // A player working the register isn't voiced by the game.
  // Farewell is a separate host-authorized cue after the transaction, not
  // a line on a timer that can play before any money has changed hands.
  if(cashierVoice===null)return [shopper('open'),shopper('follow')];
  return [shopper('open'),cashier(topic+'_cashier'),shopper('follow'),cashier('closing')];
}
export {CHECKOUT_SCRIPTED_CLIPS};
export function checkoutConversationDuration(lines){
  return (lines||[]).reduce((ms,line)=>{
    const duration=CHECKOUT_SCRIPTED_CLIPS[line?.key]?.[line?.voice]?.[0]?.duration;
    return Number.isFinite(duration)?ms+Math.max(750,duration*1000+165):ms;
  },0);
}
