import {DEFAULT_PLAYER_VEHICLE,PLAYER_VEHICLES,normalizeRedCarDurability} from './player-car.mjs?v=native-fitted1';

const listings = [
  {id:'rally-hatch',price:8500,name:'Mesa Rally',type:'Kompakt otomatik',
    description:'Hafif, seri ve kolay döner. Şehirden istasyona her gün uğrayanlar için.'},
  {id:'utility-pickup',price:13500,name:'Mesa Utility',type:'Otomatik pikap',
    description:'Uzun yol ve kumlu dönüşler için ağır, dengeli bir pikap.'},
  {id:'desert-suv',price:20500,name:'Mesa Outrider',type:'Otomatik arazi aracı',
    description:'Galerinin en büyük deposu; uzak tamirciye ve çöl gezilerine rahat gider.'},
  {id:'mesa-comfort',price:9600,name:'Mesa Comfort',type:'Dört kapılı otomatik',
    description:'Sürücüye yakın direksiyon, rahat oturuş ve dengeli fren. İki karakterin de erişimine göre ayarlandı.'}
];
export const GARAGE_CATALOG=Object.freeze(listings.map(item=>Object.freeze({
  ...item,tankLitres:PLAYER_VEHICLES[item.id].tank
})));
const allowed=new Set([DEFAULT_PLAYER_VEHICLE,...GARAGE_CATALOG.map(item=>item.id)]);

export function normalizeGarage(raw){
  const owned=[DEFAULT_PLAYER_VEHICLE];
  for(const id of Array.isArray(raw?.owned)?raw.owned.slice(0,16):[]){
    if(typeof id==='string'&&allowed.has(id)&&!owned.includes(id))owned.push(id);
  }
  return {owned};
}
export function garageActiveId(raw,garage){
  return typeof raw==='string'&&normalizeGarage(garage).owned.includes(raw)?raw:DEFAULT_PLAYER_VEHICLE;
}
export function garagePurchase(previous,id,cash){
  const garage=normalizeGarage(previous),item=GARAGE_CATALOG.find(e=>e.id===id);
  if(!item||!Number.isFinite(cash)||cash<0)return {garage,cash,code:'invalid'};
  if(garage.owned.includes(id))return {garage,cash,code:'owned'};
  if(cash<item.price)return {garage,cash,code:'funds'};
  garage.owned.push(id);
  return {garage,cash:cash-item.price,code:'bought'};
}
export function garageFuelCheckpoint(raw,garage){
  const state=normalizeGarage(garage),vehicleId=garageActiveId(raw?.vehicleId,state),fuelByVehicle={};
  for(const id of state.owned){
    const qty=raw?.fuelByVehicle?.[id];
    if(Number.isFinite(qty))fuelByVehicle[id]=Math.max(0,Math.min(PLAYER_VEHICLES[id].tank,qty));
  }
  const activeConfig=PLAYER_VEHICLES[vehicleId];
  const fuel=typeof raw?.vehicleId==='string'&&raw.vehicleId!==vehicleId
    ?fuelByVehicle[vehicleId]??activeConfig.initialFuel
    :Number.isFinite(raw?.fuel)?Math.max(0,Math.min(activeConfig.tank,raw.fuel)):fuelByVehicle[vehicleId]??activeConfig.initialFuel;
  const condition=garageDurabilityCheckpoint(raw,state,vehicleId);
  return {vehicleId,fuel,fuelByVehicle,...condition};
}
/** Preserve older saves while accepting only owned vehicles and finite states. */
export function garageDurabilityCheckpoint(raw,garage,vehicleId=DEFAULT_PLAYER_VEHICLE){
  const {owned}=normalizeGarage(garage),durabilityByVehicle={};
  for(const id of owned){
    const condition=raw?.durabilityByVehicle?.[id];
    if(Number.isFinite(condition))durabilityByVehicle[id]=normalizeRedCarDurability(condition);
  }
  const matching=typeof raw?.vehicleId!=='string'||raw.vehicleId===vehicleId;
  const condition=matching&&Number.isFinite(raw?.durability)?normalizeRedCarDurability(raw.durability):durabilityByVehicle[vehicleId];
  return {...(condition===undefined?{}:{durability:condition}),
    ...(Object.keys(durabilityByVehicle).length?{durabilityByVehicle}:{})};
}
