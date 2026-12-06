const parkPhases=new Set(['garage_opening','courier_loading','courier_to_bay','courier_returning','courier_placing','courier_pause','courier_fatigue']);
export function truckBedCanUnload(phase,tailgate){
  return parkPhases.has(phase)&&tailgate>=.62;
}
export function truckCargoSlot(index){
  const slot=index%9;
  return {x:[-.58,0,.58][slot%3],y:.849+Math.floor(index/9)*.346,
    z:[-2.48,-1.95,-1.42][Math.floor(slot/3)],yaw:(slot%3-1)*.018};
}
export function truckRearCanReach(point){
  if(!point||![point.x,point.z].every(Number.isFinite))return false;
  // The pickup opens toward local -Z; don't let a player claim from the cab.
  return point.z<=-1.35&&point.z>=-5.1&&Math.abs(point.x)<=1.82;
}
export function removeTruckBedId(cargo,id,getId){
  const index=cargo.findIndex(item=>getId(item)===id);
  if(index<0)return null;
  return cargo.splice(index,1)[0];
}
