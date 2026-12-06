// Food fixtures have two real ledges. Keep old slot numbers for their +Z
// side and reserve 6..11 for -Z; total capacity stays six across both faces.
export const SHELF_UNIT_CAPACITY=6;
export const shelfSlotLimit=type=>type==='drink'?6:12;
export const shelfSlotValid=(type,slot)=>Number.isInteger(slot)&&slot>=0&&slot<shelfSlotLimit(type);
export const shelfSlotSide=slot=>slot>=SHELF_UNIT_CAPACITY?-1:1;
export function shelfStockFace(type,localZ){
  if(!Number.isFinite(localZ))return 0;
  if(type==='drink')return localZ>=.12?1:0;
  return Math.abs(localZ)<.12?0:localZ<0?-1:1;
}
export function chooseShelfStockSlot(type,preferred,face,unavailable){
  const limit=shelfSlotLimit(type);
  if(unavailable.size>=SHELF_UNIT_CAPACITY||face===0)return -1;
  const matches=slot=>shelfSlotValid(type,slot)&&(!face||shelfSlotSide(slot)===face)&&!unavailable.has(slot);
  if(matches(preferred))return preferred;
  for(let i=0;i<limit;i++)if(matches(i))return i;
  return -1;
}
// One exact slot anchor is used by the container mesh, first-person reach,
// shopper reach and the host's confirmed hand-off.
export function foodShelfContact(slot,surfaces){
  if(!shelfSlotValid('food',slot)||!surfaces?.length)return null;
  const localSlot=slot%6,side=shelfSlotSide(slot),column=localSlot%3;
  const surface=surfaces[Math.min(Math.floor(localSlot/3),surfaces.length-1)];
  const width=surface.maxX-surface.minX,depth=surface.maxZ-surface.minZ;
  if(width<.45||depth<.08)return null;
  const margin=Math.min(.1,width*.10),usableWidth=width-margin*2;
  const inset=Math.min(.13,depth*.34);
  return {x:surface.minX+margin+usableWidth*(column+.5)/3,y:surface.y,
    z:side===1?surface.maxZ-inset:surface.minZ+inset,
    yaw:(side===-1?Math.PI:0)+(column-1)*.10,
    maxWidth:Math.min(usableWidth/3*.76,.36),maxDepth:Math.min(depth*.72,.26)};
}
