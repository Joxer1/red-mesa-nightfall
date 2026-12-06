import {createFuelCustomerCar} from './fuel-customer-car.mjs';

export const MARKET_COURIER_PRICE=3700;
export const MARKET_DELIVERY_PAY=280;
const WALK=4, COLLECT=11, DRIVE=21;
const ANSWER=1.65, CALL=5.6, HANGUP=1.25, VISIT=4.65;
const GIVE=2.05, RECEIVED=2.48;
const COURIER='market-courier';
const clamp=t=>Math.max(0,Math.min(1,t));
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function newMarketDelivery(hired=false){
  return {phase:'idle',age:0,wait:20,id:0,carrier:null,drove:false,answeredBy:null,received:false,hired};
}
function phase(s,next){s.phase=next;s.age=0;}
function finish(s,wait){
  phase(s,'idle');Object.assign(s,{wait,carrier:null,drove:false,answeredBy:null,received:false});
}
export function marketDeliveryAction(s,action,{actor,cash=0,phone,bag,porch,unlocked}){
  if(unlocked!==true)return 'locked';
  if(action==='hire'&&phone){
    if(s.hired)return 'invalid';
    if(cash<MARKET_COURIER_PRICE)return 'funds';
    s.hired=true;return 'bought';
  }
  if(action==='answer'&&phone&&s.phase==='ringing'){
    s.answeredBy=actor;phase(s,'call');return 'answered';
  }
  if(action==='take'&&bag&&s.phase==='ready'&&actor){
    s.carrier=actor;s.drove=false;phase(s,'carried');return 'taken';
  }
  if(s.phase==='carried'&&s.carrier===actor){
    if(action==='return'&&bag){releaseMarketDelivery(s,actor);return 'returned';}
    if(action==='deliver'&&porch&&s.drove){s.received=false;phase(s,'handoff');return 'knocked';}
  }
  return 'invalid';
}
export function releaseMarketDelivery(s,actor){
  if(s.carrier!==actor||!['carried','handoff'].includes(s.phase)||s.phase==='handoff'&&s.received)return;
  s.carrier=null;s.drove=false;phase(s,'ready');
}
export function tickMarketDelivery(s,dt,{open,driver,unlocked}){
  if(unlocked!==true){if(s.phase!=='idle'||s.age!==0)finish(s,20);return false;}
  if(!Number.isFinite(dt)||dt<=0)return false;
  s.age+=dt;
  const age=s.age;
  switch(s.phase){
    case 'idle':
      if(!open)s.age=0;
      else if(age>=s.wait){s.id++;phase(s,'ringing');}
      break;
    case 'ringing':
      if(!open){finish(s,20);break;}
      if(s.hired&&age>=3.2){s.answeredBy=COURIER;phase(s,'answering');}
      else if(age>=25)finish(s,20);
      break;
    case 'answering':if(age>=ANSWER)phase(s,'call');break;
    case 'call':if(age>=(s.answeredBy===COURIER?CALL:4.5))phase(s,s.answeredBy===COURIER?'hangup':'ready');break;
    case 'hangup':if(age>=HANGUP)phase(s,'ready');break;
    case 'ready':if(s.hired&&age>=10)phase(s,'collecting');break;
    case 'carried':if(driver===s.carrier)s.drove=true;break;
    case 'collecting':if(age>=COLLECT)phase(s,'outbound');break;
    case 'outbound':if(age>=DRIVE)phase(s,'dropoff');break;
    case 'dropoff':
    case 'handoff':{
      const walking=s.phase==='dropoff',visitAge=age-(walking?WALK:0);
      const received=!s.received&&visitAge>=RECEIVED;
      if(received)s.received=true;
      if(walking&&visitAge>=VISIT+WALK)phase(s,'inbound');
      if(!walking&&visitAge>=VISIT)finish(s,45);
      return received;
    }
    case 'inbound':if(age>=DRIVE)finish(s,45);break;
  }
  return false;
}

export function marketVisitFrame(state,age=state.age){
  const t=state.phase==='handoff'?age:state.phase==='dropoff'?age-WALK:-1;
  if(t<0||t>=VISIT)return null;
  const step=t=>{t=clamp(t);return t*t*(3-2*t);};
  const lever=step((t-.34)/.23)*(1-step((t-.72)/.29));
  const swing=step((t-.63)/.54)*(1-step((t-4.13)/.48));
  return {time:t,lever,swing,open:t>=.63&&t<4.13,steps:step((t-.82)/.95)*(1-step((t-3.05)/1.08)),
    reach:step((t-1.65)/.48)*(1-step((t-2.77)/.73)),transfer:step((t-GIVE)/(RECEIVED-GIVE))};
}
export function marketPhoneVolume(distance,kind){
  const range=kind==='call'?7.5:13;
  if(!Number.isFinite(distance)||distance>=range)return 0;
  return (1-clamp((distance-1.4)/(range-1.4)))**1.8;
}

function sound(ctx,kind,respond,{offset=0,volume=1,pan=0}={}){
  if(ctx?.state!=='running')return null;
  const call=kind==='call',knock=kind==='knock';
  const times=call?[.12,.26,.50,.72,.94,1.12,1.49,1.66,1.92,2.16,2.37,2.78,2.95,3.14,3.42,3.61,3.84,4.16,4.38,4.65]:
    knock?[0,.19,.38]:[0,.12,.24,.36,.51];
  if(call&&!respond)times.splice(-3);
  const remaining=times.map((delay,i)=>({delay,i})).filter(note=>note.delay>=offset-.035);
  if(!remaining.length)return null;
  const filter=ctx.createBiquadFilter(),level=ctx.createGain(),stereo=ctx.createStereoPanner?.();
  filter.type='bandpass';filter.frequency.value=call?910:knock?350:1240;filter.Q.value=knock?.65:1.05;
  filter.connect(level);
  level.gain.value=volume;
  if(stereo){stereo.pan.value=pan;level.connect(stereo);stereo.connect(ctx.destination);}
  else level.connect(ctx.destination);
  const voices=[];
  let ended=0,stopped=false,volumeTarget=volume,panTarget=pan;
  for(const {i,delay} of remaining){
    const oscillator=ctx.createOscillator(),gain=ctx.createGain(),at=ctx.currentTime+Math.max(0,delay-offset);
    const reply=respond&&call&&(delay>=1.45&&delay<2.57||delay>4.12);
    const start=reply?[129,165,213,139][i%4]:call?[180,290,225,178,332,244][i%6]:knock?228+i*31:i%2?1260:1050;
    oscillator.type=knock?'sawtooth':call&&!reply?'sawtooth':'triangle';
    oscillator.frequency.setValueAtTime(start,at);
    oscillator.frequency.exponentialRampToValueAtTime(start*(call?(i%3?.62:1.48):.96),at+(knock?.055:.12));
    gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(call?reply?.195:.133:knock?.23:.085,at+(knock?.005:.015));
    gain.gain.exponentialRampToValueAtTime(.0001,at+.128);
    oscillator.connect(gain);gain.connect(filter);oscillator.start(at);oscillator.stop(at+.135);
    voices.push(oscillator);
    oscillator.onended=()=>{
      oscillator.disconnect();gain.disconnect();
      if(++ended===voices.length){filter.disconnect();level.disconnect();stereo?.disconnect();}
    };
  }
  return {
    position(gain,side){
      if(stopped||ended===voices.length)return;
      const t=ctx.currentTime;
      if(Math.abs(volumeTarget-gain)>.003){
        level.gain.setTargetAtTime(gain,t,.028);volumeTarget=gain;
      }
      if(stereo&&Math.abs(panTarget-side)>.012){
        stereo.pan.setTargetAtTime(side,t,.037);panTarget=side;
      }
    },
    stop(){
      if(stopped||ended===voices.length)return;
      stopped=true;
      const t=ctx.currentTime;
      level.gain.cancelScheduledValues(t);
      level.gain.setTargetAtTime(0,t,.005);
      for(const voice of voices)voice.stop(t+.024);
    }
  };
}

export function createMarketPhoneAudio(getAudio){
  let current=null,lastKey='';
  function stop(){current?.stop();current=null;}
  return {
    update(state,age,source,listener,yaw,audible){
      const kind=state.phase==='ringing'?'ring':state.phase==='call'?'call':null;
      if(!kind){stop();lastKey='';return;}
      const cycle=kind==='ring'?Math.floor(age/3.2):0;
      const key=state.id+':'+kind+':'+cycle;
      if(key!==lastKey)stop();
      const dx=source.x-listener.x,dz=source.z-listener.z;
      const volume=audible?marketPhoneVolume(Math.hypot(dx,dz),kind):0;
      if(!volume){stop();return;}
      const side=Math.max(-.85,Math.min(.85,(dx*Math.cos(yaw)-dz*Math.sin(yaw))/7));
      if(key!==lastKey){
        const audio=getAudio();
        if(audio?.state!=='running')return;
        lastKey=key;
        current=sound(audio,kind,state.answeredBy===COURIER,{offset:age-cycle*3.2,volume,pan:side});
      }
      current?.position(volume,side);
    },
    reset(){stop();lastKey='';}
  };
}

export function marketDoorSoundPosition(source,listener,yaw=0){
  if(!source||!listener||![source.x,source.z,listener.x,listener.z,yaw].every(Number.isFinite))return {volume:0,pan:0};
  const dx=source.x-listener.x,dz=source.z-listener.z,distance=Math.hypot(dx,dz);
  return {volume:distance>=11?0:1.3*(1-clamp((distance-.85)/10.15))**1.65,
    pan:Math.max(-.85,Math.min(.85,(dx*Math.cos(yaw)-dz*Math.sin(yaw))/5.5))};
}
export function createMarketDoorAudio(getAudio){
  let current=null,lastKey='';
  function stop(){current?.stop();current=null;}
  return {
    update(key,time,source,listener,yaw,audible){
      if(!key){stop();return;}
      const {volume,pan}=marketDoorSoundPosition(source,listener,yaw);
      if(!audible||!volume){stop();return;}
      if(lastKey===key){current?.position(volume,pan);return;}
      if(time>.42)return; // A newly arrived guest hears only taps still ahead.
      const ctx=getAudio();
      if(ctx?.state!=='running')return;
      stop();lastKey=key;
      current=sound(ctx,'knock',false,{offset:Math.max(0,time),volume,pan});
    },
    reset(){stop();lastKey='';}
  };
}
export function marketDeliveryResidentVoice(voice='m'){
  return {key:'shopper_done',variant:2,voice:voice==='f'?'f':'m',name:'Ev sahibi',at:2.36};
}

export function createMarketDelivery(T,{root,phoneAt,yaw,inside,threshold,exit,road,homes,ground,getAudio,viewYaw=()=>0,carrierPose,createActor,animateActor,poseHand,poseSpeech,setDoor,getCharacters}){
  const state=newMarketDelivery();
  const phone=new T.Group();phone.name='Market delivery phone';phone.visible=false;phone.position.copy(phoneAt);phone.rotation.y=yaw;root.add(phone);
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
  const bag=new T.Group();bag.name='Market delivery order bag';bag.visible=false;root.add(bag);
  box(bag,0,.18,0,.32,.35,.22,paper);
  box(bag,0,.344,0,.33,.054,.23,mat(0xddb777));
  const handle=new T.Mesh(new T.TorusGeometry(.076,.012,5,12,Math.PI),paper);
  handle.position.y=.369;bag.add(handle);
  box(bag,0,.20,.113,.17,.107,.008,teal);
  box(bag,0,.20,.119,.086,.017,.004,amber);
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
  marker.rotation.x=-Math.PI/2;marker.visible=false;root.add(marker);
  const marketPark=v(road.approach-9,0,road.z-road.width/2-2.25);
  function carRoute(a,b,lane){
    const dir=Math.sign(b.x-a.x)||1;
    return new T.CatmullRomCurve3([a,v(a.x+dir*9,0,lane),v(b.x-dir*13,0,lane),v(b.x-dir*6,0,b.z),b]);
  }
  const destinations=homes.map(home=>{
    const {threshold,inside,porch}=home;
    const toward=v(inside.x-threshold.x,0,inside.z-threshold.z).normalize();
    const outside=v(threshold.x,0,threshold.z).addScaledVector(toward,-1.03);
    const residentAt=v(threshold.x,0,threshold.z).addScaledVector(toward,-.24);
    const side=Math.sign(porch.z-road.z)||1;
    const park=v(porch.x+4.8,0,road.z+side*(road.width/2+1.65));
    return {id:home.id,outside,residentAt,doorAt:v(threshold.x,0,threshold.z),inside:v(inside.x,0,inside.z),toward,heading:Math.atan2(toward.x,toward.z),
      outbound:carRoute(marketPark,park,road.near??road.z-2),
      inbound:carRoute(park,marketPark,road.far??road.z+2),
      doorstep:new T.CatmullRomCurve3([park,v(porch.x,0,park.z),v(porch.x,0,porch.z),outside])};
  });
  const destination=()=>destinations[Math.max(0,state.id-1)%destinations.length];
  const phoneFace=v(Math.sin(yaw),0,Math.cos(yaw)),receiverBase=handset.position.clone();
  const desk=v(phoneAt.x,0,phoneAt.z).addScaledVector(phoneFace,.58);
  const bench=desk.clone().lerp(inside,.31);
  const phoneYaw=Math.atan2(desk.x-bench.x,desk.z-bench.z);
  const shelf=phone.localToWorld(v(.63,-1.51,.76));
  const collect=new T.CatmullRomCurve3([desk,shelf,inside,threshold,exit,marketPark],false,'centripetal');
  const car=createFuelCustomerCar(T,{getCharacters});root.add(car.root);
  box(car.root,0,1.71,-.24,.71,.18,.29,teal);
  for(const z of [-.389,-.091])box(car.root,0,1.71,z,.43,.062,.013,amber);
  const residents=new Map(),phoneAudio=createMarketPhoneAudio(getAudio),doorAudio=createMarketDoorAudio(getAudio);
  let courier=null,resident=null,activeDoor=null,transferFrom=null,visitKey='',renderAge=0,renderPhase='';
  function closeDoor(){if(activeDoor){setDoor(activeDoor,null);activeDoor=null;}}
  const pos=v(),dir=v();
  function place(object,curve,t,reverse=false){
    curve.getPointAt(clamp(t),pos);curve.getTangentAt(Math.max(.001,Math.min(.999,t)),dir);
    object.position.set(pos.x,ground(pos.x,pos.z)+(object.userData.characterGroundOffsetY||0),pos.z);
    object.rotation.y=Math.atan2(dir.x,dir.z)+(reverse?Math.PI:0);
  }
  function placeActor(model,point,yaw){
    model.position.set(point.x,ground(point.x,point.z)+(model.userData.characterGroundOffsetY||0),point.z);
    model.rotation.y=yaw;
  }
  function draw(listener,actor,audible,dt=0,guest=false,unlocked=false){
    phone.visible=unlocked;
    if(!unlocked){
      phoneAudio.reset();doorAudio.reset();closeDoor();bag.visible=false;marker.visible=false;car.root.visible=false;
      if(courier)courier.visible=false;
      if(resident)resident.visible=false;
      return;
    }
    const {phase:stage}=state,home=destination();
    const stageKey=state.id+':'+stage;
    if(!guest||stageKey!==renderPhase)renderAge=state.age;
    else renderAge=Math.min(state.age+.16,Math.max(state.age,renderAge+dt));
    renderPhase=stageKey;
    const age=renderAge,visit=marketVisitFrame(state,age);
    const call=stage==='call',ring=stage==='ringing',auto=state.answeredBy===COURIER;
    phoneAudio.update(state,age,phoneAt,listener,viewYaw(),audible);
    doorAudio.update(visit?stageKey:null,visit?.time,home.doorAt,listener,viewYaw(),audible);
    let doorGrip=null;
    if(visit){
      activeDoor=home.id;doorGrip=setDoor(home.id,visit.open,visit);
    }else closeDoor();

    lamp.visible=call||stage==='answering'||stage==='hangup'||ring&&Math.sin(age*19)>0;
    handset.position.copy(receiverBase);
    handset.rotation.set(0,0,ring?Math.sin(age*59)*.048:0);
    marker.position.set(home.outside.x,ground(home.outside.x,home.outside.z)+.07,home.outside.z);
    marker.visible=stage==='carried'&&actor===state.carrier;
    bag.visible=['ready','carried','collecting','handoff'].includes(stage)||stage==='dropoff'&&age<WALK+VISIT;
    if(stage==='ready')bag.position.copy(bagAt);
    if(stage==='carried'){
      const pose=carrierPose(state.carrier);
      bag.visible=Boolean(pose);
      if(pose)bag.position.copy(pose);
    }

    const atMarket=['idle','ringing','answering','call','hangup','ready'].includes(stage);
    const walking=stage==='collecting'||stage==='dropoff';
    if(state.hired&&!courier)courier=createActor('courier');
    if(courier)courier.visible=state.hired&&(atMarket||walking);
    if(courier?.visible&&atMarket){
      const t=stage==='answering'?clamp(age/.99):ring||stage==='idle'||call&&!auto?0:1;
      placeActor(courier,bench.clone().lerp(desk,t),t>0&&t<1?phoneYaw: yaw+Math.PI);
      animateActor(courier,stage==='answering'&&t<1?'walk':'idle');
      const raised=stage==='answering'?clamp((age-.88)/.68):auto&&call?1:stage==='hangup'?1-clamp(age/1.05):0;
      if(raised>.001){
        const rest=phone.localToWorld(receiverBase.clone());
        const ear=courier.localToWorld(v(-.16,1.49,.065));
        const grip=rest.clone().lerp(ear,raised);
        const palm=poseHand(courier,'right',grip,Math.min(1,raised*3.2));
        handset.position.copy(phone.worldToLocal((palm??grip).clone().lerp(grip,.32)));
        handset.rotation.set(.21*raised,0,-.54*raised);
      }
      const reply=call&&auto&&(age>1.39&&age<2.57||age>4.08&&age<5.17);
      poseSpeech(courier,age,reply);
    }
    if(courier?.visible&&walking){
      const returning=stage==='dropoff'&&age>=WALK+VISIT;
      const waiting=stage==='dropoff'&&age>=WALK&&!returning;
      const t=stage==='collecting'?clamp((age-.9)/(COLLECT-.9)):returning?1-(age-WALK-VISIT)/WALK:age/WALK;
      place(courier,stage==='collecting'?collect:home.doorstep,t,returning);
      if(waiting)placeActor(courier,home.outside,home.heading);
      animateActor(courier,waiting||stage==='collecting'&&age<.9?'idle':'walk');
      if(bag.visible&&!visit){
        const palm=courier.localToWorld(v(-.22,.94,.22));
        const reach=stage==='collecting'?clamp(age/.88):1;
        const point=stage==='collecting'?bagAt.clone().add(v(0,.36,0)).lerp(palm,reach):palm;
        bag.position.copy(poseHand(courier,'right',point,Math.min(1,reach*2.5))||point).y-=.36;
      }
    }
    if(visit){
      if(visitKey!==stageKey){
        visitKey=stageKey;transferFrom=null;
        if(resident)resident.visible=false;
        resident=residents.get(home.id);
        if(!resident){
          resident=createActor('resident',state.id);
          if(resident)residents.set(home.id,resident);
        }
      }
      if(!resident){resident=createActor('resident',state.id);if(resident)residents.set(home.id,resident);}
      const step=home.inside.clone().lerp(home.residentAt,visit.steps);
      const give=home.outside.clone().addScaledVector(home.toward,.28);
      give.y=ground(home.outside.x,home.outside.z)+1.08;
      const courierPalm=stage==='dropoff'&&courier?poseHand(courier,'right',give,visit.reach):null;
      const start=stage==='handoff'?carrierPose(state.carrier):courierPalm?.clone().add(v(0,-.36,0));
      if(!transferFrom||visit.transfer<=0)transferFrom=start?.clone()||give.clone().add(v(0,-.36,0));
      if(resident){
        resident.visible=true;
        placeActor(resident,step,home.heading+Math.PI);
        animateActor(resident,visit.time>.82&&visit.time<1.77||visit.time>3.05?'walk':'idle');
        const grip=resident.localToWorld(v(-.20,.94,.22)).lerp(give,visit.reach);
        const leverReach=clamp((visit.time-.22)/.18)*(1-clamp((visit.time-.88)/.24));
        const hand=doorGrip&&leverReach>.001
          ?poseHand(resident,'right',doorGrip.palmPoint,leverReach)||grip
          :poseHand(resident,'right',grip,Math.max(.35,visit.reach))||grip;
        bag.position.copy(transferFrom).lerp(hand.clone().add(v(0,-.36,0)),visit.transfer);
        poseSpeech(resident,visit.time,visit.time>=2.36&&visit.time<4.40);
      }else bag.position.copy(transferFrom);
    }else if(resident)resident.visible=false;

    car.root.visible=state.hired;
    if(state.hired){
      const toHome=stage==='outbound'||stage==='dropoff';
      const progress=stage==='outbound'||stage==='inbound'?age/DRIVE:1;
      place(car.root,toHome?home.outbound:home.inbound,progress);
      car.update(false,5,age,false,0);
    }
  }
  function zones(position){
    return {phone:gap(position,phoneAt)<1.5,bag:gap(position,bagAt)<1.18,porch:gap(position,destination().outside)<1.55};
  }
  function reset(hired){
    closeDoor();
    Object.assign(state,newMarketDelivery(hired));phoneAudio.reset();doorAudio.reset();renderPhase='';visitKey='';transferFrom=null;
  }
  function residentVoice(){
    return marketDeliveryResidentVoice(resident?.userData?.marketDeliveryVoice);
  }
  return {state,draw,zones,reset,get homeAt(){return destination().outside;},
    upcoming(listener){
      const home=destination();
      return gap(listener,home.residentAt)<13&&['carried','outbound','dropoff','handoff'].includes(state.phase)
        ?[marketDeliveryResidentVoice('f'),marketDeliveryResidentVoice('m')]:null;
    },
    timeline(listener){
      const visit=marketVisitFrame(state,renderAge),home=destination();
      if(!visit||!resident?.visible||gap(listener,home.residentAt)>=10.5)return null;
      const line=residentVoice();
      return {id:'house-delivery-'+state.id+'-'+state.phase,x:home.residentAt.x,z:home.residentAt.z,
        listener,elapsed:visit.time,range:10.5,lines:[{...line,speaker:()=>resident,
          anchor:()=>resident.getWorldPosition(v(0,0,0)).add(v(0,1.68,0))}]};
    },
    caption(position){
      if(state.phase!=='call'||state.answeredBy!==COURIER||gap(position,phoneAt)>7)return null;
      const age=state.age;
      if(age>=1.39&&age<2.57)return 'Kurye: Alo, Red Mesa Market. Buyurun.';
      if(age>=4.08&&age<5.17)return 'Kurye: Tamamdır, siparişinizi getiriyorum.';
      return null;
    }};


}
