import {vacuumDriverFrame} from './cartoon-vacuum.mjs';
import {gameAudioDestination} from './game-master-audio.mjs?v=1';
import {fuelDriverRoster,fuelDriverForSale} from './driver-cast.mjs';
import {angryDriverFrame,ANGER,driverAngerFace} from './driver-anger.mjs?v=rage-recovery1';
import {createCampFacialActing} from './camp-facial-acting.mjs?v=npc-speech1';
import {ROOM_AVATAR_FACE_PROFILES} from './room-avatar-face-profiles.mjs?v=1';
import {queueEffect} from './effect-audio.mjs?v=masteraudio1';
import {foley} from './comic-impact.mjs?v=masteraudio1';
/* Host-only traffic controls and deterministic mirrored game scenes. */
export const TRAFFIC_BRAKE=Object.freeze({normal:9.2,emergency:27,recover:24,coin:1/30,fast:10.8,clear:.75});
export const TRAFFIC_CRASH=Object.freeze({roll:1.48,fire:.92,exit:1.92,run:2.58,shout:2.29,driverGone:6.45,gone:8.65});
const T=TRAFFIC_CRASH;
const clamp=(value,min=0,max=1)=>Math.min(max,Math.max(min,value));
const ease=t=>{t=clamp(t);return t*t*(3-2*t);};
const interpolate=(a,b,t)=>a+(b-a)*t;
export const trafficFrontBuffer=car=>car.style==='truck'?3.35:2.93;
export function trafficSensingRange(car,dt){
  const speed=car.roadSpeed??car.speed;
  return trafficFrontBuffer(car)+Math.max(1.75,speed**2/(2*TRAFFIC_BRAKE.normal)+speed*Math.min(dt,.3)+1.65);
}
export function trafficBrakeMotion(car,person,dt){
  const speed=clamp(car.roadSpeed??car.speed,0,car.speed);
  const buffer=trafficFrontBuffer(car);
  if(!person){
    const next=Math.min(car.speed,speed+TRAFFIC_BRAKE.recover*dt);
    return {speed:next,travel:(speed+next)*.5*dt,braking:false,skid:0};
  }
  const gap=Math.max(0,person.gap-buffer);
  if(gap<.06)return {speed:0,travel:0,braking:speed>.05,skid:0};
  const need=speed**2/(2*gap);
  // A distant blocker is anticipated; a late cut-in may exceed our ordinary
  // braking room, in which case the swept move is capped before contact.
  const decel=clamp(Math.max(TRAFFIC_BRAKE.normal,need+.16),TRAFFIC_BRAKE.normal,TRAFFIC_BRAKE.emergency);
  const next=Math.max(0,speed-decel*dt);
  const safe=Math.min(gap,Math.max(0,speed*Math.min(dt,speed/decel)-.5*decel*Math.min(dt,speed/decel)**2));
  return {speed:safe>=gap-.0001?0:next,travel:safe,braking:speed>.05,
    skid:clamp((speed-2.2)/9)*clamp(decel/TRAFFIC_BRAKE.normal,.8,1)};
}
export function trafficCrashTrajectory(car,person,road){
  const sign=car.z>=road.z?1:-1, edge=road.z+sign*(road.width*.5);
  const brakeRoom=Math.max(0,person.gap-trafficFrontBuffer(car)-.2);
  return {x:car.x,z:car.z,dir:car.direction===-1?-1:1,sign,
    advance:Math.min(10.4,brakeRoom),swerve:Math.min(7.6,Math.abs(edge-car.z)+4.35)};
}
export function readTrafficCrash(raw){
  if(!raw||![raw.x,raw.z,raw.advance,raw.swerve].every(Number.isFinite)||
    Math.abs(raw.x)>50000||Math.abs(raw.z)>50000||raw.advance<0||raw.advance>10.5||
    raw.swerve<2||raw.swerve>7.65||![1,-1].includes(raw.dir)||![1,-1].includes(raw.sign))return null;
  const {x,z,advance,swerve,dir,sign}=raw;return {x,z,advance,swerve,dir,sign};
}
export function trafficCrashFrame(raw,age){
  const p=readTrafficCrash(raw);
  if(!p||!Number.isFinite(age)||age<0||age>=T.gone)return null;
  const rollT=clamp(age/T.roll), rollEase=ease(rollT);
  const slip=1-(1-rollT)**2;
  const curb=ease(rollT);
  const x=p.x+p.dir*p.advance*slip, z=p.z+p.sign*p.swerve*curb;
  const yaw=p.dir*Math.PI/2-p.dir*p.sign*Math.sin(rollT*Math.PI)*.62;
  const roll=p.sign*3*Math.PI*rollEase, lift=Math.sin(Math.PI*rollT)*.79+(1-Math.cos(roll))*.22;
  const exit=ease((age-T.exit)/(T.run-T.exit)), run=clamp((age-T.run)/(T.driverGone-T.run));
  const driver={
    visible:age>=T.exit&&age<T.driverGone,
    x:p.x+p.dir*p.advance+(age<T.run?-.24*exit:-.24-p.dir*2.65*run),
    z:p.z+p.sign*(p.swerve+.52+1.2*exit+13.8*run),
    yaw:age<T.run?Math.atan2(-.24,1.2*p.sign):Math.atan2(-p.dir*2.65,p.sign*13.8),
    pose:age<T.run?'crawl':'run', lean:Math.max(0,1-exit)*.48
  };
  return {x,z,yaw,roll,lift,driver,fire:ease((age-T.fire)/.78)*(1-.25*ease((age-7.5)/1.15)),
    door:ease((age-(T.exit-.14))/.29)*(1-.24*ease((age-T.run)/.45)),
    fade:1-ease((age-8.15)/.50)};
}

export const TRAFFIC_PUNCH=Object.freeze({chance:1/8,exit:1.67,hit:3.42,daze:5,back:5.54,done:7.72});
const R=TRAFFIC_PUNCH;
export function trafficPunchTrajectory(car,person,road){
  return {x:car.x,z:car.z,dir:car.direction===-1?-1:1,sign:car.z>=road.z?1:-1,
    toX:person.x, toZ:person.z, target:person.id};
}
export function trafficPunchFrame(p,age){
  if(!p||![p.x,p.z,p.toX,p.toZ].every(Number.isFinite)||![1,-1].includes(p.dir)||
    ![1,-1].includes(p.sign)||typeof p.target!=='string'||p.target.length>128||
    Math.hypot(p.toX-p.x,p.toZ-p.z)>8||!Number.isFinite(age)||age<0||age>=R.done)return null;
  const phase=age<R.hit?'approach':age<R.back?'punch':'return';
  const atX=p.x+p.dir*1.35,atZ=p.z+p.sign*1.55;
  const dx=p.toX-atX,dz=p.toZ-atZ,length=Math.hypot(dx,dz)||1;
  const endX=p.toX-dx/length*.85,endZ=p.toZ-dz/length*.85;
  const step=phase==='approach'?ease((age-R.exit)/(R.hit-R.exit)):
    phase==='punch'?1:1-ease((age-R.back)/(R.done-R.back-.30));
  const toward=phase!=='return'?1:-1;
  const pulse=ease((age-R.hit+.23)/.21)*(1-ease((age-R.hit-.10)/.36));
  return {x:interpolate(atX,endX,step),z:interpolate(atZ,endZ,step),pulse,
    yaw:Math.atan2(dx*toward,dz*toward),pose:phase==='punch'?'punch':'walk',
    door:ease((age-(R.exit-.33))/.28)*(1-ease((age-(R.exit+.22))/.5))+ease((age-(R.done-.70))/.26)*(1-ease((age-(R.done-.25))/.20)),
    visible:age>=R.exit&&age<R.done-.19};
}

// One visibility decision for both the seated clone and the actor outside.
export function trafficDriverSeated(target,age=target.age){
  if(target.phase.startsWith('vacuum-'))return false;
  if(target.phase==='crash')return age<TRAFFIC_CRASH.exit;
  if(target.phase!=='road-punch')return true;
  if(target.punch?.dynamic)return !angryDriverFrame(target.punch)?.visible;
  return !trafficPunchFrame(target.punch,age)?.visible;
}
export function trafficBypassFrame(p,age){
  // Returning rage drivers accelerate in their own lane after boarding.
  // Never take the old scripted shoulder detour into sand/sidewalks.
  if(Number.isFinite(p.laneZ)){
    const t=clamp(age/4.35),blend=ease(clamp(age/1.2));
    const x=p.x+p.dir*14*t*t,z=interpolate(p.z,p.laneZ,blend);
    const vx=p.dir*Math.max(.01,28*t/4.35),u=clamp(age/1.2);
    const vz=(p.laneZ-p.z)*6*u*(1-u)/1.2;
    return {x,z,yaw:Math.atan2(vx,vz)};
  }
  const near=age<1.05, mid=age<3.25;
  const x=p.x+p.dir*14*ease((age-1.05)/2.20);
  const z=p.z+p.sign*3.85*(near?ease(age/1.05):mid?1:1-ease((age-3.25)/1.1));
  const yaw=p.dir*Math.PI/2-p.dir*p.sign*(near?.55*Math.sin(clamp(age/1.05)*Math.PI):
    mid?0:-.55*Math.sin(clamp((age-3.25)/1.1)*Math.PI));
  return {x,z,yaw};
}

// An intentionally impossible cartoon spark wand (just a decorative game
// mesh). Rounded toy silhouette, luminous magic orb and punchy comic icon.
export function makeCartoonShockProp(THREE){
  const root=new THREE.Group();root.name='Cartoon spark wand';
  const teal=new THREE.MeshStandardMaterial({color:0x1ac8c4,metalness:.18,roughness:.47});
  const navy=new THREE.MeshStandardMaterial({color:0x182b48,roughness:.82});
  const gold=new THREE.MeshStandardMaterial({color:0xffcb6d,metalness:.45,roughness:.34});
  const glow=new THREE.MeshStandardMaterial({color:0xaffcff,emissive:0x28e3ff,emissiveIntensity:.82,roughness:.23});
  const lite=new THREE.MeshBasicMaterial({color:0xffec8d});
  function add(name,geo,mat,x,y,z){
    const mesh=new THREE.Mesh(geo,mat);mesh.name=name;mesh.position.set(x,y,z);root.add(mesh);return mesh;
  }
  add('Soft rounded handle',new THREE.CapsuleGeometry(.052,.11,4,10),navy,0,-.014,0);
  const shell=add('Curved teal fantasy shell',new THREE.SphereGeometry(.14,14,10),teal,0,.17,0);
  shell.scale.set(.78,1.42,.8);
  for(const y of [.018,.071,.295]){
    const band=add('Golden trim',new THREE.TorusGeometry(y>.2?.09:.055,.012,5,12),gold,0,y,0);
    band.rotation.x=Math.PI/2;
  }
  add('Floating fantasy orb',new THREE.IcosahedronGeometry(.108,1),glow,0,.39,0);
  const ring=add('Orbit halo',new THREE.TorusGeometry(.151,.012,5,16),gold,0,.39,0);
  ring.rotation.set(.5,.34,.22);
  // Flat decorative comic bolt on the shell, no functional components.
  const bolt=new THREE.Shape();
  bolt.moveTo(-.012,.063);bolt.lineTo(.044,.063);bolt.lineTo(.012,.005);bolt.lineTo(.05,.005);
  bolt.lineTo(-.04,-.075);bolt.lineTo(-.012,-.01);bolt.lineTo(-.049,-.01);bolt.closePath();
  add('Lightning emblem',new THREE.ShapeGeometry(bolt),lite,0,.185,.112);
  const pop=new THREE.Group();pop.name='Short comic spark';pop.visible=false;pop.position.y=.39;
  for(let i=0;i<4;i++){
    const angle=i*Math.PI/2+.35;
    const spark=new THREE.Mesh(new THREE.OctahedronGeometry(.05),lite);
    spark.scale.set(.44,1.8,.44);
    spark.position.set(.15*Math.cos(angle),.16,.15*Math.sin(angle));
    spark.rotation.z=angle;pop.add(spark);
  }
  root.add(pop);root.userData.pop=pop;return root;
}

const CRASH_CAPTIONS=Object.freeze({
  escape:'Eyvah, araba yanıyor! Yardım edin, uzak durun!',
  'bat-m':'Senin ananı avradını sikeyim! Çekil lan!',
  'bat-f':'Çekilsene be! Yolun ortasında ne dikiliyorsun!',
  'group-m':'Ulan senin yüzünden geç kaldık amına koyduğum! Derdin varsa bizimle gör lan it herif!',
  'group-f':'Senin yüzünden geç kaldık be! Yeter lan! Şimdi belanı sikeceğim!'
});
const ARENA_DURATIONS=Object.freeze({'lead-m':4.08,'lead-f':2.75,'cheer-m':3.49,'cheer-f':2.60,'swarm-m':3.43,'swarm-f':3.41});
const ARENA_CAPTIONS=Object.freeze({
  'lead-m':'Hadi lan! Gel bakalım! Yolun ortasında şov yapıyorsun!',
  'lead-f':'Hadi bakalım! Şimdi göster kendini!',
  'cheer-m':'Hadi be! Hadi! Göster şuna! Vay anasını!',
  'cheer-f':'Hadi hadi! Haydi bakalım! Vay be!',
  'swarm-m':'Lan bizimkini devirdi! Hadi beyler, sıra bizde!',
  'swarm-f':'Aa, bizimkini devirdi! Hadi millet, sıra bizde!'
});
const assetPath=new URL('./assets/station-scenery/traffic-crash/',import.meta.url);
const audioAssets=new Map(),audioBuffers=new WeakMap();
function loadAudio(key){
  if(!audioAssets.has(key)&&typeof fetch==='function')
    audioAssets.set(key,fetch(new URL(key+(/^(bat|zap|group)-/.test(key)?'.mp3':'.ogg'),assetPath)).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null));
  return audioAssets.get(key);
}
const CRASH_KEYS=['bat-m','bat-f','zap-m','zap-f','group-m','group-f',...['lead','cheer','swarm'].flatMap(phase=>['m','f'].map(g=>'arena-'+phase+'-'+g))];
function preloadAudio(){for(const key of CRASH_KEYS)loadAudio(key);}
function playCue(audio,listener,x,z,key,active,muted){
  if(audio?.state!=='running'||muted())return;
  const d=listener?Math.hypot(x-listener.x,z-listener.z):0;
  if(d>34)return;
  if(!/^(bat|zap|group|arena-(?:lead|cheer|swarm))-/.test(key)){
    queueEffect(audio,key+'.ogg',(key==='skid'?.38:.6)/(1+(d/12)**2),{active,maxWait:950,allowed:()=>!muted()});
    return;
  }
  const bytes=loadAudio(key);if(!bytes)return;
  const queued=audio.currentTime;
  let cache=audioBuffers.get(audio);
  if(!cache){cache=new Map();audioBuffers.set(audio,cache);}
  if(!cache.has(key))cache.set(key,bytes.then(raw=>raw?audio.decodeAudioData(raw.slice(0)):null).catch(()=>null));
  void cache.get(key).then(buffer=>{
    if(!buffer||audio.state!=='running'||muted()||audio.currentTime-queued>1)return;
    const cue=audio.createBufferSource(),level=audio.createGain();
    cue.buffer=buffer;level.gain.value=(key==='skid'?.38:.6)/(1+(d/12)**2);
    cue.connect(level);level.connect(gameAudioDestination(audio));active.add(cue);
    cue.onended=()=>{active.delete(cue);cue.disconnect();level.disconnect();};cue.start();
  });
}

function makeEffectMap(THREE,colors){
  if(typeof document==='undefined')return null;
  const c=document.createElement('canvas');c.width=c.height=64;
  const g=c.getContext('2d');if(!g)return null;
  const grad=g.createRadialGradient(32,32,1,32,32,31);
  for(const [at,color] of colors)grad.addColorStop(at,color);
  g.fillStyle=grad;g.fillRect(0,0,64,64);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;return map;
}
function boneMap(actor){
  const bones={};
  actor.traverse(b=>{if(b.isBone)bones[b.name.toLowerCase().replace(/^mixamorig:?/,'').replace(/[^a-z0-9]/g,'')]=b;});
  return bones;
}
const ARM_KEYS=['leftarm','leftforearm','rightarm','rightforearm','spine','spine1'];
function undoOverlay(entry){
  for(const [bone,q] of [...(entry?.overlay||[])].reverse())bone.quaternion.copy(q);
  if(entry)entry.overlay=[];
}
export function createTrafficIncidentView({THREE,root,plan,getAudioContext,getListener,npcVoiceEnabled,
  makeCrashDriver=()=>null,setCrashDriverAnimation=()=>{},captionMaterial=()=>null}){
  const activeSpeech=new Set(),effectsAudio=new Set(),entries=new Set();
  let batSource=null;
  // Load once, then share geometry and texture across all driver props.
  if(typeof document!=='undefined')import('three/addons/loaders/GLTFLoader.js')
    .then(({GLTFLoader})=>new GLTFLoader().loadAsync(new URL('./assets/station-scenery/traffic-bat/baseball-bat.glb',import.meta.url).href))
    .then(({scene})=>{
      const model=new THREE.Group();model.add(scene);scene.rotation.z=Math.PI/2;
      model.updateMatrixWorld(true);
      const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
      if(!Number.isFinite(size.y)||size.y<.1)return;
      // Authored low-poly sporting prop, grip at the existing hand origin.
      const scale=.82/size.y;scene.scale.multiplyScalar(scale);
      scene.position.set(-center.x*scale,-box.min.y*scale-.105,-center.z*scale);
      model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
      model.name='CreativeTrio CC0 baseball bat';batSource=model;
    }).catch(error=>console.warn('Traffic bat asset unavailable; using fallback',error?.message));
  const faces=createCampFacialActing(THREE,{profiles:ROOM_AVATAR_FACE_PROFILES});
  let lastSkid=0,remoteInit=false,primed=false,maps=null;
  const ensureMaps=()=>maps??={
    fire:makeEffectMap(THREE,[[0,'rgba(255,250,122,.99)'],[.33,'rgba(255,136,35,.86)'],[.63,'rgba(200,31,4,.42)'],[1,'rgba(100,10,0,0)']]),
    smoke:makeEffectMap(THREE,[[0,'rgba(37,30,27,.66)'],[.46,'rgba(41,35,32,.38)'],[1,'rgba(45,37,32,0)']]),
    dust:makeEffectMap(THREE,[[0,'rgba(142,111,86,.69)'],[.54,'rgba(158,132,103,.27)'],[1,'rgba(170,146,125,0)']])
  };
  function makeEffects(entry,group,n,map,additive=false){
    if(!map)return [];
    const sprites=[];
    for(let i=0;i<n;i++){
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,color:0xffffff,transparent:true,
        opacity:0,depthWrite:false,toneMapped:false,blending:additive?THREE.AdditiveBlending:THREE.NormalBlending}));
      group.add(sprite);sprites.push(sprite);
    }
    return sprites;
  }
  const cast=['gas-attendant-f','cashier','yard-worker','office-worker'];
  const castFor=(appearance,style)=>{
    const index=Math.max(0,(Number(appearance)||1)-1)%cast.length;
    const characterId=style==='visitor'?fuelDriverRoster[index]:fuelDriverForSale(appearance);
    return {characterId,voice:['gas-attendant-f','office-worker'].includes(characterId)?'f':'m'};
  };
  function acknowledgeSkid(event,remote){
    if(!primed){primed=true;preloadAudio();}
    if(!npcVoiceEnabled()&&activeSpeech.size){for(const a of activeSpeech){try{a.stop();}catch{}}activeSpeech.clear();}
    if(remote&&!remoteInit){remoteInit=true;lastSkid=Number.isSafeInteger(event?.id)?event.id:0;return;}
    if(!event||!Number.isSafeInteger(event.id)||event.id<=lastSkid||![event.x,event.z].every(Number.isFinite))return;
    lastSkid=event.id;playCue(getAudioContext(),getListener(),event.x,event.z,'skid',effectsAudio,()=>false);
  }
  let timber,grip,paint,knobGeo,knobMat;
  function makeBat(kind='bat'){
    const bat=new THREE.Group();bat.name='Mahalle Ligi';
    const lathe=(profile,color)=>{
      const geometry=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),12);
      return new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.62,flatShading:true}));
    };
    timber??=lathe([[0,-.12],[.04,-.12],[.04,-.1],[.022,-.09],[.024,.18],[.069,.43],[.078,.64],[.062,.675],[0,.684]],0xffb55d);
    grip??=lathe([[.024,-.087],[.026,.145]],0x312133);
    paint??=lathe([[.074,.51],[.076,.545],[.077,.58],[.079,.602]],0xc42730);
    if(kind==='blaster'){
      const spark=makeCartoonShockProp(THREE);bat.add(spark);bat.name=spark.name;bat.userData.pop=spark.userData.pop;
    }else{
      if(batSource){bat.add(batSource.clone(true));bat.userData.authored=true;}
      else bat.add(timber.clone(),grip.clone(),paint.clone());
      if(kind==='spiked'){
        knobGeo??=new THREE.ConeGeometry(.034,.11,5);knobMat??=new THREE.MeshStandardMaterial({color:0x756f80,roughness:.55});
        for(let i=0;i<8;i++){const a=i*Math.PI*.5,mesh=new THREE.Mesh(knobGeo,knobMat);mesh.position.set(Math.cos(a)*(batSource?.043:.09),.35+.23*Math.floor(i/4),Math.sin(a)*(batSource?.043:.09));mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(Math.cos(a),0,Math.sin(a)));bat.add(mesh);}
      }
    }
    bat.userData.kind=kind;root.add(bat);return bat;
  }
  function resetVisual(entry){
    const v=entry.incident;
    if(!v)return;
    undoOverlay(v);
    if(v.actor){if(v.vacuumScale)v.actor.scale.copy(v.vacuumScale);v.vacuumScale=null;v.actor.visible=false;v.actorPose=null;faces.dispose(v.actor);v.faceTick=-1;v.faceBound=false;}
    if(v.bat)v.bat.visible=false;if(v.stars)v.stars.visible=false;
    v.group.visible=false;v.dustGroup.visible=false;
    if(v.caption)v.caption.visible=false;
    for(const [door,y] of v.doors||[])door.rotation.y=y;
    v.epoch=null;v.lastStage=null;v.lastAge=-1;v.lastSample=null;v.pendingPose=null;v.pendingCheer=null;v.pendingVacuum=null;v.driverSeated=true;v.lastArenaCue=0;
    entries.delete(v);
  }
  function fadeSprites(sprites,position,age,power,kind,seed){
    for(let i=0;i<sprites.length;i++){
      const s=sprites[i],p=((age*(kind==='fire'?1.45:kind==='smoke'?.34:.85)+i*.191)%1+1)%1;
      const smoke=kind==='smoke',dust=kind==='dust';
      const jitter=Math.sin(seed*13+i*17+age*(dust?3.1:5))*(dust?.46:.83);
      const size=(dust?.53:smoke?.98:.38)+p*(dust?1.45:smoke?2.45:1.2);
      s.position.set(position.x+jitter+p*(smoke?1.25:.45),position.y+(.26+p*(dust?1:smoke?4.0:1.68)),
        position.z+Math.cos(i*12.7+age*4)*(.35+p*.28));
      s.scale.set(size,size,dust?.6:1);
      s.material.opacity=power*Math.sin(Math.PI*p)*(smoke?.73:dust?.54:.9);
    }
  }
  function update(entry,target,visualDt,remote){
    const phase=target.phase;
    const isCrash=phase==='crash',isPunch=phase==='road-punch',skid=Number(target.skid)||0;
    const isVacuum=phase==='vacuum-capture'&&target.vacuum;
    const showing=skid>.08||isCrash||isPunch||isVacuum;
    if(!showing){resetVisual(entry);return null;}
    let v=entry.incident;
    if(!v){
      const group=new THREE.Group(),dustGroup=new THREE.Group();
      group.visible=false;dustGroup.visible=false;root.add(group,dustGroup);
      const {fire,smoke,dust}=ensureMaps();
      const doors=[];
      entry.object.traverse(o=>{if(o.name&&/door.*(?:front.*left|driver|left.*front)|^(?:door|door[-_]left)$/i.test(o.name))doors.push([o,o.rotation.y]);});
      v=entry.incident={group,dustGroup,doors,flames:makeEffects(entry,group,3,fire,true),
        smoke:makeEffects(entry,group,4,smoke),dust:makeEffects(entry,dustGroup,3,dust),
        actor:null,caption:null,epoch:null,lastAge:-1,lastSample:null};
    }
    entries.add(v);
    const oldKey=v.epoch, key=target.id+':'+phase;
    if(key!==oldKey){
      if(v.actor){v.actor.visible=false;faces.dispose(v.actor);v.faceTick=-1;v.faceBound=false;}
      v.actorPose=null;
      v.lastAge=-1;v.epoch=key;v.lastSample=null;v.lastArenaCue=0;
    }
    const base=Math.max(0,Number(target.age)||0);
    const now=typeof performance!=='undefined'?performance.now()/1000:0;
    if(v.lastSample?.base!==base)v.lastSample={base,at:now};
    const age=base+(remote?Math.min(.19,Math.max(0,now-v.lastSample.at)):0);
    const crash=isCrash?trafficCrashFrame(target.crash,age):null;
    const dynamic=Boolean(target.punch?.dynamic);
    const punch=isPunch?(dynamic?angryDriverFrame(target.punch):trafficPunchFrame(target.punch,age)):null;
    v.driverSeated=trafficDriverSeated(target,age);
    v.pendingPose=null;v.pendingCheer=null;v.pendingVacuum=null;v.carId=target.id;v.dynamic=dynamic;v.attackStage=punch?.stage;
    if(v.bat)v.bat.visible=false;
    v.group.visible=Boolean(crash?.fire>.02);
    v.dustGroup.visible=Boolean(skid>.08||isCrash&&age<T.roll);
    const floor=Number(plan.y)||0, appearance=target.appearance||target.id;
    if(crash){
      fadeSprites(v.flames,{x:crash.x,y:floor+.72,z:crash.z},age,crash.fire,'fire',target.id);
      fadeSprites(v.smoke,{x:crash.x,y:floor+.72,z:crash.z},age,crash.fire,'smoke',target.id);
    }
    if(v.dustGroup.visible)fadeSprites(v.dust,{x:crash?.x??target.x,y:floor,z:crash?.z??target.z},crash?age:target.brakeAge||0,crash?(1-clamp(age/T.roll))*.72:skid,'dust',target.id);
    const driver=isVacuum?vacuumDriverFrame(target.vacuum,age):crash?.driver??punch;
    if(driver?.visible&&(!v.actor||v.appearance!==appearance)){
      const next=makeCrashDriver(castFor(appearance,target.style),target.style);
      if(next){
        if(v.actor){v.actor.visible=false;faces.dispose(v.actor);v.faceTick=-1;v.faceBound=false;root.remove(v.actor);}
        v.actor=next;v.appearance=appearance;v.bones=boneMap(next);v.model=castFor(appearance,target.style).characterId;
        root.add(next);
      }
    }
    if(v.actor){
      if(v.stars)v.stars.visible=false;
      v.actor.visible=Boolean(driver?.visible);
      if(driver?.visible){
        const floorY=Number(v.actor.userData?.characterGroundOffsetY)||0;
        const smooth=dynamic&&remote&&v.actor.visible&&v.lastStage===driver.stage?Math.min(1,Math.max(.12,visualDt*14)):1;
        v.actor.position.set(v.actor.position.x+(driver.x-v.actor.position.x)*smooth,floor+floorY-(crash&&age<TRAFFIC_CRASH.run ? .14*Math.max(0,1-(age-TRAFFIC_CRASH.exit)/.66):0),v.actor.position.z+(driver.z-v.actor.position.z)*smooth);
        if(isVacuum){v.vacuumScale??=v.actor.scale.clone();v.actor.scale.set(v.vacuumScale.x*driver.scale*driver.scaleX,v.vacuumScale.y*driver.scale*driver.scaleY,v.vacuumScale.z*driver.scale*driver.scaleZ);v.actor.position.y+=driver.lift;}else if(v.vacuumScale){v.actor.scale.copy(v.vacuumScale);v.vacuumScale=null;}
        v.actor.rotation.set(isVacuum?driver.pitch:crash?(driver.lean||0):0,driver.yaw,isVacuum?driver.roll:dynamic?(driver.fall||0)*1.53:0,'YXZ');
        if(dynamic&&driver.fall){
          v.actor.position.y+=.14*driver.fall;
          if(!v.stars){
            v.stars=new THREE.Group();const geo=new THREE.OctahedronGeometry(.075),mat=new THREE.MeshBasicMaterial({color:0xffe07a});
            for(let i=0;i<3;i++)v.stars.add(new THREE.Mesh(geo,mat));
            root.add(v.stars);
          }
          v.stars.visible=true;v.stars.position.set(driver.x,floor+.65,driver.z);
          v.stars.children.forEach((star,i)=>{const a=age*4+i*Math.PI*2/3;star.position.set(Math.cos(a)*.35,.1*Math.sin(a*2),Math.sin(a)*.35);star.rotation.y=a;});
        }
        if(v.actorPose!==driver.pose){
          setCrashDriverAnimation(v.actor,driver.pose==='punch'?'idle':driver.pose==='crawl'?'walk':driver.pose);
          v.actorPose=driver.pose;
        }
        if(isVacuum)v.pendingVacuum=age;
        if(dynamic&&Number.isFinite(punch?.cheer))v.pendingCheer={time:punch.cheer,baseY:v.actor.position.y};
        if(punch&&(!dynamic||punch.stage==='strike'||punch.stage==='chase'&&punch.weapon!=='fist'))v.pendingPose={age:dynamic?R.hit+(punch.strike-ANGER.impact):age,pulse:punch.pulse,weapon:dynamic?punch.weapon:'bat',dynamic};
        if(dynamic&&punch.stage==='down'&&v.lastStage!=='down'){
          const a=getAudioContext(),listener=getListener(),gain=listener?1/(1+(Math.hypot(listener.x-driver.x,listener.z-driver.z)/10)**2):.6;
          foley(a,punch.shock?'zap':'hit',gain);
          if(punch.shock)playCue(a,listener,driver.x,driver.z,'zap-'+castFor(appearance,target.style).voice,activeSpeech,()=>!npcVoiceEnabled());
        }
        if(dynamic)v.lastStage=punch.stage;
      }
    }
    if(v.caption)v.caption.visible=false;
    const arena=dynamic&&target.punch?.arenaCue;
    const speech=crash?'escape':punch&&!target.punch?.group?'bat':null;
    const shoutAt=crash?T.shout:dynamic?.62:.06;
    const arenaGender=castFor(appearance,target.style).voice;
    const arenaLine=arena&&ARENA_CAPTIONS[arena.kind+'-'+arenaGender];
    const arenaElapsed=arenaLine&&Number.isFinite(arena.age)?age-arena.age:Infinity;
    const arenaDuration=arena?ARENA_DURATIONS[arena.kind+'-'+arenaGender]||4.1:0;
    const arenaSpeaking=arenaElapsed>=0&&arenaElapsed<arenaDuration;
    // Animate the actual Poly Molly head (brows, eyes, jaw), independent
    // of the patience emoji. Distant drivers and pooled actors use the
    // original mesh; only visible close-up actors pay the geometry cost.
    if(v.actor){
      const observer=getListener();
      const near=driver?.visible&&(!observer||Math.hypot(driver.x-observer.x,driver.z-observer.z)<23);
      if(!near){if(v.faceBound){faces.dispose(v.actor);v.faceBound=false;v.faceTick=-1;}}
      else if(isVacuum){
        const tick=Math.floor(age*15);
        if(v.faceTick!==tick||v.faceStage!=='vacuum'){
          v.faceTick=tick;v.faceStage='vacuum';
          v.faceBound=faces.apply(v.actor,{time:age,role:appearance%2,expression:'startle',actionElapsed:age,
            liveSpeech:true,speaking:true,speechLevel:.58+.28*Math.sin(age*18)**2});
        }
      }else if(punch){
        const tick=Math.floor((dynamic?now:age)*15);
        if(v.faceTick!==tick||v.faceStage!==driver.stage){
          v.faceTick=tick;v.faceStage=driver.stage;
          const length=speech==='group'?5.6:3.05,elapsed=age-shoutAt;
          const line=arenaSpeaking?arenaLine:CRASH_CAPTIONS[speech+'-'+arenaGender];
          const speaking=Boolean(line&&!driver.fall&&(arenaSpeaking||elapsed>=0&&elapsed<length));
          const voice=speaking?{speaking,lineElapsed:arenaSpeaking?arenaElapsed:elapsed,lineDuration:arenaSpeaking?arenaDuration:length,lineText:line}:null;
          const stage=dynamic?driver.stage:'strike';
          const frame=driverAngerFace(1,stage,age,voice);
          v.faceBound=faces.apply(v.actor,{...frame,role:appearance%2});
        }
      }
    }
    if((arenaSpeaking||speech&&age>=shoutAt&&age<shoutAt+(punch?(speech==='group'?5.6:3.05):2.15))&&driver?.visible){
      const material=captionMaterial(arenaSpeaking?arenaLine:CRASH_CAPTIONS[punch?speech+'-'+arenaGender:speech]);
      if(material){
        if(!v.caption){v.caption=new THREE.Sprite(material);v.caption.position.set(0,2.05,0);v.caption.scale.set(3.8,.64,1);v.actor?.add(v.caption);}
        if(v.actor&&v.caption.parent!==v.actor)v.actor.add(v.caption);
        v.caption.material=material;v.caption.visible=true;
      }
    }
    for(const [door,y] of v.doors)door.rotation.y=y+.94*(crash?.door??punch?.door??0);
    const audio=getAudioContext(),listener=getListener();
    if(arena&&Number.isSafeInteger(arena.id)&&arena.id>0&&arena.id!==v.lastArenaCue&&arenaLine){
      v.lastArenaCue=arena.id;
      if(driver?.visible&&arenaElapsed>=0&&arenaElapsed<1.15)
        playCue(audio,listener,driver.x,driver.z,'arena-'+arena.kind+'-'+arenaGender,activeSpeech,()=>!npcVoiceEnabled());
    }
    if(crash&&v.lastAge<.70&&age>=.70&&age-.70<.75)
      playCue(audio,listener,crash.x,crash.z,'impact',effectsAudio,()=>false);
    if(speech&&driver&&v.lastAge<shoutAt&&age>=shoutAt&&age-shoutAt<.65)
      playCue(audio,listener,driver.x,driver.z,speech+'-'+castFor(appearance,target.style).voice,activeSpeech,()=>!npcVoiceEnabled());
    if(dynamic&&punch?.stage==='strike'&&punch.strike>=ANGER.impact-.16&&punch.strike<ANGER.impact&&v.lastStageStrike!==true){
      v.lastStageStrike=true;foley(audio,punch.weapon==='blaster'?'zap':'swing',listener?1/(1+(Math.hypot(listener.x-driver.x,listener.z-driver.z)/9)**2):.4);
    }else if(punch?.stage!=='strike')v.lastStageStrike=false;
    if(punch&&listener&&!dynamic){
      const gain=1/(1+(Math.hypot(listener.x-driver.x,listener.z-driver.z)/9)**2);
      if(v.lastAge<R.hit-.23&&age>=R.hit-.23&&age<R.hit)foley(audio,'swing',gain);
    }
    v.lastAge=Math.max(age,v.lastAge);
    return crash;
  }
  return {
    update,acknowledgeSkid,hide:resetVisual,
    angryActors(){return [...entries].filter(v=>v.dynamic&&v.actor?.visible&&['cheer','chase','strike'].includes(v.attackStage))
      .map(v=>({key:'rage-driver:'+v.carId,rig:v.actor,model:v.model,carId:v.carId}));},
    beforePose(){for(const v of entries)undoOverlay(v);},
    latePose(){
      for(const e of entries){
        // The body is already lifted/curved by its shared vacuum frame;
        // flailing elbows, knees and wrists sell the cartoon struggle without
        // changing collision, capture state, or the normal animation mixer.
        if(e.pendingVacuum!=null&&e.actor?.visible){
          const time=e.pendingVacuum,t=clamp(time/.8),pulse=Math.sin(Math.PI*t),wave=Math.sin(time*28),curl=ease((t-.45)/.47);
          const lift=(key,axis,amount)=>{
            const b=e.bones[key];if(!b)return;
            (e.overlay??=[]).push([b,b.quaternion.clone()]);b['rotate'+axis](amount);
          };
          lift('rightarm','Z',-pulse*(1.20+.36*wave));lift('leftarm','Z',pulse*(1.20-.36*wave));
          lift('rightforearm','Y',.8*pulse+.48*curl);lift('leftforearm','Y',-.8*pulse-.48*curl);
          lift('rightarm','X',.52*wave*pulse);lift('leftarm','X',-.52*wave*pulse);
          lift('rightupleg','X',.52*wave*pulse+.72*curl);lift('leftupleg','X',-.52*wave*pulse+.72*curl);
          lift('rightleg','X',-.56*curl);lift('leftleg','X',-.56*curl);
          lift('spine','X',-.18*pulse+.30*curl);lift('head','Z',.25*wave*pulse);
        }
        if(e.pendingCheer&&e.actor?.visible){
          const {time,baseY}=e.pendingCheer,beat=.5+.5*Math.sin(time*9+e.carId*.63);
          const lift=(key,axis,amount)=>{
            const b=e.bones[key];if(!b)return;
            (e.overlay??=[]).push([b,b.quaternion.clone()]);b['rotate'+axis](amount);
          };
          lift('rightarm','Z',-1.15-.45*beat);lift('leftarm','Z',1.15+.45*beat);
          lift('rightforearm','Y',.42+.39*beat);lift('leftforearm','Y',-.42-.39*beat);
          lift('spine','X',.08*Math.sin(time*9));
          e.actor.position.y=baseY+.10*beat*beat;
        }
        if(!e.pendingPose||!e.actor?.visible)continue;
        const {age,pulse,weapon}=e.pendingPose,t=age-R.hit;
        const wind=ease((t+.61)/.38)*(1-ease((t+.23)/.24));
        const follow=ease(t/.13)*(1-ease((t-.15)/.52));
        const apply=(key,axis,a)=>{
          const b=e.bones[key];if(!b||!a)return;
          (e.overlay??=[]).push([b,b.quaternion.clone()]);b['rotate'+axis](a);
        };
        apply('spine','Y',-.58*wind+.34*pulse+.62*follow);
        apply('spine1','X',-.11*wind+.18*pulse);
        apply('rightarm','Z',-.12-.89*wind-.72*pulse);
        apply('rightarm','X',-.74*pulse-.42*follow);
        apply('rightforearm','Y',.39+.55*wind-.31*pulse);
        apply('leftarm','Z',.21+.35*pulse);
        apply('leftforearm','Y',-.48);
        const hand=e.bones.righthand;
        if(!hand||weapon==='fist')continue;
        if(e.bat&&(e.bat.userData.kind!==weapon||(weapon!=='blaster'&&batSource&&!e.bat.userData.authored))){e.bat.visible=false;root.remove(e.bat);e.bat=null;}
        const bat=e.bat??=makeBat(weapon);
        bat.visible=true;if(bat.userData.pop){bat.userData.pop.visible=pulse>.45;bat.userData.pop.scale.setScalar(1+pulse);}
        root.worldToLocal(hand.getWorldPosition(bat.position));
        const yaw=e.actor.rotation.y;
        const axis=new THREE.Vector3(-.44-.56*wind+.44*pulse+.96*follow,
          .87+.18*wind-.69*pulse-.32*follow,.29-1.04*wind+.91*pulse+.18*follow);
        axis.applyAxisAngle(new THREE.Vector3(0,1,0),yaw);
        bat.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
        bat.scale.setScalar(1); // Keep the held prop's size stable throughout the swing.
      }
    }
  };
}
