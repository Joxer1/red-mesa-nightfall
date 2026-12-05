// Lane geometry follows the authored road tiles and two sample lane offsets.
export function stationRoadPlan(layout) {
  const items=layout?.items||[];
  const roads=items.filter(item=>item.part==='road-tile').sort((a,b)=>a.position[0]-b.position[0]);
  const road=roads.at(-1);
  if(!road)return null;
  const [last,y,z]=road.position,first=roads[0].position[0];
  const length=road.params?.length||10,width=road.params?.width||8;
  const find=id=>items.find(item=>item.id===id)?.position;
  const approach=find('kerb-4')?.[0]??last-20;
  const near=find('road-sedan')?.[2]??z-width*.25;
  const far=find('road-pickup')?.[2]??z+width*.25;
  const extra=18, tiles=[];
  for(let n=1;n<=extra;n++)tiles.push(first-n*length,last+n*length);
  return {
    west:first-(extra+.5)*length,east:last+(extra+.5)*length,first,last,z,y,width,length,
    yaw:(road.rotY||0)*Math.PI/180,tiles,near,far,approach,
    pullStart:approach+14,pullEnd:approach+4.4,
    holdZ:near-2.9,mergeEnd:approach-12
  };
}

const CAPACITY=3, QUEUE_GAP=6.4, MAX_HIGHWAY=10;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const smooth=t=>t*t*(3-2*t);
const wrapLane=(plan,direction)=>direction>0?plan.west+2:plan.east-2;
const queueGoal=(plan,index)=>plan.pullEnd+index*QUEUE_GAP;
function turnTick(car,plan,dt,merging=false){
  const startX=car.turnX;
  const endX=merging?plan.mergeEnd:car.queueX;
  const startZ=merging?plan.holdZ:plan.near;
  const endZ=merging?plan.near:plan.holdZ;
  const duration=merging?4.1:3.6;
  car.age+=dt;
  const t=clamp(car.age/duration,0,1),ease=smooth(t);
  car.x=startX+(endX-startX)*t;
  car.z=startZ+(endZ-startZ)*ease;
  car.yaw=Math.atan2(endX-startX,(endZ-startZ)*6*t*(1-t));
  if(t===1){car.phase=merging?'cruise':'waiting';car.age=0;}
}
export function newHighwayState(){
  return {clock:0,nextWest:2,nextEast:4,westTrips:0,eastTrips:0,serial:0,sequence:0,queue:[],cars:[],horn:null,lastQueueHorn:-Infinity};
}
function horn(state,car,repeat,kind){
  state.horn={id:++state.sequence,x:car.x,z:car.z,repeat,...(kind?{kind}:null)};
}
// Timing is in host simulation seconds and the whole reaction is mirrored.
const comicDuration=2.45,hornDuration=.98,comicContact=1.72,plainContact=.27;
export const QUEUE_MELTDOWN={wait:43,contact:.72,yell:1.03,duration:1.94};

export function waitingDriverTarget(car,actors){
  let best=null;
  const c=Math.cos(car.yaw),s=Math.sin(car.yaw);
  for(const actor of Array.isArray(actors)?actors:[]){
    if(typeof actor?.id!=='string'||!Number.isFinite(actor.x)||!Number.isFinite(actor.z))continue;
    const dx=actor.x-car.x,dz=actor.z-car.z,x=c*dx-s*dz,z=s*dx+c*dz;
    const distance=(x+.82)**2+(z-.2)**2;
    if(x>-.68||Math.abs(z-.20)>2.2||distance>3.5**2)continue;
    if(!best||distance<best.distance||(distance===best.distance&&actor.id<best.id))
      best={id:actor.id,x:actor.x,z:actor.z,distance};
  }
  return best&&{id:best.id,x:best.x,z:best.z};
}
function startDriverReaction(car,target,repeat,meltdown=false){
  const comic=Boolean(target)&&!meltdown;
  if(comic)car.comicShown=true;
  car.reaction={kind:meltdown?'meltdown':comic?'comic':'horn',elapsed:0,target,repeat};
}
export function queueDriverFrame(reaction){
  const empty={look:0,flip:0,hornArm:0,hornPress:0,target:null,bonk:0,stars:0,yell:0};
  if(!reaction||!['comic','horn','meltdown'].includes(reaction.kind)||!Number.isFinite(reaction.elapsed))return empty;
  const {elapsed:t,kind,target,repeat}=reaction,isComic=kind==='comic';
  const ramp=(a,b)=>smooth(clamp((t-a)/(b-a),0,1));
  if(kind==='meltdown'){
    const {contact,yell}=QUEUE_MELTDOWN;
    return {...empty,elapsed:t,
      // Brief anticipation, one soft head-to-wheel tap, then recoil.
      bonk:-.19*ramp(.04,.28)*(1-ramp(.28,.42))+ramp(.35,contact)*(1-ramp(contact+.075,1.04)),
      hornPress:ramp(contact-.035,contact)*(1-ramp(contact+.065,contact+.17)),
      stars:ramp(contact-.025,contact+.024)*(1-ramp(.94,1.20)),
      yell:ramp(yell-.04,yell+.08)*(1-ramp(1.43,1.67))
    };
  }
  const contact=isComic?comicContact:plainContact;
  const press=(x)=>ramp(x-.080,x)*(1-ramp(x+.085,x+.22));
  const pulse=Math.max(press(contact),repeat?press(contact+.39):0);
  return {
    target:isComic?target:null,
    look:isComic?ramp(0,.32)*(1-ramp(2.03,comicDuration)):0,
    flip:isComic?ramp(.29,.67)*(1-ramp(1.20,1.56)):0,
    hornArm:ramp(contact-.25,contact-.12)*(1-ramp(contact+(repeat?.50:.16),contact+(repeat?.67:.36))),
    hornPress:pulse,
  };
}
function tickDriverReaction(state,car,dt,actors,moving){
  if(moving){car.reaction=null;return;}
  const reaction=car.reaction;
  if(!reaction)return;
  const before=reaction.elapsed;
  const comic=reaction.kind==='comic',tantrum=reaction.kind==='meltdown';
  const contact=tantrum?QUEUE_MELTDOWN.contact:comic?comicContact:plainContact;
  reaction.elapsed+=dt;
  if(reaction.target){
    const current=waitingDriverTarget(car,actors?.filter?.(a=>a.id===reaction.target.id));
    if(current)reaction.target=current;
  }
  if(before<contact&&reaction.elapsed>=contact)horn(state,car,reaction.repeat,tantrum?'meltdown':null);
  if(reaction.elapsed>=(tantrum?QUEUE_MELTDOWN.duration:comic?comicDuration:hornDuration))car.reaction=null;
}
function spawnLane(state,plan,direction,random){
  const counter=direction>0?'eastTrips':'westTrips';
  const timer=direction>0?'nextEast':'nextWest';
  const trip=state[counter]+1;
  const join=direction<0&&trip%3!==2; // the near lane still has ordinary pass-through traffic
  // The first visible stream is already approaching from outside the station;
  // after that, every car comes all the way from the end of the highway.
  let x=trip===1?plan.approach-direction*64:wrapLane(plan,direction);
  x=clamp(x,plan.west+2,plan.east-2);
  const lane=direction>0?plan.far:plan.near;
  if(state.cars.some(c=>Math.abs(c.z-lane)<2&&Math.abs(c.x-x)<14))return;
  state[counter]=trip;
  state[timer]=state.clock+(direction>0?14+random()*7:9+random()*4);
  const id=++state.serial;
  state.cars.push({id,direction,join,phase:'cruise',age:0,x,z:lane,
    yaw:direction>0?Math.PI/2:-Math.PI/2,speed:13.5+random()*2.9,honks:0,wait:0,
    style:join?'visitor':id%3===0?'truck':'sedan'});
}
function queueIndex(state,car){return state.queue.indexOf(car.id);}
function queryLaneAhead(state,car,x){
  return state.cars.find(other=>other!==car&&Math.abs(other.z-car.z)<1.9&&
    car.direction*(other.x-car.x)>0&&car.direction*(other.x-x)<7.3);
}
export function stepHighway(state,plan,delta,random=Math.random,isBlocked=()=>false,actors=[]) {
  const dt=clamp(Number.isFinite(delta)?delta:0,0,1);
  if(!dt)return state;
  state.clock+=dt;
  const moving=state.cars.length-state.queue.length;
  if(state.clock>=state.nextEast&&moving<MAX_HIGHWAY)spawnLane(state,plan,1,random);
  if(state.clock>=state.nextWest&&moving<MAX_HIGHWAY)spawnLane(state,plan,-1,random);
  // Head-to-tail order matters when remaining cars close the gap after boarding a pump.
  const cars=[...state.cars].sort((a,b)=>{
    const ai=queueIndex(state,a),bi=queueIndex(state,b);
    return (ai<0?99:ai)-(bi<0?99:bi);
  });
  for(const car of cars){
    const q=queueIndex(state,car);
    if(car.phase==='waiting'&&q>=0){
      const goal=queueGoal(plan,q),next=Math.max(goal,car.x-2.65*dt);
      const predecessor=q>0?state.cars.find(other=>other.id===state.queue[q-1]):null;
      car.advance=next<car.x&&(!predecessor||next-predecessor.x>=QUEUE_GAP-.08)&&
        !isBlocked(car,next-2.35,plan.holdZ);
      if(car.advance)car.x=next;
      else car.wait+=dt;
      car.age+=dt;
      tickDriverReaction(state,car,dt,actors,car.advance);
      // Only some impatient motorists insult the player. Anyone in the
      // room can be chosen, but everyone sees the same chosen motorist.
      const target=!car.comicShown&&car.id%3!==0&&car.wait>=8?waitingDriverTarget(car,actors):null;
      const scheduled=car.wait>=(car.honks===0?11:car.honks===1?26:QUEUE_MELTDOWN.wait);
      const meltdownEligible=car.id%5===4;
      if(!car.advance&&!car.reaction&&car.honks<3&&(scheduled||((car.honks<2||!meltdownEligible)&&target))&&state.clock-state.lastQueueHorn>=4.7){
        car.honks++;state.lastQueueHorn=state.clock;
        const meltdown=car.honks===3&&meltdownEligible&&car.wait>=QUEUE_MELTDOWN.wait;
        startDriverReaction(car,target,car.honks===2,meltdown);
      }
      if(q===0&&car.wait>=92&&Math.abs(car.x-goal)<.08&&!state.cars.some(other=>other!==car&&
        Math.abs(other.z-plan.near)<2.0&&other.x>plan.mergeEnd-9&&other.x<car.x+24)){
        car.phase='merging';car.age=0;car.join=false;car.turnX=car.x;
        state.queue.shift();
      }
      continue;
    }
    if(car.phase==='turning'||car.phase==='merging'){
      if(!isBlocked(car,car.x-2.05,car.z))turnTick(car,plan,dt,car.phase==='merging');
      continue;
    }
    const proposed=car.x+car.direction*car.speed*dt;
    if(queryLaneAhead(state,car,proposed)||isBlocked(car,proposed+car.direction*2.3,car.z))continue;
    if(car.join&&car.direction===-1){
      const place=state.queue.length, goal=queueGoal(plan,place), pull=plan.pullStart+QUEUE_GAP*place;
      if(car.x>=pull&&proposed<=pull){
        if(place<CAPACITY&&state.queue.every(id=>{
          const other=state.cars.find(existing=>existing.id===id);
          return other&&other.phase!=='turning'&&other.x<=goal-QUEUE_GAP+.1;
        })){
          car.x=pull;car.turnX=pull;car.queueX=goal;
          state.queue.push(car.id);car.phase='turning';car.age=0;continue;
        }
        car.join=false;
      }else if(car.x<pull){car.join=false;}
    }
    car.x=proposed;
  }
  state.cars=state.cars.filter(car=>car.x>plan.west&&car.x<plan.east);
  return state;
}
export function waitingHighwayDriver(state,plan){
  return state.cars.find(car=>car.id===state.queue[0]&&car.phase==='waiting'&&
    (!plan||Math.abs(car.x-plan.pullEnd)<.065))||null;
}
export function claimHighwayDriver(state,plan){
  const driver=waitingHighwayDriver(state,plan);
  if(driver){state.cars=state.cars.filter(car=>car!==driver);state.queue.shift();}
  return driver;
}
export function highwaySnapshot(state){
  return {cars:state.cars.map(({id,phase,age,x,z,yaw,style,appearance,advance,reaction})=>({id,phase,age,x,z,yaw,style,appearance,advance,
      reaction:reaction?{...reaction,target:reaction.target?{...reaction.target}:null}:null})),
    queueCount:state.queue.length,horn:state.horn};
}

export function buildRoadExtension(THREE,root,model,plan){
  const group=new THREE.Group();group.name='RED MESA highway extension';root.add(group);
  const pose=new THREE.Object3D(),local=new THREE.Matrix4(),inverse=new THREE.Matrix4();
  const tiles=plan.tiles;
  if(model){
    model.updateWorldMatrix(true,true);
    inverse.copy(model.matrixWorld).invert();
    model.traverse(mesh=>{
      if(!mesh.isMesh||mesh.isSkinnedMesh)return;
      local.multiplyMatrices(inverse,mesh.matrixWorld);
      const batch=new THREE.InstancedMesh(mesh.geometry,mesh.material,tiles.length);
      batch.name='Repeated highway asphalt';batch.receiveShadow=true;
      for(const [i,x] of tiles.entries()){
        pose.position.set(x,plan.y,plan.z);pose.rotation.set(0,plan.yaw,0);
        pose.scale.copy(model.scale);pose.updateMatrix();
        batch.setMatrixAt(i,new THREE.Matrix4().multiplyMatrices(pose.matrix,local));
      }
      batch.instanceMatrix.needsUpdate=true;group.add(batch);
    });
  }else{
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(plan.length,.06,plan.width),
      new THREE.MeshStandardMaterial({color:0x424349,roughness:1}),tiles.length);
    for(const [i,x] of tiles.entries()){
      pose.position.set(x,plan.y-.03,plan.z);pose.rotation.set(0,0,0);
      pose.scale.setScalar(1);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
    }
    mesh.receiveShadow=true;mesh.instanceMatrix.needsUpdate=true;group.add(mesh);
  }
  return group;
}

function playMeltdown(audio,start,volume){
  // An exaggerated toy-vowel sound, not an actual recording of someone yelling.
  const thump=audio.createOscillator(),thumpGain=audio.createGain();
  thump.type='sine';thump.frequency.setValueAtTime(182,start);
  thump.frequency.exponentialRampToValueAtTime(56,start+.104);
  thumpGain.gain.setValueAtTime(volume*.52,start);
  thumpGain.gain.exponentialRampToValueAtTime(.0001,start+.13);
  thump.connect(thumpGain);thumpGain.connect(audio.destination);
  thump.start(start);thump.stop(start+.14);
  thump.onended=()=>{thump.disconnect();thumpGain.disconnect();};
  const yellAt=start+QUEUE_MELTDOWN.yell-QUEUE_MELTDOWN.contact;
  const yell=audio.createOscillator(),yellGain=audio.createGain(),formant=audio.createBiquadFilter();
  yell.type='sawtooth';
  yell.frequency.setValueAtTime(293,yellAt);
  yell.frequency.exponentialRampToValueAtTime(473,yellAt+.12);
  yell.frequency.exponentialRampToValueAtTime(224,yellAt+.49);
  formant.type='bandpass';formant.frequency.value=1020;formant.Q.value=1.2;
  yellGain.gain.setValueAtTime(.0001,yellAt);
  yellGain.gain.linearRampToValueAtTime(volume*.62,yellAt+.065);
  yellGain.gain.linearRampToValueAtTime(volume*.42,yellAt+.22);
  yellGain.gain.exponentialRampToValueAtTime(.0001,yellAt+.49);
  yell.connect(formant);formant.connect(yellGain);yellGain.connect(audio.destination);
  yell.start(yellAt);yell.stop(yellAt+.50);
  yell.onended=()=>{yell.disconnect();formant.disconnect();yellGain.disconnect();};
}

function playHorn(audio,listener,event){
  if(!audio||audio.state!=='running')return;
  const distance=listener?Math.hypot(listener.x-event.x,listener.z-event.z):12;
  if(distance>52)return;
  const t=audio.currentTime,volume=.105/(1+Math.pow(distance/13,2));
  const meltdown=event.kind==='meltdown';
  if(meltdown)playMeltdown(audio,t,volume);
  for(const dt of event.repeat&&!meltdown?[0,.39]:[0]){
    for(const hz of [337,451]){
      const osc=audio.createOscillator(),gain=audio.createGain(),start=t+dt;
      osc.type='triangle';osc.frequency.value=hz;
      gain.gain.setValueAtTime(0,start);
      gain.gain.linearRampToValueAtTime(volume,start+.035);
      gain.gain.setValueAtTime(volume,start+.18);
      gain.gain.exponentialRampToValueAtTime(.0001,start+.29);
      osc.connect(gain);gain.connect(audio.destination);
      osc.start(start);osc.stop(start+(meltdown?.18:.30));
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    }
  }
}

// Deterministic lane roles + shared host positions. Only waiting cars use
// a seated customer rig. Other cars clone the existing licensed car kit meshes.
export function createStationTraffic({THREE,root,models,plan,collisionBoxes,
    makeVisitor,getAudioContext=()=>null,getListener=()=>null,isBlocked=()=>false}) {
  const state=newHighwayState(), pool=new Map(), slots=new Map();
  let data=highwaySnapshot(state),remote=false,remoteInitialized=false,lastHorn=0;
  const waitingVisitors=[];
  const lampGeo=new THREE.BoxGeometry(.27,.105,.036);
  const lampFront=new THREE.MeshBasicMaterial({color:0xffe6ad});
  const lampRear=new THREE.MeshBasicMaterial({color:0xfe5340});
  function addRoadLamps(object,style){
    if(style==='visitor')return;
    object.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(object);
    if(bounds.isEmpty())return;
    const width=bounds.max.x-bounds.min.x,mid=(bounds.max.x+bounds.min.x)*.5;
    if(!(width>1&&width<4))return;
    for(const dir of [-1,1]){
      const z=(dir>0?bounds.max.z:bounds.min.z)+dir*.012;
      for(const side of [-1,1]){
        const mesh=new THREE.Mesh(lampGeo,dir>0?lampFront:lampRear);
        mesh.name=dir>0?'Traffic headlamp':'Traffic tail lamp';
        mesh.position.set(mid+width*.30*side,bounds.min.y+(style==='truck'?.73:.63),z);
        object.add(mesh);
      }
    }
  }
  const angleBlend=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
  function take(style){
    const available=pool.get(style);
    if(available?.length)return available.pop();
    let object,vis;
    if(style==='visitor'){
      // Pool models for moving prospects and the off-road FIFO.
      vis=makeVisitor?.();object=vis?.root;
    }
    if(!object){
      object=(style==='truck'?models.get('pickup-truck')||models.get('passenger-car'):models.get('passenger-car'))?.scene.clone(true);
    }
    if(!object){
      object=new THREE.Mesh(new THREE.BoxGeometry(1.85,1.1,4.3),
        new THREE.MeshStandardMaterial({color:0x57786f,roughness:.74}));
      const wrapper=new THREE.Group();object.position.y=.61;wrapper.add(object);object=wrapper;
    }
    addRoadLamps(object,style);
    object.name='Highway traffic '+style;
    root.add(object);
    return {object,vis,collider:{x:0,z:0,halfX:2.2,halfZ:.97},lastPhase:null};
  }
  function uncollide(entry){
    const idx=collisionBoxes.indexOf(entry.collider);
    if(idx>=0)collisionBoxes.splice(idx,1);
  }
  function recycle(style,entry){
    entry.object.visible=false;uncollide(entry);entry.lastPhase=null;
    const available=pool.get(style)||[];available.push(entry);pool.set(style,available);
  }
  function playNewHorn(honk){
    if(!honk||honk.id<=lastHorn)return;
    lastHorn=honk.id;
    playHorn(getAudioContext(),getListener(),honk);
  }
  function visual(dt=0){
    const seen=new Set();
    waitingVisitors.length=0;
    for(const target of data.cars){
      seen.add(target.id);
      let entry=slots.get(target.id);
      const newSlot=!entry;
      if(newSlot){entry=take(target.style);slots.set(target.id,entry);entry.style=target.style;}
      const {object,vis,collider}=entry;
      const waiting=target.phase==='waiting';
      // Snap newly spawned cars and pocket stops; interpolate normal guest
      // lane motion between the host's lower-frequency snapshots.
      const t=remote&&!newSlot&&(!waiting||target.advance)?Math.min(1,Math.max(.10,dt*13)):1;
      object.position.x+=(target.x-object.position.x)*t;
      object.position.z+=(target.z-object.position.z)*t;
      object.rotation.y=angleBlend(object.rotation.y,target.yaw,t);
      object.visible=true;
      if(vis&&(waiting||entry.lastPhase!==target.phase)){
        const appearance=target.appearance||target.id;
        vis.update(waiting,appearance,waiting?target.age+1:0,false,(appearance-1)%4,queueDriverFrame(target.reaction));
      }
      entry.lastPhase=target.phase;
      collider.x=object.position.x;collider.z=object.position.z;
      const hw=target.style==='truck'?2.69:2.23,hd=target.style==='truck'?1.05:.96;
      const c=Math.abs(Math.cos(object.rotation.y)),s=Math.abs(Math.sin(object.rotation.y));
      collider.halfX=c*hd+s*hw;collider.halfZ=c*hw+s*hd;
      if(waiting||Math.abs(target.x-plan.approach)<78){
        if(!collisionBoxes.includes(collider))collisionBoxes.push(collider);
      }else uncollide(entry);
      if(waiting&&target.style==='visitor')waitingVisitors.push({object,collider,target,vis});
    }
    for(const [id,entry] of slots){
      if(seen.has(id))continue;
      slots.delete(id);recycle(entry.style,entry);
    }
  }
  return {
    tick(dt,actors){
      if(remote){lastHorn=state.sequence;remote=false;}
      stepHighway(state,plan,dt,Math.random,isBlocked,actors);
      data=highwaySnapshot(state);playNewHorn(data.horn);visual();
    },
    sync(packet){
      if(!Array.isArray(packet?.cars))return;
      remote=true;data=packet;
      if(remoteInitialized)playNewHorn(packet.horn);
      else if(packet.horn)lastHorn=packet.horn.id;
      remoteInitialized=true;
      visual();
    },
    interpolate(dt){if(remote)visual(dt);},
    snapshot(){return data;},
    waiting(){return waitingHighwayDriver(state,plan);},
    claim(){
      const claimed=claimHighwayDriver(state,plan);
      data=highwaySnapshot(state);visual();return claimed;
    },
    release(x,z,appearance){
      const id=++state.serial;
      state.cars.push({id,direction:-1,join:false,phase:'cruise',age:0,x,z,yaw:-Math.PI/2,
        speed:13.2,honks:0,style:'visitor',appearance});
      data=highwaySnapshot(state);visual();
    },
    soundAt(x,z,repeat=false){
      horn(state,{x,z},repeat);
      data=highwaySnapshot(state);playNewHorn(data.horn);
    },
    agitate(id){
      const driver=state.cars.find(car=>car.id===id&&car.phase==='waiting');
      if(driver&&(!state.horn||state.horn.x!==driver.x||state.clock-(driver.lastPunchHorn||0)>1.7)){
        driver.lastPunchHorn=state.clock;horn(state,driver,true);
        data=highwaySnapshot(state);playNewHorn(data.horn);
      }
    },
    get waitingVisuals(){return waitingVisitors;},
    get queueCount(){return data.queueCount||0;}
  };
}
