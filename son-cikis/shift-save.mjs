import {normalizeGarage,garageFuelCheckpoint} from './vehicle-garage.mjs?v=1';
import {marketFixturePose} from './market-fixture-placement.mjs?v=typed1';
import {normalizeStationProgression} from './station-progression.mjs?v=delivery1';
import {normalizeTrafficCheckpoint} from './traffic-day.mjs?v=1';
import {normalizeHomeNeeds} from './station-home.mjs?v=walkin2';
import {makeStationLedger} from './station-ledger.mjs?v=20min1';
import {PUMP_WORKER_SLOTS} from './pump-workers.mjs';
import {isStoreProduct,cashierStatus,SUPPLIER_IDS} from './store-economy.mjs?v=typed1';
export const SHIFT_SAVE_KEY='red-mesa.shift-save.v1';
export const SHIFT_SAVE_VERSION=1;
// Legacy v1 saves do not declare a mode. They remain readable and can be
// opened explicitly as a room, without restoring a dead connection.
export function shiftResumeMode(save,choice='saved'){
  if(choice==='host'||choice==='solo')return choice;
  return save?.mode==='host'?'host':'solo';
}
const MAX_SAVE_CHARS=120000;
function object(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}
function number(value,min,max,integer=false){
  if(!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value)))throw new TypeError('number');
  return value;
}
function boolean(value){
  if(typeof value!=='boolean')throw new TypeError('boolean');
  return value;
}
function id(value){
  if(typeof value!=='string'||!/^[a-zA-Z0-9_.:-]{1,100}$/.test(value))throw new TypeError('id');
  return value;
}
function product(value){
  if(!isStoreProduct(value))throw new TypeError('product');
  return value;
}
function array(value,limit,read){
  if(!Array.isArray(value)||value.length>limit)throw new TypeError('array');
  return value.map(read);
}
function unique(values,selector=x=>x){
  if(new Set(values.map(selector)).size!==values.length)throw new TypeError('duplicate');
  return values;
}
function coords(value){
  if(!object(value))throw new TypeError('position');
  return {x:number(value.x,-5000,5000),y:number(value.y,-100,150),z:number(value.z,-5000,5000)};
}
export function cleanShiftSave(raw){
  try{
    if(!object(raw)||raw.version!==SHIFT_SAVE_VERSION||!object(raw.player)||
       !object(raw.world)||!object(raw.world.shelfLayout)||!object(raw.world.redCar)||
       !object(raw.world.supplier)||!object(raw.world.doors))return null;
    const p=raw.player,w=raw.world,l=w.shelfLayout,c=w.redCar,d=w.doors;
    const hasGarage=object(w.vehicleGarage)||typeof c.vehicleId==='string',garage=normalizeGarage(w.vehicleGarage);
    if(typeof p.color!=='string'||!/^#[a-fA-F0-9]{6}$/.test(p.color))return null;
    const installed=unique(array(l.installed,80,id));
    const shelves=unique(array(w.shelves,80,shelf=>{
      if(!object(shelf))throw new TypeError('shelf');
      const shelfId=id(shelf.id);
      if(!installed.includes(shelfId))throw new TypeError('uninstalled shelf');
      return {id:shelfId,products:unique(array(shelf.products,6,item=>{
        if(!object(item))throw new TypeError('shelf product');
        return {slot:number(item.slot,0,5,true),kind:product(item.kind)};
      }),item=>item.slot)};
    }),shelf=>shelf.id);
    if(shelves.length!==installed.length)return null;
    const crates=unique(array(w.crates,160,crate=>{
      if(!object(crate))throw new TypeError('crate');
      return {id:id(crate.id),kind:product(crate.kind),position:coords(crate.position),
        yaw:number(crate.yaw,-1e6,1e6),items:array(crate.items,6,product)};
    }),crate=>crate.id);
    if(raw.mode!==undefined&&raw.mode!=='host'&&raw.mode!=='solo')return null;
    const traffic=normalizeTrafficCheckpoint(w.traffic);
    return {
      version:SHIFT_SAVE_VERSION,savedAt:number(raw.savedAt,0,9e15,true),
      ...(raw.mode===undefined?{}:{mode:raw.mode}),
      player:{position:coords(p.position),yaw:number(p.yaw,-1e6,1e6),pitch:number(p.pitch,-Math.PI,Math.PI),
        character:id(p.character),color:p.color.toLowerCase()},
      world:{
        cash:number(w.cash,0,1e12),stock:number(w.stock,0,100000,true),served:number(w.served,0,10000000,true),
        shopOpened:boolean(w.shopOpened),generatorFound:boolean(w.generatorFound),
        ...(w.guardDog===undefined?{}:{guardDog:boolean(w.guardDog)}),
        ...(w.cashier===undefined?{}:{cashier:cashierStatus(w.cashier)}),
        ...(w.marketCourierHired===undefined?{}:{marketCourierHired:boolean(w.marketCourierHired)}),
        ...(w.stationLedger===undefined?{}:{stationLedger:makeStationLedger(w.stationLedger)}),
        ...(Object.hasOwn(w,'progression')?{progression:normalizeStationProgression(w.progression)}:{}),
        ...(w.cleanup?.version===1&&typeof w.cleanup.enabled==='boolean'?{cleanup:{
          version:1,enabled:w.cleanup.enabled,cleaned:Array.isArray(w.cleanup.cleaned)?
            [...new Set(w.cleanup.cleaned.filter(x=>typeof x==='string'&&/^[\w.-]{1,40}$/.test(x)))].slice(0,32):[]
        }}:{}),
        ...(w.pumpWorkers===undefined?{}:{pumpWorkers:Object.fromEntries(PUMP_WORKER_SLOTS
          .filter(slot=>w.pumpWorkers?.[slot.id]===true).map(slot=>[slot.id,true]))}),
        ...(w.businessClosed===undefined?{}:{businessClosed:boolean(w.businessClosed)}),
        ...(traffic?{traffic}:{}),
        ...(w.houseNeeds===undefined?{}:{houseNeeds:normalizeHomeNeeds(w.houseNeeds)}),
        ...(w.homeRevision===undefined?{}:{homeRevision:number(w.homeRevision,1,2,true)}),
        shelfLayout:{installed,available:number(l.available,0,80,true),
          ...(l.drinkAvailable===undefined?{}:{drinkAvailable:number(l.drinkAvailable,0,2,true)}),
          ...(object(l.poses)?{poses:Object.fromEntries(installed.flatMap(key=>{
            const pose=marketFixturePose(l.poses[key]);return pose?[[key,pose]]:[];
          }))}:{})},shelves,crates,
        supplier:Object.fromEntries(SUPPLIER_IDS.filter((key,i)=>i<3||w.supplier[key]!==undefined)
          .map(key=>[key,number(w.supplier[key],0,10,true)])),
        ...(hasGarage?{vehicleGarage:garage}:{}),
        redCar:{x:number(c.x,-5000,5000),z:number(c.z,-5000,5000),yaw:number(c.yaw,-1e6,1e6),
          ...(hasGarage?garageFuelCheckpoint(c,garage):{fuel:number(c.fuel,0,100)})},
        doors:{store:boolean(d.store),staff:boolean(d.staff),garage:boolean(d.garage)}
      }
    };
  }catch{return null;}
}
export function readShiftSave(storage){
  try{
    const raw=storage.getItem(SHIFT_SAVE_KEY);
    if(raw===null)return {status:'empty',raw:null,data:null};
    if(typeof raw!=='string'||raw.length>MAX_SAVE_CHARS)return {status:'corrupt',raw,data:null};
    let data;
    try{data=cleanShiftSave(JSON.parse(raw));}catch{}
    return data?{status:'ok',raw,data}:{status:'corrupt',raw,data:null};
  }catch{return {status:'unavailable',raw:null,data:null};}
}
export function writeShiftSave(storage,data,expectedRaw){
  const normalized=cleanShiftSave(data);
  if(!normalized)return {status:'invalid'};
  const raw=JSON.stringify(normalized);
  if(raw.length>MAX_SAVE_CHARS)return {status:'invalid'};
  try{
    if(storage.getItem(SHIFT_SAVE_KEY)!==expectedRaw)return {status:'conflict'};
    storage.setItem(SHIFT_SAVE_KEY,raw);
    return {status:'ok',raw,data:normalized};
  }catch{return {status:'unavailable'};}
}
export function shiftSaveBlocker(state){
  if(state.guest)return 'guest';
  if(!state.started||!state.parked)return 'start';
  return state.syncing?'sync':'';
}

// Project the end of transient interactions into the save without mutating live
// racks, reservations, wallets, or cartons. An occupied slot is never replaced.
export function projectShiftInventory({shelves,crates,stock,returns,held,locate}){
  const racks=shelves.map(s=>({...s,products:s.products.map(product=>({...product}))}));
  const cartons=crates.slice(),ids=new Set(crates.map(crate=>crate.id));
  const add=(item)=>{
    if(!isStoreProduct(item.kind))return;
    let id=typeof item.id==='string'&&/^[a-zA-Z0-9_.:-]{1,100}$/.test(item.id)?item.id:'save-recovery-'+cartons.length;
    if(ids.has(id))return;
    ids.add(id);
    cartons.push({id,kind:item.kind,items:item.items.slice(0,6),...locate(cartons.length-crates.length,cartons)});
  };
  for(const item of held)add(item);
  for(const item of returns){
    if(!isStoreProduct(item.kind))continue;
    const rack=racks.find(s=>s.id===item.shelfId);
    if(rack&&!rack.products.some(p=>p.slot===item.slot)){
      rack.products.push({slot:item.slot,kind:item.kind});
      stock++;
    }else add({kind:item.kind,items:[item.kind]});
  }
  return {shelves:racks,crates:cartons,stock};
}
