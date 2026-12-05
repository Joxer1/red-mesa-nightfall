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
