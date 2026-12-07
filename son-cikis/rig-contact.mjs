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
export const DOOR_APPROACH_MS=575;
export const manualDoorDuration=(kind,move)=>MANUAL_DOOR_MS[kind]+(kind==='home'&&move?.approach?DOOR_APPROACH_MS:0);
export function manualDoorFrame(kind,now,move){
  if(!Object.hasOwn(MANUAL_DOOR_MS,kind)||!move)return null;
  const elapsed=Math.max(0,now-move.at),lead=manualDoorDuration(kind,move)-MANUAL_DOOR_MS[kind];
  const preparing=lead>0&&elapsed<lead;
  const approachT=lead>0?clamp(elapsed/lead,0,1):1;
  const t=clamp((elapsed-lead)/MANUAL_DOOR_MS[kind],0,1);
  const hand=kind==='garage'
    ?contactWindow(clamp(t/.64,0,1),.33,.17):contactWindow(t,.22,.56);
  const swing=easeContact((t-.22)/.56);
  const push=move.push===true;
  const lean=!push&&move.lean?(preparing?easeContact((approachT-.52)/.48):1-easeContact((t-.70)/.29))*move.lean:0;
  return {t,hand,progress:move.open?swing:1-swing,preparing,approachT,lean,push};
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
  let best=null,bestCost=Infinity;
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
    if(!manualDoorSweepClear(path,options.leafAt,options.radius,options.opening))continue;
    if(!options.fit)return path;
    const fit=options.fit(path)+Math.hypot(distance,slide)*.17;
    if(fit<bestCost){best=path;bestCost=fit;}
  }
  return best;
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
    const feet=manualDoorRetreatFrame(path,t,opening);
    const swing=easeContact((t-.22)/.56);
    const separation=clearance(feet,leafAt(opening?swing:1-swing));
    if(separation>=radius)escaped=true;
    else if(escaped||separation<initial-.035||t>=.66)return false;
  }
  return escaped;
}
export function manualDoorRetreatFrame(path,t,opening=false){
  if(!path||!Number.isFinite(t))return null;
  const start=opening?.075:.18, stop=opening?.57:.66;
  const progress=easeContact((t-start)/(stop-start));
  return {x:path.x0+(path.x1-path.x0)*progress,z:path.z0+(path.z1-path.z0)*progress,
    moving:t>start&&t<stop};
}
const wrapDoorYaw=yaw=>Math.atan2(Math.sin(yaw),Math.cos(yaw));
export function makeManualDoorStance(position,yaw,handle,retreat,pull=false){
  if(![position?.x,position?.z,yaw].every(Number.isFinite))return null;
  const start=wrapDoorYaw(yaw);
  let facing=start;
  // Forward is -Z for the player body. Turning slightly left lines the
  // anatomical right shoulder up with the latch instead of the chest.
  const latchYaw=handle?Math.atan2(position.x-handle.x,position.z-handle.z)+
    (pull?Math.atan2(.19,Math.max(.30,Math.hypot(handle.x-position.x,handle.z-position.z))):0):start;
  if(retreat){
    // Keep the retreat behind the actor. A handle on the far hinge can
    // pull the actor's gaze sideways, but may not turn a backstep forward.
    const back=Math.atan2(retreat.x1-retreat.x0,retreat.z1-retreat.z0);
    const aiming=handle?latchYaw:back;
    facing=wrapDoorYaw(back+clamp(wrapDoorYaw(aiming-back),-.86,.86));
  }
  else if(handle&&Math.hypot(handle.x-position.x,handle.z-position.z)<1.5){
    const aiming=latchYaw;
    facing=wrapDoorYaw(start+clamp(wrapDoorYaw(aiming-start),-.88,.88));
  }
  return {x:position.x,z:position.z,yaw:start,facing};
}
export function manualDoorStanceFrame(move,t,frame){
  if(frame?.preparing&&move?.approach&&move.stance){
    const p=move.approach,u=easeContact((frame.approachT-.025)/.90);
    const facing=move.stance.yaw,yaw=Number.isFinite(move.approachYaw)?move.approachYaw:facing;
    return {x:p.x0+(p.x1-p.x0)*u,z:p.z0+(p.z1-p.z0)*u,moving:u>0&&u<1,
      yaw:wrapDoorYaw(yaw+wrapDoorYaw(facing-yaw)*easeContact(frame.approachT/.84))};
  }
  if(!move?.stance||!Number.isFinite(t))return null;
  const stance=move.stance;
  const feet=manualDoorRetreatFrame(move.retreat,t,move.open);
  return {x:feet?.x??stance.x,z:feet?.z??stance.z,moving:feet?.moving??false,
    yaw:wrapDoorYaw(stance.yaw+wrapDoorYaw(stance.facing-stance.yaw)*easeContact(t/.19))};
}
// One foot stays at a known world-space mark while the other lifts. Longer
// collision-safe sideways retreats use two shorter turns per foot.
export function manualDoorFootFrame(path,t,left,opening=false){
  if(!path||!Number.isFinite(t))return {progress:0,lift:0};
  const dx=path.x1-path.x0,dz=path.z1-path.z0,distance=Math.hypot(dx,dz);
  if(distance<.10)return {progress:0,lift:0};
  const leftFirst=dx>.07||Math.abs(dx)<=.07;
  const first=left===leftFirst;
  const long=distance>.57;
  const intervals=long?(first?[[.15,.33,.5],[.42,.58,1]]:[[.27,.46,.5],[.54,.73,1]]):
    (first?[[.16,.44,1]]:[[.36,.71,1]]);
  let progress=0;
  for(const [baseStart,baseEnd,target] of intervals){
    const start=opening?baseStart-.08:baseStart,end=opening?baseEnd-.08:baseEnd;
    if(t<start)return {progress,lift:0};
    if(t<end){
      const stage=clamp((t-start)/(end-start),0,1);
      return {progress:progress+(target-progress)*easeContact(stage),lift:Math.sin(Math.PI*stage)*Math.min(.083,.052+distance*.035)};
    }
    progress=target;
  }
  return {progress,lift:0};
}
// A wide hinge can carry the handle beyond the wrist's physical range.
// Let the arm return instead of dragging the body or reaching after empty air.
export function manualDoorGripStrength(hand,distance,reach){
  if(![hand,distance,reach].every(Number.isFinite)||reach<.05)return 0;
  return clamp(hand,0,1)*(1-easeContact((distance-reach-.025)/.17));
}
function readDoorStance(value){
  if(!value||![value.x,value.z].every(n=>Number.isFinite(n)&&Math.abs(n)<2000)||
     ![value.yaw,value.facing].every(n=>Number.isFinite(n)&&Math.abs(n)<=Math.PI+.001))return null;
  return {x:value.x,z:value.z,yaw:value.yaw,facing:value.facing};
}
function readDoorRetreat(value,min=.12){
  if(!value||![value.x0,value.z0,value.x1,value.z1].every(n=>Number.isFinite(n)&&Math.abs(n)<2000))return null;
  const distance=Math.hypot(value.x1-value.x0,value.z1-value.z0);
  if(distance<min||distance>.98)return null;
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
       row.elapsed>MANUAL_DOOR_MS[kind]+(kind==='home'?DOOR_APPROACH_MS:0)+200)continue;
    if(old?.id>row.id){accepted[kind]=old;continue;}
    if(old?.id===row.id){
      // Ordered snapshots can refine their start time, but must never push a
      // running motion backward or change an already accepted actor.
      accepted[kind]={...old,at:Math.min(old.at,now-row.elapsed)};
      continue;
    }
    accepted[kind]={id:row.id,actor:row.actor,open:row.open,side:row.side,at:now-row.elapsed};
    if(kind!=='garage'&&typeof row.push==='boolean')accepted[kind].push=row.push;
    const retreat=(kind==='staff'||kind==='home')?readDoorRetreat(row.retreat):null;
    if(retreat)accepted[kind].retreat=retreat;
    const stance=readDoorStance(row.stance);
    if(stance&&(!retreat||Math.hypot(stance.x-retreat.x0,stance.z-retreat.z0)<.02))
      accepted[kind].stance=stance;
    const approach=kind==='home'&&!row.open?readDoorRetreat(row.approach,.09):null;
    if(approach&&stance&&Math.hypot(stance.x-approach.x1,stance.z-approach.z1)<.02){
      accepted[kind].approach=approach;
      if(Number.isFinite(row.approachYaw)&&Math.abs(row.approachYaw)<=Math.PI+.001)accepted[kind].approachYaw=row.approachYaw;
      accepted[kind].lean=Number.isFinite(row.lean)?clamp(row.lean,0,1):0;
    }
  }
  return accepted;
}
