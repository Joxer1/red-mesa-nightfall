// A stylized, time-based game scene. The host owns the encounter and sends poses,
// never controls, to guests; visual and sound cues are derived from its clock.
export const EMERGENCY_TIMING=Object.freeze({
  qualify:900,breakGrace:420,first:2250,second:2670,down:20000,
  arriveStart:3600,arriveEnd:7900,walkEnd:12500,careEnd:22250,
  walkBack:27550,departStart:28000,departEnd:32300
});
const T=EMERGENCY_TIMING;
export const EMERGENCY_AMBULANCE_SCALE=1.62;
const MAX_POINT=50000;
const position=p=>p&&[p.x,p.y,p.z].every(n=>Number.isFinite(n)&&Math.abs(n)<MAX_POINT)?{x:p.x,y:p.y,z:p.z}:null;
const safeKey=v=>typeof v==='string'&&v.length>0&&v.length<=96&&/^[\w:-]+$/.test(v);
export const EMERGENCY_CUE_TEXT=Object.freeze({yell:'O feneri götüne sokarım lan!',medic:'Yanınızdayız. Biraz kıpırdamayın lütfen.'});
export const emergencyDriverKey=v=>safeKey(v)&&/^(?:fuel|queued)-driver:[\w-]+$/.test(v);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{const t=clamp(x);return t*t*(3-2*t);};
const lerp=(a,b,t)=>a+(b-a)*t;

export function createFlashlightEmergency({random=Math.random}={}){
  const encounters=new Map();
  let current=null,nextId=0;
  return {
    tick(now,hits,victimAt){
      if(current&&now-current.at>=T.departEnd)current=null;
      for(const [key,lock] of encounters)if(now-lock.last>T.breakGrace)encounters.delete(key);
      for(const [key,hit] of hits){
        if(!emergencyDriverKey(key)||!safeKey(hit?.target))continue;
        let lock=encounters.get(key);
        // Switching targets does not roll again until the driver is no longer illuminated.
        if(!lock){lock={first:now,last:now,target:hit.target,rolled:false};encounters.set(key,lock);}
        lock.last=now;
        if(lock.rolled)continue;
        if(lock.target!==hit.target){lock.target=hit.target;lock.first=now;}
        if(now-lock.first<T.qualify)continue;
        const driver=position(hit.driver),victim=position(hit.victim);
        if(!driver||!victim)continue;
        lock.rolled=true;
        if(!current&&random()<1/30){
          current={id:++nextId,driverKey:key,target:hit.target,driver,victim,at:now,voice:hit.voice==='f'?'f':'m'};
        }
      }
      if(current&&now-current.at<T.first&&typeof victimAt==='function'){
        const latest=position(victimAt(current.target));
        if(latest)current.victim=latest;
      }
      return current;
    },
    snapshot(now){
      if(!current||now-current.at>=T.departEnd)return null;
      const {at,...rest}=current;
      return {...rest,age:clamp(now-at,0,T.departEnd)};
    },
    reset(){encounters.clear();current=null;}
  };
}

export function emergencyPacket(raw){
  if(!raw||!Number.isSafeInteger(raw.id)||raw.id<1||!emergencyDriverKey(raw.driverKey)||!safeKey(raw.target)||
    !Number.isFinite(raw.age)||raw.age<0||raw.age>T.departEnd)return null;
  const driver=position(raw.driver),victim=position(raw.victim);
  return driver&&victim?{id:raw.id,driverKey:raw.driverKey,target:raw.target,driver,victim,age:raw.age,voice:raw.voice==='f'?'f':'m'}:null;
}

export function emergencyDown(age){
  const elapsed=age-T.first;
  const left=T.down-elapsed;
  if(elapsed<0||left<=0)return null;
  return {blend:ease(elapsed/670)*ease(left/620),remaining:left,
    treated:age>=T.walkEnd,phase:age>=T.walkEnd?'treat':'wait'};
}

export function emergencyAmbulancePose(packet,age,road){
  const {victim,driver}=packet;
  const shoulder=Number.isFinite(road?.z)?road.z+(victim.z>=road.z?1:-1)*(Math.max(4,Number(road.width)/2||4)+1.8):victim.z+5.2;
  const direction=driver.x>victim.x?-1:1;
  const stopX=victim.x-5.6*direction;
  const from=stopX-43*direction,to=stopX+45*direction;
  const arrived=ease((age-T.arriveStart)/(T.arriveEnd-T.arriveStart));
  const departed=ease((age-T.departStart)/(T.departEnd-T.departStart));
  return {x:age<T.arriveEnd?lerp(from,stopX,arrived):lerp(stopX,to,departed),
    y:Number.isFinite(road?.y)?road.y+.035:victim.y,z:shoulder,yaw:direction*Math.PI/2,
    visible:age>=T.arriveStart&&age<T.departEnd,arrived:age>=T.arriveEnd,park:{x:stopX,z:shoulder},direction};
}

function pointAt(path,fraction){
  const lengths=path.slice(1).map((p,i)=>Math.hypot(p.x-path[i].x,p.z-path[i].z));
  let travel=clamp(fraction)*lengths.reduce((r,n)=>r+n,0);
  for(let i=0;i<lengths.length;i++){
    if(travel<=lengths[i]||i===lengths.length-1){
      const n=lengths[i]?clamp(travel/lengths[i]):1;
      return {x:lerp(path[i].x,path[i+1].x,n),z:lerp(path[i].z,path[i+1].z,n)};
    }
    travel-=lengths[i];
  }
  return path.at(-1);
}
export function emergencyMedicFrame(packet,age,index,van){
  const delay=index*.23*1000,firstWalk=T.arriveEnd+230+delay;
  const returnStart=T.careEnd+820+delay*.5,board=T.walkBack-110+delay*.45;
  const {victim}=packet,{x,z}=van.park,dir=van.direction;
  const side=victim.z<z?-1:1;
  const back=x-dir*(1.475*EMERGENCY_AMBULANCE_SCALE+.54);
  const sideZ=z+side*(.75*EMERGENCY_AMBULANCE_SCALE+.65+index*.38);
  const path=[
    {x:back,z:z+side*(.10+index*.54)},
    {x:back+.04*dir,z:sideZ},
    {x:x+dir*(1.625*EMERGENCY_AMBULANCE_SCALE+.67),z:sideZ},
    {x:victim.x+(index?-.72:.68),z:victim.z+(index?.47:-.39)}
  ];
  const forward=age< T.walkEnd,backward=age>=returnStart;
  const t=forward?clamp((age-firstWalk)/(T.walkEnd-firstWalk)):
      backward?1-clamp((age-returnStart)/(board-returnStart)):1;
  const point=pointAt(path,t);
  const a=pointAt(path,t-.045),b=pointAt(path,t+.045);
  const direction=backward?-1:1;
  const movingYaw=Math.atan2((b.x-a.x)*direction,(b.z-a.z)*direction);
  const targetYaw=Math.atan2(victim.x-point.x,victim.z-point.z);
  const towardPatient=ease((1-t)*4);
  const yaw=targetYaw+Math.atan2(Math.sin(movingYaw-targetYaw),Math.cos(movingYaw-targetYaw))*towardPatient;
  const seconds=(forward?T.walkEnd-firstWalk:board-returnStart)/1000;
  const meters=path.reduce((sum,p,i)=>i?sum+Math.hypot(p.x-path[i-1].x,p.z-path[i-1].z):0,0);
  return {...point,yaw,visible:age>=firstWalk&&age<board,walking:forward||backward,pace:meters/seconds};
}
export function createFlashlightEmergencyView({
  THREE,root,loader,listener=()=>null,createMedic=()=>null,setAnimation=()=>{},poseTreatment=()=>{},onCue=()=>{},
  getDriver=()=>null,playAudio=null,road=null,groundAt=()=>0,speechEnabled=()=>true
}={}){
  const canRender=Boolean(THREE&&root);
  let current=null,currentTime=0,lastId=0,lastAge=-1,van=null,prop=null,flash=null,medics=[];
  let loaded=false;
  const assets=new URL('./assets/police-open/',import.meta.url);
  const audioFiles={yell:'emergency-driver-m.ogg',yellF:'emergency-driver-f.ogg',shot:'emergency-pop.ogg',siren:'emergency-siren.ogg',medic:'emergency-medic.ogg'};
  const sounds=new Map();
  function cue(name,p){
    onCue(name,p,EMERGENCY_CUE_TEXT[name]||null);
    const where=name==='yell'||name==='shot'?p.driver:p.victim;
    const at=typeof listener==='function'?listener():listener;
    const distance=at?Math.hypot(where.x-at.x,where.z-at.z):Infinity;
    const volume=.72*clamp(1-distance/(name==='siren'?40:30));
    if(volume<=0||((name==='yell'||name==='medic')&&!speechEnabled()))return;
    const file=name==='yell'&&p.voice==='f'?audioFiles.yellF:audioFiles[name];
    const url=new URL(file,assets).href;
    if(playAudio){playAudio(name,url,volume,where);return;}
    if(typeof Audio!=='function')return;
    let sound=sounds.get(name);
    if(!sound||sound.src!==url){sound=new Audio(url);sounds.set(name,sound);}
    sound.volume=volume;try{sound.currentTime=0;}catch{}
    void sound.play().catch(()=>{});
  }
  function mountAsset(file,apply){
    if(!canRender||!loader)return;
    loader.load(new URL(file,assets).href,gltf=>{
      const instance=gltf?.scene;
      if(!instance)return;
      instance.visible=false;root.add(instance);apply(instance);
    },undefined,()=>{});
  }
  function warm(){
    if(loaded||!canRender)return;
    loaded=true;
    mountAsset('emergency-ambulance.glb',instance=>{
      van=instance;van.name='Kenney Car Kit ambulance';
      van.scale.setScalar(EMERGENCY_AMBULANCE_SCALE);
      van.updateWorldMatrix(true,true);
      const bounds=new THREE.Box3().setFromObject(van);
      van.userData.roadLift=bounds.isEmpty()?0:van.getWorldPosition(new THREE.Vector3()).y-bounds.min.y;
      van.userData.wheelRadius=.30*EMERGENCY_AMBULANCE_SCALE;
      van.userData.wheels=[];van.userData.doors=[];
      van.traverse(node=>{
        if(node.isMesh){node.castShadow=false;node.receiveShadow=false;}
        if(node.name.startsWith('wheel-'))van.userData.wheels.push(node);
        if(node.name.startsWith('door-'))van.userData.doors.push(node);
      });
      // Tint flashing highlights with lights, not an added 3D model.
      van.userData.beacon=new THREE.PointLight(0xf13b39,0,3.4,2);
      van.userData.beacon.position.set(0,1.81,.43);van.add(van.userData.beacon);
    });
    mountAsset('emergency-blaster.glb',instance=>{
      prop=instance;prop.name='Kenney fictional blaster prop';prop.scale.setScalar(.24);
      prop.traverse(node=>{if(node.isMesh){node.castShadow=false;node.receiveShadow=false;}});
    });
    flash=new THREE.PointLight(0xffb46a,0,2.5,2);
    flash.visible=false;root.add(flash);
  }
  function ensureMedics(){
    if(!canRender)return;
    for(let i=0;i<2;i++){
      if(medics[i])continue;
      const actor=createMedic(i);
      if(!actor)continue;
      medics[i]=actor;actor.name=actor.name||'Ambulance crew';
      if(!actor.parent)root.add(actor);
    }
  }
  function ageAt(now){return current?clamp(current.age+Math.max(0,now-currentTime),0,T.departEnd):0;}
  function hide(){
    if(van)van.visible=false;if(prop)prop.visible=false;if(flash)flash.visible=false;
    for(const medic of medics)if(medic)medic.visible=false;
  }
  function render(p,age){
    if(!canRender)return;
    if(age>=T.departEnd){hide();return;}
    warm();
    const v=emergencyAmbulancePose(p,age,road);
    if(van){
      van.visible=v.visible;
      if(van.visible){
        const terrain=groundAt(v.x,v.z);
        van.position.set(v.x,Number.isFinite(terrain)?terrain+van.userData.roadLift+.012:v.y+van.userData.roadLift,v.z);
        van.rotation.y=v.yaw;
        const alt=Math.floor(age/220)%2===0;
        van.userData.beacon.color.setHex(alt?0xf13b39:0x3677ff);
        van.userData.beacon.intensity=age%220<155?12:0;
        for(const wheel of van.userData.wheels)wheel.rotation.x=-v.x*v.direction/van.userData.wheelRadius;
        const doors=ease((age-T.arriveEnd+300)/600)*ease((T.departStart-age)/480);
        for(const door of van.userData.doors)door.rotation.y=(door.name.endsWith('left')?1:-1)*1.08*doors;
      }
    }
    const propVisible=age>=730&&age<=T.second+240;
    if(prop)prop.visible=propVisible;
    if(propVisible){
      const dynamic=getDriver(p.driverKey,p,age);
      const d=position(dynamic)||p.driver,offset=dynamic?.atHand===true?.04:.29,drop=dynamic?.atHand===true?0:.18;
      const dx=p.victim.x-d.x,dz=p.victim.z-d.z,dist=Math.hypot(dx,dz)||1;
      if(prop){
        prop.position.set(d.x+offset*dx/dist,d.y-drop,d.z+offset*dz/dist);
        prop.rotation.y=Math.atan2(dx,dz);
      }
      const pulse=Math.min(Math.abs(age-T.first),Math.abs(age-T.second));
      flash.visible=pulse<84;
      if(flash.visible){flash.position.set(d.x+(offset+.29)*dx/dist,d.y-drop,d.z+(offset+.29)*dz/dist);flash.intensity=29*(1-pulse/112);}
    }else flash.visible=false;
    if(age>=T.arriveEnd-170)ensureMedics();
    for(let i=0;i<medics.length;i++){
      const medic=medics[i];if(!medic)continue;
      const frame=emergencyMedicFrame(p,age,i,v);
      medic.visible=frame.visible;
      if(!medic.visible)continue;
      const gy=groundAt(frame.x,frame.z),offset=Number(medic.userData?.characterGroundOffsetY)||0;
      medic.position.set(frame.x,(Number.isFinite(gy)?gy:p.victim.y)+offset,frame.z);
      medic.rotation.set(0,frame.yaw,0);
      const clip=frame.walking?'walk':'idle';
      if(medic.userData.emergencyPose!==clip){medic.userData.emergencyPose=clip;setAnimation(medic,clip);}
      medic.userData.animationController?.current?.setEffectiveTimeScale?.(frame.walking?clamp(frame.pace/1.65,.8,1.55):1);
      if(!frame.walking)poseTreatment(medic,{age,index:i,victim:p.victim,groundAt});
    }
  }
  return {
    sync(packet,now){
      const incoming=emergencyPacket(packet);
      if(!incoming||incoming.id<lastId)return;
      if(incoming.id!==lastId){
        lastId=incoming.id;lastAge=incoming.age>1050?incoming.age:-1;
        current=incoming;currentTime=now;
      }else if(current){
        current={...incoming,age:Math.max(ageAt(now),incoming.age)};currentTime=now;
      }
    },
    tick(now){
      if(!current)return;
      const age=ageAt(now);
      const p=current;
      for(const [name,when] of [['yell',0],['shot',T.first],['shot',T.second],['siren',T.arriveStart],['medic',T.walkEnd]]){
        if(lastAge<when&&age>=when&&age-when<850)cue(name,p);
      }
      lastAge=age;
      if(age>=T.departEnd){hide();current=null;return;}
      render(p,age);
    },
    state(playerId,now){
      if(current?.target!==playerId)return null;
      const down=emergencyDown(ageAt(now));
      return down?{...down,victim:{...current.victim},driver:{...current.driver}}:null;
    },
    isDown(playerId,now){return Boolean(current?.target===playerId&&emergencyDown(ageAt(now)));},
    reset(){current=null;currentTime=0;lastId=0;lastAge=-1;hide();for(const s of sounds.values())s.pause();},
    warm,
    setRoad(value){road=value;}
  };
}
