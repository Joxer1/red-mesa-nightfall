/* Authoritative pedestrian crossing: traffic yields, accepted walkers finish. */
const finite=(...values)=>values.every(Number.isFinite);
const phaseNames=['green','amber','all-red','walk','clearance'];
export const CROSSING_TIMING=Object.freeze({green:19,amber:3,'all-red':1.6,walk:8,clearance:7.5});
export const CROSSING_ID='market-zebra';
export function planStationCrossing(road){
  if(!road||!finite(road.first,road.z,road.width,road.y))return null;
  const x=road.first-26,z=road.z,nearEdge=z-road.width*.5,farEdge=z+road.width*.5;
  return {id:CROSSING_ID,x,z,y:road.y,halfX:2.15,nearEdge,farEdge,
    near:{x,z:nearEdge-1.3},far:{x,z:farEdge+1.3},
    westLine:x-3.1,eastLine:x+3.1};
}
export function newCrossingSignal(){
  return {phase:'green',age:0,sequence:0};
}
export function crossingRoadOccupied(plan,actors=[]){
  return !!plan&&actors.some(person=>finite(person?.x,person?.z)&&
    Math.abs(person.x-plan.x)<plan.halfX+.55&&person.z>plan.nearEdge-.34&&person.z<plan.farEdge+.34);
}
export function crossingVehicleOccupies(plan,vehicle){
  if(!plan||!finite(vehicle?.x,vehicle?.z))return false;
  const width=vehicle.halfZ??1.25,length=crossingVehicleNose(vehicle);
  return Math.abs(vehicle.x-plan.x)<plan.halfX+length+.12&&vehicle.z+width>plan.nearEdge&&vehicle.z-width<plan.farEdge;
}
export function stepCrossingSignal(signal,seconds,{occupied=false,vehiclesClear=true}={}){
  let dt=Math.max(0,Number.isFinite(seconds)?seconds:0);
  while(dt>1e-8){
    const min=CROSSING_TIMING[signal.phase],remaining=Math.max(0,min-signal.age);
    if(remaining>dt){signal.age+=dt;break;}
    if((signal.phase==='all-red'&&!vehiclesClear)||(signal.phase==='clearance'&&occupied)){
      signal.age=min;break;
    }
    dt-=remaining;signal.age=0;
    const idx=phaseNames.indexOf(signal.phase);
    signal.phase=phaseNames[(idx+1)%phaseNames.length];
    signal.sequence++;
    // Each safety check uses observations, not inferred movement during a long frame.
  }
  return signal;
}
export function crossingFrame(signal){
  const phase=phaseNames.includes(signal?.phase)?signal.phase:'green';
  return {phase,age:Number.isFinite(signal?.age)?signal.age:0,sequence:Number.isSafeInteger(signal?.sequence)?signal.sequence:0,
    vehicle:phase==='green'?'green':phase==='amber'?'amber':'red',pedestrian:phase==='walk'?'walk':phase==='clearance'?'clearance':'stop'};
}
export function crossingVehicleNose(car){
  const half=car?.halfX??car?.halfLength;
  return Number.isFinite(half)?Math.max(.3,half):car?.style==='truck'?2.7:2.37;
}
export function crossingVehicleGap(plan,car){
  const direction=car?.direction??car?.dir;
  if(!plan||!finite(car?.x,car?.z)||![1,-1].includes(direction))return Infinity;
  const side=car.halfZ??1.25;
  if(car.z+side<=plan.nearEdge||car.z-side>=plan.farEdge)return Infinity;
  const line=direction>0?plan.westLine:plan.eastLine;
  const gap=(line-car.x)*direction-crossingVehicleNose(car);
  // Past the line: finish crossing, never reverse into queued traffic.
  return gap>=-.045?Math.max(0,gap-.015):Infinity;
}
export function crossingStopGap(plan,phase,car){
  const current=typeof phase==='string'?phase:phase?.phase;
  if(!current||current==='green')return Infinity;
  const gap=crossingVehicleGap(plan,car);
  if(current==='amber'){
    const speed=car.roadSpeed??car.speed??0;
    // Yellow allows already-committed drivers to clear; a waiting or suitably
    // distant driver must not re-enter just because the lamp is not red yet.
    if(speed>.25&&gap<speed*speed/11.6+.22)return Infinity;
  }
  return gap;
}
export function crossingTrafficTravel(plan,phase,car,travel){
  return Math.min(Math.max(0,travel),crossingStopGap(plan,phase,car));
}
export function createStationCrossingView({THREE,root,plan}){
  if(!plan)return {update(){}};
  const group=new THREE.Group();group.name='Market zebra and synchronized traffic signals';root.add(group);
  const boxGeo=new THREE.BoxGeometry(1,1,1);
  const discGeo=new THREE.CircleGeometry(.5,12);
  const poleGeo=new THREE.CylinderGeometry(.062,.078,1,8);
  const mark=new THREE.MeshStandardMaterial({color:0xf0e3bc,roughness:.97,polygonOffset:true,polygonOffsetFactor:-2});
  const concrete=new THREE.MeshStandardMaterial({color:0x8a8170,roughness:1});
  const poleMat=new THREE.MeshStandardMaterial({color:0x574e46,roughness:.84,metalness:.25});
  const housing=new THREE.MeshStandardMaterial({color:0x292829,roughness:.83});
  const bright=Object.fromEntries(Object.entries({red:0xff5147,amber:0xffc341,green:0x54ee7c,walk:0x92ffbd}).map(([key,color])=>[key,new THREE.MeshBasicMaterial({color})]));
  const dark=Object.fromEntries(Object.entries({red:0x541c1c,amber:0x574017,green:0x174027,walk:0x164937}).map(([key,color])=>[key,new THREE.MeshBasicMaterial({color})]));
  const signs=[];
  function cube(parent,mat,x,y,z,sx,sy,sz){
    const m=new THREE.Mesh(boxGeo,mat);
    m.position.set(x,y,z);m.scale.set(sx,sy,sz);parent.add(m);return m;
  }
  // White bars parallel to the car lanes; pedestrians cross perpendicular to them.
  const roadTop=Math.max(.022,plan.y+.02);
  const lanes=plan.farEdge-plan.nearEdge, stripes=Math.max(5,Math.round(lanes/.72));
  const paints=new THREE.InstancedMesh(boxGeo,mark,stripes+2);paints.name='Zebra paint and both vehicle stop lines';
  const pose=new THREE.Object3D();
  const paint=(i,x,z,sx,sz)=>{
    pose.position.set(x,roadTop,z);pose.scale.set(sx,.008,sz);pose.updateMatrix();paints.setMatrixAt(i,pose.matrix);
  };
  for(let i=0;i<stripes;i++)paint(i,plan.x,plan.nearEdge+lanes*(i+.5)/stripes,plan.halfX*2,.37);
  paint(stripes,plan.westLine,(plan.z+plan.farEdge)/2,.24,lanes*.46);
  paint(stripes+1,plan.eastLine,(plan.z+plan.nearEdge)/2,.24,lanes*.46);
  paints.instanceMatrix.needsUpdate=true;group.add(paints);

  function pole(x,z){
    const result=new THREE.Group();result.position.set(x,0,z);group.add(result);
    const stem=new THREE.Mesh(poleGeo,poleMat);
    stem.scale.y=3.14;stem.position.y=1.57;result.add(stem);
    cube(result,concrete,0,.065,0,.30,.13,.30);
    return result;
  }
  function head(support,y,yaw,width,height){
    const h=new THREE.Group();h.position.y=y;h.rotation.y=yaw;support.add(h);
    cube(h,housing,0,0,0,width,height,.20);
    cube(h,housing,0,height*.51,.064,width*1.12,.075,.33);
    return h;
  }
  function symbol(h,key){
    const m=new THREE.Group();h.add(m);
    if(key==='red'){
      // Upright "don't walk" hand, distinguishable even without color.
      cube(m,dark[key],0,-.029,.106,.103,.102,.011);
      for(let i=0;i<4;i++)cube(m,dark[key],(i-1.5)*.026,.035+(.012*(i===1||i===2)),.106,.017,.06,.011);
      cube(m,dark[key],-.059,-.04,.107,.037,.026,.011).rotation.z=.55;
    }else{
      const dot=new THREE.Mesh(discGeo,dark[key]);dot.position.set(.019,.081,.109);dot.scale.setScalar(.05);m.add(dot);
      for(const [x,y,width,height,a] of [[0,.01,.024,.092,-.2],[-.023,.018,.074,.019,-.49],
        [.027,.008,.079,.017,-.60],[-.030,-.056,.022,.090,-.72],[.026,-.058,.021,.09,.64]])
        cube(m,dark[key],x,y,.109,width,height,.011).rotation.z=a;
    }
    signs.push({key,kind:'pedestrian',meshes:m.children});
  }
  for(const [side,edge] of [[-1,plan.nearEdge],[1,plan.farEdge]]){
    const z=edge+side*.83,x=plan.x+side*3.08;
    cube(group,concrete,plan.x,.006,(edge+(side<0?plan.near.z:plan.far.z))/2,4.45,.023,1.21);
    const p=pole(x,z);
    // The +X lane is on the +Z half of this right-hand drive road.
    const v=head(p,2.80,side<0?Math.PI/2:-Math.PI/2,.36,.82);
    for(const [i,key] of ['red','amber','green'].entries()){
      const dish=new THREE.Mesh(discGeo,dark[key]);
      dish.position.set(0,.25-i*.245,.105);dish.scale.setScalar(.214);v.add(dish);
      signs.push({key,kind:'vehicle',meshes:[dish]});
    }
    const towardPedestrian=side<0?Math.PI:0;
    const pedLocal=new THREE.Group();p.add(pedLocal);
    const pedRemote=new THREE.Group();p.add(pedRemote);
    symbol(head(pedLocal,1.89,towardPedestrian,.38,.32),'red');
    symbol(head(pedRemote,1.89,towardPedestrian+Math.PI,.38,.32),'red');
    for(const parent of [pedLocal,pedRemote]){const h=parent.children.at(-1);symbol(h,'walk');}
  }
  let last='';
  return {root:group,update(raw){
    const f=crossingFrame(raw),blink=f.pedestrian==='clearance'&&Math.floor(f.age*2.5)%2===1;
    const next=f.phase+':'+blink;
    if(next===last)return;last=next;
    for(const sign of signs){
      const on=sign.kind==='vehicle'?f.vehicle===sign.key:sign.key==='walk'?f.pedestrian==='walk':f.pedestrian==='stop'||(f.pedestrian==='clearance'&&!blink);
      for(const mesh of sign.meshes){
        if(sign.kind==='pedestrian')mesh.visible=on;
        mesh.material=on?bright[sign.key]:dark[sign.key];
      }
    }
  }};
}
