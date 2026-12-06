export const STATION_PUMP_UPGRADES=Object.freeze([
  Object.freeze({id:'pump-b1',label:'B1',price:650}),
  Object.freeze({id:'pump-a1',label:'A1',price:1250}),
  Object.freeze({id:'pump-b2',label:'B2',price:2200}),
  Object.freeze({id:'pump-a2',label:'A2',price:3500}),
]);
export const STATION_NEIGHBORHOOD_PRICE=1800;
export const MARKET_DELIVERY_UNLOCK_PRICE=900;
export const STATION_PARKING_PRICE=1400;
const IDS=STATION_PUMP_UPGRADES.map(p=>p.id);
export function normalizeStationProgression(raw){
  const pumps=Array.isArray(raw?.pumps)?IDS.filter(id=>raw.pumps.includes(id)):[];
  const shopOpened=raw?.shopOpened===true;
  return {shopOpened,pumps,neighborhood:pumps.length>0&&raw?.neighborhood===true,
    ...(shopOpened&&raw?.parking===true?{parking:true}:{}),
    ...(shopOpened&&raw?.deliveryService===true?{deliveryService:true}:{})};
}
export function restoreStationProgression(world){
  if(!world||typeof world!=='object')return normalizeStationProgression();
  const state=Object.hasOwn(world,'progression')?normalizeStationProgression(world.progression):
    {shopOpened:world.shopOpened===true,pumps:[...IDS],neighborhood:true};
  // Existing saves that already paid for the automated courier keep access.
  return state.shopOpened&&world.marketCourierHired===true?{...state,deliveryService:true}:state;
}
export function stationProgressionAction(current,{action,id,cash,cleanupComplete,stockedShelf}={}){
  const state=normalizeStationProgression(current);
  const result=(code,nextCash=cash)=>({state,cash:nextCash,result:code});
  if(action==='open'){
    if(state.shopOpened)return result('already');
    if(cleanupComplete!==true)return result('cleanup');
    if(stockedShelf!==true)return result('stock');
    state.shopOpened=true;return result('opened');
  }
  if(action==='parking'){
    if(!state.shopOpened)return result('closed');
    if(state.parking)return result('already');
    if(!Number.isFinite(cash)||cash<STATION_PARKING_PRICE)return result('poor');
    state.parking=true;return result('bought',cash-STATION_PARKING_PRICE);
  }
  if(action==='delivery-service'){
    if(!state.shopOpened)return result('closed');
    if(state.deliveryService)return result('already');
    if(!Number.isFinite(cash)||cash<MARKET_DELIVERY_UNLOCK_PRICE)return result('poor');
    state.deliveryService=true;
    return result('bought',cash-MARKET_DELIVERY_UNLOCK_PRICE);
  }
  if(action!=='pump'&&action!=='neighborhood')return result('invalid');
  if(!state.shopOpened)return result('closed');
  const pump=action==='pump'?STATION_PUMP_UPGRADES.find(p=>p.id===id):null;
  if(action==='pump'){
    if(!pump)return result('invalid');
    if(state.pumps.includes(id))return result('already');
  }else{
    if(state.neighborhood)return result('already');
    if(!state.pumps.length)return result('pump-required');
  }
  const price=pump?.price??STATION_NEIGHBORHOOD_PRICE;
  if(!Number.isFinite(cash)||cash<price)return result('poor');
  if(pump)state.pumps=IDS.filter(x=>x===id||state.pumps.includes(x));
  else state.neighborhood=true;
  return result('bought',cash-price);
}
