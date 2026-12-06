import {baseProductKind,isStoreProduct} from './store-economy.mjs?v=typed1';

export const DRINK_SHELF_BUY=155;
export const DRINK_SHELF_SELL=110;
export const MAX_DRINK_SHELVES=2;
export const DRINK_SHELF_IDS=Object.freeze(['drink-shelf-0','drink-shelf-1']);
export const shelfIdType=id=>DRINK_SHELF_IDS.includes(id)?'drink':'food';
export const productShelfType=kind=>baseProductKind(kind)==='product-bottle'?'drink':'food';
export const acceptsShelfProduct=(type,kind)=>isStoreProduct(kind)&&type===productShelfType(kind);
export const availableShelfCount=(layout,type)=>type==='drink'?(layout?.drinkAvailable||0):(layout?.available||0);
export const installedShelfCount=(layout,type)=>layout?.installed?.filter(id=>shelfIdType(id)===type).length||0;
export const ownsShelfType=(layout,type)=>availableShelfCount(layout,type)+installedShelfCount(layout,type)>0;

// Six authored supports spread across the open front, using two middle tiers.
export function drinkShelfSupports(sockets){
  return [13,16,19,25,28,31].map(index=>{
    const s=sockets?.['place_'+index];
    const p=Array.isArray(s)?s:s?.position??s?.pos;
    return Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(Number.isFinite)?{x:p[0],y:p[1],z:p[2]}:null;
  });
}

// Move legacy stock that was historically allowed on either category, without
// replacing other cartons or charging the player again.
export function recoverMismatchedShelfStock(shelves){
  const byKind=new Map();
  let moved=0;
  const racks=shelves.map(shelf=>({...shelf,products:shelf.products.filter(product=>{
    if(acceptsShelfProduct(shelfIdType(shelf.id),product.kind))return true;
    if(!isStoreProduct(product.kind))return false;
    const items=byKind.get(product.kind)||[];
    items.push(product.kind);byKind.set(product.kind,items);moved++;return false;
  })}));
  const held=[];
  for(const [kind,items] of byKind)for(let i=0;i<items.length;i+=6)held.push({kind,items:items.slice(i,i+6)});
  return {shelves:racks,held,moved};
}
