import {createFuelCustomerCar} from './fuel-customer-car.mjs';

export const MARKET_COURIER_PRICE=3700;
export const MARKET_DELIVERY_PAY=280;
const WALK=4, COLLECT=11, DRIVE=21;
const clamp=t=>Math.max(0,Math.min(1,t));
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function newMarketDelivery(hired=false){
  return {phase:'idle',age:0,wait:20,id:0,carrier:null,drove:false,hired};
}
function phase(s,next){s.phase=next;s.age=0;}
function finish(s,wait){
  phase(s,'idle');Object.assign(s,{wait,carrier:null,drove:false});
}
export function marketDeliveryAction(s,action,{actor,cash=0,phone,bag,porch}){
  if(action==='hire'&&phone){
    if(s.hired)return 'invalid';
    if(cash<MARKET_COURIER_PRICE)return 'funds';
    s.hired=true;return 'bought';
  }
  if(action==='answer'&&phone&&s.phase==='ringing'){
    phase(s,'call');return 'answered';
  }
  if(action==='take'&&bag&&s.phase==='ready'&&actor){
    s.carrier=actor;s.drove=false;phase(s,'carried');return 'taken';
  }
  if(s.phase==='carried'&&s.carrier===actor){
    if(action==='return'&&bag){releaseMarketDelivery(s,actor);return 'returned';}
    if(action==='deliver'&&porch&&s.drove){finish(s,45);phase(s,'delivered');return 'delivered';}
  }
  return 'invalid';
}
export function releaseMarketDelivery(s,actor){
  if(s.phase!=='carried'||s.carrier!==actor)return;
  s.carrier=null;s.drove=false;phase(s,'ready');
}
export function tickMarketDelivery(s,dt,{open,driver}){
  if(!Number.isFinite(dt)||dt<=0)return false;
  s.age+=dt;
  const age=s.age;
  switch(s.phase){
    case 'idle':
      if(!open)s.age=0;
      else if(age>=s.wait){s.id++;phase(s,'ringing');}
      break;
    case 'ringing':if(age>=25)finish(s,20);break;
    case 'call':if(age>=4.5)phase(s,'ready');break;
    case 'ready':if(s.hired&&age>=10)phase(s,'collecting');break;
    case 'carried':if(driver===s.carrier)s.drove=true;break;
    case 'collecting':if(age>=COLLECT)phase(s,'outbound');break;
    case 'outbound':if(age>=DRIVE)phase(s,'dropoff');break;
    case 'dropoff':
      if(age>=WALK*2+1){phase(s,'inbound');return true;}
      break;
    case 'inbound':if(age>=DRIVE)finish(s,45);break;
    case 'delivered':if(age>=3.5)finish(s,45);break;
  }
  return false;
}

function sound(ctx,call){
  if(ctx?.state!=='running')return;
  const filter=ctx.createBiquadFilter();
  filter.type='bandpass';filter.frequency.value=call?910:1240;filter.Q.value=1.05;
  filter.connect(ctx.destination);
  const times=call?[0,.14,.38,.57,.92,1.23,1.42,1.63,1.99,2.16,2.37,2.66,2.94,3.12,3.4,3.71,3.89,4.11]:[0,.12,.24,.36,.51];
  for(const [i,delay] of times.entries()){
    const oscillator=ctx.createOscillator(),gain=ctx.createGain(),at=ctx.currentTime+delay;
    const start=call?[180,290,225,178,332,244][i%6]:i%2?1260:1050;
    oscillator.type=call?'sawtooth':'triangle';
    oscillator.frequency.setValueAtTime(start,at);
    oscillator.frequency.exponentialRampToValueAtTime(start*(call?(i%3?.62:1.48):.96),at+.12);
    gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(call?.14:.085,at+.015);
    gain.gain.exponentialRampToValueAtTime(.0001,at+.128);
    oscillator.connect(gain);gain.connect(filter);oscillator.start(at);oscillator.stop(at+.135);
    oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();if(i===times.length-1)filter.disconnect();};
  }
}

export function createMarketDelivery(T,{root,phoneAt,yaw,inside,threshold,exit,road,home,ground,getAudio,carrierPose,createActor,animateActor,getCharacters}){
  const state=newMarketDelivery();
  const phone=new T.Group();phone.position.copy(phoneAt);phone.rotation.y=yaw;root.add(phone);
  const mat=color=>new T.MeshStandardMaterial({color,roughness:.82});
  const teal=mat(0x397c7c),steel=mat(0xbbc5bb),black=mat(0x252623),paper=mat(0xca9a55);
  const amber=new T.MeshBasicMaterial({color:0xffc571});
  function box(parent,x,y,z,w,h,d,material){
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),material);
    mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  box(phone,0,0,0,.49,.76,.17,steel);
  box(phone,0,.09,.088,.46,.55,.13,teal);
  box(phone,.08,.22,.158,.23,.12,.018,black);
  const lamp=box(phone,.08,.22,.175,.085,.027,.012,amber);
  for(let r=0;r<4;r++)for(let c=0;c<3;c++)box(phone,.02+c*.059,.11-r*.051,.167,.038,.035,.021,steel);
  box(phone,.085,-.224,.093,.14,.072,.068,black);
  const handset=new T.Group();handset.position.set(-.168,.06,.178);phone.add(handset);
  box(handset,0,0,0,.065,.34,.08,black);
  for(const y of [-.165,.165])box(handset,.029,y,0,.113,.095,.09,black);
  const v=(x,y,z)=>new T.Vector3(x,y,z);
  const wire=new T.CatmullRomCurve3([v(-.16,-.14,.2),v(-.16,-.43,.22),v(-.08,-.47,.16),v(-.05,-.31,.14)]);
  phone.add(new T.Mesh(new T.TubeGeometry(wire,14,.012,5,false),black));
  box(phone,.78,-.52,.18,.78,.10,.50,teal);
  for(const x of [.54,1.02])box(phone,x,-.59,.08,.046,.17,.14,black);
  const bagAt=phone.localToWorld(v(.78,-.47,.25));
  const bag=new T.Group();root.add(bag);
  box(bag,0,.18,0,.32,.35,.22,paper);
  box(bag,0,.344,0,.33,.054,.23,mat(0xddb777));
  const handle=new T.Mesh(new T.TorusGeometry(.076,.012,5,12,Math.PI),paper);
  handle.position.y=.369;bag.add(handle);
  box(bag,0,.20,.113,.17,.107,.008,teal);
  box(bag,0,.20,.119,.086,.017,.004,amber);
  const homeAt=v(home.x,ground(home.x,home.z),home.z);
  if(typeof document!=='undefined'){
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#214044';ctx.fillRect(0,0,256,64);
    ctx.fillStyle='#ffebac';ctx.font='bold 27px sans-serif';ctx.textAlign='center';ctx.fillText('SİPARİŞ HATTI',128,42);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    const sign=new T.Mesh(new T.PlaneGeometry(.59,.145),new T.MeshBasicMaterial({map}));
    sign.position.set(0,.473,.1);phone.add(sign);
  }
  const marker=new T.Mesh(new T.TorusGeometry(.77,.043,6,24),amber);
  marker.rotation.x=-Math.PI/2;marker.position.copy(homeAt);marker.position.y+=.075;root.add(marker);
  const marketPark=v(road.approach-9,0,road.z-road.width/2-2.25);
  const homeSide=Math.sign(home.z-road.z)||1;
  const homePark=v(home.x+4.8,0,road.z+homeSide*(road.width/2+1.65));
  function carRoute(a,b,lane){
    const dir=Math.sign(b.x-a.x)||1;
    return new T.CatmullRomCurve3([a,v(a.x+dir*9,0,lane),v(b.x-dir*13,0,lane),v(b.x-dir*6,0,b.z),b]);
  }
  const outbound=carRoute(marketPark,homePark,road.near??road.z-2);
  const inbound=carRoute(homePark,marketPark,road.far??road.z+2);
  const collect=new T.CatmullRomCurve3([bagAt,inside,threshold,exit,marketPark],false,'centripetal');
  const doorstep=new T.CatmullRomCurve3([homePark,v(home.x,0,homePark.z),homeAt]);
  const car=createFuelCustomerCar(T,{getCharacters});root.add(car.root);
  box(car.root,0,1.71,-.24,.71,.18,.29,teal);
  for(const z of [-.389,-.091])box(car.root,0,1.71,z,.43,.062,.013,amber);
  let courier=null,lastSound='';
  const pos=v(),dir=v();
  function place(object,curve,t,reverse=false){
    curve.getPointAt(clamp(t),pos);curve.getTangentAt(Math.max(.001,Math.min(.999,t)),dir);
    object.position.set(pos.x,ground(pos.x,pos.z),pos.z);
    object.rotation.y=Math.atan2(dir.x,dir.z)+(reverse?Math.PI:0);
  }
  function draw(listener,actor,audible){
    const {phase:stage,age}=state;
    const call=stage==='call',ring=stage==='ringing';
    const key=call?state.id+':call':ring?state.id+':ring:'+Math.floor(age/3.2):'';
    if(audible&&key&&gap(listener,phoneAt)<(call?9:30)&&key!==lastSound){
      lastSound=key;
      if(!call||age<.8)sound(getAudio(),call);
    }
    lamp.visible=call||ring&&Math.sin(age*19)>0;
    handset.rotation.z=ring?Math.sin(age*59)*.048:call?-.24:0;
    handset.position.z=call?.24:.178;
    marker.visible=stage==='carried'&&actor===state.carrier;
    bag.visible=stage==='ready'||stage==='carried'||stage==='collecting'||stage==='delivered'||stage==='dropoff'&&age<WALK+1;
    if(stage==='ready')bag.position.copy(bagAt);
    if(stage==='delivered'||stage==='dropoff'&&age>=WALK)bag.position.copy(homeAt);
    if(stage==='carried'){
      const pose=carrierPose(state.carrier);
      bag.visible=Boolean(pose);
      if(pose)bag.position.copy(pose);
    }
    car.root.visible=state.hired;
    if(!state.hired){if(courier)courier.visible=false;return;}
    const working=stage==='collecting'||stage==='dropoff';
    if(working&&!courier)courier=createActor();
    if(courier){
      courier.visible=working;
      if(working){
        const returning=stage==='dropoff'&&age>WALK+1;
        const t=stage==='collecting'?age/COLLECT:returning?1-(age-WALK-1)/WALK:age/WALK;
        place(courier,stage==='collecting'?collect:doorstep,t,returning);
        animateActor(courier,stage==='dropoff'&&!returning&&age>=WALK?'idle':'walk');
        if(bag.visible&&(stage==='collecting'||age<WALK))bag.position.copy(courier.position).add(v(.27,.76,.22).applyAxisAngle(T.Object3D.DEFAULT_UP,courier.rotation.y));
      }
    }
    const toHome=stage==='outbound'||stage==='dropoff';
    const progress=stage==='outbound'||stage==='inbound'?age/DRIVE:1;
    place(car.root,toHome?outbound:inbound,progress);
    car.update(false,5,age,false,0);
  }
  function zones(position){
    return {phone:gap(position,phoneAt)<1.5,bag:gap(position,bagAt)<1.18,porch:gap(position,homeAt)<1.55};
  }
  function reset(hired){Object.assign(state,newMarketDelivery(hired));lastSound='';}
  return {state,draw,zones,reset,homeAt};
}
