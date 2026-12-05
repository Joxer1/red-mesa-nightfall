export const HOME_ASSETS=Object.freeze({
  bus:'./assets/station-home/replacement-bus.glb',
  house:'./assets/station-home/kenney-house.glb',
});
export const HOME_DURATIONS=Object.freeze({approach:4.8,board:24,ride:21});
const SLEEP_ACTION={duration:6.9,label:'YATAĞA UZAN',hint:'UYKU'};
export const HOME_SLEEP={lying:1.62,black:2.60,morning:3.38,reopen:3.83,open:4.56,stand:5.18,duration:6.90};
export function sleepFrame(time){
  const t=clamp(Number.isFinite(time)?time:0,0,HOME_SLEEP.duration);
  const lying=t<HOME_SLEEP.lying?ease(t/HOME_SLEEP.lying):
    t<HOME_SLEEP.stand?1:1-ease((t-HOME_SLEEP.stand)/(HOME_SLEEP.duration-HOME_SLEEP.stand));
  const blink=t<HOME_SLEEP.lying?0:t<HOME_SLEEP.black?ease((t-HOME_SLEEP.lying)/(HOME_SLEEP.black-HOME_SLEEP.lying)):
    t<HOME_SLEEP.reopen?1:1-ease( clamp((t-HOME_SLEEP.reopen)/(HOME_SLEEP.open-HOME_SLEEP.reopen),0,1) );
  return {lying,blink,morning:t>=HOME_SLEEP.morning};
}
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
  const stationX=west-10,homeX=west-171;
  const stationStop=spot(stationX,roadZ-7.1),homeStop=spot(homeX,roadZ+7.1);
  const stationArrival=spot(stationX-2.5,roadZ+6.35),homeArrival=spot(homeX+3.1,roadZ-6.35);
  const exterior=spot(homeX,roadZ-25),inside=spot(homeX,roadZ-25);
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
const ROOM_X=.73,ROOM_Z=.60;
const DOOR_WIDTH=1.30,DOOR_HEIGHT=2.25,FRONT_Z=2.752;
const HOME_ZONE=4.45;
const ANGLE_DELTA=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
function splitOpeningPolygon(poly,plane){
  const outside=[],inside=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length];
    const da=plane(a.coordinates),db=plane(b.coordinates);
    (da>=0?inside:outside).push(a);
    if((da>=0)===(db>=0))continue;
    const t=da/(da-db),blend=(x,y)=>x.map((v,i)=>v+(y[i]-v)*t);
    const split={coordinates:blend(a.coordinates,b.coordinates),attributes:blend(a.attributes,b.attributes)};
    inside.push(split);outside.push(split);
  }
  return {outside,inside};
}
// Preserve the original house shape, roof, windows and texture, cutting only
// the printed door and the wall immediately behind it to make a walkable hole.
function cutKenneyEntrance(THREE,house,source){
  house.updateWorldMatrix(true,true);
  const inverse=house.matrixWorld.clone().invert();
  const planes=[
    p=>p[0]+DOOR_WIDTH*.5,p=>DOOR_WIDTH*.5-p[0],
    p=>p[1]+.035,p=>DOOR_HEIGHT-p[1],
    p=>p[2]-(FRONT_Z-.42),p=>FRONT_Z+.52-p[2]
  ];
  source.traverse(mesh=>{
    const g=mesh.geometry,p=g?.attributes?.position;
    if(!mesh.isMesh||!p)return;
    const worldToHome=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    const v=new THREE.Vector3(),out={position:[],normal:[],uv:[]};
    const n=g.attributes.normal,u=g.attributes.uv;
    const point=i=>{
      const xyz=[p.getX(i),p.getY(i),p.getZ(i)];
      v.fromArray(xyz).applyMatrix4(worldToHome);
      return {coordinates:v.toArray(),attributes:[...xyz,n?.getX(i)??0,n?.getY(i)??1,n?.getZ(i)??0,u?.getX(i)??0,u?.getY(i)??0]};
    };
    const emit=poly=>{
      for(let i=1;i+1<poly.length;i++){
        for(const {attributes:a} of [poly[0],poly[i],poly[i+1]]){
          out.position.push(...a.slice(0,3));out.normal.push(...a.slice(3,6));out.uv.push(...a.slice(6,8));
        }
      }
    };
    const index=g.index,count=index?.count??p.count;
    for(let i=0;i+2<count;i+=3){
      let remaining=[0,1,2].map(k=>point(index?index.getX(i+k):i+k));
      for(const plane of planes){
        if(remaining.length<3)break;
        const {outside,inside}=splitOpeningPolygon(remaining,plane);
        emit(outside);remaining=inside;
      }
    }
    const modified=new THREE.BufferGeometry();
    for(const [key,array] of Object.entries(out))
      modified.setAttribute(key,new THREE.Float32BufferAttribute(array,key==='uv'?2:3));
    modified.computeBoundingSphere();mesh.geometry=modified;
  });
}
function busPath(plan,from,ride){
  const {roadZ,stationStop,homeStop,stationArrival,homeArrival}=plan;
  if(from==='station')return ride?
    [spot(stationStop.x,roadZ-4.8),spot(stationStop.x-9,roadZ-2),spot(homeArrival.x+18,roadZ-2),spot(homeArrival.x+5,roadZ-3.2),spot(homeArrival.x,roadZ-4.8)]:
    [spot(stationStop.x+34,roadZ-2),spot(stationStop.x+10,roadZ-2),spot(stationStop.x+4.5,roadZ-4.3),spot(stationStop.x,roadZ-4.8)];
  return ride?
    [spot(homeStop.x,roadZ+4.8),spot(homeStop.x+9,roadZ+2),spot(stationArrival.x-19,roadZ+2),spot(stationArrival.x-6,roadZ+3.2),spot(stationArrival.x,roadZ+4.8)]:
    [spot(homeStop.x-34,roadZ+2),spot(homeStop.x-10,roadZ+2),spot(homeStop.x-5,roadZ+4.3),spot(homeStop.x,roadZ+4.8)];
}

export function createStationHome({THREE,root,loader,layout,collisionBoxes=[],mobile=false,
    notice=()=>{},teleport=()=>{},onSleep=()=>{},actorId=()=>'local',onlineRoom=()=>false,guest=()=>false,requestBus=()=>{},sound=()=>{},getPlayerView=()=>null}){
  const plan=homePlan(layout),state=homeTravelState();
  const homeGroup=new THREE.Group();homeGroup.name='RED MESA bus stops and playable home';root.add(homeGroup);
  const busGroup=new THREE.Group();busGroup.name='Grab3D village minibus';homeGroup.add(busGroup);
  busGroup.visible=false;
  const cabinLamp=new THREE.PointLight(0xffdeb5,mobile?4.2:5.0,4.8,2);
  cabinLamp.position.set(.04,2.47,.56);busGroup.add(cabinLamp);
  const roadLamp=new THREE.SpotLight(0xffeed2,mobile?28:40,33,Math.PI*.19,.58,1.68);
  roadLamp.position.set(0,.65,2.97);roadLamp.target.position.set(0,.05,14);busGroup.add(roadLamp,roadLamp.target);
  const outsideHouse=new THREE.Group();outsideHouse.name='Kenney village house';
  outsideHouse.position.set(plan.exterior.x,0,plan.exterior.z);homeGroup.add(outsideHouse);
  const interior=new THREE.Group();interior.name='Playable village house interior';
  interior.position.set(plan.inside.x,0,plan.inside.z);interior.scale.set(ROOM_X,1,ROOM_Z);homeGroup.add(interior);
  const mats=new Map(),boxGeos=new Map(),signTextures=new Map();
  const idleCheckpoint=(from)=>from==='home'?plan.homeStop:plan.stationStop;
  let busModel=false,busFailed=false,houseModel=false,busy=null,needs=normalizeHomeNeeds();
  const houseEntry=spot(plan.exterior.x,plan.exterior.z+FRONT_Z+.58);
  let enteredHome=false,arrivedAtVillage=false;
  let busPhase='',curve=null,seatY=1.79,seatX=-.62,seatZ=.10,rideCamera=null,sleepCamera=null;
  const wheels=[];
  let wheelRadius=.4,previousDistance=0,departing=null,boardingView=null;
  const dir=new THREE.Vector3(),point=new THREE.Vector3(),seat=new THREE.Vector3();
  const doorPosition=spot(plan.exterior.x,plan.exterior.z+FRONT_Z);
  const doorPivot=new THREE.Group();doorPivot.name='Hinged village house door';
  doorPivot.position.set(-DOOR_WIDTH/2,0,FRONT_Z+.028);outsideHouse.add(doorPivot);
  doorPivot.visible=false;
  const doorBlock={x:doorPosition.x,z:doorPosition.z-.01,halfX:DOOR_WIDTH*.5+.045,halfZ:.12};
  let doorClosed=true,doorAngle=0;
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
  function transitSign(group,north,name,y,yaw){
    if(typeof document==='undefined')return;
    const key='route-'+name;
    let map=signTextures.get(key);
    if(!map){
      const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=144;
      const g=canvas.getContext('2d');
      if(!g)return;
      const accent=north?'#ffba62':'#aed2af';
      g.fillStyle='#182c32';g.fillRect(0,0,1024,144);
      g.fillStyle=accent;g.fillRect(0,0,122,144);
      g.textAlign='center';g.fillStyle='#182c32';g.font='bold 25px sans-serif';g.fillText('HAT',60,47);
      g.font='bold 60px sans-serif';g.fillText('01',60,109);
      g.textAlign='left';g.fillStyle='#fff6de';g.font='bold 53px sans-serif';g.fillText(name,151,65);
      g.fillStyle=accent;g.font='31px sans-serif';g.fillText(north?'Köy Meydanı yönü':'Red Mesa İstasyonu yönü',153,116);
      // Front-view bus pictogram, cut-out windscreen and headlights.
      g.fillStyle=accent;g.beginPath();g.roundRect(914,24,72,86,13);g.fill();
      g.fillRect(920,103,12,15);g.fillRect(968,103,12,15);
      g.fillStyle='#182c32';g.fillRect(923,36,54,36);g.fillRect(923,87,11,8);g.fillRect(966,87,11,8);
      map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;signTextures.set(key,map);
    }
    const panel=new THREE.Mesh(new THREE.PlaneGeometry(4.9,.69),new THREE.MeshBasicMaterial({map}));
    panel.position.set(0,y,1.48+(yaw===0?.09:-.09));panel.rotation.y=yaw;group.add(panel);
  }
  function shelter(at,north,stopName){
    const group=new THREE.Group();group.position.set(at.x,0,at.z);group.rotation.y=north?0:Math.PI;homeGroup.add(group);
    box(group,0,.002,0,8.05,.08,3.35,0x9c8871);
    const frame=north?0x24484e:0x81583c;
    if(north){
      // A shallow barrel vault runs across the platform, open at both ends.
      const profile=new THREE.Shape();
      profile.moveTo(-1.65,2.87);profile.quadraticCurveTo(0,4.03,1.65,2.87);
      profile.lineTo(1.65,2.76);profile.quadraticCurveTo(0,3.92,-1.65,2.76);profile.closePath();
      const vault=new THREE.Mesh(new THREE.ExtrudeGeometry(profile,{depth:7.96,bevelEnabled:false,curveSegments:12}),mat(0x42777a));
      vault.rotation.y=Math.PI/2;vault.position.x=-3.98;group.add(vault);
      for(const z of [-1.64,1.64]){
        const edge=box(group,0,2.84,z,8.02,.095,.10,0xf1aa54);
        edge.material=new THREE.MeshBasicMaterial({color:0xe1a253});
      }
    }else{
      for(const side of [-1,1]){
        const roof=box(group,0,3.04,side*.76,7.96,.16,1.76,0x9f553e);
        roof.rotation.x=side*.32;
      }
      box(group,0,3.34,0,8.03,.12,.19,0x653e34);
    }
    box(group,0,.67,-1.42,7.26,.24,.083,frame);
    const glass=new THREE.MeshStandardMaterial({color:0x76999b,transparent:true,opacity:.38,roughness:.26,depthWrite:false});
    for(const x of [-2.48,0,2.48]){
      const pane=new THREE.Mesh(new THREE.BoxGeometry(2.37,1.84,.045),glass);
      pane.position.set(x,1.69,-1.42);group.add(pane);
    }
    for(const x of [-3.63,-1.21,1.21,3.63])box(group,x,1.30,-1.42,.13,2.6,.13,0x3e4c47);
    for(const x of [-3.63,3.63]){
      const top=north?3.04:2.93;
      box(group,x,top/2,1.03,.14,top,.14,frame);
      if(north){
        const sidePane=new THREE.Mesh(new THREE.BoxGeometry(.055,1.37,1.55),glass);
        sidePane.position.set(x,1.52,-.52);group.add(sidePane);
      }else{
        for(const y of [.70,1.00,1.30])box(group,x,y,-.52,.10,.12,1.55,frame);
      }
      collisionBoxes.push({x:at.x+x*(north?1:-1),z:at.z-.52*(north?1:-1),halfX:.08,halfZ:.78});
    }
    for(const x of [-2.06,2.06]){
      box(group,x,.48,-.89,2.68,.105,.53,0x995a3f);
      box(group,x,.78,-1.10,2.68,.33,.077,0x815845);
      for(const off of [-1.03,1.03])box(group,x+off,.24,-.93,.12,.46,.13,0x414844);
    }
    box(group,4.18,1.14,.47,.12,2.34,.12,0x425b50);
    const headerY=north?2.57:2.52;
    box(group,0,headerY,1.48,5.05,.77,.12,frame);
    for(const face of [1,-1]){
      const yaw=face===1?0:Math.PI;
      transitSign(group,north,stopName,headerY,yaw);
      label(group,'HAT 01',4.18,2.16,.47+.08*face,1.28,.46,yaw);
    }
    for(const x of [-2.5,2.5]){
      const strip=box(group,x,2.57,-1.30,2.22,.055,.08,0xffd489);
      strip.material=new THREE.MeshBasicMaterial({color:0xffdda0});
    }
    const curb=box(group,0,.051,1.52,7.88,.018,.16,0xd4aa60);
    curb.material=mat(north?0xf0b760:0xc4bd92);
    const bulb=new THREE.Mesh(new THREE.BoxGeometry(1.45,.044,.16),new THREE.MeshBasicMaterial({color:0xffd584}));
    bulb.position.set(0,2.606,.63);group.add(bulb);
    const stopLamp=new THREE.PointLight(0xffdda7,11,9,2);
    stopLamp.position.set(0,2.42,.65);group.add(stopLamp);
    const y=at.z+(north?-1.42:1.42);
    collisionBoxes.push({x:at.x,z:y,halfX:3.65,halfZ:.10});
  }
  shelter(plan.stationStop,true,'RED MESA İSTASYONU');
  shelter(plan.homeStop,false,'KÖY MEYDANI');
  function crosswalk(x){
    for(let i=-3;i<=3;i++){
      box(homeGroup,x+i*.31,.019,plan.roadZ,.15,.008,7.35,0xd4cbb1);
    }
  }
  crosswalk(plan.stationStop.x-2.4);
  crosswalk(plan.homeStop.x+3.1);
  // Mark both alighting points and lead passengers to the crossing or porch.
  for(const [arrival,title,yaw] of [[plan.homeArrival,'KÖY  ·  EVLER',0],[plan.stationArrival,'RED MESA  ·  MARKET',Math.PI]]){
    const post=new THREE.Group();post.position.set(arrival.x+2,0,arrival.z);post.rotation.y=yaw;homeGroup.add(post);
    box(post,0,1.05,0,.11,2.10,.11,0x475d55);
    label(post,title,0,1.96,.07,1.78,.42);
  }
  // Walking path, separate from asphalt lanes and bus pull-outs.
  box(homeGroup,plan.exterior.x,.010,plan.exterior.z+10.23,2.15,.04,15.30,0xa08b72);
  box(outsideHouse,0,.045,FRONT_Z+.42,1.74,.07,.82,0xb28f6a);
  // Sheltered entry and a fenced front garden around the original Kenney house.
  const porchZ=FRONT_Z+1.08;
  box(outsideHouse,0,2.66,porchZ,3.7,.18,2.24,0x435950);
  for(const x of [-1.63,1.63]){
    box(outsideHouse,x,1.33,porchZ+.9,.15,2.66,.15,0x9a7353);
    box(outsideHouse,x*1.67,.26,porchZ,1.34,.43,.59,0xa26249);
    for(const dx of [-.39,0,.39]){
      const shrub=new THREE.Mesh(new THREE.IcosahedronGeometry(.36,0),mat(dx===0?0x84915d:0x607a54));
      shrub.position.set(x*1.67+dx,.56,porchZ);outsideHouse.add(shrub);
    }
  }
  for(const side of [-1,1]){
    for(let i=0;i<6;i++)box(outsideHouse,side*(1.52+i*.79),.43,7.3,.11,.86,.12,0xbcb191);
    for(const y of [.34,.68])box(outsideHouse,side*3.5,y,7.3,4.05,.09,.09,0x928975);
    collisionBoxes.push({x:plan.exterior.x+side*3.5,z:plan.exterior.z+7.3,halfX:2.03,halfZ:.08});
  }
  const porchLamp=new THREE.PointLight(0xffcd86,9,7,2);porchLamp.position.set(.98,2.04,FRONT_Z+.58);outsideHouse.add(porchLamp);
  const globe=box(outsideHouse,.98,2.08,FRONT_Z+.36,.18,.32,.18,0xffdb99);
  globe.material=new THREE.MeshBasicMaterial({color:0xffdb99});
  for(const x of [-DOOR_WIDTH*.5-.076,DOOR_WIDTH*.5+.076])
    box(outsideHouse,x,DOOR_HEIGHT*.5,FRONT_Z+.024,.145,DOOR_HEIGHT+.075,.18,0x574734);
  box(outsideHouse,0,DOOR_HEIGHT+.055,FRONT_Z+.023,DOOR_WIDTH+.30,.13,.185,0x574734);
  box(doorPivot,DOOR_WIDTH*.5,DOOR_HEIGHT*.5,0,DOOR_WIDTH-.040,DOOR_HEIGHT-.064,.085,0x79604a);
  for(const x of [.25,.64,1.02])box(doorPivot,x,DOOR_HEIGHT*.52,.045,.025,DOOR_HEIGHT-.17,.024,0x69533e);
  for(const y of [.28,1.88])box(doorPivot,DOOR_WIDTH*.50,y,.048,DOOR_WIDTH-.10,.045,.024,0x514633);
  for(const z of [-.064,.064])box(doorPivot,DOOR_WIDTH-.20,1.02,z,.144,.059,.083,0xd5a76b);
  label(doorPivot,'EV',DOOR_WIDTH*.50,1.66,.054,.56,.29);

  const roomWalls=0xd4c6a3,trim=0x527769,oak=0x815a45,tile=0xabbcaa,ceramic=0xe8e4d4,metal=0x52676a;
  function solid(px,py,pz,w,h,d,c){
    const mesh=box(interior,px,py,pz,w,h,d,c);
    collisionBoxes.push({x:plan.inside.x+px*ROOM_X,z:plan.inside.z+pz*ROOM_Z,halfX:w/2*ROOM_X,halfZ:d/2*ROOM_Z});
    return mesh;
  }
  box(interior,0,-.074,0,12,.19,9.1,0x87644c);
  box(interior,4.20,.026,-1.63,3.03,.009,4.45,tile);
  box(interior,0,2.79,0,12,.16,9.1,0xb9af96);
  solid(0,1.37,-4.50,12,2.74,.17,roomWalls);
  solid(-5.93,1.37,0,.17,2.74,9,roomWalls);
  solid(5.93,1.37,0,.17,2.74,9,roomWalls);
  const openingRoom=DOOR_WIDTH/ROOM_X;
  const span=(12-openingRoom)*.5;
  for(const x of [-(openingRoom+span)*.5,(openingRoom+span)*.5])
    solid(x,1.37,4.50,span,2.74,.17,roomWalls);
  box(interior,0,(DOOR_HEIGHT+2.74)*.5,4.50,openingRoom,2.74-DOOR_HEIGHT,.17,roomWalls);
  solid(2.61,1.30,-2.32,.12,2.60,4.38,trim);
  solid(4.98,1.30,1.15,1.91,2.60,.11,trim);
  label(interior,'ÇIKIŞ',0,2.42,4.357,1.38,.30,Math.PI);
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
  // Woven runner and a framed sunset above the bed.
  for(const z of [1.22,1.31,2.15,2.24])box(interior,.3,.047,z,3.20,.008,.043,0xc49969);
  box(interior,-3.93,1.86,-4.38,2.28,.92,.08,oak);
  box(interior,-3.93,1.87,-4.32,2.10,.76,.04,0xc89678);
  const sun=cylinder(interior,-3.5,1.99,-4.28,.15,.025,0xf7ce90,16);sun.rotation.x=Math.PI/2;
  box(interior,-3.93,1.59,-4.27,2.1,.17,.03,0x63776b);
  const worldSpot=(x,z)=>spot(plan.inside.x+x*ROOM_X,plan.inside.z+z*ROOM_Z);
  const entryInside=worldSpot(0,3.05),exitInside=worldSpot(0,3.64);
  const pillow=worldSpot(-3.93,-2.70);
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
    return {halfZ:dimensions.z*k*.5,halfX:dimensions.x*k*.5,height:dimensions.y*k,k};
  }
  loader?.load(HOME_ASSETS.bus,gltf=>{
    const sizes=fit(gltf.scene,busGroup,6.10,'z');
    if(!sizes){busFailed=true;return;}
    gltf.scene.traverse(node=>{if(node.name.startsWith('minibus_wheel_'))wheels.push(node);});
    wheelRadius=.4*sizes.k;
    busModel=true;
    // Measured through authored driver/passenger geometry. Keep this point in
    // the minibus local frame; every turn transforms it with its chassis.
    seatX=-.62*sizes.k;seatY=1.79*sizes.k;seatZ=.10*sizes.k;
  },undefined,()=>{busFailed=true;});
  loader?.load(HOME_ASSETS.house,gltf=>{
    const sizes=fit(gltf.scene,outsideHouse,10.4,'x');
    if(!sizes)return;
    cutKenneyEntrance(THREE,outsideHouse,gltf.scene);
    houseModel=true;doorPivot.visible=true;
    collisionBoxes.push(doorBlock);
  },undefined,()=>{});
  function isHomePosition(position){
    return !!position&&Math.abs(position.x-plan.inside.x)<HOME_ZONE&&Math.abs(position.z-plan.inside.z)<2.95;
  }
  const riders=[null,null,null,null];
  let trip=0;
  const seated=()=>riders.includes(actorId());
  function stopAt(position){
    for(const [name,stop] of [['station',plan.stationStop],['home',plan.homeStop]])
      if(Math.abs(position.x-stop.x)<=4.85&&Math.abs(position.z-stop.z)<=2.8)return name;
    return null;
  }
  function busAction(kind,id,position,opts,expectedTrip){
    const from=stopAt(position);
    if(!from||departing||expectedTrip!==trip)return false;
    if(kind==='call'){
      if(startHomeBus(state,from,{...opts,modelReady:busModel})!=='waiting')return false;
      trip++;riders.fill(null);return true;
    }
    if(kind!=='board'||state.phase!=='ready'||state.from!==from||riders.includes(id))return false;
    const slot=riders.indexOf(null);
    if(slot<0)return false;
    if(!riders.some(Boolean)&&onlineRoom())state.elapsed=HOME_DURATIONS.board-8;
    riders[slot]=id;
    if(!onlineRoom())boardHomeBus(state,true);
    return true;
  }
  function seatPosition(id,out){
    const slot=riders.indexOf(id);
    if(slot<0)return null;
    return busGroup.localToWorld(out.set(slot%2?-seatX:seatX,seatY,seatZ-(slot>>1)*.92));
  }
  function land(from){
    const landing=from==='station'?plan.homeArrival:plan.stationArrival;
    teleport({...landing,yaw:0},{riding:false});
    arrivedAtVillage=from==='station';enteredHome=false;rideCamera=null;
    notice(from==='station'?'Eve geldin. Patikadan eve doğru yürü.':'İstasyona geldin. Yaya geçidinden geç.');
  }
  function syncBus(packet){
    if(!packet||!Array.isArray(packet.riders))return;
    const wasSeated=seated(),oldFrom=state.from;
    if(wasSeated&&!packet.riders.includes(actorId())&&oldFrom)land(oldFrom);
    const changed=packet.trip!==trip||packet.phase!==state.phase;
    trip=packet.trip;
    Object.assign(state,{phase:packet.phase,from:packet.from,elapsed:packet.elapsed});
    for(let i=0;i<4;i++)riders[i]=packet.riders[i]||null;
    if(packet.departure){
      const d=packet.departure;
      if(!departing||changed){
        busGroup.position.set(d.x,0,d.z);busGroup.visible=true;depart(d.from);
      }
      departing.time=d.time;
    }else if(changed||departing){departing=null;changePhase();}
  }
  function resetBus(){
    if(seated()&&state.from)teleport({...idleCheckpoint(state.from),yaw:0},{riding:false});
    riders.fill(null);departing=null;boardingView=null;trip=0;
    Object.assign(state,homeTravelState());changePhase();
  }
  function waypoint(position,opts){
    if(seated())return {label:'MİNİBÜSTESİN',action:null};
    if(busy)return {label:HOME_ACTIONS[busy.key].hint+'…',action:null};
    const from=stopAt(position);
    if(from){
      if(departing)return {label:'MİNİBÜS DURAKTAN AYRILIYOR…',action:null};
      if(state.from===from&&state.phase==='ready')return {label:'OTOBÜSE BİN',action:'board'};
      if(state.from===from&&state.phase==='approach')return {label:'OTOBÜS YAKLAŞIYOR…',action:null};
      if(state.phase!=='idle')return {label:'MİNİBÜS SEFERDE',action:null};
      if(!busModel)return {label:busFailed?'OTOBÜS ŞU ANDA HİZMET DIŞI':'OTOBÜS YÜKLENİYOR…',action:null};
      if(from==='station'&&!opts.night)return {label:'EVE GİDEN OTOBÜS GECE ÇALIŞIR',action:null};
      if(from==='station'&&!opts.closed)return {label:'ÖNCE DÜKKÂNI KAPAT',action:null};
      return {label:from==='home'?'İSTASYON OTOBÜSÜNÜ BEKLE':'EVE GİDEN OTOBÜSÜ BEKLE',action:'call',from};
    }
    if(houseModel&&dist(position,doorPosition)<1.56)
      return {label:doorClosed?'KAPIYI AÇ':'KAPIYI KAPAT',action:'door'};
    if(!isHomePosition(position))return null;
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
    if(kind==='call'||kind==='board'){
      if(kind==='board'){
        const view=getPlayerView()||{};
        boardingView={eye:new THREE.Vector3(position.x,(position.y||0)+1.66,position.z),yaw:view.yaw||0,pitch:view.pitch||0};
      }
      if(guest())requestBus(kind,trip);
      else busAction(kind,actorId(),position,opts,trip);
      sound(kind==='board'?'accept':'button');
    }else if(kind==='door'){
      if(!doorClosed&&Math.abs(position.x-doorPosition.x)<DOOR_WIDTH*.66&&Math.abs(position.z-doorPosition.z)<.54){
        notice('Kapıyı kapatmak için eşikten bir adım çekil.');return true;
      }
      doorClosed=!doorClosed;
      sound(doorClosed?'doorClose':'doorOpen');
      if(!doorClosed)notice('Kapı açılıyor. Yürüyerek içeri girebilirsin.');
    }else{
      busy={key:kind,time:0};
      if(kind==='sleep'){
        const view=getPlayerView()||{};
        busy.start=new THREE.Vector3(position.x,(position.y||0)+1.66,position.z);
        busy.yaw=Number.isFinite(view.yaw)?view.yaw:Math.PI/2;
        busy.pitch=Number.isFinite(view.pitch)?view.pitch:-.13;
        busy.changed=false;busy.wake=false;updateSleepCamera();
      }
      sound(kind==='wash'?'slideStart':kind==='sleep'?'accept':'button');
    }
    return true;
  }
  function updateSleepCamera(){
    const f=sleepFrame(busy.time),lying=f.lying;
    const worldEye=busy.start.clone().lerp(new THREE.Vector3(pillow.x,.93,pillow.z),lying);
    sleepCamera={position:worldEye,yaw:busy.yaw+ANGLE_DELTA(busy.yaw,Math.PI*.76)*lying,
      pitch:busy.pitch+(1.39-busy.pitch)*lying,roll:-.24*lying,blink:f.blink};
    if(f.morning&&!busy.changed){
      busy.changed=true;busy.wake=onSleep()!==false;
      if(busy.wake)applyHomeAction(needs,'sleep');
    }
  }
  function finishAction(key,previous){
    if(key==='sleep'){
      sleepCamera=null;
      notice(previous.wake?'Uyandın. Enerjin doldu.':'Şu anda uyuyamazsın.');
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
    const distance=t*curve.getLength();
    for(const wheel of wheels)wheel.rotation.x+=(distance-previousDistance)/wheelRadius;
    previousDistance=distance;
    busGroup.position.copy(point);
    busGroup.rotation.y=yaw;
    if(seated()){
      busGroup.updateMatrixWorld(true);
      seatPosition(actorId(),seat);
      const face=Math.atan2(-dir.x,-dir.z);
      const time=state.elapsed,remaining=HOME_DURATIONS.ride-time;
      let eye=seat,yaw=face,pitch=-.027,blink=0;
      if(!onlineRoom()&&time<1.2&&boardingView){
        const entry=ease(clamp((time-.38)/.44,0,1));
        eye=point.copy(boardingView.eye).lerp(seat,entry);
        yaw=boardingView.yaw+ANGLE_DELTA(boardingView.yaw,face)*entry;
        pitch=boardingView.pitch+(-.027-boardingView.pitch)*entry;
        blink=Math.min(ease(clamp(time/.38,0,1)),ease(clamp((1.2-time)/.38,0,1)));
      }else if(remaining<1.2){
        const at=state.from==='station'?plan.homeArrival:plan.stationArrival;
        const exit=ease(clamp((.82-remaining)/.44,0,1));
        eye=seat.lerp(point.set(at.x,1.66,at.z),exit);
        yaw=face+ANGLE_DELTA(face,0)*exit;
        blink=Math.min(ease(clamp((1.2-remaining)/.38,0,1)),ease(clamp(remaining/.38,0,1)));
      }
      rideCamera={position:eye.clone(),yaw,pitch,roll:0,blink};
      teleport({x:eye.x,y:eye.y-1.66,z:eye.z,yaw},{riding:true});
    }
  }
  function changePhase(){
    busPhase=state.phase;
    if(state.phase==='idle'){busGroup.visible=false;curve=null;rideCamera=null;return;}
    if(state.phase==='approach'||state.phase==='riding'){
      previousDistance=0;departing=null;
      curve=new THREE.CatmullRomCurve3(busPath(plan,state.from,state.phase==='riding').map(p=>new THREE.Vector3(p.x,0,p.z)),
        false,'centripetal');
      busGroup.visible=true;ridePose(0);
    }else{
      busGroup.visible=true;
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
    if(houseModel){
      const target=doorClosed?0:Math.PI*.52;
      doorAngle+=(target-doorAngle)*(1-Math.exp(-dt*8));
      doorPivot.rotation.y=-doorAngle;
      const index=collisionBoxes.indexOf(doorBlock);
      if(doorAngle>.94&&index>=0)collisionBoxes.splice(index,1);
      else if(doorAngle<=.94&&index<0)collisionBoxes.push(doorBlock);
    }
    if(busy){
      if(position&&!isHomePosition(position)){busy=null;stream.visible=false;sleepCamera=null;}
      else{
        busy.time+=dt;stream.visible=busy.key==='wash';
        if(busy.key==='sleep')updateSleepCamera();
        if(busy.time>=HOME_ACTIONS[busy.key].duration){
          const previous=busy;busy=null;stream.visible=false;finishAction(previous.key,previous);
        }
      }
    }
    if(departing&&state.phase==='idle'){
      departing.time+=dt;
      ridePose(ease(clamp(departing.time/5,0,1)));
      if(departing.time>=5){departing=null;changePhase();}
    }
    if(busPhase!==state.phase)changePhase();
    if(curve&&state.phase==='approach'){
      const progress=state.elapsed/HOME_DURATIONS.approach;
      ridePose(1-(1-clamp(progress,0,1))**1.50);
    }else if(curve&&state.phase==='riding'){
      const progress=clamp((state.elapsed-1.2)/(HOME_DURATIONS.ride-2.4),0,1);
      ridePose(ease(progress));
    }
    if(state.phase==='ready'&&seated()){
      const eye=seatPosition(actorId(),seat);
      const yaw=busGroup.rotation.y+Math.PI;
      rideCamera={position:eye.clone(),yaw,pitch:-.027,roll:0};
      teleport({x:eye.x,y:eye.y-1.66,z:eye.z,yaw},{riding:true});
    }
    if(guest()){
      if(state.phase!=='idle')state.elapsed=Math.min(state.elapsed+dt,HOME_DURATIONS[state.phase==='ready'?'board':state.phase==='riding'?'ride':'approach']);
      return;
    }
    if(state.phase==='ready'&&riders.some(Boolean)&&state.elapsed+dt>=HOME_DURATIONS.board){
      boardHomeBus(state,true);changePhase();return;
    }
    const event=stepHomeBus(state,dt);
    if(event?.event==='ready'){
      changePhase();notice('Otobüs durakta. Binmek için E / KULLAN.');
    }else if(event?.event==='arrived'){
      if(seated())land(event.from);
      riders.fill(null);depart(event.from);
    }else if(event?.event==='missed'){
      depart(event.from);notice('Otobüs ayrıldı. Bir sonrakini bekleyebilirsin.');
    }
  }
  function depart(from){
    const start=busGroup.position.clone(),sign=from==='station'?-1:1;
    const end=start.clone();end.x+=sign*42;end.z=plan.roadZ+sign*2;
    const middle=start.clone();middle.x+=sign*9;middle.z=end.z;
    curve=new THREE.CatmullRomCurve3([start,middle,end]);
    previousDistance=0;departing={time:0,x:start.x,z:start.z,from};busPhase='idle';rideCamera=null;boardingView=null;
  }
  function routeHint(position,yaw,opts){
    if(busy||seated())return '';
    const village=dist(position,plan.homeStop)<dist(position,plan.stationStop);
    if(isHomePosition(position)){
      if(position.z<doorPosition.z-.25)enteredHome=true;
      return '';
    }
    if(!village)enteredHome=false;
    let target,title;
    if(village&&!enteredHome&&(opts.night||arrivedAtVillage)&&state.from!=='home'){
      target=houseEntry;title='Evin kapısı';
    }else if(village){
      target=plan.homeStop;title='İstasyon minibüsü';
    }else if(opts.night&&opts.closed){
      target=plan.stationStop;title='Eve giden minibüs';
    }else return '';
    const dx=target.x-position.x,dz=target.z-position.z;
    const distance=Math.hypot(dx,dz);
    if(distance<(target===houseEntry?1.6:3))return '';
    const angle=Math.atan2(dx*Math.cos(yaw)-dz*Math.sin(yaw),-dx*Math.sin(yaw)-dz*Math.cos(yaw));
    const arrow=['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(angle/(Math.PI/4))+8)%8];
    return arrow+'  '+title+' · '+Math.round(distance)+' m';
  }
  function checkpoint(position){
    const save=seated()?idleCheckpoint(state.from):position;
    return {x:save.x,y:save.y??0,z:save.z};
  }
  return {
    tick,prompt,use,checkpoint,isHomePosition,routeHint,
    busAction,syncBus,resetBus,seatPosition,
    snapshotBus(){return {...state,trip,riders:[...riders],departure:departing?{...departing}:null};},
    releaseRider(id){const slot=riders.indexOf(id);if(slot>=0)riders[slot]=null;},
    get stage(){return state.phase;},
    isBedPosition(position){return dist(position,stations[0].point)<=1.42&&isHomePosition(position);},
    get riding(){return seated();},
    get sleeping(){return busy?.key==='sleep';},
    get rideCamera(){return rideCamera;},
    get sleepCamera(){return sleepCamera;},
    get houseDoorOpen(){return !doorClosed;},
    get needs(){return {...needs};},
    setNeeds(raw){needs=normalizeHomeNeeds(raw);},
    get action(){return busy?.key||null;},
    get points(){return {stationStop:{...plan.stationStop},homeStop:{...plan.homeStop},exterior:{...plan.exterior},
      entry:{...houseEntry},interior:{...entryInside},exit:{...exitInside},
      stations:Object.fromEntries(stations.map(s=>[s.key,{...s.point}]))};},
  };
}
