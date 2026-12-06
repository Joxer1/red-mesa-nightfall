import {createCampFacialActing} from './camp-facial-acting.mjs?v=1';
import {ROOM_AVATAR_FACE_PROFILES} from './room-avatar-face-profiles.mjs?v=1';
import {DEALER_VOICE_CLIPS,dealerVoiceLevel} from './dealer-voice.mjs?v=1';
import {loadDealershipAsset} from './dealership-assets.mjs?v=1';
// The actual showroom and cars are licensed models, not shipping stand-ins.
export const DEALERSHIP_RADIUS=2.55;
export const DEALERSHIP_ASSET_BASE='./assets/station-scenery/dealership/';
const BASE_ID='station-sedan';
const finite=Number.isFinite, clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function planVehicleDealership(road){
  if(!road||![road.last,road.z,road.width,road.y].every(finite))return null;
  const x=road.last+28,z=road.z-road.width*.5-12.0,y=road.y-.038;
  return {x,y,z,scale:.84,
    dealer:{x:x-3.05,y:y+.122,z:z+8.75},pickup:{x:x+16.8,y,z:z+8.6,yaw:Math.PI/2},
    minX:x-10.16,maxX:x+10.16,minZ:z-10.16,maxZ:z+10.16,
    display:[{x:x-5.85,z:z+6.53,yaw:.16},{x:x,z:z+6.25,yaw:0},{x:x+6.25,z:z+6.35,yaw:-.11}]
  };
}
export function dealershipContains(p,x,z,padding=0){
  if(!p||!finite(x)||!finite(z))return false;
  return x>=p.minX-padding&&x<=p.maxX+padding&&z>=p.minZ-padding&&z<=p.maxZ+padding ||
    Math.abs(x-p.pickup.x)<=4.05+padding&&Math.abs(z-p.pickup.z)<=2.4+padding;
}
export function nearVehicleDealer(p,pos,extra=0){
  const d=p?.dealer;if(!d||!finite(pos?.x)||!finite(pos?.z))return false;
  return Math.hypot(pos.x-d.x,pos.z-d.z)<=DEALERSHIP_RADIUS+extra&&(!finite(pos.y)||Math.abs(pos.y-d.y)<1.45);
}
export function dealerView(entry,{owned=[],active=BASE_ID,cash=0}={}){
  const already=owned instanceof Set?owned.has(entry.id):Array.isArray(owned)&&owned.includes(entry.id);
  if(entry.id===active)return {action:'active',label:'Kullanımda',available:false};
  if(already||entry.price===0)return {action:'select',label:'Aracı çıkar',available:true};
  if(cash<entry.price)return {action:'buy',label:'Bakiye yetersiz',available:false};
  return {action:'buy',label:'Satın al',available:true};
}
export const DEALER_LINES=Object.freeze({
  greeting:'Hoş geldin! Şu üçü otomatik. İstersen yan yana bakıp karşılaştıralım.',
  'station-sedan':'Kırmızı sedanın hâlâ sende. İstersen onu tekrar çıkarabilirsin.',
  'rally-hatch':'Bu küçük ralliyi şehir içinde kullanması rahat. Dar yerde dönmesi kolay, gazı da çabuk alıyor.',
  'utility-pickup':'Bu pikap acele etmez ama yükünü taşır. Uzun yolda küçük arabaya göre daha az mola verirsin.',
  'desert-suv':'Büyük depo arıyorsan bu tarafa bak. Uzun yolda benzini dert etmeden keşfe çıkarsın.',
  bought:'Hayırlı olsun! Hazır olunca aldığın aracı buradan çıkarabilirsin.'
});
const VEHICLE_DETAILS={
  'station-sedan':{kind:'Sedan',color:'#e57968',note:'Şu anki kırmızı araç'},
  'rally-hatch':{kind:'Ralli hatchback',color:'#62b9ff',note:'Çevik ve hafif'},
  'utility-pickup':{kind:'Pikap',color:'#a8c482',note:'Güçlü kalkış ve tok motor'},
  'desert-suv':{kind:'Arazi SUV',color:'#79c8bf',note:'Uzun menzil ve yumuşak sürüş'}
};
const dollars=new Intl.NumberFormat('tr-TR',{maximumFractionDigits:0});
const directionError=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
function el(doc,tag,cls,content){
  const e=doc.createElement(tag);if(cls)e.className=cls;if(content!=null)e.textContent=content;return e;
}
function propSafeId(value){return typeof value==='string'&&/^[a-z][a-z\d-]{1,50}$/.test(value);}
function catalogueRows(catalog){
  return Object.freeze((Array.isArray(catalog)?catalog:Object.values(catalog||{}))
    .filter(e=>propSafeId(e?.id)&&finite(e.price)&&e.price>=0).map(e=>({...e,...VEHICLE_DETAILS[e.id]})));
}
function audioAvailable(sceneClip,enabled) {
  return enabled?.()!==false && typeof Audio!=='undefined' && sceneClip;
}

// Three scene logic takes only showroom assets/pose adapters; inventory, room
// validation, authoritative purchase actions and cash always live outside it.
export function createVehicleDealership({THREE,scene,root=scene,road,plan=planVehicleDealership(road),catalog,loader,
  loadShowroom,loadPreview,createDealer,setAnimation,bonesOf,solveArm,poseFace=null,
  getState=()=>({}),onBuy,onSelect,onOpen,onClose,onPresentation,voiceClips=DEALER_VOICE_CLIPS,voiceEnabled,warmVisual,
  collisionBoxes,canInteract=()=>true,showWorldPrompt=()=>true,document:doc=globalThis.document}={}){
  const items=catalogueRows(catalog),offers=items.filter(item=>item.id!==BASE_ID).slice(0,3);
  if(!plan||!root||!THREE||!doc||!offers.length)return null;
  const group=new THREE.Group();group.name='Open-license vehicle showroom';root.add(group);
  const parking=plan.display, loadedColliders=[];
  const loaderAsset=id=>loadDealershipAsset(loader,id);
  const face=poseFace?null:createCampFacialActing(THREE,{profiles:ROOM_AVATAR_FACE_PROFILES});
  let faceClock=0,faceDue=0;
  let disposed=false,loaded=false,criticalModel=false,loading=null,dealer=null,open=false,chosen=0,pending=false,ask=false,
    speaker=null,talkKey='',talkAge=0,talkSpan=0,lookPosition=null,talkPosition=null,session=0;
  const placed=[];
  const entries=[...offers,...items.filter(item=>item.id===BASE_ID).slice(0,1)];
  const snapshot=()=>getState()||{};
  const style=doc.querySelector('link[data-vehicle-dealership]');
  if(!style){
    const href=el(doc,'link');href.rel='stylesheet';href.href=new URL('./assets/station-scenery/vehicle-dealership.css?v=1',import.meta.url).href;
    href.dataset.vehicleDealership='';doc.head.append(href);
  }
  const prompt=el(doc,'button','vehicle-dealer-prompt','');prompt.type='button';prompt.hidden=true;
  prompt.append(el(doc,'kbd',null,'E'),el(doc,'span',null,'Galerici'));doc.body.append(prompt);
  const layer=el(doc,'div','vehicle-dealer-layer');layer.hidden=true;
  const panel=el(doc,'section','vehicle-dealer-panel');panel.setAttribute('role','dialog');
  panel.setAttribute('aria-labelledby','vehicle-dealer-title');panel.setAttribute('aria-modal','true');
  panel.append(el(doc,'span','vehicle-dealer-eyebrow','SON ÇIKIŞ MOTORS'));
  const closeButton=el(doc,'button','vehicle-dealer-close','×');closeButton.type='button';closeButton.setAttribute('aria-label','Galeriyi kapat');panel.append(closeButton);
  const header=el(doc,'h2',null,'Araç galerisi');header.id='vehicle-dealer-title';panel.append(header);
  const list=el(doc,'div','vehicle-dealer-list');list.setAttribute('role','group');list.setAttribute('aria-label','Araçlar');panel.append(list);
  const spec=el(doc,'div','vehicle-dealer-spec');
  const vehicleName=el(doc,'div','vehicle-dealer-name'),vehicleType=el(doc,'div','vehicle-dealer-type'),desc=el(doc,'div','vehicle-dealer-desc'),
    price=el(doc,'div','vehicle-dealer-price');
  spec.append(vehicleName,vehicleType,desc,price);panel.append(spec);
  const reply=el(doc,'p','vehicle-dealer-reply'),notice=el(doc,'p','vehicle-dealer-notice');
  reply.setAttribute('aria-live','polite');notice.setAttribute('role','status');notice.hidden=true;
  panel.append(reply,notice);
  const row=el(doc,'div','vehicle-dealer-actions'),cancel=el(doc,'button','vehicle-dealer-back','Vazgeç'),
    action=el(doc,'button','vehicle-dealer-action','Satın al');
  action.type=cancel.type='button';cancel.hidden=true;row.append(cancel,action);panel.append(row);
  layer.append(panel);doc.body.append(layer);
  const buttons=entries.map((entry,i)=>{
    const b=el(doc,'button','vehicle-dealer-item');b.type='button';
    b.style.setProperty('--car-color',entry.color||'#90c5a0');
    b.append(el(doc,'span','vehicle-dealer-item-chip',entry.id===BASE_ID?'↺':String(i+1).padStart(2,'0')),
      el(doc,'span','vehicle-dealer-item-title',entry.kind||entry.name));
    b.setAttribute('aria-label',entry.name||entry.kind);
    b.addEventListener('click',()=>selectIndex(i));list.append(b);return b;
  });
  function setNotice(text=''){
    notice.hidden=!text;notice.textContent=text;
  }
  function stopSpeech(){
    if(speaker){speaker.pause();speaker=null;}
    talkAge=talkSpan=0;talkPosition=null;
  }
  function present(key,{position,volume=.64,caption=true}={}){
    if(!Object.hasOwn(DEALER_LINES,key))return false;
    const line=DEALER_LINES[key];
    stopSpeech();talkKey=key;talkPosition=position;
    if(caption)reply.textContent=line;
    talkSpan=Math.min(7,Math.max(2.2,line.length/15));
    if(audioAvailable(voiceClips[key],voiceEnabled)){
      try{
        const audio=new Audio(voiceClips[key]);speaker=audio;audio.volume=clamp(volume,0,1);
        audio.addEventListener('loadedmetadata',()=>{if(speaker===audio&&finite(audio.duration))talkSpan=clamp(audio.duration,.2,12);},{once:true});
        audio.play().catch(()=>{if(speaker===audio)speaker=null;});
      }catch{speaker=null;}
    }
    return true;
  }
  function trigger(key){
    present(key,{position:lookPosition});onPresentation?.(key);
  }
  function presentRemote(key,position,listener=lookPosition){
    if(disposed||open||!nearVehicleDealer(plan,position,.9)||!finite(listener?.x)||!finite(listener?.z))return false;
    const distance=Math.hypot(listener.x-plan.dealer.x,listener.z-plan.dealer.z);
    if(distance>24)return false;
    return present(key,{position,volume:.58*clamp(1-distance/15,0,1),caption:false});
  }
  function refresh(){
    const entry=entries[chosen],state=snapshot(),view=dealerView(entry,state);
    for(let i=0;i<buttons.length;i++){
      buttons[i].setAttribute('aria-pressed',String(i===chosen));buttons[i].disabled=pending;
    }
    vehicleName.textContent=entry.name||entry.kind;
    const tank=entry.tankLitres??entry.tankCapacity??entry.tank??entry.capacity;
    vehicleType.textContent=[entry.id===BASE_ID?(entry.transmission==='automatic'?'Otomatik':'Manuel'):'Otomatik',
      finite(tank)?dollars.format(tank)+' L depo':''].filter(Boolean).join(' · ');
    desc.textContent=entry.note||entry.description||'';
    price.textContent=entry.price===0?'Başlangıç aracı':dollars.format(entry.price)+' $';
    panel.style.setProperty('--car-color',entry.color||'#8ecdb4');
    action.disabled=pending||!view.available;
    action.textContent=pending?'İşleniyor…':ask&&view.action==='buy'?'Satın al · '+dollars.format(entry.price)+' $':view.label;
    cancel.hidden=!ask;return view;
  }
  function selectIndex(n){
    if(pending||!entries[n])return false;
    if(n===chosen){
      if(talkKey!==entries[n].id)trigger(entries[n].id);
      return true;
    }
    chosen=n;ask=false;setNotice();refresh();trigger(entries[n].id);return true;
  }
  function normalizeResult(result,kind){
    if(result===true)return {ok:true};
    if(result&&typeof result==='object')return result;
    return {ok:false,message:kind==='buy'?'Satın alma tamamlanamadı.':'Araç şu an çıkarılamıyor.'};
  }
  async function commit(){
    if(!open||pending)return;
    const view=refresh(),entry=entries[chosen];
    if(!view.available)return;
    if(view.action==='buy'&&!ask){
      ask=true;setNotice('Bu aracı satın almak istediğinden emin misin?');refresh();return;
    }
    const seq=session,fn=view.action==='buy'?onBuy:onSelect;
    pending=true;ask=false;setNotice();refresh();
    let result;
    try{result=normalizeResult(await fn?.(entry.id),view.action);}
    catch{result=normalizeResult(false,view.action);}
    if(seq!==session||disposed)return;
    pending=false;refresh();
    setNotice(result.message||(result.ok?(view.action==='buy'?'Araç satın alındı. İstersen şimdi çıkarabilirsin.':'Araç hazır.'):'İşlem tamamlanamadı.'));
    if(result.ok&&view.action==='buy')trigger('bought');
    else if(result.ok&&view.action==='select')close();
  }
  function close(){
    if(!open)return false;
    open=false;pending=false;ask=false;++session;stopSpeech();
    layer.hidden=true;onClose?.();return true;
  }
  function interact(pos){
    if(!nearVehicleDealer(plan,pos)||!canInteract()||!loaded||!criticalModel||!dealer)return false;
    if(open)return true;
    lookPosition=pos;open=true;ask=false;chosen=0;++session;setNotice();refresh();layer.hidden=false;prompt.hidden=true;
    onOpen?.();trigger('greeting');buttons[0]?.focus({preventScroll:true});return true;
  }
  function key(event){
    if(!open)return;
    // Capture game handling and movement even while focus is on world canvas.
    event.stopImmediatePropagation();
    if(event.code==='Escape'){
      event.preventDefault();if(!event.repeat){if(ask){ask=false;setNotice();refresh();}else close();}return;
    }
    if(event.code==='Tab'){
      const targets=[closeButton,...buttons,cancel,action].filter(b=>!b.disabled&&!b.hidden);
      if(!targets.length)return;event.preventDefault();
      const i=targets.indexOf(doc.activeElement),n=event.shiftKey?(i<=0?targets.length-1:i-1):(i+1)%targets.length;
      targets[n].focus();return;
    }
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.code)){
      event.preventDefault();
      if(!event.repeat){
        const step=event.code==='ArrowLeft'||event.code==='ArrowUp'?-1:1,n=(chosen+step+entries.length)%entries.length;
        if(selectIndex(n))buttons[n].focus();
      }
    }else if((event.code==='KeyE'||event.code==='Enter')&&(!event.target?.closest?.('.vehicle-dealer-panel button')||event.code==='KeyE')){
      event.preventDefault();if(!event.repeat)void commit();
    }
  }
  function handleUp(event){if(open)event.stopImmediatePropagation();}
  function addCollider(x,z,hx,hz,y1){
    const shape={x,z,halfX:hx,halfZ:hz,y1,part:'vehicle-dealership'};
    if(!collisionBoxes)return;
    collisionBoxes.push(shape);loadedColliders.push(shape);
  }
  const staticVisual=o=>o.traverse(n=>{if(n.isMesh){n.castShadow=false;n.receiveShadow=true;}});
  function attachShowroom(response){
    const source=response?.scene||response;
    if(!source?.isObject3D||disposed)return;
    const shell=source.clone(true);
    shell.traverse(n=>{if(/dealership_auto[1-5](?:_|-)/i.test(n.name))n.visible=false;});
    shell.position.set(plan.x,plan.y,plan.z);shell.scale.setScalar(plan.scale);staticVisual(shell);group.add(shell);
    // Building and display vehicles occupy the lot, but the forecourt
    // sidewalk and showroom approach remain unobstructed.
    addCollider(plan.x,plan.z-2.98,9.95,6.45,plan.y+7.0);
    criticalModel=true;warmVisual?.(shell);
  }
  function attachPreview(response,i){
    const source=response?.scene||response;
    if(!source?.isObject3D||disposed)return;
    const p=parking[i],vehicle=source.clone(true);
    vehicle.position.set(p.x,plan.y+.12,p.z);vehicle.rotation.y=p.yaw;staticVisual(vehicle);
    group.add(vehicle);placed[i]=vehicle;warmVisual?.(vehicle);
    const size=new THREE.Box3().setFromObject(vehicle).getSize(new THREE.Vector3());
    if(size.x>0&&size.z>0)addCollider(p.x,p.z,size.x*.5+.08,size.z*.5+.08,plan.y+size.y+.12);
  }
  function prepare(){
    if(loading||disposed)return loading;
    // Stage visual assets on approach and never create expensive work in the
    // character interaction frame. The largest downloads are ordinary GLBs.
    loading=Promise.allSettled([
      Promise.resolve().then(()=>loadShowroom?loadShowroom():loaderAsset('showroom')).then(attachShowroom),
      ...offers.map((entry,i)=>Promise.resolve().then(()=>loadPreview?loadPreview(entry.id):loaderAsset(entry.id)).then(v=>attachPreview(v,i)))
    ]).then(()=>{if(!disposed)loaded=true;return criticalModel;});return loading;
  }
  const armTarget=new THREE.Vector3();
  function update(dt,pos){
    if(disposed||!pos||!finite(pos.x)||!finite(pos.z))return;
    const range=Math.hypot(pos.x-plan.x,pos.z-plan.z),seconds=clamp(finite(dt)?dt:0,0,.12);
    if(range<62&&!loading)void prepare();
    if(range<32&&loaded&&criticalModel&&!dealer&&createDealer){
      dealer=createDealer(['office-worker','diner-waiter','trucker'])||null;
      if(dealer){
        dealer.visible=true;group.add(dealer);
        dealer.position.set(plan.dealer.x,plan.dealer.y+(dealer.userData.characterGroundOffsetY||0),plan.dealer.z);
        setAnimation?.(dealer,'idle');warmVisual?.(dealer);
      }
    }
    group.visible=range<110;
    lookPosition=pos;
    const inRange=loaded&&criticalModel&&dealer&&nearVehicleDealer(plan,pos);
    prompt.hidden=!(inRange&&!open&&canInteract()&&showWorldPrompt());
    if(open&&(!nearVehicleDealer(plan,pos,1.0)||!canInteract())){close();return;}
    if(!dealer||range>35)return;
    const controller=dealer.userData?.animationController,bones=bonesOf?.(dealer);
    // Local mixer advances only near the lot rather than wasting animation
    // time each frame while the player is at the far end of the map.
    controller?.mixer?.update(seconds);
    if(talkAge<talkSpan)talkAge=Math.min(talkSpan,talkAge+seconds);
    const elapsed=speaker&&finite(speaker.currentTime)?speaker.currentTime:talkAge;
    const speaking=elapsed<talkSpan&&talkSpan>0&&(!speaker||!speaker.paused&&!speaker.ended);
    const gesturing=elapsed<talkSpan&&talkSpan>0;
    const look=gesturing&&talkPosition?talkPosition:pos;
    const gaze=inRange||gesturing?Math.atan2(look.x-dealer.position.x,look.z-dealer.position.z):0;
    dealer.rotation.y+=directionError(gaze,dealer.rotation.y)*(1-Math.exp(-seconds*7.5));
    dealer.updateMatrixWorld();
    const index=offers.findIndex(item=>item.id===talkKey);
    if(gesturing&&bones&&solveArm){
      const t=elapsed;
      const weight=clamp(Math.min(t/.32,(talkSpan-t)/.44),0,1)*(.65+.16*Math.sin(t*5.6));
      const p=parking[index];
      if(p){
        const dx=p.x-dealer.position.x,dz=p.z-dealer.position.z,dist=Math.hypot(dx,dz)||1;
        armTarget.set(dealer.position.x+dx/dist*.62,dealer.position.y+1.22+.05*Math.sin(t*4.5),dealer.position.z+dz/dist*.62);
      }else{
        const y=dealer.rotation.y,side=.30,forward=.38;
        armTarget.set(dealer.position.x+Math.cos(y)*side+Math.sin(y)*forward,
          dealer.position.y+1.24+.08*Math.sin(t*4.2),dealer.position.z-Math.sin(y)*side+Math.cos(y)*forward);
      }
      const side=p&&p.x<dealer.position.x?'left':'right';
      if(bones[side+'arm']&&bones[side+'forearm']&&bones[side+'hand'])
        solveArm(dealer,bones[side+'arm'],bones[side+'forearm'],bones[side+'hand'],armTarget,weight,side==='left'?-1:1);
    }
    faceClock+=seconds;
    if(faceClock>=faceDue){
      faceDue=faceClock+1/27;
      const frame={time:faceClock,lineElapsed:elapsed,lineDuration:talkSpan,lineText:DEALER_LINES[talkKey],
        action:'rest',speaking,strictSpeech:Boolean(speaker),expressiveSpeech:true,
        speechLevel:speaking?(speaker?dealerVoiceLevel(talkKey,elapsed):.34+Math.abs(Math.sin(elapsed*22))*.48):0};
      if(poseFace)poseFace(dealer,frame);else face.apply(dealer,frame);
    }
  }
  function dispose(){
    if(disposed)return;close();disposed=true;stopSpeech();
    if(dealer?.userData?.animationController)dealer.userData.animationController.mixer.stopAllAction();
    if(dealer)face?.dispose(dealer);
    for(const c of loadedColliders){const index=collisionBoxes?.indexOf(c);if(index>=0)collisionBoxes.splice(index,1);}
    group.removeFromParent();prompt.remove();layer.remove();
    doc.removeEventListener('keydown',key,true);doc.removeEventListener('keyup',handleUp,true);
  }
  prompt.onclick=()=>{if(lookPosition)interact(lookPosition);};
  closeButton.onclick=close;cancel.onclick=()=>{ask=false;setNotice();refresh();};action.onclick=()=>void commit();
  doc.addEventListener('keydown',key,true);doc.addEventListener('keyup',handleUp,true);refresh();
  return {plan,group,interact,update,prepare,refresh,close,present,presentRemote,dispose,isOpen:()=>open};
}
