import {RED_CAR_CABIN_SEATS,redCarOffset} from '../../player-car.mjs';
export const RED_CAR_BOARD_MS=2820;
// Each action is performed in its own direction, not an animation played
// backwards. The driver sits before pulling the door in; leaving, they
// unlatch from the cushion, plant an exterior boot, rise and look back.
export const RED_CAR_BOARD_BEATS=Object.freeze({
  enter:Object.freeze({approach:.188,grasp:.231,open:.409,through:.754,sit:.798,close:.845,latch:.969}),
  exit:Object.freeze({grasp:.052,open:.204,rise:.289,firstBoot:.464,bothBoots:.592,close:.638,latch:.827,depart:.878})
});
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const ease=n=>{n=clamp(n);return n*n*(3-2*n);};
const mix=(a,b,t)=>a+(b-a)*t;
const gap=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const land=(car,x,z,y)=>({...redCarOffset(car,x,z),y});
const finite=(n,b=2000)=>Number.isFinite(n)&&Math.abs(n)<=b;
export function redCarBoardSide(slot){return slot%2===0?1:-1;}
const front=slot=>slot<2;
const doorZ=slot=>front(slot)?.21:-.64;
const stagingX=1.46;
const phase=(t,a,b)=>ease((t-a)/(b-a));
const toward=(from,to)=>Math.atan2(from.x-to.x,from.z-to.z);
const pointAlong=(car,p)=>{
  const dx=p.x-car.x,dz=p.z-car.z,c=Math.cos(car.yaw),s=Math.sin(car.yaw);
  return {x:c*dx-s*dz,z:s*dx+c*dz};
};
export function makeRedCarBoarding(car,start,slot,actor,serial,now){
  if(!RED_CAR_CABIN_SEATS[slot]||!car||!start||![car.x,car.z,car.yaw,start.x,start.z,start.y??0,start.yaw].every(n=>finite(n)))return null;
  const {x,z}=pointAlong(car,start),sign=redCarBoardSide(slot);
  // No ghost path through the opposite fender/door. Repositioning a little
  // along the correct side (including along the rear/front quarter) is fine.
  if(x*sign<.94||Math.abs(z-doorZ(slot))>1.72||Math.abs(x)>2.39)return null;
  return {id:serial,actor,slot,at:now,kind:'enter',x:start.x,z:start.z,y:start.y??0,
    ground:finite(start.ground)?start.ground:start.y??0,yaw:start.yaw,pitch:clamp(finite(start.pitch)?start.pitch:0,-1.1,1.1)};
}
export function selectRedCarBoarding(car,start,seats,actor,serial,now){
  if(!Array.isArray(seats)||seats.length!==4)return null;
  const free=[];
  for(let slot=0;slot<seats.length;slot++){
    if(seats[slot])continue;
    const plan=makeRedCarBoarding(car,start,slot,actor,serial,now);
    if(plan)free.push(plan);
  }
  if(!free.length)return null;
  const forward=(start.x-car.x)*Math.sin(car.yaw)+(start.z-car.z)*Math.cos(car.yaw);
  const mark=slot=>Math.abs(forward-doorZ(slot))-(slot===0?.22:0);
  return free.sort((a,b)=>mark(a.slot)-mark(b.slot))[0];
}
export function redCarBoardingStagePoint(car,slot){
  return redCarOffset(car,redCarBoardSide(slot)*stagingX,doorZ(slot));
}
export function selectRedCarExit(car,slot,actor,serial,now,clear,groundAt=()=>0){
  if(!RED_CAR_CABIN_SEATS[slot]||!car||typeof clear!=='function')return null;
  const stage=redCarBoardingStagePoint(car,slot), side=redCarBoardSide(slot);
  const space=[stage,redCarOffset(car,side*1.73,doorZ(slot)),
    redCarOffset(car,side*1.91,doorZ(slot)+.22),redCarOffset(car,side*1.91,doorZ(slot)-.24)];
  // Do not move a passenger through the opposite door or an occupied wall.
  if(!clear(stage))return null;
  const exit=space.slice(1).find(p=>clear(p)&&clear({x:mix(stage.x,p.x,.5),z:mix(stage.z,p.z,.5)}))??stage;
  const ground=groundAt(stage.x,stage.z),floor=groundAt(exit.x,exit.z);
  return {id:serial,actor,slot,at:now,kind:'exit',x:exit.x,z:exit.z,
    y:finite(floor)?floor:0,ground:finite(ground)?ground:0,yaw:toward(stage,car),pitch:0};
}
function mixPoint(a,b,t){
  return {x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t)};
}
function footArc(a,b,t,lift){
  const p=mixPoint(a,b,t);
  p.y+= Math.sin(Math.PI*t)*lift;
  return {...p,sweep:t};
}
export function redCarBoardingFrame(move,car,now){
  const anchor=RED_CAR_CABIN_SEATS[move?.slot];
  if(!anchor||!car||!finite(now,1e16)||!finite(move.at,1e16))return null;
  const t=clamp((now-move.at)/RED_CAR_BOARD_MS),exiting=move.kind==='exit';
  // u only describes distance through the portal for the shared rig's
  // floor / walk compatibility. All intended poses below follow real t.
  const u=exiting?1-t:t,side=redCarBoardSide(move.slot);
  const ground=move.ground??move.y??0,endpoint={x:move.x,y:move.y??0,z:move.z};
  const seat=land(car,anchor.x,anchor.z,0),standing=land(car,side*stagingX,doorZ(move.slot),ground);
  const jamb=land(car,side*.94,doorZ(move.slot),0);
  const seatEye=land(car,anchor.x,anchor.z+.084,anchor.eyeY);
  const outsideYaw=toward(standing,seat),forward=car.yaw+Math.PI;
  const stepSide=side>0?0:1;
  const outerBoot=i=>land(car,side*(stagingX+(i===stepSide?-.08:.08)),doorZ(move.slot)+(i===stepSide?.16:-.16),ground);
  const innerBoot=i=>land(car,anchor.x+(i===0?.094:-.094),anchor.z+(move.slot===0?.303:.258),front(move.slot)?.534:.522);
  const walkDistance=Math.hypot(endpoint.x-standing.x,endpoint.z-standing.z);
  let pose,duck,seated,settled,feet,weight,door,exteriorGrip,interiorGrip,walk,step,lookDown,pitch,cameraGlance,headTurn;
  if(!exiting){
    const b=RED_CAR_BOARD_BEATS.enter;
    step=phase(t,0,b.approach);walk=t<b.approach&&walkDistance>.065;
    const stepToSill=phase(t,b.open,.555),turnAndSit=phase(t,.527,b.through);
    pose=mixPoint(mixPoint(mixPoint(endpoint,standing,step),jamb,stepToSill),seat,turnAndSit);
    pose.y=mix(mix(endpoint.y,ground,step),0,stepToSill);
    const face=move.yaw+gap(move.yaw,outsideYaw)*phase(t,.022,.161);
    pose.yaw=face+gap(face,forward)*phase(t,.50,.733);
    seated=phase(t,.552,b.sit);settled=phase(t,.574,b.sit);
    duck=phase(t,.369,.506)*(1-phase(t,.673,.818));
    exteriorGrip=phase(t,.109,b.grasp)*(1-phase(t,b.open,.485));
    interiorGrip=phase(t,.760,b.close)*(1-phase(t,b.latch,1));
    door=phase(t,b.grasp,b.open)*(1-phase(t,b.close,b.latch));
    feet=[0,1].map(i=>footArc(outerBoot(i),innerBoot(i),
      phase(t,i===stepSide?b.open:.552,i===stepSide?.640:b.through),i===stepSide?.305:.27));
    weight=phase(t,b.approach,.348)*(1-phase(t,.727,b.sit));
    lookDown=phase(t,.175,.36)*(1-phase(t,.647,.798));
    pitch=mix(mix(move.pitch??0,-.24,lookDown),-.055,settled);
    cameraGlance=.38*interiorGrip;headTurn=-.24*exteriorGrip+.27*interiorGrip;
  }else{
    const b=RED_CAR_BOARD_BEATS.exit;
    step=1-phase(t,b.depart,1);walk=t>b.depart&&walkDistance>.065;
    const clearSeat=phase(t,.262,.480),leaveJamb=phase(t,.428,b.bothBoots);
    pose=mixPoint(mixPoint(mixPoint(seat,jamb,clearSeat),standing,leaveJamb),endpoint,1-step);
    pose.y=mix(ground*leaveJamb,endpoint.y,1-step);
    const face=forward+gap(forward,outsideYaw)*phase(t,.317,.570);
    pose.yaw=face+gap(face,move.yaw)*phase(t,b.depart,1);
    seated=1-phase(t,.222,.430);settled=1-phase(t,.243,.469);
    duck=phase(t,.263,.418)*(1-phase(t,.550,.718));
    interiorGrip=phase(t,0,b.grasp)*(1-phase(t,b.open,.262));
    exteriorGrip=phase(t,.544,b.close)*(1-phase(t,b.latch,.878));
    door=phase(t,b.grasp,b.open)*(1-phase(t,b.close,b.latch));
    // The near-side boot finds pavement before the second leg clears
    // the sill. Trailing foot then supports the final turn into the latch.
    feet=[0,1].map(i=>footArc(outerBoot(i),innerBoot(i),
      1-phase(t,i===stepSide?.281:.405,i===stepSide?b.firstBoot:b.bothBoots),i===stepSide?.317:.286));
    weight=phase(t,.214,.310)*(1-phase(t,.846,.881));
    lookDown=phase(t,.220,.345)*(1-phase(t,.569,.712));
    pitch=mix(-.055,-.27,lookDown)*(1-phase(t,b.depart,1));
    cameraGlance=.49*interiorGrip+.105*exteriorGrip;headTurn=-.28*exteriorGrip+.31*interiorGrip;
  }
  const walkEye={x:pose.x,y:pose.y+1.65-.54*duck,z:pose.z};
  const eye={...mixPoint(walkEye,seatEye,settled),
    yaw:pose.yaw+gap(pose.yaw,forward)*settled,pitch};
  return {t,u,slot:move.slot,kind:exiting?'exit':'enter',side,pose,eye,duck,seated,settled,feet,weight,
    door,grip:Math.max(exteriorGrip,interiorGrip),insideGrip:interiorGrip>exteriorGrip,
    shown:true,done:t>=1,walk,step,walkDistance,headTurn,lookDown,cameraGlance};
}
export function readRedCarBoardings(packet,previous,now,seats){
  const moves=new Map();
  for(const r of Array.isArray(packet)?packet.slice(0,4):[]){
    if(!r||typeof r.actor!=='string'||r.actor.length<1||r.actor.length>128||
       !Number.isSafeInteger(r.id)||r.id<1||!RED_CAR_CABIN_SEATS[r.slot]||seats[r.slot]!==r.actor||
       ![r.x,r.y,r.z,r.yaw,r.ground??r.y].every(n=>finite(n))||!finite(r.elapsed,RED_CAR_BOARD_MS+180)||r.elapsed<0)continue;
    const old=previous?.get(r.actor);
    if(old&&old.id>=r.id){
      moves.set(r.actor,old.id>r.id?old:{...old,at:Math.min(old.at,now-r.elapsed)});
    }else moves.set(r.actor,{id:r.id,actor:r.actor,slot:r.slot,kind:r.kind==='exit'?'exit':'enter',x:r.x,y:r.y,ground:r.ground??r.y,z:r.z,yaw:r.yaw,pitch:clamp(finite(r.pitch)?r.pitch:0,-1.1,1.1),at:now-r.elapsed});
  }
  return moves;
}
export const snapshotRedCarBoardings=(moves,now)=>Array.from(moves.values(),({at,...r})=>({...r,elapsed:clamp(now-at,0,RED_CAR_BOARD_MS+180)}));

// The original sedan has native front hinge pivots, and one indexed rear
// door mesh containing disconnected left/right sheets. Keep the author’s
// geometry and split the rear sheets at their symmetric front-edge pivots.
export function buildRedCarBoardingDoors(T,owner,sidePanes){
  const doors=[owner.getObjectByName('door_driver'),owner.getObjectByName('door_passenger'),owner.getObjectByName('door_rear_driver'),owner.getObjectByName('door_rear_passenger')];
  const original=owner.getObjectByName('doors'),geo=original?.geometry,index=geo?.index;
  const p=geo?.attributes.position;
  if(!doors[2]&&!doors[3]&&index&&p&&original.parent){
    const parts=[[],[]];
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
      parts[p.getX(a)+p.getX(b)+p.getX(c)>0?0:1].push(a,b,c);
    }
    if(parts.every(f=>f.length)){
      for(let i=0;i<2;i++){
        const side=i===0?1:-1,x=side*.915,z=-.085;
        const split=geo.clone();split.setIndex(parts[i]);split.clearGroups();
        split.translate(-x,0,-z);
        const leaf=new T.Mesh(split,original.material);leaf.position.set(x,0,z);
        leaf.name=i===0?'Original rear door · left':'Original rear door · right';
        leaf.castShadow=original.castShadow;leaf.receiveShadow=original.receiveShadow;
        original.parent.add(leaf);doors[2+i]=leaf;
      }
      original.visible=false;
    }
  }
  function clip(poly,cut,inside){
    const next=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length];
      const keep=n=>inside?n.z>=cut:n.z<cut;
      if(keep(a))next.push(a);
      if(keep(a)!==keep(b))next.push(a.clone().lerp(b,(cut-a.z)/(b.z-a.z)));
    }
    return next;
  }
  function push(poly,dest,offset){
    for(let i=1;i+1<poly.length;i++)for(const point of [poly[0],poly[i],poly[i+1]])
      dest.push(point.x-(offset?.x||0),point.y,point.z-(offset?.z||0));
  }
  function geometry(vertices){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.computeBoundingSphere();return g;
  }
  for(const row of [...sidePanes]){
    const src=row.mesh;
    if(row.hinged)continue;
    const frontIndex=doors.findIndex((d,i)=>i<2&&d&&src.position.distanceToSquared(d.position)<1e-7&&src.parent===d.parent);
    if(frontIndex>=0){
      doors[frontIndex].add(src);src.position.set(0,0,0);src.quaternion.identity();row.y=0;
      continue;
    }
    const g=src.geometry,indices=g?.index,positions=g?.attributes.position;
    if(!indices||!positions||!doors[2]||!doors[3]||src.position.lengthSq()>.0001)continue;
    const current=[],left=[],right=[];
    for(let i=0;i<indices.count;i+=3){
      const f=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(positions,indices.getX(i+k)));
      const side=Math.sign(f[0].x);
      if(!f.every(v=>side*v.x>.70&&v.z<-.075)){
        push(f,current);continue;
      }
      const leaf=doors[side>0?2:3];
      push(clip(f,-.91,false),current);push(clip(f,-.91,true),side>0?left:right,leaf.position);
    }
    if(!left.length&&!right.length)continue;
    src.geometry=geometry(current);g.dispose();
    for(const [i,verts] of [[2,left],[3,right]])if(verts.length){
      const pane=new T.Mesh(geometry(verts),src.material);
      pane.name='Hinged original rear side glass';
      doors[i].add(pane);sidePanes.push({mesh:pane,y:0});
    }
  }
  const reset=doors.map(d=>d?.rotation.y??0);
  // Pull loops are attached to the cabin side of the actual leaf. They
  // let a seated rider pull the fully open door without stretching an arm
  // through the frame. Show them only while the interior hand is on them.
  const loops=Array(4).fill(null);
  let latest=[];
  const strapGeometry=new T.CylinderGeometry(.013,.013,1,5);
  const strapMaterial=new T.MeshStandardMaterial({color:0x262026,roughness:.88});
  const up=new T.Vector3(0,1,0),direction=new T.Vector3();
  const leafGrip=(d,slot)=>d.userData.grip?[...d.userData.grip]:
    [redCarBoardSide(slot)*.040,.94,slot<2?-.74:-.66];
  function insideGrip(slot){
    const seat=RED_CAR_CABIN_SEATS[slot],side=redCarBoardSide(slot),open=latest[slot]?.door??0;
    return new T.Vector3(side*(.667+open*.036),1.004+open*.012,seat.z+.105+open*.026);
  }
  function drawLoop(slot){
    const d=doors[slot],f=latest[slot];
    if(!d||!f?.insideGrip||f.grip<.045){for(const mesh of loops[slot]||[])mesh.visible=false;return;}
    if(!loops[slot])loops[slot]=Array.from({length:2},()=>{
      const mesh=new T.Mesh(strapGeometry,strapMaterial);mesh.name='Door interior pull loop';
      owner.add(mesh);return mesh;
    });
    const side=redCarBoardSide(slot),[x,y,z]=leafGrip(d,slot);
    const palm=insideGrip(slot);
    for(const [index,mesh] of loops[slot].entries()){
      const n=index?1:-1;
      const from=owner.worldToLocal(d.localToWorld(new T.Vector3(x-side*.103,y-.035,z*.67+n*.031)));
      const to=palm.clone().add(new T.Vector3(0,n*.017,0));
      direction.copy(to).sub(from);
      mesh.visible=direction.lengthSq()>.0001;
      mesh.position.copy(from).lerp(to,.5);mesh.scale.y=direction.length();
      mesh.quaternion.setFromUnitVectors(up,direction.normalize());
    }
  }
  return {
    addTrim(index,mesh){const d=doors[index];if(d)d.attach(mesh);return mesh;},
    apply(frames){
      latest=frames;
      for(let i=0;i<doors.length;i++)if(doors[i])doors[i].rotation.y=reset[i]-redCarBoardSide(i)*1.08*(frames[i]?.door||0);
      for(let i=0;i<doors.length;i++)drawLoop(i);
    },
    grip(slot,inside=false){
      const d=doors[slot];if(!d)return null;
      return inside?owner.localToWorld(insideGrip(slot)):d.localToWorld(new T.Vector3(...leafGrip(d,slot)));
    },
    doors
  };
}
