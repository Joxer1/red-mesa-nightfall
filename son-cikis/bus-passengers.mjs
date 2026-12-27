import {BUS_PASSENGER_X,BUS_CABIN_FLOOR} from './bus-cabin.mjs?v=vehicle-rig2';
// Scene-independent service motion. Every peer samples this plan from the
// host's existing bus phase/elapsed packet, without extra avatar packets.
const u=x=>Math.min(1,Math.max(0,x));
const smooth=x=>{x=u(x);return x*x*(3-2*x);};
const span=(x,a,b)=>smooth((x-a)/(b-a));
export const BUS_SERVICE=Object.freeze({originDwell:13,midStart:12,midEnd:20,ride:34,alight:8.4,leave:6.8});
const actor=(mode,amount,dock)=>({mode,amount:u(amount),dock});
export const BUS_NPCS=Object.freeze([
  {ids:['yard-worker','detective'],seat:{x:.5,z:1.16,cushionY:1.39},name:'Otobüs şoförü'},
  {ids:['office-worker','trucker'],seat:{x:-BUS_PASSENGER_X,z:-.96,cushionY:1.39},name:'Ara durak yolcusu'},
  {ids:['camper-f','diner-waitress-f'],seat:{x:BUS_PASSENGER_X,z:-1.68,cushionY:1.39},name:'Son durak yolcusu'},
  {ids:['camper','detective'],seat:{x:-BUS_PASSENGER_X,z:-1.68,cushionY:1.39},name:'Ara duraktan binen yolcu'},
  {ids:['receptionist','gas-attendant-f'],seat:{x:BUS_PASSENGER_X,z:-.96,cushionY:1.39},name:'Ayakta bekleyen yolcu'},
]);
export function busRideSegment(elapsed){
  const {midStart,midEnd,ride}=BUS_SERVICE;
  if(elapsed<midStart)return {key:'first',t:smooth(elapsed/midStart)};
  if(elapsed<midEnd)return {key:'mid',t:0};
  return {key:'last',t:smooth((elapsed-midEnd)/(ride-midEnd))};
}
export function busDoorAmount(state,elapsed){
  if(!state?.service)return 0;
  if(state.phase==='ready'){
    const duration=state.automatic?BUS_SERVICE.originDwell:24;
    return span(elapsed,0,.59)*(1-span(elapsed,duration-.8,duration));
  }
  if(state.phase==='boarding')return span((state.dwell||0)+elapsed,0,.59)*(1-span(elapsed,8.9,10));
  if(state.phase==='riding')return span(elapsed,BUS_SERVICE.midStart,BUS_SERVICE.midStart+.65)*
    (1-span(elapsed,BUS_SERVICE.midEnd-.95,BUS_SERVICE.midEnd));
  if(state.phase==='alighting')return span(elapsed,0,.65)*(1-span(elapsed,BUS_SERVICE.alight-.83,BUS_SERVICE.alight));
  return 0;
}
function boarding(elapsed,offset,dock){
  const time=elapsed-offset, t=(time-1.35)/2.4;
  return time<0?actor('wait',0,dock):t<0?actor('gather',time/1.35,dock):
    t<1?actor('board',t,dock):actor('seated',1,dock);
}
function exiting(elapsed,offset,dock){
  const t=(elapsed-offset)/2.45;
  return t<0?actor('seated',1,dock):t<1?actor('exit',t,dock):actor('walk-away',u((elapsed-offset-2.45)/14),dock);
}
export function busPassengerCue(state,elapsed,index){
  if(!state?.service||state.phase==='idle')return null;
  if(index===0)return actor('seated',1,'bus');
  if(index===4&&(state.marketMask&2))return null;
  if(state.phase==='approach')return index===3?null:actor('wait',0,'origin');
  if(state.phase==='ready'||state.phase==='boarding'){
    const t=elapsed+(state.phase==='boarding'?(state.dwell||0):0);
        // Stagger arrivals at the shared narrow step; a reserved inbound
    // customer takes precedence over the extra ambient rider.
    const mask=state.marketMask||0;
    const start=index===1?([.70,3.10,5.45,6.10][mask]??.70):
      index===4?5.95:mask===2?.89:2.86;
    return index===3?null:boarding(t,start,'origin');
  }
  if(state.phase==='riding'){
    const at=elapsed-BUS_SERVICE.midStart,span=BUS_SERVICE.midEnd-BUS_SERVICE.midStart;
    if(index===1){
      if(at<0)return actor('seated',1,'bus');
      return at<span?exiting(at,.63,'mid'):actor('walk-away',u((at-3.08)/14),'mid');
    }
    if(index===2||index===4)return actor('seated',1,'bus');
    return at<0?actor('wait',0,'mid'):at<span?boarding(at,3.18,'mid'):actor('seated',1,'bus');
  }
  if(state.phase==='alighting')return index===1?actor('walk-away',1,'mid'):exiting(elapsed,index===2?.80:index===4?5.65:3.19,'destination');
  if(state.phase==='leaving')return index===1?null:exiting(BUS_SERVICE.alight+elapsed,index===2?.80:index===4?5.65:3.19,'destination');
  return null;
}
const q=(x,y,z)=>({x,y,z}),mix=(a,b,t)=>q(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t);
const route=(points,u)=>{
  const i=Math.min(points.length-2,Math.floor(u*(points.length-1))),f=u*(points.length-1)-i;
  return mix(points[i],points[i+1],f);
};
export function busNpcCabinFrame(seat,cue,index){
  const {mode,amount}=cue;
  const perSeat=isNaN(index)?0:index;
  // Offside entrance (steering wheel is on the opposite side). Use real
  // stair heights, then travel down the center aisle, not through bench backs.
  const sideEntry=q(-1.50,0,1.28),step=q(-1.09,.39,1.28),lip=q(-.82,.68,1.28),
    forward=q(-.48,BUS_CABIN_FLOOR,1.29),aisle=q(0,BUS_CABIN_FLOOR,1.25),row=q(0,BUS_CABIN_FLOOR,seat.z),
    hips=q(seat.x,BUS_CABIN_FLOOR,seat.z);
  const wait=q(-2.20-(perSeat%2)*.13,0,1.23+((perSeat%2)?1.42:-.96));
  const exit=q(-3.18-(perSeat%2)*.58,0,2.42+((perSeat%2)?13.8:-9.4));
  if(mode==='seated')return {at:hips,yaw:0,sit:1,walking:false};
  if(mode==='wait')return {at:wait,yaw:Math.atan2(sideEntry.x-wait.x,sideEntry.z-wait.z),sit:0,walking:false};
  if(mode==='walk-away')return {at:mix(sideEntry,exit,smooth(amount)),yaw:Math.atan2(exit.x-sideEntry.x,exit.z-sideEntry.z),sit:0,walking:amount<.999};
  const p=mode==='exit'?1-amount:amount;
  const points=mode==='exit'?[sideEntry,step,lip,forward,aisle,row,hips]:[wait,sideEntry,step,lip,forward,aisle,row,hips];
  const turn=span(p,.84,.97),path=route(points,p),aim=route(points,u(p+(mode==='exit'?-.035:.035)));
  return {at:path,yaw:Math.atan2(aim.x-path.x,aim.z-path.z)*(1-turn),sit:span(p,.88,1),walking:p<.925&&p>.006};
}

export function busMarketPassengerCue(state,elapsed,index){
  if(!state?.service||index<0||index>1||!(state.marketMask&(1<<index))||state.phase==='idle')return null;
  const offset=.66+index*2.77;
  if(state.phase==='approach')return actor('wait',0,'origin');
  if(state.phase==='ready'||state.phase==='boarding')
    return boarding(elapsed+(state.phase==='boarding'?(state.dwell||0):0),offset,'origin');
  if(state.phase==='riding')return actor('seated',1,'bus');
  if(state.phase==='alighting'){
    if(elapsed<offset)return actor('seated',1,'bus');
    const f=u((elapsed-offset)/2.45);
    return f<1?actor('exit',f,'destination'):actor('complete',1,'destination');
  }
  return actor('complete',1,'destination');
}
