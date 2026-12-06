import {SHOP_SHELF_BUY,SHOP_SHELF_SELL,SHOP_SHELF_REACH} from './shop-shelves.mjs';
import {DRINK_SHELF_BUY,DRINK_SHELF_SELL,MAX_DRINK_SHELVES,shelfIdType,installedShelfCount} from './market-shelf-types.mjs?v=typed1';

export const MAX_MARKET_SHELVES=5;
export const MAX_PALLET_BOXES=10;
const GRID=.1, EDGE=.00001, SHELF_ID=/^[a-z0-9_-]{1,64}$/i;
const finite=Number.isFinite;
const clampInt=(value,max)=>finite(value)?Math.min(max,Math.max(0,Math.floor(value))):0;
const quant=n=>Math.round(n/GRID)*GRID;
const has=(o,k)=>Object.hasOwn(o,k);

export function marketFixturePose(raw,{snap=false}={}){
  if(!raw||!finite(raw.x)||!finite(raw.z)||Math.abs(raw.x)>2000||Math.abs(raw.z)>2000||
     !Number.isInteger(raw.turn)||raw.turn<0||raw.turn>3)return null;
  return {x:snap?quant(raw.x):raw.x,z:snap?quant(raw.z):raw.z,turn:raw.turn};
}
// A first-person floor target uses a horizontal range. Clamping the 3D ray
// length instead pushed the shelf toward the player when looking down.
export function marketFixtureAim(eye,direction,turn,{floor=.15,maxRange=3.6}={}){
  if(!eye||!direction||![eye.x,eye.y,eye.z,direction.x,direction.y,direction.z,floor,maxRange].every(finite)||
     maxRange<=0||eye.y<=floor)return null;
  const horizontal=Math.hypot(direction.x,direction.z);
  if(horizontal<.00001)return marketFixturePose({x:eye.x,z:eye.z,turn},{snap:true});
  const reach=direction.y<-.00001?
    Math.min(maxRange,(eye.y-floor)*horizontal/-direction.y):maxRange;
  return marketFixturePose({x:eye.x+direction.x/horizontal*reach,
    z:eye.z+direction.z/horizontal*reach,turn},{snap:true});
}
function staticBox(box){
  if(!box)return null;
  if([box.minX,box.maxX,box.minZ,box.maxZ].every(finite)&&box.maxX>=box.minX&&box.maxZ>=box.minZ)
    return {minX:box.minX,maxX:box.maxX,minZ:box.minZ,maxZ:box.maxZ};
  if(![box.x,box.z,box.halfX,box.halfZ].every(finite)||box.halfX<0||box.halfZ<0)return null;
  return {minX:box.x-box.halfX,maxX:box.x+box.halfX,minZ:box.z-box.halfZ,maxZ:box.z+box.halfZ};
}
export function marketFixtureBounds(raw,size,margin=0){
  const pose=marketFixturePose(raw);
  if(!pose||!size||![size.halfX,size.halfZ,margin].every(finite)||size.halfX<=0||size.halfZ<=0||margin<0)return null;
  const halfX=(pose.turn%2?size.halfZ:size.halfX)+margin;
  const halfZ=(pose.turn%2?size.halfX:size.halfZ)+margin;
  return staticBox({x:pose.x,z:pose.z,halfX,halfZ});
}
function inside(a,b){return a.minX>=b.minX-EDGE&&a.maxX<=b.maxX+EDGE&&a.minZ>=b.minZ-EDGE&&a.maxZ<=b.maxZ+EDGE;}
function clashes(a,b){return a.minX<b.maxX-EDGE&&a.maxX>b.minX+EDGE&&a.minZ<b.maxZ-EDGE&&a.maxZ>b.minZ+EDGE;}
export function marketFixtureDistance(raw,size,actor){
  const b=marketFixtureBounds(raw,size);
  if(!b||!actor||![actor.x,actor.z].every(finite))return Infinity;
  return Math.hypot(Math.max(b.minX-actor.x,actor.x-b.maxX,0),Math.max(b.minZ-actor.z,actor.z-b.maxZ,0));
}

// Maintains the legacy key list alongside a per-ID pose record, letting
// existing stock/sales keep their stable shelf IDs. Geometry is deliberately
// checked for operator actions, not historical authored wall-adjacent shelves.
export function normalizeMarketFixtureLayout(input,{legacyPoses={},idPool=[],max=MAX_MARKET_SHELVES}={}){
  max=Math.max(0,Math.min(MAX_MARKET_SHELVES,clampInt(max,MAX_MARKET_SHELVES)));
  const allowed=new Set([...idPool,...Object.keys(legacyPoses)]);
  const installed=[],poses={};
  const typed=[...allowed].some(id=>shelfIdType(id)==='drink');
  let foods=0,drinks=0;
  for(const id of Array.isArray(input?.installed)?input.installed.slice(0,32):[]){
    const drink=shelfIdType(id)==='drink';
    if(drink?drinks>=MAX_DRINK_SHELVES:foods>=max)continue;
    if(typeof id!=='string'||!SHELF_ID.test(id)||!allowed.has(id)||installed.includes(id))continue;
    const stored=has(input?.poses||{},id)?input.poses[id]:null;
    const pose=marketFixturePose(stored)||marketFixturePose(legacyPoses[id]);
    if(!pose)continue;
    installed.push(id);poses[id]=pose;if(drink)drinks++;else foods++;
  }
  installed.sort();
  return {installed,available:clampInt(input?.available,max-foods),poses,...(typed?{drinkAvailable:clampInt(input?.drinkAvailable,MAX_DRINK_SHELVES-drinks)}:{})};
}

function routeExists(route,blocks){
  // Optional stronger check when callers can provide a doorway/aisle/cashier
  // rectangle and named links. Four-way steps disallow cutting diagonal gaps.
  const area=staticBox(route?.area);
  if(!area||!Array.isArray(route?.links)||route.links.length>8)return false;
  const step=finite(route.step)?Math.min(.45,Math.max(.15,route.step)):.25;
  const radius=finite(route.radius)?Math.min(.65,Math.max(.20,route.radius)):.32;
  const width=Math.floor((area.maxX-area.minX)/step)+1;
  const depth=Math.floor((area.maxZ-area.minZ)/step)+1;
  if(width<1||depth<1||width*depth>8000)return false;
  // Mark occupied spans instead of testing every off-map/world collider at
  // every sample. This also keeps preview validation cheap on mobile.
  const cells=new Uint8Array(width*depth);
  for(const b of blocks){
    const i0=Math.max(0,Math.floor((b.minX-radius+EDGE-area.minX)/step)+1);
    const i1=Math.min(width-1,Math.ceil((b.maxX+radius-EDGE-area.minX)/step)-1);
    const j0=Math.max(0,Math.floor((b.minZ-radius+EDGE-area.minZ)/step)+1);
    const j1=Math.min(depth-1,Math.ceil((b.maxZ+radius-EDGE-area.minZ)/step)-1);
    if(i0>i1||j0>j1)continue;
    for(let j=j0;j<=j1;j++)cells.fill(1,j*width+i0,j*width+i1+1);
  }
  const node=point=>{
    if(!point||![point.x,point.z].every(finite))return -1;
    const i=Math.round((point.x-area.minX)/step),j=Math.round((point.z-area.minZ)/step);
    if(i<0||j<0||i>=width||j>=depth)return -1;
    return j*width+i;
  };
  for(const link of route.links){
    const start=node(link?.from),goal=node(link?.to);
    if(start<0||goal<0||cells[start]||cells[goal])return false;
    const visited=new Uint8Array(cells.length),queue=[start];visited[start]=1;
    for(let q=0;q<queue.length&&!visited[goal];q++){
      const p=queue[q],i=p%width,j=(p-i)/width;
      const ns=[i>0?p-1:-1,i+1<width?p+1:-1,j>0?p-width:-1,j+1<depth?p+width:-1];
      for(const n of ns)if(n>=0&&!cells[n]&&!visited[n]){visited[n]=1;queue.push(n);}
    }
    if(!visited[goal])return false;
  }
  return true;
}

// Geometry comes entirely from the host, never a claimed client footprint:
// size = {halfX,halfZ}; regions = market spans; blockers = permanent walls,
// counters, etc.; corridors = mandatory door/walking zones; actors = current
// positions/props. Optional route validates named paths still connect.
export function marketPlacementValid(raw,{size,regions=[],blockers=[],corridors=[],fixtures=[],actors=[],route=null,margin=.10,shelfType=null,requiredFaces=[]}={}){
  const candidate=marketFixtureBounds(raw,size,margin);
  if(!candidate)return {ok:false,code:'invalid'};
  if(!regions.some(r=>{const b=staticBox(r);return b&&inside(candidate,b);}))return {ok:false,code:'outside'};
  const walls=blockers.map(staticBox).filter(Boolean);
  const shelves=fixtures.map(staticBox).filter(Boolean);
  const blocked=[...walls,...shelves,...corridors.map(staticBox).filter(Boolean)];
  if(blocked.some(b=>clashes(candidate,b)))return {ok:false,code:'blocked'};
  for(const actor of actors){
    if(!actor||![actor.x,actor.z].every(finite))continue;
    const r=finite(actor.radius)?Math.max(0,Math.min(2,actor.radius)):.35;
    if(clashes(candidate,staticBox({x:actor.x,z:actor.z,halfX:r,halfZ:r})))return {ok:false,code:'occupied'};
  }
  const routeWalls=Array.isArray(route?.blockers)?route.blockers.map(staticBox).filter(Boolean):walls;
  if(route&&!routeExists(route,[...routeWalls,...shelves,candidate]))return {ok:false,code:'path'};
  if(shelfType&&route?.links?.[0]?.from){
    const angle=raw.turn*Math.PI/2,s=Math.sin(angle),c=Math.cos(angle);
    const faceChecks=face=>[0,-.55,.55].flatMap(column=>[.38,.57].map(gap=>{
      const side=column*size.halfX,d=face*(size.halfZ+gap);
      return {x:raw.x+c*side+s*d,z:raw.z-s*side+c*d};
    }));
    // A shelf can fit physically but still face a wall. Test one standing
    // point on a real selling face, not merely the doorway-to-till path.
    const blocks=[...routeWalls,...shelves,candidate];
    const reaches=face=>faceChecks(face).some(to=>routeExists({...route,links:[{from:route.links[0].from,to}]},blocks));
    if(requiredFaces.length?!requiredFaces.every(reaches):!reaches(1)&&(shelfType!=='food'||!reaches(-1)))
      return {ok:false,code:'face-blocked'};
  }
  return {ok:true,code:'ok'};
}

export function marketFixtureAction(previous,request={},geometry={}){
  const layout=normalizeMarketFixtureLayout(previous,geometry);
  const {action,id,actor,canEdit=false,isBusy=()=>false}=request;
  let cash=request.cash;
  const reject=code=>({code,layout,cash});
  if(!canEdit||!finite(cash))return reject('invalid');
  const type=['remove','move'].includes(action)?shelfIdType(id):(request.shelfType==='drink'?'drink':'food');
  if(type==='drink'&&!Object.hasOwn(layout,'drinkAvailable'))return reject('invalid');
  const inventory=type==='drink'?'drinkAvailable':'available';
  const sizeForId=geometry.sizeForId||(()=>geometry.size);
  const configuredSize=type==='drink'?geometry.drinkSize:geometry.size;
  const buy=type==='drink'?DRINK_SHELF_BUY:SHOP_SHELF_BUY,sell=type==='drink'?DRINK_SHELF_SELL:SHOP_SHELF_SELL;
  if(action==='buy'){
    const cap=type==='drink'?MAX_DRINK_SHELVES:geometry.max===undefined?MAX_MARKET_SHELVES:clampInt(geometry.max,MAX_MARKET_SHELVES);
    if(installedShelfCount(layout,type)+layout[inventory]>=cap)return reject('limit');
    if(cash<buy)return reject('funds');
    if(cash-buy<(request.stockReserve||0))return reject('stock-reserve');
    layout[inventory]++;cash-=buy;
  }else if(action==='sell'){
    if(!layout[inventory])return reject('no-shelf');
    layout[inventory]--;cash+=sell;
  }else if(action==='install'||action==='move'||action==='remove'){
    const index=layout.installed.indexOf(id);
    if(action!=='install'){
      if(index<0)return reject('empty-slot');
      if(marketFixtureDistance(layout.poses[id],sizeForId(id),actor)>SHOP_SHELF_REACH)return reject('distance');
      if(isBusy(id,action))return reject('in-use');
    }
    if(action==='remove'){
      layout.installed.splice(index,1);delete layout.poses[id];layout[inventory]++;
    }else{
      if(action==='install'&&!layout[inventory])return reject('no-shelf');
      const wanted=marketFixturePose(request.pose,{snap:true});
      if(!wanted)return reject('invalid');
      if(marketFixtureDistance(wanted,configuredSize,actor)>(geometry.placeReach??3.2))return reject('distance');
      const fixtures=layout.installed.filter(k=>action!=='move'||k!==id).map(k=>marketFixtureBounds(layout.poses[k],sizeForId(k))).filter(Boolean);
      const verdict=marketPlacementValid(wanted,{...geometry,size:configuredSize,shelfType:geometry.checkStockFace?type:null,requiredFaces:action==='move'?geometry.requiredFaces||[]:[],fixtures:[...(geometry.fixtures||[]),...fixtures]});
      if(!verdict.ok)return reject(verdict.code);
      const key=action==='move'?id:[...new Set([...(geometry.idPool||[]),...Object.keys(geometry.legacyPoses||{})])].find(
        k=>typeof k==='string'&&SHELF_ID.test(k)&&shelfIdType(k)===type&&!layout.installed.includes(k)
      );
      if(!key)return reject('limit');
      layout.poses[key]=wanted;
      if(action==='install'){layout[inventory]--;layout.installed.push(key);layout.installed.sort();}
      return {code:action,layout,cash,id:key};
    }
  }else return reject('invalid');
  return {code:action,layout,cash};
}

// Local pose under an authored pallet's origin. The first six are on the
// deck; the four top boxes align with lower boxes rather than overhanging.
// Asset and carton height are measured by the caller, never client supplied.
export function palletBoxPose(index,{deckY=.145,cartonHeight=.57,stepX=.97,stepZ=.82}={}){
  if(!Number.isInteger(index)||index<0||index>=MAX_PALLET_BOXES||
     ![deckY,cartonHeight,stepX,stepZ].every(finite)||deckY<0||cartonHeight<=0||stepX<=0||stepZ<=0)return null;
  const layer=index<6?0:1;
  const slot=layer?[0,2,3,5][index-6]:index;
  return {x:((slot%3)-1)*stepX,y:deckY+layer*cartonHeight,z:(Math.floor(slot/3)-.5)*stepZ,
    layer,support:layer?slot:null};
}

// Let callers preserve carton IDs and physical stacking after arbitrary player
// pickups. A base carton with a carton above is taken only after the top one.
export function nextPalletBoxSlot(occupied){
  const used=new Set(Array.isArray(occupied)?occupied.filter(i=>Number.isInteger(i)&&i>=0&&i<MAX_PALLET_BOXES):[]);
  for(let i=0;i<MAX_PALLET_BOXES;i++)if(!used.has(i))return i;
  return -1;
}
export function freePalletBoxSlots(occupied){
  const used=new Set(Array.isArray(occupied)?occupied:[]);
  return Array.from({length:MAX_PALLET_BOXES},(_,i)=>i).filter(i=>!used.has(i));
}
export function palletBoxCanTake(index,occupied){
  if(!Number.isInteger(index)||index<0||index>=MAX_PALLET_BOXES||!Array.isArray(occupied)||!occupied.includes(index))return false;
  return index>=6||!occupied.some(top=>top>=6&&palletBoxPose(top)?.support===index);
}
