// Frame reference: license of the existing Kenney Car Kit mesh is unchanged.
// The approach plant, hand contact, sill step and settle all use the same
// vehicle-local seat and door marks. Stable across scene mirrors.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const s=t=>{t=clamp(t);return t*t*(3-2*t);};
const arc=(t,a,b)=>s((t-a)/(b-a));
const yawMix=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
export const PATROL_BODY_SIZE=Object.freeze({x:1.92,y:1.83,z:4.32});
export const PATROL_SEAT_MARKS=Object.freeze({
  driver:Object.freeze({x:-.39,z:.17,outsideX:-1.36,pelvisY:.722,sillY:.44,doorZ:.17,handleZ:.18}),
  rear:Object.freeze({x:-.38,z:-.775,outsideX:-1.36,pelvisY:.705,sillY:.44,doorZ:-.77,handleZ:-.75})
});
export const PATROL_ENTER_MS=1760, PATROL_EXIT_MS=1480;
function board(age,seat,fromYaw=Math.PI/2,fromX=seat.outsideX,fromZ=seat.doorZ){
  const a=arc(age,190,510), step=arc(age,530,1090), sit=arc(age,510,1235), settle=arc(age,1180,1530);
  const outsideTurn=arc(age,40,420);
  const lean=.59*(a*(1-settle))+.11*sit;
  const door=arc(age,25,365)*(1-arc(age,1380,1710));
  const z=mix(fromZ,seat.z,arc(age,210,650))-.053*Math.sin(step*Math.PI);
  const x=mix(mix(fromX,seat.outsideX,arc(age,130,490)),seat.x,step);
  const yaw=yawMix(yawMix(fromYaw,Math.PI*.52,outsideTurn),0,arc(age,725,1335));
  const y=.132*arc(age,450,650)*(1-arc(age,1010,1370));
  return {x,y,z,yaw,door,pose:sit,lean,hand:a*(1-arc(age,925,1220)),stepping:step,stow:settle};
}
export function patrolSeatFrame(kind,seatName,ageMs,from){
  const seat=PATROL_SEAT_MARKS[seatName];if(!seat)return null;
  const age=Math.max(0,Number(ageMs)||0);
  let frame;
  if(kind==='ride')frame=board(PATROL_ENTER_MS,seat);
  else if(kind==='exit'){
    const reversed=PATROL_ENTER_MS-(PATROL_ENTER_MS-205)*arc(age,120,PATROL_EXIT_MS-165);
    frame=board(reversed,seat);
    frame.door=arc(age,0,320)*(1-arc(age,1170,PATROL_EXIT_MS));
    frame.hand=Math.max(frame.hand,.55*arc(age,165,420))*(1-arc(age,1120,1300));
  }else if(kind==='enter')frame=board(age,seat,from?.yaw,from?.x,from?.z);
  else return null;
  return {...frame,key:seatName,seat,kind};
}
export function patrolLocalToWorld(vehicle,x,y,z){
  const c=Math.cos(vehicle.yaw),s=Math.sin(vehicle.yaw);
  return {x:vehicle.x+x*c+z*s,y:(vehicle.y??.025)+y,z:vehicle.z-x*s+z*c};
}
export function patrolWorldToLocal(vehicle,point,heading){
  const c=Math.cos(vehicle.yaw),s=Math.sin(vehicle.yaw),x=point.x-vehicle.x,z=point.z-vehicle.z;
  return {x:x*c-z*s,z:x*s+z*c,yaw:Math.atan2(Math.sin(heading-vehicle.yaw),Math.cos(heading-vehicle.yaw))};
}
export function readPatrolSeatMotion(raw){
  if(!raw||!['driver','rear'].includes(raw.seat)||!['enter','exit','ride'].includes(raw.kind)||
    !Number.isFinite(raw.age)||raw.age<0||raw.age>180000)return null;
  const f=raw.from;
  const from=f&&[f.x,f.z,f.yaw].every(Number.isFinite)&&Math.abs(f.x)<4&&Math.abs(f.z)<4?
    {x:f.x,z:f.z,yaw:f.yaw}:null;
  return {seat:raw.seat,kind:raw.kind,age:raw.age,from};
}
export function splitPatrolGlass(T,mesh,material){
  const original=mesh?.geometry;
  const uv=original?.getAttribute('uv'),positions=original?.getAttribute('position'),idx=original?.index;
  if(!uv||!positions||!idx)return 0;
  // The original atlas has blue glass at U=.09375. Its fixed windscreen,
  // side windows and two moving door panes share that exact swatch.
  const part=mesh.name==='body'? .592: -.035;
  const opaque=[],glass=[];
  for(let i=0;i<idx.count;i+=3){
    const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
    const vertices=[a,b,c], ys=vertices.map(k=>positions.getY(k));
    const blue=vertices.every(k=>Math.abs(uv.getX(k)-.09375)<.003&&positions.getY(k)>part);
    // Rear door's outermost pane was tinted with the same dark atlas band
    // as the trim. Select only the full-height window faces, not the rails.
    const rearTint=mesh.name==='PoliceRearDoor'&&Math.min(...ys)>-.036&&Math.min(...ys)<.055&&
      Math.max(...ys)>.19&&vertices.every(k=>Math.abs(uv.getX(k)-.46875)<.003);
    (blue||rearTint?glass:opaque).push(a,b,c);
  }
  if(!glass.length)return 0;
  const geo=new T.BufferGeometry();geo.name=original.name+' · opaque hull and clear cabin glazing';
  for(const [k,value] of Object.entries(original.attributes))geo.setAttribute(k,value);
  geo.setIndex([...opaque,...glass]);geo.addGroup(0,opaque.length,0);geo.addGroup(opaque.length,glass.length,1);
  geo.boundingBox=original.boundingBox;geo.boundingSphere=original.boundingSphere;
  mesh.geometry=geo;mesh.material=[mesh.material,material];return glass.length/3;
}
