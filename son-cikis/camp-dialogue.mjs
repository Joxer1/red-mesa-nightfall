import {CAMP_DIALOGUE_CLIPS,CAMP_DIALOGUE_VARIANTS} from './camp-dialogue-data.mjs?v=2';

import {CAMP_MOUTH_CURVES,CAMP_MOUTH_RATE} from './camp-dialogue-mouth.mjs?v=2';

const speakers=Object.freeze([{name:'Selin',voice:'f'},{name:'Mert',voice:'m'}]);
const cleanUInt=n=>Number.isSafeInteger(n)&&n>=0;
export const campDialogueCapacity=Object.freeze(Object.fromEntries(
  Object.entries(CAMP_DIALOGUE_VARIANTS).map(([k,choices])=>[k,choices.length])
));
function mix(seed,context){
  let v=(seed>>>0)^2166136261;
  for(let i=0;i<context.length;i++)v=Math.imul(v^context.charCodeAt(i),16777619);
  return (v^(v>>>15))>>>0;
}
// Variants are authored around actual story outcomes (not interchangeable by
// random choice), and the same seed/context/occurrence gives every client the
// same texts and timings. After the last distinct variant, let action breathe.
export function campDialogueLines(context,{seed=0,occurrence=0,lead=.42}={}){
  if(typeof context!=='string'||!Object.hasOwn(CAMP_DIALOGUE_VARIANTS,context)||!cleanUInt(occurrence))return [];
  const choices=CAMP_DIALOGUE_VARIANTS[context], count=choices.length;
  if(occurrence>=count)return [];
  const offset=mix(seed,context)%count;
  const choice=choices[(occurrence+offset)%count];
  let at=Number.isFinite(lead)?Math.max(0,lead):.42;
  return choice.map(([who,key],i)=>{
    const {name,voice}=speakers[who],clip=CAMP_DIALOGUE_CLIPS[key][voice][0];
    const line={key,who,name,voice,at,duration:clip.duration,text:clip.text};
    // Antiphonal replies vary between an immediate response and a breath.
    at+=clip.duration+((i+offset)%3===0?.38:(i+offset)%3===1?.54:.69);
    return line;
  });
}

// Avatar pose can use this while local NPC audio is muted as well. The
// deterministic gain follows the actual voiced syllables, not a sine wave.
export function campDialogueSpeechLevel(key,seconds){
  if(typeof key!=='string'||!Number.isFinite(seconds)||seconds<0||
     !Object.hasOwn(CAMP_MOUTH_CURVES,key))return 0;
  const curve=CAMP_MOUTH_CURVES[key], at=seconds*CAMP_MOUTH_RATE, i=Math.floor(at);
  if(i>=curve.length)return 0;
  const a=curve.charCodeAt(i)-48, b=i+1<curve.length?curve.charCodeAt(i+1)-48:0;
  return (a+(b-a)*(at-i))/63;
}
