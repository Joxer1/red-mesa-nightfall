// Shared timing for the playful arrest scene: anticipation, cuff click, settle.
const clamp=v=>Math.max(0,Math.min(1,v));
const smooth=v=>{const t=clamp(v);return t*t*(3-2*t);};
export const COMIC_ARREST_MS=3400;
export const COMIC_CUFF_MS=1350;
// Collapse, hold on the ground, secure the wrists, then help the suspect stand.
export function custodyPose(phase,age){
  const falling=phase==='collapsed',arrest=phase==='arresting';
  const down=falling||arrest||['police-vehicle-arrival','police-officer-exit','police-arrival'].includes(phase);
  const rise=arrest?smooth((age-1560)/1470):0;
  return {
    down,
    side:down?1.44*(falling?smooth((age-140)/650):1-rise):0,
    fold:down?(falling?smooth(age/340):1-rise):0,
    kneel:arrest?smooth(age/720)*(1-rise):0,
    grip:arrest?smooth((age-530)/730):0
  };
}
export function comicBeat(phase,elapsed){
  const age=Math.max(0,Number(elapsed)||0);
  if(phase==='exiting-car'){
    const t=smooth((age-155)/600);
    return {peek:Math.sin(t*Math.PI)*.31,bounce:Math.sin(t*Math.PI)**2*.15,shrug:0,cue:age>=270&&age<770?'HOP!':''};
  }
  if(phase==='arresting'){
    const shrug=smooth((age-660)/270)*(1-smooth((age-1370)/360));
    const click=age>=COMIC_CUFF_MS&&age<COMIC_CUFF_MS+545;
    return {peek:-.12*shrug,bounce:0,shrug,cue:click?'TIK!':''};
  }
  if(phase==='escorted'){
    const wobble=.09*Math.sin(age*.012)*(1-smooth(age/1200));
    return {peek:wobble,bounce:0,shrug:0,cue:age>230&&age<1050?'BUYUR :)':''};
  }
  return {peek:0,bounce:0,shrug:0,cue:''};
}
export function roadsideConeProgress(mode,elapsed){
  if(mode==='incoming'||mode==='departing'||mode==='boarding'||!mode)return 0;
  return smooth((elapsed-80)/360);
}
