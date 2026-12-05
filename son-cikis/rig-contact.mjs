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

// The hand reaches first, stays on the hinged handle for its entire swing,
// then lets go. The garage is motorized and only uses a short switch press.
export const MANUAL_DOORS=Object.freeze(['home','staff','garage']);
export const MANUAL_DOOR_MS=Object.freeze({home:1050,staff:1050,garage:1240});
export function manualDoorFrame(kind,now,move){
  if(!Object.hasOwn(MANUAL_DOOR_MS,kind)||!move)return null;
  const t=clamp((now-move.at)/MANUAL_DOOR_MS[kind],0,1);
  const hand=kind==='garage'
    ?contactWindow(clamp(t/.64,0,1),.33,.17):contactWindow(t,.22,.56);
  const swing=easeContact((t-.22)/.56);
  return {t,hand,progress:move.open?swing:1-swing};
}
// Use the closed frame's normal, not the rotating leaf, to reliably
// keep the player's feet on the side from which they took the handle.
export function manualDoorRetreat(start,center,normal,side,blocked=()=>false){
  if(![start?.x,start?.z,center?.x,center?.z,normal?.x,normal?.z].every(Number.isFinite)
      || ![1,-1].includes(side))return null;
  const length=Math.hypot(normal.x,normal.z);
  if(length<.001)return null;
  const nx=normal.x/length*side,nz=normal.z/length*side;
  const depth=(start.x-center.x)*nx+(start.z-center.z)*nz;
  if(depth<-.018||depth>1.75)return null;
  const clearDepth=.55;
  const retreat=Math.max(.34,.65-depth);
  for(const distance of [retreat,Math.max(.19,clearDepth-depth)]){
    const x=start.x+nx*distance,z=start.z+nz*distance;
    // Sample the whole foot path. A blocked start can still escape the frame
    // if only the first samples are in the same contact margin.
    let escaped=false,safe=true;
    for(let i=1;i<=12;i++){
      const t=i/12,obstacle=blocked(start.x+(x-start.x)*t,start.z+(z-start.z)*t);
      if(!obstacle)escaped=true;
      else if(escaped||t>.60){safe=false;break;}
    }
    if(safe&&escaped&&depth+distance>=clearDepth)
      return {x0:start.x,z0:start.z,x1:x,z1:z};
  }
  return null;
}
export function manualDoorRetreatFrame(path,t){
  if(!path||!Number.isFinite(t))return null;
  const progress=easeContact((t-.18)/.48);
  return {x:path.x0+(path.x1-path.x0)*progress,z:path.z0+(path.z1-path.z0)*progress,
    moving:t>.18&&t<.66};
}
function readDoorRetreat(value){
  if(!value||![value.x0,value.z0,value.x1,value.z1].every(n=>Number.isFinite(n)&&Math.abs(n)<2000))return null;
  const distance=Math.hypot(value.x1-value.x0,value.z1-value.z0);
  if(distance<.12||distance>.74)return null;
  return {x0:value.x0,z0:value.z0,x1:value.x1,z1:value.z1};
}
export function readManualDoorMoves(packet,previous,now){
  const accepted={};
  for(const kind of MANUAL_DOORS){
    const row=packet?.[kind],old=previous?.[kind];
    if(!row||row.id==null)continue;
    if(!Number.isSafeInteger(row.id)||row.id<1||typeof row.open!=='boolean'||
       typeof row.actor!=='string'||!row.actor||row.actor.length>128||
       ![1,-1].includes(row.side)||!Number.isFinite(row.elapsed)||row.elapsed<0||
       row.elapsed>MANUAL_DOOR_MS[kind]+200)continue;
    if(old?.id>row.id){accepted[kind]=old;continue;}
    if(old?.id===row.id){
      // Ordered snapshots can refine their start time, but must never push a
      // running motion backward or change an already accepted actor.
      accepted[kind]={...old,at:Math.min(old.at,now-row.elapsed)};
      continue;
    }
    accepted[kind]={id:row.id,actor:row.actor,open:row.open,side:row.side,at:now-row.elapsed};
    const retreat=kind!=='garage'&&!row.open?readDoorRetreat(row.retreat):null;
    if(retreat)accepted[kind].retreat=retreat;
  }
  return accepted;
}
