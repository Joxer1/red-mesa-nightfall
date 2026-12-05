// Fixed-length contact geometry shared by the game interactions.
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export const easeContact=t=>{const u=clamp(t,0,1);return u*u*(3-2*u);};
export function contactWindow(progress,hit,hold=.06){
  const t=clamp(progress,0,1),release=Math.min(.98,hit+hold);
  return t<=hit?easeContact(t/Math.max(.01,hit)):
    t<=release?1:1-easeContact((t-release)/Math.max(.01,1-release));
}
export function contactTriangle(upper,lower,wanted){
  if(![upper,lower,wanted].every(Number.isFinite)||upper<=.015||lower<=.015||wanted<0)return null;
  // Keep a tiny bend at full extension and avoid folding the chain onto itself.
  const distance=clamp(wanted,Math.abs(upper-lower)+.008,upper+lower-.006);
  const along=(upper*upper+distance*distance-lower*lower)/(2*distance);
  return {distance,along,bend:Math.sqrt(Math.max(0,upper*upper-along*along))};
}
export const STOCK_TAKE_CONTACT=.48;
export const STOCK_PLACE_CONTACT=.62;

// The pose clock owns the shape of the reach. The sender/room host owns
// whether a product actually changes hands; a refused placement keeps it held.
export function remoteStockPose(action,progress,holding){
  const take=action?.type==='take-product',place=action?.type==='place-product';
  if(!take&&!place)return {take,place,holding:Boolean(holding),reach:0,handoffMix:0};
  const hit=take?STOCK_TAKE_CONTACT:STOCK_PLACE_CONTACT,hold=take?.065:.045;
  const transferred=progress>=hit&&
    (action.handoff==='done'||action.handoff==null);
  return {take,place,
    holding:take?transferred:!transferred,
    reach:contactWindow(progress,hit,hold),
    handoffMix:transferred?easeContact((progress-hit-hold)/Math.max(.01,1-hit-hold)):0
  };
}
export function stockInventoryPhase(hands){
  return hands.inventoryAction?.handoff??hands.networkAction?.stockEnd?.packet.handoff??null;
}
