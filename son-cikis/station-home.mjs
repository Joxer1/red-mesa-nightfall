export const HOME_ASSETS=Object.freeze({
  bus:'./assets/station-home/quaternius-bus.glb',
  house:'./assets/station-home/kenney-house.glb',
});
export const HOME_DURATIONS=Object.freeze({approach:4.8,board:24,ride:12});
const SLEEP_ACTION={duration:2.2,label:'UYU',hint:'İYİ GECELER'};
const HOME_ACTIONS=Object.freeze({
  sleep:SLEEP_ACTION,
  eat:{duration:1.6,label:'YEMEK YE',hint:'YEMEK YİYORSUN'},
  drink:{duration:1.2,label:'SU İÇ',hint:'SU İÇİYORSUN'},
  toilet:{duration:2.6,label:'TUVALETİ KULLAN',hint:'TUVALET KULLANILIYOR'},
  wash:{duration:2,label:'ELLERİNİ YIKA',hint:'ELLERİNİ YIKIYORSUN'},
});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const ease=t=>t*t*(3-2*t);
const spot=(x,z,y=0)=>({x,z,y});

export function homePlan(layout){
  const roads=(layout?.items||[]).filter(i=>i.part==='road-tile').map(i=>i.position);
  const valid=roads.filter(p=>Number.isFinite(p?.[0])&&Number.isFinite(p?.[2]));
  const west=valid.length?Math.min(...valid.map(p=>p[0])):-30;
  const roadZ=valid[0]?.[2]??18;
  const stationX=west-10,homeX=west-73;
  const stationStop=spot(stationX,roadZ-7.1),homeStop=spot(homeX,roadZ+7.1);
  const stationArrival=spot(stationX-2.5,roadZ+6.35),homeArrival=spot(homeX+3.1,roadZ-6.35);
  const exterior=spot(homeX,roadZ-17.4),inside=spot(homeX-16,roadZ-28.2);
  return {roadZ,stationStop,homeStop,stationArrival,homeArrival,exterior,inside};
}
export function homeTravelState(){
  return {phase:'idle',from:null,elapsed:0};
}
export function startHomeBus(state,from,{night=false,closed=false,modelReady=false}={}){
  if(!modelReady)return 'loading';
  if(state.phase!=='idle')return 'busy';
  if(from==='station'){
    if(!night)return 'day';
    if(!closed)return 'open';
  }else if(from!=='home')return 'invalid';
  Object.assign(state,{phase:'approach',from,elapsed:0});
  return 'waiting';
}
export function boardHomeBus(state,near){
  if(state.phase!=='ready'||!near)return false;
  state.phase='riding';state.elapsed=0;return true;
}
export function stepHomeBus(state,seconds){
  if(state.phase==='idle'||!Number.isFinite(seconds)||seconds<=0)return null;
  state.elapsed+=seconds;
  const duration=state.phase==='approach'?HOME_DURATIONS.approach:state.phase==='ready'?HOME_DURATIONS.board:HOME_DURATIONS.ride;
  if(state.elapsed<duration)return null;
  const from=state.from;
  if(state.phase==='approach'){
    state.phase='ready';state.elapsed=0;return {event:'ready',from};
  }
  const event=state.phase==='riding'?'arrived':'missed';
  Object.assign(state,homeTravelState());return {event,from};
}
export function normalizeHomeNeeds(raw){
  const level=(value,fallback)=>Number.isFinite(value)?clamp(value,0,100):fallback;
  return {energy:level(raw?.energy,90),food:level(raw?.food,75),water:level(raw?.water,75),
    toilet:level(raw?.toilet,16),clean:level(raw?.clean,90)};
}
export function applyHomeAction(needs,action){
  if(action==='sleep')needs.energy=100;
  if(action==='eat'){needs.food=100;needs.toilet=clamp(needs.toilet+12,0,100);}
  if(action==='drink'){needs.water=100;needs.toilet=clamp(needs.toilet+10,0,100);}
  if(action==='toilet'){needs.toilet=0;needs.clean=Math.min(needs.clean,25);}
  if(action==='wash')needs.clean=100;
  return needs;
}
const HOME_ZONE=6.2;
function busPath(plan,from,ride){
  const {roadZ,stationStop,homeStop,stationArrival,homeArrival}=plan;
  if(from==='station')return ride?
    [spot(stationStop.x,roadZ-4.8),spot(stationStop.x-9,roadZ-2),spot(homeArrival.x+18,roadZ-2),spot(homeArrival.x+5,roadZ-3.2),spot(homeArrival.x,roadZ-4.8)]:
    [spot(stationStop.x+34,roadZ-2),spot(stationStop.x+10,roadZ-2),spot(stationStop.x+4.5,roadZ-4.3),spot(stationStop.x,roadZ-4.8)];
  return ride?
    [spot(homeStop.x,roadZ+4.8),spot(homeStop.x+9,roadZ+2),spot(stationArrival.x-19,roadZ+2),spot(stationArrival.x-6,roadZ+3.2),spot(stationArrival.x,roadZ+4.8)]:
    [spot(homeStop.x-32,roadZ+2),spot(homeStop.x-10,roadZ+2),spot(homeStop.x-5,roadZ+4.3),spot(homeStop.x,roadZ+4.8)];
}

export function createStationHome({THREE,root,loader,layout,collisionBoxes=[],mobile=false,
    notice=()=>{},teleport=()=>{},onSleep=()=>{},sound=()=>{}}){
  const plan=homePlan(layout),state=homeTravelState();
  const homeGroup=new THREE.Group();homeGroup.name='RED MESA bus stops and playable home';root.add(homeGroup);
  const busGroup=new THREE.Group();busGroup.name='Quaternius village bus';homeGroup.add(busGroup);
  busGroup.visible=false;
  const outsideHouse=new THREE.Group();outsideHouse.name='Kenney village house';
  outsideHouse.position.set(plan.exterior.x,0,plan.exterior.z);homeGroup.add(outsideHouse);
  const interior=new THREE.Group();interior.name='Playable village house interior';
  interior.position.set(plan.inside.x,0,plan.inside.z);homeGroup.add(interior);
  const mats=new Map(),boxGeos=new Map(),signTextures=new Map();
  const idleCheckpoint=(from)=>from==='home'?plan.homeStop:plan.stationStop;
  let busModel=false,busFailed=false,houseModel=false,busy=null,needs=normalizeHomeNeeds(),houseEntry=spot(plan.exterior.x,plan.exterior.z+4.7);
  let busPhase='',curve=null,seatY=0.2,seatX=-.49,seatZ=0;
  const dir=new THREE.Vector3(),point=new THREE.Vector3(),seat=new THREE.Vector3();
  const mat=(color)=>{
    if(!mats.has(color))mats.set(color,new THREE.MeshStandardMaterial({color,roughness:.91,flatShading:true}));
    return mats.get(color);
  };
  function box(parent,x,y,z,w,h,d,c){
    const key=[w,h,d].join(',');
    if(!boxGeos.has(key))boxGeos.set(key,new THREE.BoxGeometry(w,h,d));
    const mesh=new THREE.Mesh(boxGeos.get(key),mat(c));
    mesh.position.set(x,y,z);mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  function cylinder(parent,x,y,z,r,h,c,segments=10){
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,segments),mat(c));
    mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  function label(parent,text,x,y,z,width=1.6,height=.39,yaw=0){
    if(typeof document==='undefined')return null;
    let texture=signTextures.get(text);
    if(!texture){
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;
      const ctx=canvas.getContext('2d');
      if(!ctx)return null;
      ctx.fillStyle='#15372f';ctx.fillRect(0,0,256,64);ctx.strokeStyle='#e5c791';ctx.lineWidth=4;ctx.strokeRect(3,3,250,58);
      ctx.fillStyle='#ffeec9';ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='bold 20px monospace';ctx.fillText(text,128,33,232);
      texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
      signTextures.set(text,texture);
    }
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));
    mesh.rotation.y=yaw;mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  function shelter(at,north,text){
    const group=new THREE.Group();group.position.set(at.x,0,at.z);group.rotation.y=north?0:Math.PI;homeGroup.add(group);
    box(group,0,.002,0,4.35,.035,2.45,0x9c8871);
    box(group,0,2.12,-.17,4.15,.15,2.04,0x514843);
    box(group,0,1.16,-1,4.02,1.83,.085,0x727d71);
    for(const x of [-1.93,1.93]){
      box(group,x,1.03,-.95,.12,2.04,.13,0x3e4c47);
      box(group,x,1.03,.63,.12,2.04,.13,0x3e4c47);
    }
    box(group,-.14,.47,-.68,2.73,.12,.40,0x995a3f);
    for(const x of [-1.23,.94])box(group,x,.22,-.69,.11,.44,.13,0x414844);
    box(group,2.35,.96,.48,.092,1.94,.092,0x425b50);
    label(group,text,2.35,1.73,.55,1,.49);
    label(group,'01 · GECE OTOBÜSÜ',0,2.04,.88,2.8,.42);
    const y=at.z+(north?-.96:.96);
    collisionBoxes.push({x:at.x,z:y,halfX:2.02,halfZ:.10});
  }
  shelter(plan.stationStop,true,'İSTASYON');
  shelter(plan.homeStop,false,'EV DURAĞI');
  function crosswalk(x){
    for(let i=-3;i<=3;i++){
      box(homeGroup,x+i*.31,.019,plan.roadZ,.15,.008,7.35,0xd4cbb1);
    }
  }
  crosswalk(plan.stationStop.x-2.4);
  crosswalk(plan.homeStop.x+3.1);
  // Walking path, separate from asphalt lanes and bus pull-outs.
  box(homeGroup,plan.exterior.x,.010,plan.exterior.z+6.3,2.15,.04,11.5,0xa08b72);
  label(homeGroup,'EV',plan.exterior.x,2.05,plan.exterior.z+5.4,.66,.32);

  const roomWalls=0xd4c6a3,trim=0x527769,oak=0x815a45,tile=0xabbcaa,ceramic=0xe8e4d4,metal=0x52676a;
  function solid(px,py,pz,w,h,d,c){
    const mesh=box(interior,px,py,pz,w,h,d,c);
    collisionBoxes.push({x:plan.inside.x+px,z:plan.inside.z+pz,halfX:w/2,halfZ:d/2});
    return mesh;
  }
  box(interior,0,-.074,0,12,.19,9.1,0x87644c);
  box(interior,4.20,.026,-1.63,3.03,.009,4.45,tile);
  box(interior,0,2.79,0,12,.16,9.1,0xb9af96);
  solid(0,1.37,-4.50,12,2.74,.17,roomWalls);
  solid(-5.93,1.37,0,.17,2.74,9,roomWalls);
  solid(5.93,1.37,0,.17,2.74,9,roomWalls);
  solid(0,1.37,4.50,12,2.74,.17,roomWalls);
  solid(2.61,1.30,-2.32,.12,2.60,4.38,trim);
  solid(4.72,1.30,1.15,2.42,2.60,.11,trim);
  box(interior,1.36,1.09,4.394,1.17,2.16,.045,0x587968);
  label(interior,'ÇIKIŞ',1.36,1.72,4.357,1.05,.35,Math.PI);
  // Bedroom and bedside lamp.
  solid(-3.93,.24,-1.8,2.17,.37,3.03,oak);
  box(interior,-3.93,.50,-1.8,2.04,.19,2.93,ceramic);
  box(interior,-3.93,.61,-1.34,2.05,.093,1.96,0x6a8570);
  box(interior,-3.93,.649,-2.78,1.66,.11,.44,0xf5efe1);
  box(interior,-3.93,.74,-3.34,2.17,.92,.14,oak);
  solid(-5.27,.41,-2.74,.54,.80,.59,oak);
  cylinder(interior,-5.26,.94,-2.74,.126,.23,0xc69f59);
  cylinder(interior,-5.26,1.13,-2.74,.215,.21,0xe7c180);
  label(interior,'YATAK',-3.93,1.45,-3.27,1.09,.33);
  // Small kitchen with meal and glass. Separate footprints keep actions distinct.
  solid(-1.12,.47,-3.99,2.28,.88,.72,oak);
  box(interior,-1.12,.934,-3.99,2.33,.088,.81,0xc8c3ac);
  cylinder(interior,-1.73,.988,-3.71,.234,.023,ceramic,12);
  cylinder(interior,-1.72,1.034,-3.71,.153,.078,0xb67644,10);
  cylinder(interior,-.39,1.054,-3.69,.096,.15,0x79a6aa);
  cylinder(interior,-.39,1.126,-3.69,.079,.016,0x99d4d4);
  label(interior,'YEMEK',-1.73,1.51,-4.33,1.04,.32);
  label(interior,'SU',-.39,1.51,-4.33,.71,.32);
  // Toilet and handwashing sink in the separate tiled bathroom.
  solid(4.83,.25,-3.66,.51,.49,.66,ceramic);
  box(interior,4.83,.67,-4.03,.58,.56,.29,ceramic);
  cylinder(interior,4.83,.46,-3.53,.31,.13,ceramic,12);
  cylinder(interior,4.83,.535,-3.53,.208,.013,0x91a5a1,12);
  solid(3.13,.43,-2.14,.72,.85,.64,0x6a887d);
  box(interior,3.13,.90,-2.14,.84,.14,.75,ceramic);
  cylinder(interior,3.13,.979,-2.08,.224,.021,0x99aaa4);
  cylinder(interior,3.13,1.067,-2.45,.045,.20,metal);
  box(interior,3.13,1.15,-2.32,.085,.08,.32,metal);
  const stream=cylinder(interior,3.13,1.054,-2.17,.025,.14,0x8cd2d0,6);
  stream.visible=false;
  label(interior,'LAVABO',3.16,1.48,-2.49,1.08,.31);
  label(interior,'WC',4.83,1.48,-4.36,.7,.31);
  // A few emissive strips keep interiors readable on mobile without shadows.
  const panel=new THREE.MeshStandardMaterial({color:0xf5e7ba,emissive:0xe7ba80,emissiveIntensity:.7,roughness:.95});
  for(const [x,z] of [[-3,-1.8],[.6,-.6],[4,-2.3]]){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(.84,.05,.31),panel);
    mesh.position.set(x,2.69,z);interior.add(mesh);
    if(x===.6){
      const light=new THREE.PointLight(0xffdcab,mobile?13:14,9.3,2);
      light.position.set(x,2.46,z);interior.add(light);
    }
  }
  box(interior,.3,.034,1.73,3.25,.015,1.25,0x7f6351);
  const worldSpot=(x,z)=>spot(plan.inside.x+x,plan.inside.z+z);
  const entryInside=worldSpot(1.36,3.73),exitInside=worldSpot(1.36,4.06);
  const stations=[
    {key:'sleep',point:worldSpot(-2.62,-1.99),reach:1.02},
    {key:'eat',point:worldSpot(-1.73,-3.44),reach:1.05},
    {key:'drink',point:worldSpot(-.39,-3.44),reach:1.05},
    {key:'toilet',point:worldSpot(4.74,-3.02),reach:1.08},
    {key:'wash',point:worldSpot(3.58,-2.11),reach:1.07},
  ];
  function fit(source,target,len,axis){
    source.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(source);
    if(bounds.isEmpty())return false;
    const dimensions=bounds.getSize(new THREE.Vector3());
    if(!(dimensions[axis]>.001))return false;
    const k=len/dimensions[axis],center=bounds.getCenter(new THREE.Vector3());
    const pivot=new THREE.Group();target.add(pivot);pivot.add(source);
    pivot.scale.setScalar(k);
    pivot.position.set(-center.x*k,-bounds.min.y*k,-center.z*k);
    source.traverse(o=>{if(o.isMesh){o.receiveShadow=true;if(!mobile)o.castShadow=true;}});
    return {halfZ:dimensions.z*k*.5,halfX:dimensions.x*k*.5,height:dimensions.y*k};
  }
  loader?.load(HOME_ASSETS.bus,gltf=>{
    const sizes=fit(gltf.scene,busGroup,6.10,'z');
    if(!sizes){busFailed=true;return;}
    // Keep the authored windows blue, but let passengers see the road.
    const glazed=new Set();
    gltf.scene.traverse(node=>{
      if(!node.isMesh)return;
      for(const material of Array.isArray(node.material)?node.material:[node.material]){
        if(material?.name!=='Windows'||glazed.has(material))continue;
        glazed.add(material);material.transparent=true;material.opacity=.22;material.depthWrite=false;
      }
    });
    busModel=true;
    seatY=Math.min(.27,Math.max(.12,sizes.height*.09));
    seatX=-Math.min(.57,sizes.halfX*.53);seatZ=sizes.halfZ*.49;
  },undefined,()=>{busFailed=true;});
  loader?.load(HOME_ASSETS.house,gltf=>{
    const sizes=fit(gltf.scene,outsideHouse,10.4,'x');
    if(!sizes)return;
    houseEntry=spot(plan.exterior.x,plan.exterior.z+sizes.halfZ+.45);
    houseModel=true;
    const x=plan.exterior.x,z=plan.exterior.z;
    collisionBoxes.push({x,z,halfX:Math.max(.7,sizes.halfX-.15),halfZ:Math.max(.7,sizes.halfZ-.18)});
    label(homeGroup,'EV',houseEntry.x,1.95,houseEntry.z-.17,.80,.34);
  },undefined,()=>{});
  function isHomePosition(position){
    return !!position&&Math.abs(position.x-plan.inside.x)<HOME_ZONE&&Math.abs(position.z-plan.inside.z)<4.95;
  }
  function waypoint(position,opts){
    if(state.phase==='riding')return {label:'OTOBÜS YOLDA',action:null};
    if(busy)return {label:HOME_ACTIONS[busy.key].hint+'…',action:null};
    const from=dist(position,plan.stationStop)<2.8?'station':dist(position,plan.homeStop)<2.8?'home':null;
    if(from){
      if(state.from===from&&state.phase==='ready')return {label:'OTOBÜSE BİN',action:'board'};
      if(state.from===from&&state.phase==='approach')return {label:'OTOBÜS YAKLAŞIYOR…',action:null};
      if(!busModel)return {label:busFailed?'OTOBÜS ŞU ANDA HİZMET DIŞI':'OTOBÜS YÜKLENİYOR…',action:null};
      if(from==='station'&&!opts.night)return {label:'EVE GİDEN OTOBÜS GECE ÇALIŞIR',action:null};
      if(from==='station'&&!opts.closed)return {label:'ÖNCE DÜKKÂNI KAPAT',action:null};
      return {label:from==='home'?'İSTASYON OTOBÜSÜNÜ BEKLE':'EVE GİDEN OTOBÜSÜ BEKLE',action:'call',from};
    }
    if(houseModel&&dist(position,houseEntry)<1.55)return {label:'EVE GİR',action:'enter'};
    if(!isHomePosition(position))return null;
    if(dist(position,exitInside)<1.12)return {label:'EVDEN ÇIK',action:'exit'};
    const nearest=stations.filter(s=>dist(position,s.point)<s.reach).sort((a,b)=>dist(position,a.point)-dist(position,b.point))[0];
    if(!nearest)return null;
    const key=nearest.key;
    if(key==='sleep'&&!opts.night)return {label:'UYUMAK İÇİN GECEYİ BEKLE',action:null};
    return {label:HOME_ACTIONS[key].label,action:key};
  }
  function prompt(position,opts={}){
    const action=waypoint(position,opts);
    return action?(action.action?'[ E ] ':'')+action.label:'';
  }
  function use(position,opts={}){
    const action=waypoint(position,opts);
    if(!action)return false;
    if(!action.action)return true;
    const kind=action.action;
    if(kind==='call'){
      const status=startHomeBus(state,action.from,{night:opts.night,closed:opts.closed,modelReady:busModel});
      if(status==='waiting'){sound('button');notice('Durakta bekliyorsun. Otobüs yolda.');}
    }else if(kind==='board'){
      if(boardHomeBus(state,true)){sound('accept');notice('Otobüse bindin.');}
    }else if(kind==='enter'){
      teleport({...entryInside,yaw:0},{riding:false});sound('doorOpen');notice('Evin: yatak, yemek, su, tuvalet ve lavabo kullanılabilir.');
    }else if(kind==='exit'){
      teleport({...houseEntry,z:houseEntry.z+.48,yaw:Math.PI},{riding:false});sound('doorOpen');
      notice('İstasyona dönmek için yolun karşısındaki ev durağına git.');
    }else{
      busy={key:kind,time:0};
      sound(kind==='wash'?'slideStart':kind==='sleep'?'accept':'button');
    }
    return true;
  }
  function finishAction(key){
    if(key==='sleep'){
      if(onSleep()===false){notice('Şu anda uyuyamazsın.');return;}
      applyHomeAction(needs,key);
      notice('Uyudun. Enerjin doldu.');
    }else{
      applyHomeAction(needs,key);
      const info={eat:'Yemek yedin. Açlığın geçti.',drink:'Su içtin. Susuzluğun geçti.',
        toilet:'Tuvaleti kullandın. Şimdi ellerini yıka.',wash:'Ellerini yıkadın.'};
      notice(info[key]);sound(key==='toilet'?'slideEnd':'accept');
    }
  }
  function ridePose(t){
    curve.getPointAt(clamp(t,0,1),point);
    curve.getTangentAt(clamp(t,.005,.995),dir);
    const yaw=Math.atan2(dir.x,dir.z);
    busGroup.position.copy(point);
    busGroup.rotation.y=yaw;
    if(state.phase==='riding'){
      busGroup.updateMatrixWorld(true);
      busGroup.localToWorld(seat.set(seatX,seatY,seatZ));
      teleport({x:seat.x,y:seat.y,z:seat.z,yaw:yaw+Math.PI},{riding:true});
    }
  }
  function changePhase(){
    busPhase=state.phase;
    if(state.phase==='idle'){busGroup.visible=false;curve=null;return;}
    if(state.phase==='approach'||state.phase==='riding'){
      curve=new THREE.CatmullRomCurve3(busPath(plan,state.from,state.phase==='riding').map(p=>new THREE.Vector3(p.x,0,p.z)),
        false,'centripetal');
      busGroup.visible=true;ridePose(0);
    }else{
      busGroup.rotation.y=state.from==='station'?-Math.PI/2:Math.PI/2;
      busGroup.position.set(state.from==='station'?plan.stationStop.x:plan.homeStop.x,0,
        plan.roadZ+(state.from==='station'?-4.8:4.8));
    }
  }
  function tick(seconds,position){
    const dt=clamp(Number.isFinite(seconds)?seconds:0,0,.25);
    needs.energy=Math.max(0,needs.energy-dt*.09);
    needs.food=Math.max(0,needs.food-dt*.13);
    needs.water=Math.max(0,needs.water-dt*.19);
    needs.toilet=Math.min(100,needs.toilet+dt*.12);
    if(busy){
      if(position&&!isHomePosition(position)){busy=null;stream.visible=false;}
      else{
        busy.time+=dt;stream.visible=busy.key==='wash';
        if(busy.time>=HOME_ACTIONS[busy.key].duration){
          const key=busy.key;busy=null;stream.visible=false;finishAction(key);
        }
      }
    }
    if(busPhase!==state.phase)changePhase();
    if(curve&&state.phase==='approach'){
      const progress=state.elapsed/HOME_DURATIONS.approach;
      ridePose(1-(1-progress)**1.50);
    }else if(curve&&state.phase==='riding'){
      const progress=state.elapsed/HOME_DURATIONS.ride;
      ridePose(.18*progress+.82*ease(progress));
    }
    const event=stepHomeBus(state,dt);
    if(event?.event==='ready'){
      changePhase();notice('Otobüs durakta. Binmek için E / KULLAN.');
    }else if(event?.event==='arrived'){
      const landing=event.from==='station'?plan.homeArrival:plan.stationArrival;
      teleport({...landing,yaw:0},{riding:false});
      changePhase();
      notice(event.from==='station'?'Eve geldin. Patikadan eve doğru yürü.':'İstasyona geldin. Yaya geçidinden geç.');
    }else if(event?.event==='missed'){
      changePhase();notice('Otobüs ayrıldı. Bir sonrakini bekleyebilirsin.');
    }
  }
  function checkpoint(position){
    const save=state.phase==='riding'?idleCheckpoint(state.from):position;
    return {x:save.x,y:save.y??0,z:save.z};
  }
  return {
    tick,prompt,use,checkpoint,isHomePosition,
    get stage(){return state.phase;},
    isBedPosition(position){return dist(position,stations[0].point)<=1.42&&isHomePosition(position);},
    get riding(){return state.phase==='riding';},
    get needs(){return {...needs};},
    setNeeds(raw){needs=normalizeHomeNeeds(raw);},
    get action(){return busy?.key||null;},
    get points(){return {stationStop:{...plan.stationStop},homeStop:{...plan.homeStop},exterior:{...plan.exterior},
      entry:{...houseEntry},interior:{...entryInside},exit:{...exitInside},
      stations:Object.fromEntries(stations.map(s=>[s.key,{...s.point}]))};},
  };
}
