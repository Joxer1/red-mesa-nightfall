// Shared, authoritative simulation. No WebGL required by the game state.
export const GUARD_DOG_COST=4000;
export const GUARD_DOG_REACH=2.35;
const POUNCE_SECONDS=.54, TARGET_RANGE=5.2, EXIT_RANGE=3.05;
const MOVE_ANGLES=[0,.47,-.47,.92,-.92,1.42,-1.42,2.15,-2.15];
export function createGuardDogState(home){
  return {owned:false,command:'guard',leader:null,mode:'idle',x:home.x,z:home.z,yaw:home.yaw||0,y:0,timer:0,
    chaseSerial:null,targetX:0,targetZ:0,targetStartX:0,targetStartZ:0,avoidSign:1};
}
function distance(a,b){return a&&b?Math.hypot(a.x-b.x,a.z-b.z):Infinity;}
function settleMode(dog,mode){
  if(dog.mode!==mode){dog.mode=mode;dog.timer=0;dog.y=0;}
}
export function buyGuardDog(dog,cash,home){
  if(dog.owned)return {status:'owned',cash};
  if(!Number.isFinite(cash)||cash<GUARD_DOG_COST)return {status:'funds',cash};
  Object.assign(dog,createGuardDogState(home),{owned:true});
  return {status:'bought',cash:cash-GUARD_DOG_COST};
}
export function commandGuardDog(dog,verb,playerId,position){
  if(!dog.owned)return 'absent';
  if(!position||distance(dog,position)>GUARD_DOG_REACH)return 'far';
  if(['chase','pounce'].includes(dog.mode))return 'busy';
  if(verb==='pet'){settleMode(dog,'pet');dog.timer=0;return 'pet';}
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
function moveDog(dog,target,speed,dt,standoff,blocked){
  const gap=distance(dog,target);
  if(gap<=standoff)return false;
  const vx=(target.x-dog.x)/gap,vz=(target.z-dog.z)/gap;
  const step=Math.max(0,Math.min(speed*dt,gap-standoff));
  for(const angle of MOVE_ANGLES){
    const a=angle*dog.avoidSign,c=Math.cos(a),s=Math.sin(a);
    const nx=dog.x+(vx*c-vz*s)*step,nz=dog.z+(vx*s+vz*c)*step;
    if(blocked(nx,nz))continue;
    aim(dog,nx,nz);dog.x=nx;dog.z=nz;
    if(angle)dog.avoidSign=angle>0?dog.avoidSign:-dog.avoidSign;
    else dog.avoidSign=1;
    return true;
  }
  return false;
}
export function stepGuardDog(dog,{dt,home,leader,target,exit,blocked=()=>false,clearLine=()=>true}){
  if(!dog.owned)return null;
  dt=Number.isFinite(dt)?Math.max(0,Math.min(dt,.085)):0;
  if(!dt)return null;
  const targetNearExit=target&&target.stolen&&distance(target,exit)<=EXIT_RANGE;
  const activeTarget=targetNearExit||((dog.mode==='chase'||dog.mode==='pounce')&&target?.stolen&&
    target.serial===dog.chaseSerial);
  if(dog.mode==='pounce'){
    if(!activeTarget){settleMode(dog,'idle');dog.chaseSerial=null;return null;}
    dog.timer+=dt;
    const t=Math.min(1,dog.timer/POUNCE_SECONDS);
    const length=distance({x:dog.targetStartX,z:dog.targetStartZ},target);
    const scale=length>.9?.9/length:0;
    const endX=target.x+(dog.targetStartX-target.x)*scale,endZ=target.z+(dog.targetStartZ-target.z)*scale;
    const x=dog.targetStartX+(endX-dog.targetStartX)*t,z=dog.targetStartZ+(endZ-dog.targetStartZ)*t;
    if(!blocked(x,z)){dog.x=x;dog.z=z;}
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
    if(dog.timer<1.15)return null;
  }
  dog.chaseSerial=null;
  if(dog.command==='follow'&&!leader)releaseGuardDogFollower(dog,dog.leader);
  const dest=dog.command==='follow'?leader:home;
  const walking=moveDog(dog,dest,dog.command==='follow'?4.0:3.4,dt,dest?.standoff??(dog.command==='follow'?1.45:.16),blocked);
  settleMode(dog,walking?'walk':'idle');
  if(!walking&&dog.command==='guard'&&distance(dog,home)<.45)dog.yaw=home.yaw||0;
  return null;
}
export function snapshotGuardDog(dog){
  if(!dog?.owned)return null;
  return {owned:true,command:dog.command,leader:dog.leader,mode:dog.mode,x:dog.x,z:dog.z,y:dog.y,yaw:dog.yaw,timer:dog.timer};
}

const matches=(clip,wanted)=>clip?.name===wanted||clip?.name?.endsWith('|'+wanted);
export function createGuardDogVisual(THREE,{root,cloneSkinned}){
  const group=new THREE.Group();group.name='Guard dog';root.add(group);
  let wrapper=null,gltf=null,mixer=null,active=null,actionKey='',fallback=null,clock=0;
  const fur=new THREE.MeshStandardMaterial({color:0x8a5138,roughness:.89,flatShading:true});
  const dark=new THREE.MeshStandardMaterial({color:0x29222d,roughness:.91,flatShading:true});
  const collar=new THREE.MeshStandardMaterial({color:0xbb402e,roughness:.8,flatShading:true});
  const white=new THREE.MeshStandardMaterial({color:0xe0bf8c,roughness:.8,flatShading:true});
  function buildFallback(){
    const dog=new THREE.Group(),parts={legs:[]};
    const box=(parent,x,y,z,a,b,c,material)=>{
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(a,b,c),material);
      mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
    };
    box(dog,0,.46,-.08,.30,.31,.69,fur);
    box(dog,0,.49,.29,.25,.28,.19,collar);
    const head=new THREE.Group();head.position.set(0,.62,.31);dog.add(head);parts.head=head;
    box(head,0,.08,.04,.29,.23,.33,fur);
    box(head,0,.02,.24,.22,.13,.18,white);
    box(head,0,.07,.34,.13,.075,.055,dark);
    for(const sign of [-1,1]){
      box(head,sign*.094,.25,.005,.09,.23,.10,dark).rotation.z=sign*-.18;
      box(head,sign*.148,.124,.126,.027,.045,.04,dark);
    }
    for(const z of [-.29,.22])for(const x of [-.11,.11]){
      const pivot=new THREE.Group();dog.add(pivot);pivot.position.set(x,.44,z);
      box(pivot,0,-.19,.01,.082,.36,.10,fur);box(pivot,0,-.39,.042,.104,.09,.14,dark);
      parts.legs.push(pivot);
    }
    const tail=new THREE.Group();tail.position.set(0,.54,-.40);dog.add(tail);parts.tail=tail;
    box(tail,0,.12,-.115,.083,.30,.086,fur).rotation.x=-.76;
    fallback={dog,...parts};return dog;
  }
  function showAsset(asset){
    if(gltf===asset&&wrapper)return;
    active?.stop();mixer?.stopAllAction();if(wrapper)group.remove(wrapper);
    gltf=asset;active=null;mixer=null;actionKey='';fallback=null;
    if(gltf?.scene){
      wrapper=cloneSkinned(gltf.scene);
      wrapper.scale.setScalar(.57);wrapper.position.y=.035;
      wrapper.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
      mixer=new THREE.AnimationMixer(wrapper);
    }else wrapper=buildFallback();
    group.add(wrapper);
  }
  function animateAsset(mode,dt){
    const key=mode==='chase'?'Run':mode==='walk'?'Walk':mode==='pounce'?'Headbutt':'Idle';
    if(key!==actionKey){
      actionKey=key;
      const clip=gltf.animations?.find(c=>matches(c,key))||gltf.animations?.find(c=>matches(c,'Idle'));
      if(clip){
        const next=mixer.clipAction(clip);
        if(next!==active){
          next.reset();
          next.setLoop(mode==='pounce'?THREE.LoopOnce:THREE.LoopRepeat,mode==='pounce'?1:Infinity);
          next.clampWhenFinished=mode==='pounce';
          next.play();
          if(active)active.crossFadeTo(next,.16,false);
          active=next;
        }
      }
    }
    mixer.update(dt);
    wrapper.rotation.x=mode==='pet'?-.12+Math.sin(clock*24)*.055:0;
  }
  function animateFallback(mode,dt){
    const move=mode==='walk'||mode==='chase',s=mode==='chase'?15:9;
    for(const [i,leg] of fallback.legs.entries())leg.rotation.x=move?Math.sin(clock*s+((i===0||i===3)?0:Math.PI))*.58:0;
    fallback.tail.rotation.y=Math.sin(clock*(mode==='pet'?19:4.8))*(mode==='pet'?.78:.39);
    fallback.head.rotation.x=mode==='pet'?.16+Math.sin(clock*21)*.09:mode==='pounce'?.27:0;
    fallback.dog.position.y=move?Math.abs(Math.sin(clock*s))*.02:0;
  }
  return {
    group,update(state,dt,asset,mirror=false){
      if(!state?.owned){group.visible=false;return;}
      if(!group.visible||!wrapper){group.position.set(state.x,state.y,state.z);group.rotation.y=state.yaw;}
      group.visible=true;
      showAsset(asset);
      const factor=mirror?1-Math.exp(-dt*18):1;
      group.position.x+=(state.x-group.position.x)*factor;
      group.position.y+=(state.y-group.position.y)*factor;
      group.position.z+=(state.z-group.position.z)*factor;
      const a=Math.atan2(Math.sin(state.yaw-group.rotation.y),Math.cos(state.yaw-group.rotation.y));
      group.rotation.y+=a*factor;
      clock+=dt;
      if(mixer)animateAsset(state.mode,dt);else animateFallback(state.mode,dt);
    }
  };
}
