// Track/bench measurements from the checked-in Grab3D bus and shelter GLBs.
export const BUS_DOCK_OFFSET=3.52;
export const BUS_WAIT_SEATS=Object.freeze([-1.28,1.28]);
export const BUS_SHELTER_SEAT_Y=.559;
export const BUS_LATE_AT=3.7;
export const BUS_LATE_LINE_WINDOW=4.6;
// Both lines are trimmed excerpts from the existing licensed male queue
// voice bank. Cuts end in recorded silence before the market-specific outro.
export const BUS_STOP_WAIT_CLIPS=Object.freeze({
  bus_stop_late_swore:{m:[{bank:'market-queue-m',at:0,duration:2.81,
    text:'Ya siktir, daha ne kadar bekleyeceğim?'}]},
});
const e=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
export function busExcessDelay(previous,dt,travel,eligible){
  return Math.max(0,Math.min(75,previous+(eligible?Math.max(0,dt-travel):0)));
}
export function busWaitPose({shelter,direction,dock,index,approach=0,age=0,trip=0,complaintAge=-1,ground=0}){
  const bench=dock.name==='mid'?index===3?0:-1:index===1?0:index===2?1:-1;
  const seat=bench>=0;
  const side=direction<0?1:-1; // shelter faces the road
  const seatX=shelter.x+(seat?BUS_WAIT_SEATS[bench]*side:(index===4?-3.12:3.12)*side);
  const seatZ=shelter.z+(seat?-.145:.71)*side;
  const cushion={x:seatX,y:BUS_SHELTER_SEAT_Y,z:seatZ};
  const sit=seat?1-e(approach/.32):0;
  const forward=seat?.62:.15;
  const stage=e((approach-.26)/.74),step=e(approach/.40);
  const walkZ=seatZ+side*forward*step;
  const toward={x:mix(seatX,dock.at.x,stage),z:mix(walkZ,dock.at.z,stage)};
  const standYaw=direction<0?0:Math.PI;
  const walkYaw=Math.atan2(dock.at.x-seatX,dock.at.z-seatZ-side*forward);
  const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
  const stepYaw=standYaw+delta(standYaw,walkYaw)*e((approach-.32)/.35);
  const yaw=Number.isFinite(dock.yaw)?stepYaw+delta(stepYaw,dock.yaw)*e((approach-.82)/.18):stepYaw;
  const smoke=!seat&&index===4&&trip%3!==0&&approach===0&&age>.65;
  // A short lighter beat, then long breathing pauses between puffs.
  const cycle=(age-1.65)%5.1;
  const light=smoke?e((age-.65)/.26)*(1-e((age-1.30)/.28)):0;
  const puff=smoke?(age<1.65?light:e(cycle/.43)*(1-e((cycle-.95)/.50))):0;
  const annoyed=index===(dock.name==='mid'?3:1)&&approach===0&&complaintAge>=0&&complaintAge<BUS_LATE_LINE_WINDOW;
  const fuss=annoyed?Math.sin(Math.PI*e(complaintAge/BUS_LATE_LINE_WINDOW)):0;
  return {x:toward.x,y:ground,z:toward.z,yaw,sit,cushion,walk:approach>.19&&approach<.999,
    duck:0,waitPerformance:{smoke,light,puff,fuss,annoyed,elapsed:complaintAge}};
}
