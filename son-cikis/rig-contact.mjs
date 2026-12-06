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
export function manualDoorRetreat(start,center,normal,side,blocked=()=>false,options={}){
  if(![start?.x,start?.z,center?.x,center?.z,normal?.x,normal?.z].every(Number.isFinite)
      || ![1,-1].includes(side))return null;
  const length=Math.hypot(normal.x,normal.z);
  if(length<.001)return null;
  const nx=normal.x/length*side,nz=normal.z/length*side;
  const depth=(start.x-center.x)*nx+(start.z-center.z)*nz;
  if(depth<-.018||depth>1.75)return null;
  const clearDepth=.55;
  const retreat=Math.max(.34,.65-depth);
  const tight=Math.max(.19,clearDepth-depth);
  // A jamb, wall or cabinet may prevent stepping straight back from the
  // handle. Use a short diagonal on the same side rather than refusing E.
  const candidates=options.diagonal
    ?[[retreat,0],[tight,0],[retreat,.29],[retreat,-.29],[tight,.44],[tight,-.44],
      [Math.max(.45,retreat),.54],[Math.max(.45,retreat),-.54],[Math.max(.72,retreat),0],
      [retreat,.76],[retreat,-.76],[Math.max(.20,tight),.91],[Math.max(.20,tight),-.91]]
    :[[retreat,0],[tight,0]];
  for(const [distance,slide] of candidates){
    if(Math.hypot(distance,slide)>.98)continue;
    const x=start.x+nx*distance-nz*slide,z=start.z+nz*distance+nx*slide;
    let escaped=false,safe=true;
    for(let i=1;i<=18;i++){
      const t=i/18,obstacle=blocked(start.x+(x-start.x)*t,start.z+(z-start.z)*t);
      if(!obstacle)escaped=true;
      else if(escaped||t>.60){safe=false;break;}
    }
    if(!safe||!escaped||depth+distance<clearDepth)continue;
    const path={x0:start.x,z0:start.z,x1:x,z1:z};
    if(manualDoorSweepClear(path,options.leafAt,options.radius,options.opening))return path;
  }
  return null;
}
export function manualDoorSweepClear(path,leafAt,radius=.28,opening=false){
  if(!leafAt)return true;
  const clearance=(point,leaf)=>{
    const dx=leaf.tip.x-leaf.hinge.x,dz=leaf.tip.z-leaf.hinge.z;
    const length=dx*dx+dz*dz;
    if(length<.001)return Infinity;
    const t=clamp(((point.x-leaf.hinge.x)*dx+(point.z-leaf.hinge.z)*dz)/length,0,1);
    return Math.hypot(point.x-leaf.hinge.x-dx*t,point.z-leaf.hinge.z-dz*t);
  };
  // The player can already be touching the open leaf. They must move away
  // rather than get swept through it while pulling it shut.
  const initial=clearance({x:path.x0,z:path.z0},leafAt(opening?0:1));
  let escaped=initial>=radius;
  for(let i=1;i<=36;i++){
    const t=i/36;
    const feet=manualDoorRetreatFrame(path,t);
    const swing=easeContact((t-.22)/.56);
    const separation=clearance(feet,leafAt(opening?swing:1-swing));
    if(separation>=radius)escaped=true;
    else if(escaped||separation<initial-.035||t>=.66)return false;
  }
  return escaped;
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
  if(distance<.12||distance>.98)return null;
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
    const retreat=kind==='staff'||kind==='home'&&!row.open?readDoorRetreat(row.retreat):null;
    if(retreat)accepted[kind].retreat=retreat;
  }
  return accepted;
}
