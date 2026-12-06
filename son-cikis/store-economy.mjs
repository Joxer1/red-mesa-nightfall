export const CASHIER_COST=3000;
export const NPC_CASHIER='@store-cashier';
export function cashierStatus(value){
  return value==='working'||value==='leave'?value:'none';
}
export function cashierAction(value,verb,cash){
  const status=cashierStatus(value);
  if(verb==='hire'&&status==='none')
    return cash>=CASHIER_COST?{status:'working',cash:cash-CASHIER_COST,result:'hired'}:{status,cash,result:'poor'};
  if(verb==='pause'&&status==='working')return {status:'leave',cash,result:'paused'};
  if(verb==='resume'&&status==='leave')return {status:'working',cash,result:'resumed'};
  if(verb==='fire'&&status!=='none')return {status:'none',cash,result:'fired'};
  return {status,cash,result:'invalid'};
}
export function cashierJob({status,waiting,owned,blocked,busy,ready,remaining}){
  if(status!=='working'||blocked||!ready)return null;
  if(owned)return remaining>0?'scan':'pay';
  return waiting&&!busy?'start':null;
}

// Casting for these authored fictional avatars, not a guess from a player's
// voice or name. The cashier fallback uses the visibly different attendant.
const FEMALE_COUNTER_VOICES=new Set([
  'barista','camper-f','diner-waitress-f','gas-attendant-f','grandma',
  'mechanic-f','office-worker','receptionist','schoolgirl'
]);
export function cashierDialogueLines(phase,cashierModel,customerModel){
  if(phase!=='greet'&&phase!=='done')return [];
  return [
    {key:phase==='greet'?'cashier_greet':'cashier_done',
     voice:FEMALE_COUNTER_VOICES.has(cashierModel)?'f':'m',name:'Kasiyer'},
    {key:phase==='greet'?'shopper_greet':'shopper_done',
     voice:FEMALE_COUNTER_VOICES.has(customerModel)?'f':'m',name:'Müşteri'},
  ];
}

export const SHOPPER_FAREWELL_VARIANTS=3;
// Incremented only after the sale commits on the host; left adjacent lines
// distinct even when both shoppers are played by the same voice actor.
export function shopperFarewellVariant(successfulSales){
  return Number.isSafeInteger(successfulSales)&&successfulSales>0?(successfulSales-1)%SHOPPER_FAREWELL_VARIANTS:0;
}
export function shopperFarewellLine(model,variant){
  if(!Number.isInteger(variant)||variant<0||variant>=SHOPPER_FAREWELL_VARIANTS)return null;
  return {key:'shopper_done',voice:FEMALE_COUNTER_VOICES.has(model)?'f':'m',name:'Müşteri',variant};
}

export const PREMIUM_PRODUCTS=Object.freeze([
  Object.freeze({id:'premium-bottle',kind:'premium-bottle',base:'product-bottle',name:'PREMIUM İÇECEK',label:'Özel soğuk kahve',price:360,retail:85,color:'#665293'}),
  Object.freeze({id:'premium-bag',kind:'premium-bag',base:'product-bag',name:'PREMIUM ATIŞTIRMALIK',label:'Özel çikolata',price:420,retail:105,color:'#7d5486'}),
  Object.freeze({id:'premium-box',kind:'premium-box',base:'product-box',name:'PREMIUM GIDA',label:'Gurme bisküvi',price:510,retail:130,color:'#966540'}),
]);
// SKU IDs are stable in carts, cartons, rack slots, checkout and saves.
export const DRINK_PRODUCTS=Object.freeze([
  Object.freeze({id:'drink-soda',kind:'drink-soda',base:'product-bottle',name:'SODA KOLİSİ',label:'Soda',detail:'6 adet · Sade maden suyu',price:92,retail:18,color:'#16705d'}),
  Object.freeze({id:'drink-milk',kind:'drink-milk',base:'product-bottle',name:'SÜT KOLİSİ',label:'Süt',detail:'6 adet · Sade süt',price:108,retail:22,color:'#225e9a'}),
  Object.freeze({id:'drink-energy',kind:'drink-energy',base:'product-bottle',name:'ENERJİ İÇECEĞİ KOLİSİ',label:'Enerji içeceği',detail:'6 adet · Enerji içeceği',price:138,retail:28,color:'#313d7c'}),
]);
const SPECIALTY_PRODUCTS=Object.freeze([...DRINK_PRODUCTS,...PREMIUM_PRODUCTS]);
const specialtyByKind=new Map(SPECIALTY_PRODUCTS.map(p=>[p.kind,p]));
const specialtyByLabel=new Map(SPECIALTY_PRODUCTS.map(p=>[p.label,p.kind]));
const STORE_BASICS=new Map([
  ['product-box',Object.freeze({label:'Bisküvi',retail:25})],
  ['product-bag',Object.freeze({label:'Cips',retail:30})],
  ['product-bottle',Object.freeze({label:'Soğuk su',retail:15})],
]);
export const SUPPLIER_IDS=['bottle','bag','box',...SPECIALTY_PRODUCTS.map(p=>p.id)];
export const MAX_SUPPLY_CARTONS=10;
export const SUPPLIER_SHIPPING=20;
export function supplierStockReserve(products,{opened=false,stocked=false}={}){
  if(opened||stocked)return 0;
  const cheapest=Math.min(...products.filter(product=>!premiumProduct(product.kind)).map(product=>product.price));
  return Number.isFinite(cheapest)?cheapest+SUPPLIER_SHIPPING:0;
}
export function supplierOrderStatus({stockUnlocked,pending,cartons,freeSlots,cash,total}){
  if(!stockUnlocked)return 'first-shelf';
  if(pending)return 'pending';
  if(!Number.isSafeInteger(cartons)||cartons<1)return 'empty';
  if(cartons>MAX_SUPPLY_CARTONS)return 'limit';
  if(cartons>freeSlots)return 'capacity';
  if(cash<total)return 'funds';
  return 'ordered';
}
export function supplierQuantity(value){
  const n=Number(value);
  return Number.isFinite(n)?Math.max(0,Math.min(MAX_SUPPLY_CARTONS,Math.trunc(n))):0;
}
export function supplierMayOrderStock(layout){
  return (Number.isInteger(layout?.available)&&layout.available>0)||(Number.isInteger(layout?.drinkAvailable)&&layout.drinkAvailable>0)||
    (Array.isArray(layout?.installed)&&layout.installed.length>0);
}
export function premiumProduct(kind){return PREMIUM_PRODUCTS.find(p=>p.kind===kind);}
export function specialtyProduct(kind){return specialtyByKind.get(kind);}
export function specialtyLabelKind(label){return specialtyByLabel.get(label);}
export function baseProductKind(kind){return specialtyProduct(kind)?.base||kind;}
export function isStoreProduct(kind){return STORE_BASICS.has(baseProductKind(kind));}
export function storeProductDetails(kind){return specialtyProduct(kind)||STORE_BASICS.get(kind);}
export function premiumLabelKind(label){return PREMIUM_PRODUCTS.find(p=>p.label===label)?.kind;}
function variantCart(stock,lookUp,random){
  const available=stock.filter(p=>lookUp(p.kind));
  if(!available.length)return null;
  if(available.length<stock.length&&random()>=.42)return null;
  const unit=available[Math.min(available.length-1,Math.floor(random()*available.length))];
  const product=lookUp(unit.kind);
  const picks=available.filter(p=>p.kind===unit.kind).slice(0,2);
  return {catalog:{items:[picks.length+' × '+product.label],itemPrices:[product.retail],
    total:product.retail*picks.length,units:picks.length},picks};
}

export function premiumCart(stock,random=Math.random){return variantCart(stock,premiumProduct,random);}
export function specialtyCart(stock,random=Math.random){return variantCart(stock,specialtyProduct,random);}
