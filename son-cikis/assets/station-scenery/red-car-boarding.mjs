import {RED_CAR_CABIN_SEATS,redCarOffset} from '../../player-car.mjs';
export const RED_CAR_BOARD_MS=1850,RED_CAR_EXIT_MS=2350;
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const ease=n=>{n=clamp(n);return n*n*(3-2*n);};
const mix=(a,b,t)=>a+(b-a)*t;
const beat=(t,start,end)=>ease((t-start)/(end-start));
const impulse=(t,start,peak,end)=>beat(t,start,peak)*(1-beat(t,peak,end));
const gap=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const land=(car,x,z,y)=>({...redCarOffset(car,x,z),y});
const finite=(n,b=2000)=>Number.isFinite(n)&&Math.abs(n)<=b;
export function redCarBoardSide(slot){return slot%2===0?1:-1;}
const front=slot=>slot<2;
const doorZ=slot=>front(slot)?.28:-.54;
export function makeRedCarBoarding(car,start,slot,actor,serial,now){
  if(!RED_CAR_CABIN_SEATS[slot]||!car||!start||![car.x,car.z,car.yaw,start.x,start.z,start.y??0,start.yaw].every(n=>finite(n)))return null;
  const dx=start.x-car.x,dz=start.z-car.z,c=Math.cos(car.yaw),s=Math.sin(car.yaw);
  const x=c*dx-s*dz,z=s*dx+c*dz,sign=redCarBoardSide(slot);
  // No ghost path through the opposite fender/door. Repositioning a little
  // along the correct side (including along the rear/front quarter) is fine.
  if(x*sign<1.26||Math.abs(z-doorZ(slot))>2.12||Math.abs(x)>2.39)return null;
  return {id:serial,actor,slot,at:now,x:start.x,z:start.z,y:start.y??0,yaw:start.yaw,pitch:clamp(finite(start.pitch)?start.pitch:0,-1.1,1.1)};
}
export function redCarDoorPathClear(car,slot,point,isClear,exit=false){
  const sign=redCarBoardSide(slot),anchor=RED_CAR_CABIN_SEATS[slot];
  const sill=land(car,sign*(exit?1.34:1.32),exit?anchor.z:doorZ(slot),0);
  const steps=Math.max(1,Math.ceil(Math.hypot(point.x-sill.x,point.z-sill.z)/.10));
  for(let i=0;i<=steps;i++)if(!isClear({x:mix(sill.x,point.x,i/steps),z:mix(sill.z,point.z,i/steps)}))return false;
  return true;
}
export function selectRedCarBoarding(car,start,seats,actor,serial,now,isClear=()=>true){
  if(!Array.isArray(seats)||seats.length!==4)return null;
  const free=[];
  for(let slot=0;slot<seats.length;slot++){
    if(seats[slot])continue;
    const plan=makeRedCarBoarding(car,start,slot,actor,serial,now);
    if(plan&&redCarDoorPathClear(car,slot,start,isClear))free.push(plan);
  }
  if(!free.length)return null;
  const forward=(start.x-car.x)*Math.sin(car.yaw)+(start.z-car.z)*Math.cos(car.yaw);
  const mark=slot=>Math.abs(forward-doorZ(slot))-(slot===0?.22:0);
  return free.sort((a,b)=>mark(a.slot)-mark(b.slot))[0];
}
export function makeRedCarExit(car,landing,slot,actor,serial,now){
  if(!RED_CAR_CABIN_SEATS[slot]||!car||!landing||
     ![car.x,car.z,car.yaw,landing.x,landing.z].every(n=>finite(n)))return null;
  const side=redCarBoardSide(slot),dx=landing.x-car.x,dz=landing.z-car.z;
  if(side*(Math.cos(car.yaw)*dx-Math.sin(car.yaw)*dz)<1.7)return null;
  return {id:serial,actor,slot,at:now,x:landing.x,z:landing.z,y:0,yaw:car.yaw+Math.PI,pitch:0,exit:true};
}
function exitFrame(move,car,t,side,anchor){
  // Rotate on the cushion, lead foot finds the pavement, hip travels
  // under the roof edge, trailing foot clears, and only then stand.
  const opens=beat(t,.09,.29),cross=.54*beat(t,.31,.44)+.46*beat(t,.44,.61),step=beat(t,.83,1),
    close=beat(t,.74,.88),settle=beat(t,.82,1);
  const leadPlant=beat(t,.25,.43),trailPlant=beat(t,.42,.59);
  const rise=beat(t,.52,.71),brace=beat(t,.035,.35)*(1-beat(t,.53,.72));
  const seated=1-beat(t,.39,.64);
  const seat=land(car,anchor.x,anchor.z,0),sill=land(car,side*1.34,anchor.z,0);
  const forward=car.yaw+Math.PI,out=car.yaw-side*Math.PI/2,inward=car.yaw+side*Math.PI/2;
  let yaw=forward+gap(forward,out)*beat(t,.15,.37);
  // Turn the torso towards the open leaf in the same direction on both
  // mirrored exits: do not choose the sign of an ambiguous 180° delta.
  yaw+=side*Math.PI*beat(t,.54,.73);
  yaw+=gap(yaw,forward)*settle;
  const pose={x:mix(mix(seat.x,sill.x,cross),move.x,step),y:0,
    z:mix(mix(seat.z,sill.z,cross),move.z,step),yaw};
  const insideGrip=beat(t,.015,.09)*(1-beat(t,.25,.36));
  const outerGrip=beat(t,.62,.74)*(1-beat(t,.88,.96));
  const insideLook=beat(t,0,.15)*(1-beat(t,.28,.47));
  const {x,z}=land(car,mix(anchor.x,side*1.34,cross),anchor.z+.084*(1-cross),0);
  const eye={x:mix(x,move.x,step),y:mix(anchor.eyeY-.135*brace,1.66,rise),
    z:mix(z,move.z,step),yaw:yaw+gap(yaw,out)*insideLook+gap(yaw,inward)*outerGrip,
    pitch:-.16*insideLook-.18*brace-.10*outerGrip};
  const ankle=(x,z,y,w)=>({...land(car,x,z,y),weight:w});
  // Both anchors stop in world-space during transfer; the final shuffle
  // releases them back into the authored walk rather than skating them.
  const groundBlend=1-beat(t,.89,1);
  const lead=ankle(mix(anchor.x+side*.095,side*1.36,leadPlant),anchor.z+mix(.28,.12,leadPlant),
    mix(.535,0,leadPlant)+.16*impulse(t,.25,.34,.43),beat(t,.11,.23)*groundBlend);
  const trail=ankle(mix(anchor.x-side*.095,side*1.21,trailPlant),anchor.z+mix(.28,-.135,trailPlant),
    mix(.535,0,trailPlant)+.18*impulse(t,.42,.49,.59),beat(t,.11,.26)*groundBlend);
  // Their final adjustments are steps too: one foot stays planted while
  // the other reaches an ankle-width from the validated landing.
  for(const [mark,sgn,start,end] of [[lead,side,.84,.945],[trail,-side,.865,1]]){
    const aim=land(car,sgn*.104,.045,0),shift=beat(t,start,end);
    mark.x=mix(mark.x,move.x+aim.x-car.x,shift);
    mark.z=mix(mark.z,move.z+aim.z-car.z,shift);
    mark.y+=.115*impulse(t,start,(start+end)/2,end);
  }
  const stance={lead,trail,pelvis:anchor.cushionY+.049,rise,brace,weight:beat(t,.035,.13)*groundBlend};
  return {t,side,pose,eye,duck:brace,seated,settled:seated,shown:true,done:t>=1,exit:true,stance,cueActor:move.actor,cueId:move.id,
    door:opens*(1-close),grip:Math.max(insideGrip,outerGrip),inside:t<.50,
    hand:(side>0)===(t<.50)?'left':'right',step,walking:beat(t,.87,.94)*(1-beat(t,.96,1)),
    gait:.12+.45*step,leadKnee:impulse(t,.25,.34,.43),trailKnee:impulse(t,.42,.49,.59),
    pitchBody:.48*brace+.075*insideGrip+.08*outerGrip};
}

export function redCarBoardingFrame(move,car,now){
  const anchor=RED_CAR_CABIN_SEATS[move?.slot];
  if(!anchor||!car||!finite(now,1e16)||!finite(move.at,1e16))return null;
  const t=clamp((now-move.at)/(move.exit?RED_CAR_EXIT_MS:RED_CAR_BOARD_MS)),side=redCarBoardSide(move.slot);
  if(move.exit)return exitFrame(move,car,t,side,anchor);
  const approach=beat(t,0,.23),duck=beat(t,.085,.48)*(1-beat(t,.65,.87));
  const cross=beat(t,.31,.73),seated=beat(t,.46,.74),settled=beat(t,.56,.84);
  const standing=land(car,side*1.32,doorZ(move.slot),0);
  const sill=land(car,side*.91,(anchor.z+doorZ(move.slot))*.5,0);
  const pose={x:mix(move.x,standing.x,approach),z:mix(move.z,standing.z,approach),y:mix(move.y,0,approach)};
  const target=land(car,anchor.x,anchor.z,0),intoSeat=beat(t,.49,.75);
  pose.x=mix(mix(pose.x,sill.x,cross),target.x,intoSeat);
  pose.z=mix(mix(pose.z,sill.z,cross),target.z,intoSeat);
  const face=Math.atan2(standing.x-target.x,standing.z-target.z),forward=car.yaw+Math.PI;
  pose.yaw=move.yaw+gap(move.yaw,face)*beat(t,0,.23);
  pose.yaw+=gap(pose.yaw,forward)*beat(t,.35,.72);
  const seatEye=land(car,anchor.x,anchor.z+.084,anchor.eyeY);
  const eye={x:mix(pose.x,seatEye.x,settled),y:mix(pose.y+1.65,seatEye.y,settled)-.41*duck,
    z:mix(pose.z,seatEye.z,settled),yaw:pose.yaw+gap(pose.yaw,forward)*settled,
    pitch:mix(mix(move.pitch??0,-.205,beat(t,0,.30))-.12*duck,-.055,settled)};
  const outsideGrip=beat(t,.055,.15)*(1-beat(t,.31,.44)),
    insideGrip=beat(t,.59,.73)*(1-beat(t,.92,1));
  return {t,side,pose,eye,duck,seated,settled,shown:t<.97,done:t>=1,cueActor:move.actor,cueId:move.id,
    door:beat(t,.15,.34)*(1-beat(t,.74,.95)),inside:t>=.53,
    grip:Math.max(outsideGrip,insideGrip),hand:(side>0)===(t>=.53)?'left':'right',
    step:t<.23?approach:cross,walking:beat(t,.01,.06)*(1-beat(t,.18,.28)),
    gait:.10+.49*approach,leadKnee:impulse(t,.24,.40,.54),trailKnee:impulse(t,.43,.56,.70),
    pitchBody:.20*duck+.10*outsideGrip};
}
export function readRedCarBoardings(packet,previous,now,seats){
  const moves=new Map();
  for(const r of Array.isArray(packet)?packet.slice(0,4):[]){
    if(!r||typeof r.actor!=='string'||r.actor.length<1||r.actor.length>128||
       !Number.isSafeInteger(r.id)||r.id<1||!RED_CAR_CABIN_SEATS[r.slot]||seats[r.slot]!==r.actor||
       ![r.x,r.y,r.z,r.yaw].every(n=>finite(n))||!finite(r.elapsed,(r.exit===true?RED_CAR_EXIT_MS:RED_CAR_BOARD_MS)+180)||r.elapsed<0)continue;
    const old=previous?.get(r.actor);
    if(old&&old.id>=r.id){
      moves.set(r.actor,old.id>r.id?old:{...old,at:Math.min(old.at,now-r.elapsed)});
    }else moves.set(r.actor,{id:r.id,actor:r.actor,slot:r.slot,x:r.x,y:r.y,z:r.z,yaw:r.yaw,pitch:clamp(finite(r.pitch)?r.pitch:0,-1.1,1.1),...(r.exit===true?{exit:true}:{}),at:now-r.elapsed});
  }
  return moves;
}
export const snapshotRedCarBoardings=(moves,now)=>Array.from(moves.values(),({at,...r})=>({...r,elapsed:clamp(now-at,0,(r.exit?RED_CAR_EXIT_MS:RED_CAR_BOARD_MS)+180)}));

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
  return {
    addTrim(index,mesh){const d=doors[index];if(d)d.attach(mesh);return mesh;},
    apply(frames){for(let i=0;i<doors.length;i++)if(doors[i])doors[i].rotation.y=reset[i]-redCarBoardSide(i)*1.08*(frames[i]?.door||0);},
    grip(slot,inside=false){
      const d=doors[slot];if(!d)return null;
      const side=redCarBoardSide(slot);
      const p=d.userData.grip?new T.Vector3(...d.userData.grip):new T.Vector3(side*.040,.94,slot<2?-.74:-.66);
      if(inside){p.x-=side*.125;p.y-=.11;p.z+=.13;}
      return d.localToWorld(p);
    },
    doors
  };
}
