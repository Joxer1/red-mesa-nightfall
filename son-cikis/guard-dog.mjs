// Shared, authoritative simulation. No WebGL required by the game state.
export const GUARD_DOG_COST=4000;
export const GUARD_DOG_REACH=2.35;
export const GUARD_DOG_PET_REACH=1.42;
export const GUARD_DOG_PET_SECONDS=1.75;
const RECOGNIZE_RANGE=3.25, RETURN_RANGE=5.4, BARK_COOLDOWN=12, BARK_LENGTH=.85;
const POUNCE_SECONDS=.54, TARGET_RANGE=5.2, EXIT_RANGE=3.05;

export function createGuardDogState(home){
  return {owned:false,command:'guard',leader:null,mode:'idle',x:home.x,z:home.z,yaw:home.yaw||0,y:0,timer:0,
    petter:null,petSerial:0,barkSerial:0,barkTime:BARK_LENGTH,cooldown:0,recognized:new Set(),
    chaseSerial:null,targetX:0,targetZ:0,targetStartX:0,targetStartZ:0,avoidSign:1};
}
function distance(a,b){return a&&b?Math.hypot(a.x-b.x,a.z-b.z):Infinity;}
function settleMode(dog,mode){
  if(dog.mode!==mode){dog.mode=mode;dog.timer=0;dog.y=0;if(mode!=='pet')dog.petter=null;}
}
export function buyGuardDog(dog,cash,home){
  if(dog.owned)return {status:'owned',cash};
  if(!Number.isFinite(cash)||cash<GUARD_DOG_COST)return {status:'funds',cash};
  Object.assign(dog,createGuardDogState(home),{owned:true});
  return {status:'bought',cash:cash-GUARD_DOG_COST};
}
export function commandGuardDog(dog,verb,playerId,position){
  if(!dog.owned)return 'absent';
  if(!position||distance(dog,position)>(verb==='pet'?GUARD_DOG_PET_REACH:GUARD_DOG_REACH))return 'far';
  if(['chase','pounce'].includes(dog.mode))return 'busy';
  navigation.delete(dog);
  if(verb==='pet'){
    if(dog.mode==='pet'&&dog.petter)return 'busy';
    settleMode(dog,'pet');dog.timer=0;dog.petter=playerId;
    dog.petSerial++;aim(dog,position.x,position.z);
    return 'pet';
  }
  if(verb==='follow'&&typeof playerId==='string'&&playerId){
    dog.command='follow';dog.leader=playerId;settleMode(dog,'idle');return 'follow';
  }
  if(verb==='guard'){
    dog.command='guard';dog.leader=null;settleMode(dog,'idle');return 'guard';
  }
  return 'invalid';
}
export function releaseGuardDogFollower(dog,id){
  if(dog.leader!==id)return;
  dog.command='guard';dog.leader=null;
}
function aim(dog,x,z){dog.yaw=Math.atan2(x-dog.x,z-dog.z);}
// A direct step is cheap in open space. At a wall, keep the same route across
// ticks. Search incrementally, including moves away from the destination.
const navigation=new WeakMap(), CELL=.36;
function segmentFree(a,b,blocked){
  if(blocked.clear)return blocked.clear(a,b);
  const n=Math.ceil(distance(a,b)/.02);
  for(let i=1;i<=n;i++)if(blocked(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n))return false;
  return true;
}
function plan(dog,target){
  const start={x:dog.x,z:dog.z,i:0,j:0,g:0,f:0};
  return {start,goal:{x:target.x,z:target.z},open:[start],best:new Map([[0,0]]),retry:0};
}
function search(job,blocked,stop){
  const {open,start,best,goal}=job;
  for(let budget=0;budget<22&&open.length&&best.size<3200;budget++){
    let k=0;
    for(let i=1;i<open.length;i++)if(open[i].f<open[k].f)k=i;
    let at=open[k];open[k]=open[open.length-1];open.pop();
    if(at.g>best.get(at.i*4096+at.j))continue;
    const gap=distance(at,goal);
    if(gap<=stop+.001 || (gap<CELL*1.6 && segmentFree(at,goal,blocked))){
      const path=[];
      for(;at.prev;at=at.prev)path.push(at);
      job.path=path.reverse();return;
    }
    for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
      if(!(x||z))continue;
      const i=at.i+x,j=at.j+z,key=i*4096+j,g=at.g+(x&&z?Math.SQRT2:1);
      if((best.get(key)??Infinity)<=g)continue;
      const next={x:start.x+i*CELL,z:start.z+j*CELL,i,j,g,prev:at};
      if(blocked(next.x,next.z)||!segmentFree(at,next,blocked))continue;
      best.set(key,g);next.f=g+1.15*distance(next,goal)/CELL;open.push(next);
    }
  }
  if(!open.length||best.size>=3200)job.retry=.65;
}
function moveDog(dog,target,speed,dt,standoff,blocked){
  const gap=distance(dog,target);
  if(!target||gap<=standoff+.002){navigation.delete(dog);return false;}
  let job=navigation.get(dog),way=target;
  const step=Math.min(speed*dt,gap-standoff);
  if(job&&distance(job.goal,target)>.88){job=null;navigation.delete(dog);}
  if(!job){
    const d=Math.min(gap-standoff,Math.max(.53,step))/gap;
    if(!segmentFree(dog,{x:dog.x+(target.x-dog.x)*d,z:dog.z+(target.z-dog.z)*d},blocked)){
      job=plan(dog,target);navigation.set(dog,job);
    }
  }
  if(job){
    if(job.retry>0){job.retry-=dt;if(job.retry<=0)navigation.delete(dog);return false;}
    if(!job.path)search(job,blocked,standoff);
    if(!job.path)return false;
    const path=job.path;
    while(path.length&&distance(dog,path[0])<.035)path.shift();
    if(!path.length)navigation.delete(dog);
    else{
      for(let n=Math.min(path.length-1,4);n>=1;n--)if(segmentFree(dog,path[n],blocked)){path.splice(0,n);break;}
      way=path[0];
    }
  }
  const d=distance(dog,way);
  if(d<.0001)return false;
  const t=Math.min(1,step/d),next={x:dog.x+(way.x-dog.x)*t,z:dog.z+(way.z-dog.z)*t};
  if(!segmentFree(dog,next,blocked)){navigation.delete(dog);return false;}
  aim(dog,next.x,next.z);dog.x=next.x;dog.z=next.z;
  return true;
}
function recognizePlayers(dog,players,dt,clearLine,canBark){
  dog.cooldown=Math.max(0,dog.cooldown-dt);
  dog.barkTime=Math.min(BARK_LENGTH,dog.barkTime+dt);
  for(const id of dog.recognized){
    if(!players.some(p=>p?.id===id&&distance(dog,p)<=RETURN_RANGE))dog.recognized.delete(id);
  }
  if(!canBark)return;
  for(const person of players){
    if(!person?.id||dog.recognized.has(person.id)||distance(dog,person)>RECOGNIZE_RANGE||!clearLine(dog,person))continue;
    dog.recognized.add(person.id);
    if(dog.cooldown>0)continue;
    dog.barkTime=0;
    dog.barkSerial++;
    dog.cooldown=BARK_COOLDOWN;
    if(dog.mode==='idle')aim(dog,person.x,person.z);
  }
}
export function stepGuardDog(dog,{dt,home,leader,target,exit,visiblePlayers=[],blocked=()=>false,clearLine=()=>true}){
  if(!dog.owned)return null;
  dt=Number.isFinite(dt)?Math.max(0,Math.min(dt,.085)):0;
  if(!dt)return null;
  const targetNearExit=target&&target.stolen&&distance(target,exit)<=EXIT_RANGE;
  const activeTarget=targetNearExit||((dog.mode==='chase'||dog.mode==='pounce')&&target?.stolen&&
    target.serial===dog.chaseSerial);
  recognizePlayers(dog,visiblePlayers,dt,clearLine,!activeTarget&&(dog.mode==='idle'||dog.mode==='pet'));
  if(dog.mode==='pounce'){
    if(!activeTarget){settleMode(dog,'idle');dog.chaseSerial=null;return null;}
    dog.timer+=dt;
    const t=Math.min(1,dog.timer/POUNCE_SECONDS);
    const length=distance({x:dog.targetStartX,z:dog.targetStartZ},target);
    const scale=length>.9?.9/length:0;
    const endX=target.x+(dog.targetStartX-target.x)*scale,endZ=target.z+(dog.targetStartZ-target.z)*scale;
    const x=dog.targetStartX+(endX-dog.targetStartX)*t,z=dog.targetStartZ+(endZ-dog.targetStartZ)*t;
    if(segmentFree(dog,{x,z},blocked)){dog.x=x;dog.z=z;}
    dog.y=Math.sin(Math.PI*t)*.56;
    if(t<1)return null;
    const hit=distance(dog,target)<=1.45&&clearLine(dog,target);
    const serial=dog.chaseSerial;
    settleMode(dog,hit?'pet':'chase');dog.chaseSerial=hit?null:serial;
    return hit?{serial}:null;
  }
  if(activeTarget&&(dog.mode==='chase'||distance(dog,target)<=TARGET_RANGE)){
    dog.chaseSerial=target.serial;
    if(distance(dog,target)<=1.9&&clearLine(dog,target)){
      settleMode(dog,'pounce');dog.targetStartX=dog.x;dog.targetStartZ=dog.z;
      aim(dog,target.x,target.z);
    }else{
      settleMode(dog,'chase');
      moveDog(dog,target,4.95,dt,1.35,blocked);
    }
    return null;
  }
  if(dog.mode==='pet'){
    dog.timer+=dt;
    if(dog.timer<(dog.petter?GUARD_DOG_PET_SECONDS:1.15))return null;
  }
  dog.chaseSerial=null;
  if(dog.command==='follow'&&!leader)releaseGuardDogFollower(dog,dog.leader);
  const dest=dog.command==='follow'?leader:home;
  const walking=moveDog(dog,dest,dog.command==='follow'?4.0:3.4,dt,dest?.standoff??(dog.command==='follow'?1.45:.16),blocked);
  settleMode(dog,walking?'walk':'idle');
  if(!walking&&dog.command==='guard'&&distance(dog,home)<.45&&dog.barkTime>=BARK_LENGTH)dog.yaw=home.yaw||0;
  return null;
}
export function snapshotGuardDog(dog){
  if(!dog?.owned)return null;
  return {owned:true,command:dog.command,leader:dog.leader,mode:dog.mode,x:dog.x,z:dog.z,y:dog.y,yaw:dog.yaw,timer:dog.timer,
    petter:dog.petter,petSerial:dog.petSerial,barkSerial:dog.barkSerial,barkTime:dog.barkTime};
}

const matches=(clip,wanted)=>clip?.name===wanted||clip?.name?.endsWith('|'+wanted);
export function guardDogClip(state){
  if(state.mode==='chase')return {name:'Run',speed:1.10,once:false};
  if(state.mode==='walk')return {name:'Trot',speed:.95,once:false};
  if(state.mode==='pounce')return {name:'Bark',speed:1.5/POUNCE_SECONDS,once:true};
  if(state.barkTime<BARK_LENGTH)return {name:'Bark',speed:1.5/BARK_LENGTH,once:true};
  if(state.mode==='pet')return {name:'Sit',speed:1,once:false};
  return {name:'Idle',speed:1,once:false};
}
export function createGuardDogVisual(THREE,{root,cloneSkinned,onBark}){
  const group=new THREE.Group();group.name='Guard dog';group.visible=false;root.add(group);
  const barkPosition=new THREE.Vector3(),overlayAngle=new THREE.Quaternion();
  const pitchAxis=new THREE.Vector3(1,0,0),yawAxis=new THREE.Vector3(0,1,0);
  let wrapper=null,gltf=null,mixer=null,active=null,actionKey='',clock=0,head=null,jaw=null,tail=null;
  let stationary=0,seenBark=0,seenBarkReference=false;
  function showAsset(asset){
    if(gltf===asset&&wrapper)return;
    mixer?.stopAllAction();if(wrapper)group.remove(wrapper);
    gltf=asset;active=null;mixer=null;actionKey='';wrapper=null;head=null;jaw=null;tail=null;
    if(!gltf?.scene)return;
    wrapper=new THREE.Group();wrapper.position.y=.012;
    const model=cloneSkinned(gltf.scene);
    model.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
    wrapper.add(model);group.add(wrapper);
    head=model.getObjectByName('Head')??null;
    jaw=model.getObjectByName('Jaw')??null;
    tail=model.getObjectByName('Tail1')??null;
    mixer=new THREE.AnimationMixer(model);
  }
  function animateAsset(state,dt){
    const {name,speed,once}=guardDogClip(state);
    const action=name+':'+speed+':'+(once&&state.mode!=='pounce'?state.barkSerial:0);
    if(action!==actionKey){
      actionKey=action;
      const clip=gltf.animations?.find(c=>matches(c,name))||gltf.animations?.find(c=>matches(c,'Idle'));
      if(clip){
        const next=mixer.clipAction(clip);
        next.reset().setEffectiveWeight(1).setEffectiveTimeScale(speed);
        next.setLoop(once?THREE.LoopOnce:THREE.LoopRepeat,once?1:Infinity);
        next.clampWhenFinished=once;
        next.play();
        if(active&&active!==next)active.crossFadeTo(next,.12,false);
        if(state.mode==='pounce')next.time=Math.min(clip.duration,(state.timer||0)*speed);
        else if(state.barkTime<BARK_LENGTH)next.time=Math.min(clip.duration,(state.barkTime||0)*speed);
        active=next;
      }
    }
    mixer.update(dt);
    const pet=state.mode==='pet',pounce=state.mode==='pounce';
    const t=pounce?Math.min(1,state.timer/POUNCE_SECONDS):0;
    wrapper.rotation.x=pounce?-.32*Math.sin(t*Math.PI*2):0;
    if(pet&&jaw)jaw.quaternion.multiply(overlayAngle.setFromAxisAngle(pitchAxis,.11+Math.sin(clock*13)*.028));
    if(pet&&tail)tail.quaternion.multiply(overlayAngle.setFromAxisAngle(yawAxis,Math.sin(clock*13)*.47));
  }
  function headWorld(out=new THREE.Vector3()){
    if(!group.visible||!head)return null;
    // Offset between the ears from the model's skull joint, not a fixed world height.
    return head.localToWorld(out.set(0,.045,.038));
  }
  return {
    group,headWorld,
    update(state,dt,asset,mirror=false){
      if(!state?.owned){group.visible=false;seenBark=0;seenBarkReference=false;return;}
      if(!group.visible){group.position.set(state.x,state.y,state.z);group.rotation.y=state.yaw;}
      group.visible=true;
      showAsset(asset);
      const px=group.position.x,pz=group.position.z;
      const factor=mirror?1-Math.exp(-dt*18):1;
      group.position.x+=(state.x-group.position.x)*factor;
      group.position.y+=(state.y-group.position.y)*factor;
      group.position.z+=(state.z-group.position.z)*factor;
      const a=Math.atan2(Math.sin(state.yaw-group.rotation.y),Math.cos(state.yaw-group.rotation.y));
      group.rotation.y+=a*(1-Math.exp(-dt*16));
      clock+=dt;
      stationary=Math.hypot(group.position.x-px,group.position.z-pz)<.0006?stationary+dt:0;
      if(mixer)animateAsset(stationary>.17&&['walk','chase'].includes(state.mode)?{...state,mode:'idle'}:state,dt);
      const serial=state.barkSerial||0;
      if(!seenBarkReference||serial<seenBark){
        seenBarkReference=true;seenBark=state.barkTime>.32?serial:Math.max(0,serial-1);
      }
      if(serial>seenBark&&state.barkTime>=.10){
        seenBark=serial;
        if(state.barkTime<=.53&&state.mode!=='pounce'&&state.mode!=='chase'){
          const pos=headWorld(barkPosition)||barkPosition.set(state.x,.60+state.y,state.z);
          onBark?.({x:pos.x,y:pos.y,z:pos.z});
        }
      }
    }
  };
}
