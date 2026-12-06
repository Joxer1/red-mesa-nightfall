// Player choreography authored as joint/gesture beats rather than donor
// animation clips. All phases are normalized against the existing host clock.
const clamp=n=>Math.max(0,Math.min(1,Number(n)||0));
export function authoredTrack(knots,time){
  const t=clamp(time);
  for(let i=1;i<knots.length;i++){
    const [end,b]=knots[i], [start,a]=knots[i-1];
    if(t>end)continue;
    const u=clamp((t-start)/Math.max(.0001,end-start));
    return a+(b-a)*(u*u*(3-2*u));
  }
  return knots.at(-1)[1];
}
const tracks=(knots,t)=>Object.fromEntries(Object.entries(knots).map(([key,curve])=>[key,authoredTrack(curve,t)]));

// A hand first opens above the box, drops toward the selected product,
// then closes under it before the item exits the carton.
const TAKE=Object.freeze({
  reach:[[0,0],[.12,.10],[.28,.52],[.42,.94],[.48,1],[.545,1],[.69,.83],[.84,.29],[1,0]],
  closure:[[0,0],[.25,0],[.40,.18],[.48,.92],[.55,1],[1,1]],
  pitch:[[0,0],[.14,-.12],[.36,.36],[.48,.58],[.55,.48],[.77,-.15],[1,0]],
  roll:[[0,0],[.21,.27],[.48,.16],[.63,-.06],[.82,-.26],[1,0]],
  lead:[[0,0],[.18,.36],[.42,1],[.55,.82],[.80,.28],[1,0]],
  hover:[[0,0],[.14,.048],[.29,.062],[.48,0],[.545,0],[.72,.037],[1,0]]
});
// Different timing and direction: line up the product above the shelf,
// rest it on the ledge before release, then lift open fingers away.
const PLACE=Object.freeze({
  reach:[[0,0],[.15,.12],[.33,.51],[.50,.90],[.62,1],[.665,1],[.75,.72],[.88,.25],[1,0]],
  closure:[[0,1],[.61,1],[.665,.48],[.76,0],[1,0]],
  pitch:[[0,0],[.19,-.11],[.40,.12],[.61,.25],[.67,.16],[.81,-.15],[1,0]],
  roll:[[0,0],[.14,-.18],[.39,-.12],[.62,.06],[.70,.18],[.86,.09],[1,0]],
  lead:[[0,0],[.17,.26],[.42,.66],[.62,1],[.70,.96],[.87,.26],[1,0]],
  hover:[[0,0],[.21,.075],[.42,.096],[.55,.025],[.62,0],[.665,0],[.78,.052],[1,0]]
});

export function stockActionScore(kind,time){
  return tracks(kind==='take-product'||kind==='pickup'?TAKE:PLACE,time);
}

const CARTON=Object.freeze({
  bend:[[0,0],[.14,.36],[.31,.88],[.4,1],[.49,1],[.62,.84],[.80,.31],[1,0]],
  reach:[[0,0],[.09,0],[.21,.22],[.34,.78],[.42,1],[1,1]],
  lift:[[0,0],[.42,0],[.53,.10],[.68,.43],[.83,.83],[1,1]],
  // Tiny settle counters the elevation without moving the box through the floor.
  brace:[[0,0],[.26,.26],[.43,.85],[.61,1],[.82,.30],[1,0]],
  tip:[[0,0],[.42,0],[.52,-.09],[.70,-.042],[.87,.061],[1,0]]
});
export function cartonActionScore(time){return tracks(CARTON,time);}

export function tapActionScore(time,contactAt,releaseAt){
  const t=clamp(time),a=clamp(contactAt),b=Math.max(a,clamp(releaseAt));
  const amount=authoredTrack([[0,0],[a*.16,.025],[a*.5,.5],[a*.82,.92],[a,1],[b,1],
    [b+(1-b)*.25,.90],[b+(1-b)*.64,.30],[1,0]],t);
  const prep=t<a?authoredTrack([[0,0],[a*.32,1],[a,0],[1,0]],t):0;
  const pull=t>b?authoredTrack([[0,0],[b,0],[b+(1-b)*.37,1],[1,0]],t):0;
  return {amount,prep,pull};
}

export function doorActionScore(time,kind){
  const t=clamp(time);
  if(kind==='garage')return {
    reach:authoredTrack([[0,0],[.08,.15],[.145,.68],[.21,1],[.32,1],[.42,.53],[.61,0],[1,0]],t),
    brace:0,wristLead:0};
  return {
    reach:authoredTrack([[0,0],[.064,.12],[.12,.52],[.17,.90],[.22,1],[.78,1],[.86,.80],[.94,.30],[1,0]],t),
    brace:authoredTrack([[0,0],[.12,.24],[.36,.57],[.55,1],[.72,.50],[.83,.24],[1,0]],t),
    wristLead:authoredTrack([[0,0],[.10,-.17],[.22,0],[.78,0],[.9,.19],[1,0]],t)
  };
}

export function torchActionScore(time){
  return tracks({
    draw:[[0,0],[.09,.04],[.26,.26],[.47,.79],[.65,1],[1,1]],
    roll:[[0,0],[.17,-.21],[.36,.24],[.58,.13],[.80,0],[1,0]],
    lift:[[0,0],[.21,.012],[.40,.067],[.62,.045],[.84,0],[1,0]]
  },time);
}

// Stylized visual only. The game keeps its existing trigger/network timing.
export function playfulStrikeScore(time){
  return tracks({
    windup:[[0,0],[.12,.20],[.25,1],[.34,.36],[.413,0],[1,0]],
    strike:[[0,0],[.23,0],[.29,.17],[.37,.78],[.413,1],[.49,.91],[.66,.49],[.84,.10],[1,0]]
  },time);
}

export function barcodeActionScore(time){
  const score=tracks({
    press:[[0,0],[.13,0],[.27,.41],[.33,1],[.49,1],[.57,.67],[.73,.10],[.82,0],[1,0]],
    reach:[[0,0],[.09,.12],[.22,.70],[.31,1],[.58,1],[.72,.68],[.88,.13],[1,0]]
  },time);
  return score;
}

// Both weights shift while the mop-head follows its independently computed
// floor contact. This moves hips and shoulders without adjusting the clock.
export function mopBodyActionScore(progress){
  const t=clamp(progress),s=tracks({
    settle:[[0,.08],[.12,.70],[.20,1],[.83,1],[.94,.51],[1,.08]],
    guide:[[0,0],[.15,0],[.24,.62],[.31,.12],[.41,-.62],[.51,0],[.60,.64],[.70,0],[.80,-.63],[.86,0],[1,0]]
  },t);
  return {...s,weight:.12+.19*s.settle,look:.08*s.guide};
}

export const CARTON_SETDOWN=Object.freeze({seconds:.76,release:.68});
export function cartonSetdownScore(time){
  return tracks({
    lower:[[0,0],[.12,.015],[.27,.19],[.42,.48],[.59,.91],[.68,1],[1,1]],
    hold:[[0,1],[.66,1],[.69,.97],[.81,.35],[1,0]],
    knee:[[0,0],[.10,.20],[.28,.59],[.50,.92],[.64,.98],[.72,.84],[.87,.24],[1,0]],
    tip:[[0,0],[.22,.03],[.41,-.042],[.58,-.014],[.68,0],[1,0]]
  },time);
}
export function petActionScore(time){
  return tracks({
    press:[[0,0],[.10,.28],[.20,1],[.77,1],[.89,.65],[1,0]],
    stroke:[[0,0],[.18,-.42],[.30,.81],[.42,-.67],[.56,.83],[.68,-.51],[.80,.64],[1,0]],
    ease:[[0,0],[.13,.28],[.25,1],[.78,.88],[1,0]]
  },time);
}
