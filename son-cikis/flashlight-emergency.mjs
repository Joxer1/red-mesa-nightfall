import {windscreenMaterial} from './auto-glass.mjs?v=1';
import {splitPatrolGlass} from './patrol-seating.mjs?v=1';
import {registerMotor} from './toon-motors.mjs?v=vehicle-rig2';
import {setGameMediaVolume} from './game-master-audio.mjs?v=1';
import {rescueTimings,readRescueTransportPlan,sharedRescueFrame} from './rescue-transport.mjs?v=patient-first1';
import {CHASE,createRoadEmergencyCinematic,emergencyChaseFrame} from './road-emergency-cinematic.mjs?v=vehicle-rig2';
import {installRescueStretcherView,createRescueCarrierGrip} from './rescue-stretcher-view.mjs?v=patient-first1';
export {CHASE};
// A stylized, time-based game scene. The host owns the encounter and sends poses,
// never controls, to guests; visual and sound cues are derived from its clock.
export const EMERGENCY_TIMING=Object.freeze({
  qualify:440,breakGrace:420,first:1460,second:1790,down:20000,
  arriveStart:3600,arriveEnd:7900,walkEnd:12500,careEnd:21460,
  walkBack:27550,departStart:28000,departEnd:32300
});
const T=EMERGENCY_TIMING;
export const DEALER_RESCUE_TIMING=Object.freeze({
  first:1250,down:1900,arriveStart:3000,arriveEnd:7000,walkEnd:11800,
  liftStart:14400,carryStart:15600,board:21200,departStart:21900,
  recover:25900,recoverEnd:27500,departEnd:28400
});
const D=DEALER_RESCUE_TIMING;
const sceneEnd=packet=>rescueTimings(packet)?.end??(packet?.source==='dealer'?D.departEnd:T.departEnd);
const dealerVariant=v=>v==='rocket'||v==='blaster'||v==='fakeout'?v:null;
export const EMERGENCY_AMBULANCE_SCALE=1.62;
const MAX_POINT=50000;
const position=p=>p&&[p.x,p.y,p.z].every(n=>Number.isFinite(n)&&Math.abs(n)<MAX_POINT)?{x:p.x,y:p.y,z:p.z}:null;
const carPose=p=>{const w=position(p);return w&&Number.isFinite(p.yaw)&&Math.abs(p.yaw)<10000?{...w,yaw:p.yaw}:null;};
const safeKey=v=>typeof v==='string'&&v.length>0&&v.length<=96&&/^[\w:-]+$/.test(v);
export const EMERGENCY_CUE_TEXT=Object.freeze({yell:'O feneri götüne sokarım lan!',medic:'Yanınızdayız. Biraz kıpırdamayın lütfen.'});
export const emergencyDriverKey=v=>safeKey(v)&&/^(?:fuel|queued)-driver:[\w-]+$/.test(v);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{const t=clamp(x);return t*t*(3-2*t);};
const lerp=(a,b,t)=>a+(b-a)*t;

export function createFlashlightEmergency({random=Math.random,makeRescue=()=>null}={}){
  const encounters=new Map();
  let current=null,nextId=0;
  return {
    triggerDealer(now,{target,driver,victim,destination,variant='fakeout',voice}={}){
      if(!Number.isFinite(now)||!safeKey(target)||!dealerVariant(variant))return false;
      driver=position(driver);victim=position(victim);destination=position(destination);
      if(!driver||!victim||!destination||current&&now-current.at<sceneEnd(current))return false;
      current={id:++nextId,source:'dealer',driverKey:'dealer:showroom',target,driver,victim,destination,
        variant,voice:voice==='f'?'f':'m',car:null,at:now};
      const rescue=makeRescue(current);if(rescue)current.rescue=rescue;
      return true;
    },
    tick(now,hits,victimAt,alreadyQualified=()=>false){
      if(current&&now-current.at>=sceneEnd(current))current=null;
      for(const [key,lock] of encounters)if(now-lock.last>T.breakGrace)encounters.delete(key);
      for(const [key,hit] of hits){
        if(!emergencyDriverKey(key)||!safeKey(hit?.target))continue;
        let lock=encounters.get(key);
        // Switching targets does not roll again until the driver is no longer illuminated.
        if(!lock){lock={first:now,last:now,target:hit.target,rolled:false};encounters.set(key,lock);}
        lock.last=now;
        if(lock.rolled)continue;
        if(lock.target!==hit.target){lock.target=hit.target;lock.first=now;}
        if(now-lock.first<T.qualify&&!alreadyQualified(key))continue;
        const driver=position(hit.driver),victim=position(hit.victim);
        if(!driver||!victim)continue;
        lock.rolled=true;
        if(!current&&random()<1/30){
          current={id:++nextId,driverKey:key,target:hit.target,driver,victim,car:carPose(hit.car),at:now,voice:hit.voice==='f'?'f':'m'};
        }
      }
      if(current&&current.source!=='dealer'&&!current.rescue&&typeof victimAt==='function'){
        const latest=position(victimAt(current.target));
        if(latest)current.victim=latest;
        if(now-current.at>=T.first){const rescue=makeRescue(current);if(rescue)current.rescue=rescue;}
      }
      return current;
    },
    snapshot(now){
      if(!current||now-current.at>=sceneEnd(current))return null;
      const {at,...rest}=current;
      return {...rest,age:clamp(now-at,0,sceneEnd(current))};
    },
    reset(){encounters.clear();current=null;}
  };
}

export function emergencyPacket(raw){
  if(!raw||!Number.isSafeInteger(raw.id)||raw.id<1||!safeKey(raw.target)||
    !Number.isFinite(raw.age)||raw.age<0)return null;
  const rescue=readRescueTransportPlan(raw.rescue);
  if(raw.rescue&&!rescue||raw.age>sceneEnd({...raw,rescue}))return null;
  if(raw.source!==undefined&&raw.source!=='dealer')return null;
  const driver=position(raw.driver),victim=position(raw.victim);
  if(!driver||!victim)return null;
  const packet={id:raw.id,driverKey:raw.driverKey,target:raw.target,driver,victim,car:carPose(raw.car),age:raw.age,voice:raw.voice==='f'?'f':'m',...(rescue?{rescue}:{} )};
  if(raw.source==='dealer'){
    const destination=position(raw.destination),variant=dealerVariant(raw.variant);
    return raw.driverKey==='dealer:showroom'&&destination&&variant?
      {...packet,source:'dealer',destination,variant,car:null}:null;
  }
  return emergencyDriverKey(raw.driverKey)?packet:null;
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
  if(packet.source==='dealer'){
    // Use the open forecourt side of the face-to-face interaction, not the
    // fuel rescue's long route along the highway behind the showroom.
    const side=Number.isFinite(road?.z)&&road.z<victim.z?-1:1;
    const shoulder=victim.z+5.4*side;
    const stopX=victim.x-3.7,direction=-1;
    const from=stopX+30,to=stopX-35;
    const arrived=ease((age-D.arriveStart)/(D.arriveEnd-D.arriveStart));
    const departed=ease((age-D.departStart)/(D.recover-D.departStart));
    return {x:age<D.arriveEnd?lerp(from,stopX,arrived):lerp(stopX,to,departed),
      y:victim.y,z:shoulder,yaw:-Math.PI/2,direction,
      visible:age>=D.arriveStart&&age<D.recover,arrived:age>=D.arriveEnd,park:{x:stopX,z:shoulder}};
  }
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
function dealerVanBack(van){
  return {x:van.park.x-van.direction*2.57,z:van.park.z};
}
function dealerTravel(from,to,t){
  // Slight curved entry with a consistent heading, not a straight teleport.
  const u=ease(t),dx=to.x-from.x,dz=to.z-from.z;
  const bow=.32*Math.sin(Math.PI*u),d=Math.hypot(dx,dz)||1;
  return {x:lerp(from.x,to.x,u)+bow*dz/d,z:lerp(from.z,to.z,u)-bow*dx/d};
}
export function dealerRescuePose(packet,age,road){
  if(packet?.source!=='dealer'||!Number.isFinite(age)||age<0||age>=D.recoverEnd)return null;
  const {victim,driver,destination,variant}=packet;
  const yaw=Math.atan2(driver.x-victim.x,driver.z-victim.z);
  const van=emergencyAmbulancePose(packet,age,road);
  const back=dealerVanBack(van);
  const vanYaw=Math.atan2(back.x-victim.x,back.z-victim.z);
  const stage=(phase,point,blend,other={})=>({source:'dealer',variant,phase,position:point,
    destination,blend,remaining:D.recoverEnd-age,yaw,treated:age>=D.walkEnd,transport:false,recovering:false,...other});
  if(age<D.down)return stage('stagger',{...victim},.28*ease((age-D.first)/(D.down-D.first)),{impact:age>=D.first});
  if(age<D.walkEnd)return stage('wait',{...victim},.28+.72*ease((age-D.down)/500));
  if(age<D.liftStart)return stage('treat',{...victim},1);
  if(age<D.carryStart)return stage('lift',{...victim,y:victim.y+.62*ease((age-D.liftStart)/(D.carryStart-D.liftStart))},1,{yaw:vanYaw});
  if(age<D.board){
    const t=(age-D.carryStart)/(D.board-D.carryStart);
    return stage('carry',{...dealerTravel(victim,back,t),y:victim.y+.62},1,{yaw:vanYaw});
  }
  if(age<D.recover){
    return stage('ride',{x:van.x,y:victim.y+.8,z:van.z},1,{yaw:van.yaw,transport:true,hidden:true});
  }
  return stage('recover',{...destination},.75*(1-ease((age-D.recover)/(D.recoverEnd-D.recover))),
    {recovering:true});
}
function dealerMedicFrame(packet,age,index,van){
  const {victim}=packet,back=dealerVanBack(van);
  const dx=back.x-victim.x,dz=back.z-victim.z,len=Math.hypot(dx,dz)||1;
  const fx=dx/len,fz=dz/len,side=index===0?-.43:.43;
  const front={x:victim.x+side*fz-fx*.33,z:victim.z-side*fx-fz*.33};
  const start={x:back.x-.16*van.direction,z:back.z+side};
  const first=D.arriveEnd+210+index*200;
  if(age<D.walkEnd){
    const end=D.walkEnd-80;
    const point=dealerTravel(start,front,(age-first)/(end-first));
    return {...point,yaw:Math.atan2(front.x-start.x,front.z-start.z),visible:age>=first,walking:true,
      pace:Math.hypot(start.x-front.x,start.z-front.z)/(end-first)*1000};
  }
  if(age<D.carryStart)return {...front,yaw:Math.atan2(victim.x-front.x,victim.z-front.z),
    visible:true,walking:false,lifting:age>=D.liftStart};
  if(age>=D.board+250)return {visible:false};
  const t=(age-D.carryStart)/(D.board-D.carryStart);
  const point=dealerTravel(victim,back,t);
  return {x:point.x+side*fz-fx*.33,z:point.z-side*fx-fz*.33,yaw:Math.atan2(fx,fz),
    visible:true,walking:true,carrying:true,pace:len/(D.board-D.carryStart)*1000};
}
export function emergencyMedicFrame(packet,age,index,van){
  if(packet.source==='dealer')return dealerMedicFrame(packet,age,index,van);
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
  THREE,root,loader,listener=()=>null,createMedic=()=>null,setAnimation=()=>{},poseTreatment=()=>{},restoreTreatment=()=>{},onCue=()=>{},
  getDriver=()=>null,createDriver=()=>null,createOfficer=()=>null,playAudio=null,road=null,groundAt=()=>0,speechEnabled=()=>true,
  warmVisual=()=>{},scheduleWarmup=run=>run()
}={}){
  const canRender=Boolean(THREE&&root);
  let current=null,currentTime=0,lastId=0,lastAge=-1,van=null,prop=null,flash=null,medics=[],stretcherView=null;
  const {restoreCarrierPose,poseCarrier,carrierBase}=createRescueCarrierGrip(THREE);
  let loaded=false;
  const assets=new URL('./assets/police-open/',import.meta.url);
  const audioFiles={yell:'emergency-driver-m.ogg',yellF:'emergency-driver-f.ogg',shot:'roadside-comic-pop.ogg',siren:'emergency-siren.ogg',medic:'emergency-medic.ogg',pursuit:'emergency-siren.ogg',swish:'roadside-comic-swish.ogg',burst:'roadside-comic-burst.ogg'};
  const sounds=new Map();
  const cinematic=canRender?createRoadEmergencyCinematic({THREE,root,mount:mountAsset,groundAt,createDriver,createOfficer,setAnimation,warmVisual}):null;
  let glowMap=null,starMap=null,preparedSound=false;
  const dealerFx=[];
  function hideDealerFx(){for(const part of dealerFx)part.visible=false;}
  function renderDealerFx(packet,age){
    if(age<D.first-490||age>D.first+940){hideDealerFx();return;}
    if(!dealerFx.length){
      const w=20,px=new Uint8Array(w*w*4);
      for(let y=0;y<w;y++)for(let x=0;x<w;x++){
        const i=(y*w+x)*4,dx=Math.abs((x+.5)/w*2-1),dy=Math.abs((y+.5)/w*2-1);
        const d=Math.pow(dx,.54)+Math.pow(dy,.54);
        px[i]=px[i+1]=px[i+2]=255;px[i+3]=Math.round(255*clamp((1.03-d)/.18));
      }
      starMap=new THREE.DataTexture(px,w,w,THREE.RGBAFormat);
      starMap.minFilter=starMap.magFilter=THREE.LinearFilter;starMap.needsUpdate=true;
      for(let i=0;i<7;i++){
        const s=createGlint(0xffffff,1);
        if(i<3)s.material.map=starMap;
        else s.material.blending=THREE.NormalBlending;
        s.name=i<3?'Showroom comic star':'Showroom comic smoke';
        s.visible=false;root.add(s);dealerFx.push(s);
      }
    }
    const {driver,victim,variant}=packet;
    const t=age-D.first,pre=t<0&&variant!=='fakeout';
    const palette=variant==='rocket'?[0xffd85a,0xff9f79,0xfee691]:variant==='blaster'?
      [0xcdf2ff,0x75c9ff,0xfdbfff]:[0xfff4ab,0xafedfa,0xffbc76];
    for(let i=0;i<dealerFx.length;i++){
      const s=dealerFx[i],a=(i/7)*Math.PI*2,lag=i*31;
      const tail=clamp((t+475-lag)/475);
      if(pre){
        s.visible=variant==='rocket'||i<3;
        s.position.set(lerp(driver.x,victim.x,tail),lerp(driver.y,victim.y,tail)+1.03+
          (variant==='rocket'?.66:.15)*Math.sin(Math.PI*tail),lerp(driver.z,victim.z,tail));
        const size=(i<3?.31:.22)*ease(tail);
        s.scale.set(size,size,1);s.material.opacity=(i<3?.91:.28)*tail;
      }else{
        const u=clamp((t-(i<3?0:lag*.33))/780),r=ease(u)*(i<3?1.1:.66);
        s.visible=t>=0&&u<1;
        s.position.set(victim.x+Math.cos(a)*r,victim.y+.95+u*(i<3?.64:.96),victim.z+Math.sin(a)*r);
        const size=i<3?.33*(1-.43*u):.49+.48*u;
        s.scale.set(size,size,1);s.material.opacity=(i<3?1:.39)*(1-u);
      }
      s.material.color.setHex(i<3?palette[i]:0xc6c1bf);
      s.material.rotation=(i<3?1:-1)*(i*.83+age*.004);
    }
  }
  // Glints are cosmetic drawables, never inserted into the global light
  // program key. The old PointLight toggled all lit shaders on two pulses
  // and again when the previously-hidden van entered the frame.
  function createGlint(color,size){
    if(!glowMap){
      const width=24,pixels=new Uint8Array(width*width*4);
      for(let y=0;y<width;y++)for(let x=0;x<width;x++){
        const i=(y*width+x)*4,r=Math.hypot((x+.5)/width*2-1,(y+.5)/width*2-1);
        pixels[i]=pixels[i+1]=pixels[i+2]=255;
        pixels[i+3]=Math.round(255*Math.max(0,1-r)**1.7);
      }
      glowMap=new THREE.DataTexture(pixels,width,width,THREE.RGBAFormat);
      glowMap.minFilter=glowMap.magFilter=THREE.LinearFilter;glowMap.needsUpdate=true;
    }
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({color,map:glowMap,
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
    sprite.scale.set(size,size,1);return sprite;
  }
  function prepareAudio(){
    if(preparedSound||typeof Audio!=='function'||playAudio)return;
    preparedSound=true;
    for(const [name,file] of Object.entries(audioFiles)){
      const sound=new Audio(new URL(file,assets).href);sound.preload='auto';
      sounds.set(name,sound);sound.load?.();
    }
  }
  function cue(name,p){
    onCue(name,p,EMERGENCY_CUE_TEXT[name]||null);
    const chaseCue=p.source!=='dealer'&&['pursuit','swish','burst'].includes(name);
    const frame=chaseCue?emergencyChaseFrame(p,name==='pursuit'?CHASE.follow:name==='swish'?CHASE.swish:CHASE.burst,road):null;
    const where=p.source==='dealer'?p.victim:name==='yell'||name==='shot'?p.driver:
      name==='pursuit'?frame.patrol:chaseCue?frame.burst:p.victim;
    const at=typeof listener==='function'?listener():listener;
    const distance=at?Math.hypot(where.x-at.x,where.z-at.z):Infinity;
    const volume=(name==='shot'?.85:name==='burst'?.82:.68)*clamp(1-distance/(name==='siren'||name==='pursuit'?50:chaseCue?65:34));
    if(volume<=0||((name==='yell'||name==='medic')&&!speechEnabled()))return;
    const soundKey=name==='yell'&&p.voice==='f'?'yellF':name;
    const file=audioFiles[soundKey];
    const url=new URL(file,assets).href;
    if(playAudio){playAudio(name,url,volume,where);return;}
    if(typeof Audio!=='function')return;
    let sound=sounds.get(soundKey);
    if(!sound||sound.src!==url){sound=new Audio(url);sounds.set(soundKey,sound);}
    setGameMediaVolume(sound,volume);try{sound.currentTime=0;}catch{}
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
    cinematic?.warm();
    mountAsset('emergency-ambulance.glb',instance=>{
      van=instance;van.name='Kenney Car Kit ambulance';
      van.scale.setScalar(EMERGENCY_AMBULANCE_SCALE);
      van.updateWorldMatrix(true,true);
      const bounds=new THREE.Box3().setFromObject(van);
      van.userData.roadLift=bounds.isEmpty()?0:van.getWorldPosition(new THREE.Vector3()).y-bounds.min.y;
      const shell=van.getObjectByName('body');
      if(shell?.isMesh)splitPatrolGlass(THREE,shell,windscreenMaterial(THREE));
      registerMotor(van,'ambulance');
      van.userData.wheelRadius=.30*EMERGENCY_AMBULANCE_SCALE;
      van.userData.wheels=[];van.userData.doors=[];
      van.traverse(node=>{
        if(node.isMesh){node.castShadow=false;node.receiveShadow=false;}
        if(node.name.startsWith('wheel-'))van.userData.wheels.push(node);
        if(node.name.startsWith('door-'))van.userData.doors.push(node);
      });
      van.userData.beacon=createGlint(0xf13b39,.43);
      van.userData.beacon.position.set(0,1.81,.43);van.add(van.userData.beacon);
      warmVisual(van);
    });
    mountAsset('emergency-stretcher.glb',instance=>{
      stretcherView=installRescueStretcherView(THREE,instance);
      root.add(stretcherView.root);warmVisual(stretcherView.root);
    });
    mountAsset('emergency-blaster.glb',instance=>{
      prop=instance;prop.name='Kenney fictional blaster prop';prop.scale.setScalar(.36);
      prop.traverse(node=>{
        if(!node.isMesh)return;
        node.castShadow=false;node.receiveShadow=false;
        if(node.material?.color){
          node.material=node.material.clone();
          node.material.color.setHex(0xc7cad9);node.material.roughness=.71;
        }
      });
      warmVisual(prop);
    });
    flash=createGlint(0xffc987,.54);
    flash.visible=false;root.add(flash);warmVisual(flash);
    scheduleWarmup(()=>{ensureMedics();prepareAudio();});
  }
  function ensureMedics(){
    if(!canRender)return;
    for(let i=0;i<2;i++){
      if(medics[i])continue;
      const actor=createMedic(i);
      if(!actor)continue;
      medics[i]=actor;actor.name=actor.name||'Ambulance crew';
      actor.visible=false;
      if(!actor.parent)root.add(actor);
      warmVisual(actor);
    }
  }
  function ageAt(now){return current?clamp(current.age+Math.max(0,now-currentTime),0,sceneEnd(current)):0;}
  function hide(){
    cinematic?.hide();hideDealerFx();
    if(van)van.visible=false;if(prop)prop.visible=false;if(flash)flash.visible=false;
    stretcherView?.update(null);
    for(const medic of medics)if(medic)medic.visible=false;
  }
  function render(p,age){
    if(!canRender)return;
    if(carrierBase.size)restoreCarrierPose();
    restoreTreatment();
    if(age>=sceneEnd(p)){hide();return;}
    warm();
    const dealer=p.source==='dealer';
    if(dealer){cinematic?.hide();renderDealerFx(p,age);}else{hideDealerFx();cinematic?.update(p,age,road);}
    const shared=p.rescue?sharedRescueFrame(p,age):null;
    const stretcher=shared?.stretcher;
    stretcherView?.update(stretcher,stretcher?.visible?groundAt(stretcher.x,stretcher.z):null);
    const v=shared?.van??emergencyAmbulancePose(p,age,road);
    if(van){
      van.visible=v.visible;
      if(van.visible){
        const terrain=groundAt(v.x,v.z);
        const deckY=shared&&Number.isFinite(v.y)?v.y:terrain;
        van.position.set(v.x,Number.isFinite(deckY)?deckY+van.userData.roadLift+.012:v.y+van.userData.roadLift,v.z);
        van.rotation.y=v.yaw;
        const alt=Math.floor(age/220)%2===0;
        van.userData.beacon.material.color.setHex(alt?0xff3635:0x4f8fff);
        van.userData.beacon.material.opacity=age%220<155?1:.12;
        for(const wheel of van.userData.wheels)wheel.rotation.x=(shared&&Number.isFinite(v.distance)?-v.distance:-v.x*v.direction)/van.userData.wheelRadius;
        const doors=shared&&Number.isFinite(v.doors)?clamp(v.doors):ease((age-(dealer?D.arriveEnd:T.arriveEnd)+300)/600)*ease(((dealer?D.departStart:T.departStart)-age)/480);
        for(const door of van.userData.doors)door.rotation.y=(door.name.endsWith('left')?1:-1)*1.08*doors;
      }
    }
    const propVisible=!dealer&&age>=340&&age<=T.second+215;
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
      if(flash.visible){flash.position.set(d.x+(offset+.29)*dx/dist,d.y-drop,d.z+(offset+.29)*dz/dist);flash.material.opacity=1-pulse/112;}
    }else flash.visible=false;
    if(shared?.medics?.some(frame=>frame.visible)||age>=(dealer?D.arriveEnd:T.arriveEnd)-170)ensureMedics();
    for(let i=0;i<medics.length;i++){
      const medic=medics[i];if(!medic)continue;
      const frame=shared?shared.medics[i]??{visible:false}:emergencyMedicFrame(p,age,i,v);
      medic.visible=frame.visible;
      if(!medic.visible)continue;
      const gy=groundAt(frame.x,frame.z),offset=Number(medic.userData?.characterGroundOffsetY)||0;
      const floor=shared&&Number.isFinite(frame.y)?frame.y:Number.isFinite(gy)?(dealer?Math.max(gy,p.victim.y-.16):gy):p.victim.y;
      medic.position.set(frame.x,floor+offset,frame.z);
      medic.rotation.set(0,frame.yaw,0);
      const clip=frame.walking?'walk':'idle';
      if(medic.userData.emergencyPose!==clip){medic.userData.emergencyPose=clip;setAnimation(medic,clip);}
      let stride=frame.walking?clamp(frame.pace/1.65,shared?.55:.8,1.55):1;
      if(shared){
        const last=medic.userData.rescueStep,fx=Math.sin(frame.yaw),fz=Math.cos(frame.yaw);
        let reverse=frame.backward===true;
        if(last?.id===p.id&&age>last.age&&frame.walking){
          const dx=frame.x-last.x,dz=frame.z-last.z;
          if(dx*dx+dz*dz>1e-6)reverse=dx*fx+dz*fz<0;
          else reverse=last.reverse;
        }
        medic.userData.rescueStep={id:p.id,age,x:frame.x,z:frame.z,reverse};
        if(reverse&&frame.walking)stride*=-1;
      }
      medic.userData.animationController?.current?.setEffectiveTimeScale?.(stride);
      const patient=shared??(dealer?dealerRescuePose(p,age,road):null);
      if(shared){
        if(frame.treating){
          const foot=patient.position??p.victim;
          const contact=patient.contact??{x:foot.x+.68*Math.cos(patient.yaw),y:foot.y,z:foot.z-.68*Math.sin(patient.yaw)};
          const dx=frame.x-contact.x,dz=frame.z-contact.z,len=Math.hypot(dx,dz)||1;
          const patientContact={x:contact.x+dx/len*.24,y:contact.y+.26,z:contact.z+dz/len*.24};
          poseTreatment(medic,{age:T.walkEnd+1200,index:i,victim:contact,patientContact,groundAt,
            source:'rescue',lifting:false,sceneAge:age,strength:frame.treatWeight??1});
        }else if(stretcher?.visible&&(frame.lifting||frame.carrying)){
          // Transition into a grounded crouch as the deck is set down or
          // picked up. The grips release before the crew steps around it.
          const height=stretcher.y-floor,settingDown=patient.phase==='recover';
          const crouch=frame.lifting?(frame.crouchWeight??1-(stretcher.carryWeight??0)):
            settingDown?ease((.94-height)/.52):0;
          if(crouch>.001){
            const hands=frame.transferHands;
            const contact=hands?{x:(hands[0].x+hands[1].x)*.5,y:patient.position.y,z:(hands[0].z+hands[1].z)*.5}:null;
            poseTreatment(medic,{age:T.walkEnd+1200,index:i,victim:contact??stretcher,groundAt,patientContact:contact,
              source:'rescue',lifting:true,sceneAge:age,strength:crouch,lowReach:frame.lowReach});
          }
          const grip=frame.gripWeight??(frame.lifting?ease((height-.52)/.27):
            settingDown?ease((height-.46)/.26):ease((height-.55)/.34));
          if(frame.transferWeight>.001)poseCarrier(medic,patient,i,frame.transferWeight,null,frame.transferHands);
          else poseCarrier(medic,patient,i,grip,stretcher);
        }
        continue;
      }
      if(dealer&&frame.carrying&&patient?.phase==='carry'){
        poseCarrier(medic,patient,i,ease((age-D.carryStart)/270));
      }
      if(!frame.walking){
        const treatmentAge=dealer?T.walkEnd+Math.min(2300,age-D.walkEnd):age;
        poseTreatment(medic,{age:treatmentAge,index:i,victim:patient?.position??p.victim,groundAt,
          ...(dealer?{source:'dealer',lifting:frame.lifting===true,sceneAge:age}:{})});
      }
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
        const held=current.rescue&&!incoming.rescue?{rescue:current.rescue,victim:current.victim}:{};
        current={...incoming,...held,age:Math.max(ageAt(now),incoming.age)};currentTime=now;
      }
    },
    tick(now){
      if(!current)return;
      const age=ageAt(now);
      const p=current;
      const timing=rescueTimings(p);
      const cues=p.source==='dealer'?
        [[p.variant==='fakeout'?'shot':'swish',D.first-390],
         [p.variant==='blaster'?'shot':'burst',D.first],['siren',timing?.depart??D.arriveStart],['medic',timing?.reach??D.walkEnd]]:
        [['yell',0],['shot',T.first],['shot',T.second],['pursuit',CHASE.follow],['siren',timing?.depart??T.arriveStart],['swish',CHASE.swish],['burst',CHASE.burst],['medic',timing?.reach??T.walkEnd]];
      for(const [name,when] of cues){
        if(lastAge<when&&age>=when&&age-when<850)cue(name,p);
      }
      lastAge=age;
      if(age>=sceneEnd(p)){hide();current=null;return;}
      render(p,age);
    },
    state(playerId,now){
      if(current?.target!==playerId)return null;
      const age=ageAt(now);
      const shared=sharedRescueFrame(current,age);
      const down=shared?(shared.recovery||age<(current.source==='dealer'?0:T.first)?null:shared):
        current.rescue?null:current.source==='dealer'?dealerRescuePose(current,age,road):emergencyDown(age);
      return down?{...down,victim:{...current.victim},driver:{...current.driver}}:null;
    },
    isDown(playerId,now){
      if(current?.target!==playerId)return false;
      const age=ageAt(now);
      return Boolean(this.state(playerId,now));
    },
    scene(now){
      if(!current)return null;
      const age=ageAt(now),frame=sharedRescueFrame(current,age);
      return {incident:current,age,frame};
    },
    reset(){current=null;currentTime=0;lastId=0;lastAge=-1;restoreCarrierPose();hide();for(const s of sounds.values())s.pause();},
    warm,restoreCarrierPose,
    setRoad(value){road=value;}
  };
}
