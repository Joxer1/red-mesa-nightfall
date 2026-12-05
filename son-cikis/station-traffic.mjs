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

const MAX_MOVING=4;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const smooth=t=>t*t*(3-2*t);
const spacing=(random)=>16+random()*16;
const atApproach=(plan,car)=>car.x<=plan.pullStart;
function turnTick(car,plan,dt,merging=false){
  const startX=merging?plan.pullEnd:plan.pullStart;
  const endX=merging?plan.mergeEnd:plan.pullEnd;
  const startZ=merging?plan.holdZ:plan.near;
  const endZ=merging?plan.near:plan.holdZ;
  const duration=merging?3.8:3.5;
  car.age+=dt;
  const t=clamp(car.age/duration,0,1),ease=smooth(t);
  // A gradual right turn with a straight, west-facing tangent at either end.
  car.x=startX+(endX-startX)*t;
  car.z=startZ+(endZ-startZ)*ease;
  car.yaw=Math.atan2(endX-startX,(endZ-startZ)*6*t*(1-t));
  if(t===1){car.phase=merging?'cruise':'waiting';car.age=0;}
}
export function newHighwayState(){
  return {clock:0,next:3,serial:0,sequence:0,missed:0,pocket:null,cars:[],horn:null};
}
function horn(state,car,repeat){
  state.horn={id:++state.sequence,x:car.x,z:car.z,repeat};
}
export function stepHighway(state,plan,delta,random=Math.random,isBlocked=()=>false) {
  const dt=clamp(Number.isFinite(delta)?delta:0,0,1);
  state.clock+=dt;
  if(state.clock>=state.next&&state.cars.length<MAX_MOVING){
    const id=++state.serial;
    const direction=id===1?-1:id===2?1:(random()<.5?-1:1);
    const first=id===1, join=direction<0&&(first||state.missed>=2||random()<.42);
    if(direction<0)state.missed=join?0:state.missed+1;
    if(first||join)state.next=state.clock+(first?13:spacing(random));
    else state.next=state.clock+spacing(random);
    const x=first?plan.pullStart+42:direction>0?plan.west+2:plan.east-2;
    state.cars.push({id,direction,join,phase:'cruise',age:0,x,
      z:direction>0?plan.far:plan.near,yaw:direction>0?Math.PI/2:-Math.PI/2,
      speed:11+random()*3.2,honks:0,style:first||join?'visitor':id%3===0?'truck':'sedan'});
  }
  for(const car of state.cars){
    if(car.phase==='waiting'){
      car.age+=dt;
      if(car.age>=(car.honks===0?10:car.honks===1?23:37)&&car.honks<3){
        car.honks++;horn(state,car,car.honks===2);
      }
      if(car.age>=49){car.phase='merging';car.age=0;car.join=false;}
      continue;
    }
    if(car.phase==='turning'||car.phase==='merging'){
      if(!isBlocked(car,car.x-1.8,car.z)){turnTick(car,plan,dt,car.phase==='merging');}
      if(car.phase==='cruise'&&state.pocket===car.id)state.pocket=null;
      continue;
    }
    const proposed=car.x+car.direction*car.speed*dt;
    const nextLaneCar=state.cars.some(other=>other!==car&&Math.abs(other.z-car.z)<1.8&&
      car.direction*(other.x-car.x)>0&&car.direction*(other.x-proposed)<8);
    if(nextLaneCar||isBlocked(car,proposed+car.direction*2.3,car.z))continue;
    if(car.join&&car.direction===-1&&car.x>=plan.pullStart&&proposed<=plan.pullStart){
      if(state.pocket===null){
        car.x=plan.pullStart;
        state.pocket=car.id;car.phase='turning';car.age=0;
        continue;
      }
      car.join=false;
    }
    car.x=proposed;
  }
  state.cars=state.cars.filter(car=>car.x>plan.west&&car.x<plan.east);
  return state;
}
export function waitingHighwayDriver(state){
  return state.cars.find(car=>car.id===state.pocket&&car.phase==='waiting')||null;
}
export function claimHighwayDriver(state){
  const driver=waitingHighwayDriver(state);
  if(driver){state.cars=state.cars.filter(car=>car!==driver);state.pocket=null;}
  return driver;
}
export function highwaySnapshot(state){
  return {cars:state.cars.map(({id,phase,age,x,z,yaw,style,appearance})=>({id,phase,age,x,z,yaw,style,appearance})),horn:state.horn};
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

function playHorn(audio,listener,event){
  if(!audio||audio.state!=='running')return;
  const distance=listener?Math.hypot(listener.x-event.x,listener.z-event.z):12;
  if(distance>52)return;
  const t=audio.currentTime,volume=.105/(1+Math.pow(distance/13,2));
  for(const dt of event.repeat?[0,.39]:[0]){
    for(const hz of [337,451]){
      const osc=audio.createOscillator(),gain=audio.createGain(),start=t+dt;
      osc.type='triangle';osc.frequency.value=hz;
      gain.gain.setValueAtTime(0,start);
      gain.gain.linearRampToValueAtTime(volume,start+.035);
      gain.gain.setValueAtTime(volume,start+.18);
      gain.gain.exponentialRampToValueAtTime(.0001,start+.29);
      osc.connect(gain);gain.connect(audio.destination);
      osc.start(start);osc.stop(start+.30);
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    }
  }
}

// Deterministic lane roles + shared host positions. Only the waiting car uses
// a seated customer rig. Other cars clone the existing licensed car kit meshes.
export function createStationTraffic({THREE,root,models,plan,collisionBoxes,
    makeVisitor,getAudioContext=()=>null,getListener=()=>null,isBlocked=()=>false}) {
  const state=newHighwayState(), pool=new Map(), slots=new Map();
  let data=highwaySnapshot(state),remote=false,remoteInitialized=false,lastHorn=0;
  let visitor=null;
  const angleBlend=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
  function take(style){
    const available=pool.get(style);
    if(available?.length)return available.pop();
    let object,vis;
    if(style==='visitor'){
      // Queue length is one; pool permits the next candidate on the road.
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
    visitor=null;
    for(const target of data.cars){
      seen.add(target.id);
      let entry=slots.get(target.id);
      const newSlot=!entry;
      if(newSlot){entry=take(target.style);slots.set(target.id,entry);entry.style=target.style;}
      const {object,vis,collider}=entry;
      const waiting=target.phase==='waiting';
      // Snap newly spawned cars and pocket stops; interpolate normal guest
      // lane motion between the host's lower-frequency snapshots.
      const t=remote&&!newSlot&&!waiting?Math.min(1,Math.max(.10,dt*13)):1;
      object.position.x+=(target.x-object.position.x)*t;
      object.position.z+=(target.z-object.position.z)*t;
      object.rotation.y=angleBlend(object.rotation.y,target.yaw,t);
      object.visible=true;
      if(vis&&(waiting||entry.lastPhase!==target.phase)){
        const appearance=target.appearance||target.id;
        vis.update(waiting,appearance,waiting?target.age+1:0,false,(appearance-1)%4);
      }
      entry.lastPhase=target.phase;
      collider.x=object.position.x;collider.z=object.position.z;
      const hw=target.style==='truck'?2.69:2.23,hd=target.style==='truck'?1.05:.96;
      const c=Math.abs(Math.cos(object.rotation.y)),s=Math.abs(Math.sin(object.rotation.y));
      collider.halfX=c*hd+s*hw;collider.halfZ=c*hw+s*hd;
      if(waiting||Math.abs(target.x-plan.approach)<78){
        if(!collisionBoxes.includes(collider))collisionBoxes.push(collider);
      }else uncollide(entry);
      if(waiting&&target.style==='visitor')visitor={object,collider,target};
    }
    for(const [id,entry] of slots){
      if(seen.has(id))continue;
      slots.delete(id);recycle(entry.style,entry);
    }
  }
  return {
    tick(dt){
      if(remote){lastHorn=state.sequence;remote=false;}
      stepHighway(state,plan,dt,Math.random,isBlocked);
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
    waiting(){return waitingHighwayDriver(state);},
    claim(){
      const claimed=claimHighwayDriver(state);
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
    agitate(){
      const driver=waitingHighwayDriver(state);
      if(driver&&(!state.horn||state.horn.x!==driver.x||state.clock-(driver.lastPunchHorn||0)>1.7)){
        driver.lastPunchHorn=state.clock;horn(state,driver,true);
        data=highwaySnapshot(state);playNewHorn(data.horn);
      }
    },
    get waitingVisual(){return visitor;}
  };
}
