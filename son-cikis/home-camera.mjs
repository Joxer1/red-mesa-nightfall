const radians=degrees=>degrees*Math.PI/180;
const clamp=(x,max)=>Math.max(-max,Math.min(max,x));
export function stationViewMode({sleeping,bus,redCar}){
  return sleeping?'sleep':bus?'bus':redCar?'red-car':'walk';
}
export function createBusHeadLook(){
  let yaw=0,pitch=0,yawGoal=0,pitchGoal=0;
  return {
    reset(){yaw=pitch=yawGoal=pitchGoal=0;},
    move(dx,dy,sensitivity){
      if(!Number.isFinite(dx)||!Number.isFinite(dy)||!Number.isFinite(sensitivity))return;
      yawGoal=clamp(yawGoal-clamp(dx,145)*sensitivity,radians(67));
      pitchGoal=clamp(pitchGoal-clamp(dy,145)*sensitivity,radians(28));
    },
    step(dt){
      const blend=1-Math.exp(-Math.max(0,dt)*19);
      yaw+=(yawGoal-yaw)*blend;pitch+=(pitchGoal-pitch)*blend;
      return {yaw,pitch};
    }
  };
}
// Old saves used a separate off-map room reached by teleport. Resume at
// the physical new house entrance rather than leaving the player in dirt.
export function relocateLegacyHomeSave(position,revision,entry){
  if(!entry||revision>=2)return position;
  if(Math.abs(position.x+119)<6.2&&Math.abs(position.z+10.2)<4.95)
    return {x:entry.x,y:entry.y??0,z:entry.z+.43};
  return position;
}
