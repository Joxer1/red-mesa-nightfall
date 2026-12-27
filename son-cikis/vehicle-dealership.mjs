import {registerMotor,addInterior} from './toon-motors.mjs?v=vehicle-rig2';
import {setGameMediaVolume} from './game-master-audio.mjs?v=1';
import {createCampFacialActing} from './camp-facial-acting.mjs?v=1';
import {ROOM_AVATAR_FACE_PROFILES} from './room-avatar-face-profiles.mjs?v=1';
import {DEALER_VOICE_CLIPS,dealerVoiceLevel} from './dealer-voice.mjs?v=showcase2';
import {adaptDealershipCarAsync} from './assets/station-scenery/dealership-car-rig.mjs?v=glass1';
import {loadDealershipAsset} from './dealership-assets.mjs?v=1';
import {measureDealerCar,measureDealershipPlanters,dealerWalkRoute,dealerRouteLength,sampleDealerWalk,dealerViewerRoute,advanceDealerViewer,dealerActingFrame,dealerCameraFrame,DEALER_ACT_SPAN} from './dealership-performance.mjs?v=standing-brace1';
export const DEALER_BARGAIN_STYLES=Object.freeze(['modest','firm','absurd']);
function priceOf(entry,offer){
  return offer?.id===entry.id&&Number.isSafeInteger(offer.price)&&offer.price>0&&offer.price<=entry.price?offer.price:entry.price;
}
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
export function nearVehicleDealerTour(p,pos){
  return Boolean(p&&finite(pos?.x)&&finite(pos?.z)&&
    pos.x>=p.minX-1.7&&pos.x<=p.maxX+1.7&&
    pos.z>=p.z+4.15&&pos.z<=p.z+11.68&&
    (!finite(pos.y)||Math.abs(pos.y-p.dealer.y)<1.45));
}
export function dealerView(entry,{owned=[],active=BASE_ID,cash=0,offer=null}={}){
  const already=owned instanceof Set?owned.has(entry.id):Array.isArray(owned)&&owned.includes(entry.id);
  if(entry.id===active)return {action:'active',label:'Kullanımda',available:false};
  if(already||entry.price===0)return {action:'select',label:'Aracı çıkar',available:true};
  if(cash<priceOf(entry,offer))return {action:'buy',label:'Bakiye yetersiz',available:false};
  return {action:'buy',label:'Satın al',available:true};
}
export const DEALER_LINES=Object.freeze({
  greeting:'Hoş geldin! Şu üçü otomatik. İstersen yan yana bakıp karşılaştıralım.',
  'station-sedan':'Kırmızı sedanın hâlâ sende. İstersen onu tekrar çıkarabilirsin.',
  'rally-hatch':'Bu küçük ralli dar yerde döner, seri kalkar. Kaputa vurunca tık sesi gelir; indirim sesi değil.',
  'utility-pickup':'Bu pikap yükünü çeker, nazımı bile çeker. Ben lastiğe yaslanınca yorgun olan yine ben oluyorum.',
  'desert-suv':'Yüz litre depo! Çölde kum bile yol sorar. Kaput da tok ses verir, benim espriler kadar değil.',
  bought:'Hayırlı olsun! Hazır olunca aldığın aracı buradan çıkarabilirsin.'
});
const VEHICLE_DETAILS={
  'station-sedan':{kind:'Sedan',color:'#e57968',note:'Şu anki kırmızı araç'},
  'rally-hatch':{kind:'Ralli hatchback',color:'#62b9ff',note:'Çevik ve hafif'},
  'utility-pickup':{kind:'Pikap',color:'#a8c482',note:'Güçlü kalkış ve tok motor'},
  'desert-suv':{kind:'Arazi SUV',color:'#79c8bf',note:'Uzun menzil ve yumuşak sürüş'}
};
const SHOWROOM_JOKES={
  'rally-hatch':'Dar yere sığar. Galericinin egosu hariç.',
  'utility-pickup':'Çok yük alır. Pazarlığı bagaja koymuyoruz.',
  'desert-suv':'Depo doluyken çöl bile kısa yol gibi.',
  'station-sedan':'Gedikli sedan: Marşına kadar bütün huyunu biliyorsun.'
};
const tankValue=entry=>entry.tankLitres??entry.tankCapacity??entry.tank??entry.capacity;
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
  getState=()=>({}),onBuy,onSelect,onNegotiate,onOpen,onClose,onResume,onPresentation,onCinematic,onCinematicTap,voiceClips=DEALER_VOICE_CLIPS,voiceEnabled,warmVisual,
  collisionBoxes,canInteract=()=>true,showWorldPrompt=()=>true,document:doc=globalThis.document,wallNow=()=>globalThis.performance?.now?.()??Date.now()}={}){
  const items=catalogueRows(catalog),offers=items.filter(item=>item.id!==BASE_ID).slice(0,3);
  if(!plan||!root||!THREE||!doc||!offers.length)return null;
  const group=new THREE.Group();group.name='Open-license vehicle showroom';root.add(group);
  const parking=plan.display, loadedColliders=[];
  const loaderAsset=id=>loadDealershipAsset(loader,id);
  const face=poseFace?null:createCampFacialActing(THREE,{profiles:ROOM_AVATAR_FACE_PROFILES});
  let faceClock=0,faceDue=0;
  let disposed=false,loaded=false,criticalModel=false,loading=null,dealer=null,open=false,chosen=0,pending=false,ask=false,
    speaker=null,talkKey='',talkAge=0,talkSpan=0,lookPosition=null,talkPosition=null,session=0;
  let bargaining=false,localNotice='',routine=null,viewerWalk=null,cameraShot=null,cameraActive=false,baseClip='idle',incidentActive=false,incidentBeat=null;
  let mode='browse',tourResume=null,postShow=false,postShowFor=0,showDeadline=0;
  const reducedMotion=()=>doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true;
  const placed=[],stages=[];let planters=[];
  const restoreBones=new Map();
  const showFloor=plan.dealer.y;
  const origin=new THREE.Vector3(plan.dealer.x,showFloor,plan.dealer.z);
  const entries=[...offers,...items.filter(item=>item.id===BASE_ID).slice(0,1)];
  const snapshot=()=>getState()||{};
  const style=doc.querySelector('link[data-vehicle-dealership]');
  if(!style){
    const href=el(doc,'link');href.rel='stylesheet';href.href=new URL('./assets/station-scenery/vehicle-dealership.css?v=catalogue-rework1',import.meta.url).href;
    href.dataset.vehicleDealership='';doc.head.append(href);
  }
  const prompt=el(doc,'button','vehicle-dealer-prompt','');prompt.type='button';prompt.hidden=true;
  prompt.append(el(doc,'kbd',null,'E'),el(doc,'span',null,'Galerici'));doc.body.append(prompt);
  const promptLabel=prompt.children[1];
  const aftermath=el(doc,'div','vehicle-dealer-aftermath');aftermath.hidden=true;
  const aftermathText=el(doc,'span',null,'Sunum bitti');
  const resumeButton=el(doc,'button','vehicle-dealer-resume','Oyuna dön');resumeButton.type='button';
  const reopenButton=el(doc,'button','vehicle-dealer-reopen','Kataloğa dön');reopenButton.type='button';
  aftermath.append(aftermathText,reopenButton,resumeButton);
  const layer=el(doc,'div','vehicle-dealer-layer');layer.hidden=true;
  const panel=el(doc,'section','vehicle-dealer-panel');panel.setAttribute('role','dialog');
  panel.setAttribute('aria-labelledby','vehicle-dealer-title');panel.setAttribute('aria-modal','true');
  const mast=el(doc,'header','vehicle-dealer-mast');
  const wordmark=el(doc,'div','vehicle-dealer-wordmark');
  const header=el(doc,'h2',null,'Araç galerisi');header.id='vehicle-dealer-title';
  wordmark.append(el(doc,'span','vehicle-dealer-eyebrow','SON ÇIKIŞ MOTORS'),header);
  const closeButton=el(doc,'button','vehicle-dealer-close','Oyuna dön');closeButton.type='button';
  closeButton.setAttribute('aria-label','Galeriyi kapat');
  mast.append(wordmark,closeButton);panel.append(mast);
  const balance=el(doc,'span','vehicle-dealer-balance');
  const toolbar=el(doc,'div','vehicle-dealer-toolbar');
  const compare=el(doc,'button','vehicle-dealer-compare','Karşılaştır');compare.type='button';
  compare.setAttribute('aria-label','Araçları karşılaştır');
  toolbar.append(balance,compare);panel.append(toolbar);
  const list=el(doc,'div','vehicle-dealer-list');list.setAttribute('role','group');list.setAttribute('aria-label','Araçlar');panel.append(list);
  const grid=el(doc,'div','vehicle-dealer-comparison');grid.hidden=true;
  grid.setAttribute('role','region');grid.setAttribute('aria-label','Fiyat, depo ve vites karşılaştırması');panel.append(grid);
  const spec=el(doc,'div','vehicle-dealer-spec');
  const vehicleName=el(doc,'div','vehicle-dealer-name'),vehicleType=el(doc,'div','vehicle-dealer-type'),desc=el(doc,'div','vehicle-dealer-desc'),
    price=el(doc,'div','vehicle-dealer-price');
  spec.append(vehicleName,vehicleType,desc,price);panel.append(spec);
  const reply=el(doc,'p','vehicle-dealer-reply'),notice=el(doc,'p','vehicle-dealer-notice');
  reply.setAttribute('aria-live','polite');notice.setAttribute('role','status');notice.hidden=true;
  panel.append(reply,notice);
  const showPanel=el(doc,'div','vehicle-dealer-show-controls');showPanel.hidden=true;
  const showStatus=el(doc,'span','vehicle-dealer-show-status');showStatus.setAttribute('role','status');
  const progress=el(doc,'progress','vehicle-dealer-progress');progress.max=100;progress.value=0;progress.setAttribute('aria-label','Sunum ilerlemesi');
  const skip=el(doc,'button','vehicle-dealer-skip','Sunumu atla');skip.type='button';
  showPanel.append(showStatus,progress,skip);panel.append(showPanel);
  const bargainingOptions=el(doc,'div','vehicle-dealer-bargains');
  bargainingOptions.setAttribute('role','group');bargainingOptions.setAttribute('aria-label','Pazarlık teklifleri');
  const options=DEALER_BARGAIN_STYLES.map((mode,i)=>{
    const b=el(doc,'button','vehicle-dealer-bargain',['Küçük indirim iste','Sıkı pazarlık yap','Çok düşük teklif ver'][i]);
    b.type='button';b.onclick=()=>void negotiate(mode);bargainingOptions.append(b);return b;
  });
  panel.append(bargainingOptions);
  const row=el(doc,'div','vehicle-dealer-actions'),cancel=el(doc,'button','vehicle-dealer-back','Vazgeç'),
    bargain=el(doc,'button','vehicle-dealer-negotiate','Pazarlık yap'),action=el(doc,'button','vehicle-dealer-action','Satın al'),
    preview=el(doc,'button','vehicle-dealer-preview','Aracı göster');
  action.type=cancel.type=bargain.type=preview.type='button';cancel.hidden=true;
  row.append(preview,cancel,bargain,action);panel.append(row);
  layer.append(panel);doc.body.append(layer,aftermath);
  const statuses=[];
  const buttons=entries.map((entry,i)=>{
    const b=el(doc,'button','vehicle-dealer-item');b.type='button';
    b.style.setProperty('--car-color',entry.color||'#90c5a0');
    const meta=el(doc,'span','vehicle-dealer-item-meta');
    const status=el(doc,'span','vehicle-dealer-item-status');
    statuses.push(status);
    meta.append(el(doc,'strong','vehicle-dealer-item-title',entry.name||entry.kind),status);
    b.append(el(doc,'span','vehicle-dealer-item-chip',entry.id===BASE_ID?'↺':String(i+1).padStart(2,'0')),meta);
    b.setAttribute('aria-label',entry.name||entry.kind);
    b.addEventListener('click',()=>selectIndex(i));list.append(b);return b;
  });
  const comparePrices=[];
  const table=el(doc,'table','vehicle-dealer-table');
  const head=el(doc,'thead'),headRow=el(doc,'tr');
  for(const label of ['Araç','Fiyat','Depo','Vites'])headRow.append(el(doc,'th',null,label));
  head.append(headRow);table.append(head);
  const body=el(doc,'tbody');
  for(const [i,entry] of entries.entries()){
    const t=el(doc,'tr');
    const pick=el(doc,'button','vehicle-dealer-table-pick',entry.name||entry.kind);pick.type='button';
    pick.addEventListener('click',()=>{selectIndex(i);setMode('browse');refresh();buttons[i]?.focus({preventScroll:true});});
    const name=el(doc,'td');name.append(pick);
    const priceCell=el(doc,'td');comparePrices.push(priceCell);
    const tank=tankValue(entry);
    t.append(name,priceCell,el(doc,'td',null,finite(tank)?dollars.format(tank)+' L':'—'),
      el(doc,'td',null,entry.id===BASE_ID&&entry.transmission!=='automatic'?'Manuel':'Otomatik'));
    body.append(t);
  }
  table.append(body);grid.append(table);
  function setMode(next){
    mode=next;layer.dataset.mode=mode;
    if(mode!=='show')showDeadline=0;
    grid.hidden=mode!=='compare';showPanel.hidden=mode!=='show';
    compare.setAttribute('aria-pressed',String(mode==='compare'));
    compare.textContent=mode==='compare'?'Kataloğa dön':'Karşılaştır';
  }
  function showProgress(text,fraction){
    if(showStatus.textContent!==text)showStatus.textContent=text;
    const value=Math.round(clamp(fraction,0,1)*100);
    if(progress.value!==value)progress.value=value;
  }
  function tourAvailable(pos){
    return Boolean(tourResume&&nearVehicleDealerTour(plan,pos)&&Math.hypot(pos.x-tourResume.x,pos.z-tourResume.z)<3.1);
  }
  function showNotice(state=snapshot()){
    const text=localNotice||(typeof state.message==='string'?state.message.slice(0,180):'');
    notice.hidden=!text;notice.textContent=text;
  }
  function setNotice(text=''){localNotice=text;showNotice();}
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
        const audio=new Audio(voiceClips[key]);speaker=audio;setGameMediaVolume(audio,clamp(volume,0,1));
        audio.addEventListener('loadedmetadata',()=>{if(speaker===audio&&finite(audio.duration))talkSpan=clamp(audio.duration,.2,12);},{once:true});
        audio.play().catch(()=>{if(speaker===audio)speaker=null;});
      }catch{speaker=null;}
    }
    return true;
  }
  function trigger(key){
    if(startPerformance(key,true,{position:lookPosition})){
      stopSpeech();talkKey=key;reply.textContent=DEALER_LINES[key];
    }else{viewerWalk=null;clearCamera();backToCounter();present(key,{position:lookPosition});}
    onPresentation?.(key);
  }
  function presentRemote(key,position,listener=lookPosition){
    if(disposed||incidentActive||open&&mode==='show'||!nearVehicleDealerTour(plan,position)||!finite(listener?.x)||!finite(listener?.z))return false;
    const distance=Math.hypot(listener.x-plan.dealer.x,listener.z-plan.dealer.z);
    if(distance>24)return false;
    const delivery={position,volume:.58*clamp(1-distance/24,0,1),caption:false};
    if(startPerformance(key,false,delivery)){stopSpeech();talkKey=key;return true;}
    return present(key,delivery);
  }
  function refresh(){
    const entry=entries[chosen],state=snapshot(),view=dealerView(entry,state);
    const inShow=mode==='show';
    balance.textContent='Bütçe · '+dollars.format(finite(state.cash)?state.cash:0)+' $';
    for(let i=0;i<buttons.length;i++){
      const row=entries[i],meta=dealerView(row,state);
      buttons[i].setAttribute('aria-pressed',String(i===chosen));buttons[i].disabled=pending||inShow;
      statuses[i].textContent=meta.action==='active'?'Kullanımda':meta.action==='select'?'Garajda':dollars.format(priceOf(row,state.offer))+' $';
      comparePrices[i].textContent=row.price===0?'Başlangıç':dollars.format(priceOf(row,state.offer))+' $';
    }
    vehicleName.textContent=entry.name||entry.kind;
    const tank=tankValue(entry);
    vehicleType.textContent=[entry.id===BASE_ID?(entry.transmission==='automatic'?'Otomatik':'Manuel'):'Otomatik',
      finite(tank)?dollars.format(tank)+' L depo':''].filter(Boolean).join(' · ');
    desc.textContent=entry.note||entry.description||'';
    const quoted=priceOf(entry,state.offer);
    price.textContent=entry.price===0?'Başlangıç aracı':dollars.format(quoted)+' $';
    price.dataset.deal=quoted!==entry.price?'true':'false';
    panel.style.setProperty('--car-color',entry.color||'#8ecdb4');
    preview.hidden=entry.id===BASE_ID||ask||bargaining;
    preview.disabled=pending||inShow;
    action.disabled=pending||!view.available||inShow;
    action.textContent=pending?'İşleniyor…':ask&&view.action==='buy'?'Satın al · '+dollars.format(quoted)+' $':view.label;
    bargain.hidden=typeof onNegotiate!=='function'||view.action!=='buy'||ask;
    bargain.disabled=pending;
    bargainingOptions.hidden=!bargaining||bargain.hidden;
    bargain.setAttribute('aria-expanded',String(!bargainingOptions.hidden));
    for(const b of options){b.disabled=pending;b.hidden=bargainingOptions.hidden;}
    cancel.hidden=!ask&&!bargaining;
    showNotice(state);
    return view;
  }
  function selectIndex(n){
    if(pending||mode==='show'||!entries[n])return false;
    chosen=n;ask=bargaining=false;setNotice();
    reply.textContent=SHOWROOM_JOKES[entries[n].id]||'';
    refresh();return true;
  }
  function startShow(){
    if(!open||pending||mode==='show'||entries[chosen].id===BASE_ID)return false;
    const key=entries[chosen].id;
    if(!startPerformance(key,true,{position:lookPosition})){
      setNotice('Sahne yolu kapalı. Önü açılınca tekrar deneyebilirsin.');
      return false;
    }
    talkKey=key;stopSpeech();reply.textContent='';ask=bargaining=false;setMode('show');
    showDeadline=wallNow()+24000;
    showProgress((entries[chosen].name||entries[chosen].kind)+' · Araca gidiyoruz…',0);
    refresh();skip.focus({preventScroll:true});onPresentation?.(key);
    return true;
  }
  function backToCatalog(){
    if(mode!=='show')return false;
    if(lookPosition)tourResume={x:lookPosition.x,z:lookPosition.z};
    viewerWalk=null;stopSpeech();clearCamera();backToCounter();setMode('browse');
    reply.textContent=SHOWROOM_JOKES[entries[chosen].id]||'';
    refresh();preview.focus({preventScroll:true});return true;
  }
  function normalizeResult(result,kind){
    if(result===true)return {ok:true};
    if(result&&typeof result==='object')return result;
    return {ok:false,message:kind==='buy'?'Satın alma tamamlanamadı.':'Araç şu an çıkarılamıyor.'};
  }
  async function negotiate(style){
    if(!open||pending||mode==='show'||!DEALER_BARGAIN_STYLES.includes(style)||typeof onNegotiate!=='function')return;
    const entry=entries[chosen];
    if(dealerView(entry,snapshot()).action!=='buy')return;
    const seq=session;
    bargaining=false;ask=false;pending=true;setNotice();refresh();
    let result;
    try{result=await onNegotiate(entry.id,style);}
    catch{result=null;}
    if(seq!==session||disposed)return;
    pending=false;
    if(result?.escalated||result?.close){close();return;}
    setNotice(typeof result?.message==='string'?result.message.slice(0,180):'Pazarlık sonucu alınamadı.');
    refresh();bargain.focus({preventScroll:true});
  }
  async function commit(){
    if(!open||pending||mode==='show')return;
    const view=refresh(),entry=entries[chosen];
    if(!view.available)return;
    if(view.action==='buy'&&!ask){
      ask=true;bargaining=false;setNotice('Bu aracı satın almak istediğinden emin misin?');refresh();return;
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
  function close(reason='manual'){
    if(!open)return false;
    const cameFromShow=mode==='show';
    if((cameFromShow||reason==='show-complete')&&lookPosition)tourResume={x:lookPosition.x,z:lookPosition.z};
    postShow=reason==='show-complete';postShowFor=postShow?8:0;
    // Hide the modal and release input before the autonomous return walk.
    open=false;pending=false;ask=bargaining=false;++session;stopSpeech();viewerWalk=null;clearCamera();setMode('browse');
    layer.hidden=true;onClose?.(reason);backToCounter();
    return true;
  }
  function interact(pos){
    const resumed=tourAvailable(pos);
    if(incidentActive||!canInteract()||!loaded||!criticalModel||!dealer||
      !(resumed||nearVehicleDealer(plan,pos)))return false;
    if(open)return true;
    lookPosition=pos;postShow=false;aftermath.hidden=true;open=true;ask=bargaining=false;if(!resumed)chosen=0;
    ++session;setMode('browse');setNotice();refresh();layer.hidden=false;prompt.hidden=true;
    onOpen?.();
    if(resumed)reply.textContent=SHOWROOM_JOKES[entries[chosen].id]||'';
    else trigger('greeting');
    buttons[chosen]?.focus({preventScroll:true});return true;
  }
  function key(event){
    if(!open)return;
    // Capture game handling and movement even while focus is on world canvas.
    event.stopImmediatePropagation();
    if(event.code==='Escape'){
      event.preventDefault();if(!event.repeat){if(mode==='show')close();
        else if(ask||bargaining){ask=bargaining=false;setNotice();refresh();}
        else if(mode==='compare'){setMode('browse');refresh();}
        else close();}return;
    }
    if(event.code==='Tab'){
      const targets=(mode==='show'?[closeButton,skip]:mode==='compare'?[closeButton,compare,...Array.from(body.children,row=>row.children[0].children[0])]:
        [closeButton,compare,...buttons,...options,preview,cancel,bargain,action]).filter(b=>!b.disabled&&!b.hidden);
      if(!targets.length)return;event.preventDefault();
      const i=targets.indexOf(doc.activeElement),n=event.shiftKey?(i<=0?targets.length-1:i-1):(i+1)%targets.length;
      targets[n].focus();return;
    }
    if(mode==='show')return;
    if(mode==='browse'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.code)){
      event.preventDefault();
      if(!event.repeat){
        const step=event.code==='ArrowLeft'||event.code==='ArrowUp'?-1:1,n=(chosen+step+entries.length)%entries.length;
        if(selectIndex(n))buttons[n].focus();
      }
    }else if(mode==='browse'&&event.code==='KeyE'){
      event.preventDefault();if(!event.repeat&&ask)void commit();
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
    planters=measureDealershipPlanters(THREE,shell,{minZ:plan.z+4.40,seatY:showFloor});
    // Building and display vehicles occupy the lot, but the forecourt
    // sidewalk and showroom approach remain unobstructed.
    addCollider(plan.x,plan.z-2.98,9.95,6.45,plan.y+7.0);
    criticalModel=true;warmVisual?.(shell);
  }
  async function attachPreview(response,i){
    const source=response?.scene||response;
    if(!source?.isObject3D||disposed)return;
    const p=parking[i],id=offers[i].id;
    let adapted;
    if(source.getObjectByName&&source.isObject3D){
      try{adapted=await adaptDealershipCarAsync(THREE,source,id);}catch{}
    }
    if(disposed)return;
    const vehicle=adapted?.root?.children.some(c=>c.isMesh)?adapted.root:source.clone(true);
    if(vehicle===adapted?.root){
      for(const [index,side] of [[1,'fl'],[2,'fr']]){
        const wheel=vehicle.getObjectByName('wheel_'+index);
        if(wheel)wheel.name='display_wheel_'+side;
      }
      addInterior(THREE,vehicle,false);
    }
    registerMotor(vehicle,id);
    vehicle.position.set(p.x,plan.y+.12,p.z);vehicle.rotation.y=p.yaw;staticVisual(vehicle);
    group.add(vehicle);placed[i]=vehicle;stages[i]=measureDealerCar(THREE,vehicle,i===0?-1:1,showFloor);warmVisual?.(vehicle);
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
  function clearCamera(){
    if(cameraActive)onCinematic?.(null);
    cameraActive=false;cameraShot=null;layer.classList?.remove('is-presenting');
  }
  function showCamera(car,s,t,dt,waiting=false){
    if(!open||reducedMotion()||!onCinematic)return;
    const viewport=doc.defaultView;
    const aspect=viewport?.innerHeight>0?viewport.innerWidth/viewport.innerHeight:1.65;
    const next=dealerCameraFrame(THREE,car,s,t,{dealer:dealer.position,waiting,aspect});
    if(cameraShot){
      const blend=1-Math.exp(-dt*7.5);
      cameraShot.position.lerp(next.position,blend);cameraShot.target.lerp(next.target,blend);
      cameraShot.fov+= (next.fov-cameraShot.fov)*blend;
    }else cameraShot=next;
    layer.classList?.add('is-presenting');
    cameraActive=true;onCinematic(cameraShot);
  }
  function startPerformance(key,viewer,delivery){
    const i=offers.findIndex(item=>item.id===key),car=stages[i];
    if(!dealer||!car)return false;
    const nativeY=dealer.position.y-showFloor;
    const goal=car.stage.clone().add(new THREE.Vector3(0,nativeY,0));
    const path=dealerWalkRoute(dealer.position,goal,{
      cars:stages,obstacles:planters,laneZ:plan.z+10.24,minZ:plan.z+4.40,maxZ:plan.maxZ+.78
    });
    if(!path)return false;
    if(viewer){
      const route=dealerViewerRoute(lookPosition,car,plan,{cars:stages,planters,colliders:collisionBoxes});
      viewerWalk=route?{path:route,index:1,look:car.eye}:null;
    }
    routine={car,path,key,viewer,delivery,elapsed:0,wait:0,travel:Math.max(.35,dealerRouteLength(path)/1.72),
      narrated:false,tap:false,returning:false};
    return true;
  }
  function backToCounter(){
    if(!dealer)return;
    const goal=origin.clone().add(new THREE.Vector3(0,dealer.userData.characterGroundOffsetY||0,0));
    const path=dealerWalkRoute(dealer.position,goal,{
      cars:stages,obstacles:planters,laneZ:plan.z+10.24,minZ:plan.z+4.40,maxZ:plan.maxZ+.78
    });
    if(!path||dealerRouteLength(path)<.06){routine=null;return;}
    routine={path,returning:true,elapsed:0,travel:Math.max(.25,dealerRouteLength(path)/1.67)};
  }
  function rememberBone(bone){
    if(bone&&!restoreBones.has(bone))restoreBones.set(bone,[bone.position.clone(),bone.quaternion.clone()]);
  }
  function restoreDealerPose(){
    for(const [bone,[pos,rot]] of restoreBones){bone.position.copy(pos);bone.quaternion.copy(rot);}
    restoreBones.clear();
  }
  function stagePose(seconds){
    if(!routine)return null;
    let p=routine;p.elapsed+=seconds;
    let waiting=false;
    if(!p.returning&&p.viewer&&viewerWalk&&p.elapsed>=p.travel-.18&&p.wait<3.5){
      p.wait+=seconds;waiting=true;
      p.elapsed=Math.min(p.elapsed,p.travel);
    }
    if(p.returning&&p.elapsed>=p.travel){
      const target=p.path.at(-1);
      dealer.position.set(target.x,target.y,target.z);routine=null;return null;
    }
    const actSpan=Math.max(DEALER_ACT_SPAN,p.narrated&&talkKey===p.key?Math.min(8.7,talkSpan+.10):0);
    if(!p.returning&&p.elapsed>=p.travel+actSpan){
      if(p.viewer&&mode==='show')close('show-complete');
      else{clearCamera();viewerWalk=null;backToCounter();}
      return null;
    }
    const t=clamp(p.elapsed/p.travel,0,1);
    // Ramp up and coast to a planted stop without a frozen first/last metre.
    const q=t<.12?t*t/.2112:t>.88?1-(1-t)**2/.2112:(t-.06)/.88;
    const path=sampleDealerWalk(p.path,q);
    dealer.position.set(path.position.x,path.position.y,path.position.z);
    if(!p.returning&&!p.narrated&&!waiting&&p.elapsed>=Math.max(0,p.travel-.18)){
      p.narrated=true;present(p.key,p.delivery);
    }
    if(p.viewer){
      showCamera(p.car,Math.max(0,p.elapsed-p.travel),t,seconds,waiting);
      const status=waiting?'Yanına geliyoruz…':t<.998?'Araca gidiyoruz…':'Galerici anlatıyor';
      const entry=entries[chosen];
      showProgress((entry.name||entry.kind)+' · '+status,p.elapsed/(p.travel+actSpan));
    }
    const beat=p.elapsed-p.travel;
    const blend=clamp((t-.89)/.11,0,1);
    const facing=p.car?path.facing+directionError(p.car.facing,path.facing)*blend:path.facing;
    return {p,beat,facing,moving:t<.998};
  }
  function poseVehicleContact(scene,bones){
    const {p,beat}=scene, car=p.car;
    if(!bones||!solveArm||!car?.hood||beat<0)return;
    const {lean,brace,arm,tapHeight,press,nod,flourish,tapped}=dealerActingFrame(beat);
    if(tapped&&!p.tap){
      p.tap=true;
      if(open&&p.viewer)onCinematicTap?.(car.hood.clone());
    }
    const hips=bones.hips,spine=bones.spine,upperSpine=bones.spine1||bones.spine2;
    const footSamples=['left','right'].map(side=>{
      const foot=bones[side+'foot'];
      return foot?{point:foot.getWorldPosition(new THREE.Vector3()),q:foot.getWorldQuaternion(new THREE.Quaternion())}:null;
    });
    if(!p.footMarks&&beat>=.20)p.footMarks=footSamples;
    const groundMarks=p.footMarks??footSamples;
    const feet=groundMarks.map(p=>p?.point);
    // Lean from the pelvis with the other shoe fixed on the forecourt.
    const hoodDirection=car.hood.clone().sub(dealer.position).setY(0).normalize();
    const low=clamp((1.10-(car.hood.y-car.seatY))/.40,0,1);
    if(hips){
      rememberBone(hips);
      const desired=hips.getWorldPosition(new THREE.Vector3()).addScaledVector(hoodDirection,(.067+.025*low)*lean);
      desired.y-=(.024+.040*low)*lean;hips.position.copy(hips.parent.worldToLocal(desired));
    }
    if(spine){rememberBone(spine);spine.rotateX((.18+.056*low)*lean);spine.rotateZ(car.side*-.062*lean);}
    if(upperSpine&&upperSpine!==spine){rememberBone(upperSpine);upperSpine.rotateY(car.side*(.16*lean-.22*flourish));}
    if(bones.head){rememberBone(bones.head);bones.head.rotateX(.14*nod);bones.head.rotateY(car.side*.34*flourish);}
    dealer.updateMatrixWorld(true);
    if(!p.braceSide&&p.footMarks)p.braceSide=['left','right'].reduce((best,side,i)=>feet[i]&&(!best||feet[i].distanceToSquared(car.tire)<best.d)?{side,d:feet[i].distanceToSquared(car.tire)}:best,null)?.side;
    const sideToTire=p.braceSide;
    for(const [i,side] of ['left','right'].entries()){
      const upper=bones[side+'upleg'],knee=bones[side+'leg'],foot=bones[side+'foot'];
      if(!upper||!knee||!foot||!feet[i])continue;
      rememberBone(upper);rememberBone(knee);rememberBone(foot);
      const target=feet[i].clone();
      const sole=groundMarks[i].q.clone();
      const lifted=side===sideToTire?brace:0;
      if(lifted>.001){
        const up=new THREE.Vector3(0,1,0),toe=bones[side+'toebase'];
        const along=toe?.getWorldPosition(new THREE.Vector3()).sub(foot.getWorldPosition(new THREE.Vector3()));
        const shoe=clamp(along?.length()??.12,.075,.23);
        const forward=(along??new THREE.Vector3(0,0,1).applyQuaternion(sole)).setY(0);
        if(forward.lengthSq()<.001)forward.set(Math.sin(dealer.rotation.y),0,Math.cos(dealer.rotation.y));
        forward.normalize();
        const oldBasis=new THREE.Matrix4().makeBasis(up.clone().cross(forward),up,forward);
        const newBasis=new THREE.Matrix4().makeBasis(car.tireNormal.clone().cross(car.tireToe),car.tireNormal,car.tireToe);
        const roll=new THREE.Quaternion().setFromRotationMatrix(newBasis.multiply(oldBasis.transpose()));
        sole.slerp(groundMarks[i].q.clone().premultiply(roll),lifted);
        // Ankle stands off the measured rubber. The midpoint of the sole,
        // not the ankle joint, touches the outer sidewall.
        const ankle=car.tire.clone().addScaledVector(car.tireNormal,.085).addScaledVector(car.tireToe,-shoe*.30);
        target.lerp(ankle,lifted).y+=.047*Math.sin(Math.PI*lifted);
      }
      solveArm(dealer,upper,knee,foot,target,Math.max(lean,lifted),side==='left'?1:-1,
        new THREE.Vector3(side==='left'?.28:-.28,-.07,1));
      if(foot.parent){
        const lock=sole.premultiply(foot.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
        foot.quaternion.slerp(lock,Math.max(lean,lifted));
      }
    }
    const target=car.hood.clone().add(new THREE.Vector3(0,.038+tapHeight,0));
    const freeHand=(sign)=>dealer.localToWorld(new THREE.Vector3(sign*(.33+.06*flourish),1.09+press*.045+.20*flourish,-.075+.08*flourish));
    const freeSide=car.side<0?'right':'left',touchSide=freeSide==='right'?'left':'right';
    for(const [side,weight,where] of [
      [touchSide,arm,target],
      [freeSide,Math.max(lean*.58,flourish*.75),freeHand(freeSide==='left'?1:-1)]
    ]){
      const up=bones[side+'arm'],fore=bones[side+'forearm'],hand=bones[side+'hand'];
      if(!up||!fore||!hand||weight<.005)continue;
      rememberBone(up);rememberBone(fore);rememberBone(hand);
      solveArm(dealer,up,fore,hand,where,weight,side==='left'?1:-1,
        new THREE.Vector3(side==='left'?.41:-.41,-.59,.34));
      if(side===touchSide)hand.rotateX(.28*arm+.13*press);
    }
  }
  function poseIncident(bones,beat){
    if(!bones||!solveArm)return;
    const k=t=>{const n=clamp(t,0,1);return n*n*(3-2*n);};
    const t=beat.age*.001;
    const raise=k(t/.18)*(1-k((t-.70)/.92));
    const settle=k(t/.45)*(1-k((t-1.28)/.70));
    const chest=bones.spine1||bones.spine;
    if(chest){rememberBone(chest);chest.rotateX(-.11*raise+.065*settle);}
    if(bones.head){rememberBone(bones.head);bones.head.rotateX(.11*raise+.072*settle*Math.sin(t*7));}
    dealer.updateMatrixWorld(true);
    const yaw=dealer.rotation.y, forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw)),
      lateral=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
    for(const [side,sign] of [['left',1],['right',-1]]){
      const upper=bones[side+'arm'],fore=bones[side+'forearm'],hand=bones[side+'hand'];
      if(!upper||!fore||!hand)continue;
      const shoulder=upper.getWorldPosition(new THREE.Vector3()),elbow=fore.getWorldPosition(new THREE.Vector3()),
        wrist=hand.getWorldPosition(new THREE.Vector3()),length=shoulder.distanceTo(elbow)+elbow.distanceTo(wrist);
      if(length<.12)continue;
      // Keep the authored idle unless a missing or transitioning track
      // produces the horizontal bind pose. Relax that arm before emoting.
      const lowered=(shoulder.y-elbow.y)/Math.max(.001,shoulder.distanceTo(elbow));
      const fallback=lowered<.44;
      const react=side==='right'?raise:raise*.27;
      if(!fallback&&react<.01)continue;
      rememberBone(upper);rememberBone(fore);rememberBone(hand);
      const target=fallback?shoulder.clone().addScaledVector(lateral,sign*length*.075)
        .addScaledVector(forward,length*.08).add(new THREE.Vector3(0,-length*.94,0)):wrist.clone();
      const startled=shoulder.clone().addScaledVector(lateral,sign*length*.14)
        .addScaledVector(forward,length*.53).add(new THREE.Vector3(0,-length*.27,0));
      target.lerp(startled,react);
      solveArm(dealer,upper,fore,hand,target,fallback?1:react,sign,new THREE.Vector3(sign*.24,-.66,.24));
    }
  }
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
    const resumed=tourAvailable(pos);
    const inRange=loaded&&criticalModel&&dealer&&(nearVehicleDealer(plan,pos)||resumed);
    postShowFor=Math.max(0,postShowFor-seconds);
    if(!resumed||postShowFor<=0)postShow=false;
    const permitted=(inRange||open)&&canInteract();
    const available=inRange&&!open&&!incidentActive&&permitted;
    const label=resumed?'Galeri kataloğu':'Galerici';
    if(promptLabel.textContent!==label)promptLabel.textContent=label;
    const hidePrompt=!available||postShow||!showWorldPrompt(),hideAftermath=!available||!postShow;
    if(prompt.hidden!==hidePrompt)prompt.hidden=hidePrompt;
    if(aftermath.hidden!==hideAftermath)aftermath.hidden=hideAftermath;
    if(open&&(!nearVehicleDealerTour(plan,pos)||!permitted)){close('unavailable');return;}
    // Low-end GPUs may deliver far fewer simulation frames than wall time.
    // Do not leave the viewer in a locked overlay after a stalled demo.
    if(open&&mode==='show'&&showDeadline>0&&doc.hidden!==true&&wallNow()>=showDeadline)close('show-complete');
    if(!dealer||range>35){clearCamera();return;}
    restoreDealerPose();
    const beat=incidentBeat&&!incidentBeat.returned?incidentBeat:null;
    if(beat){
      if(beat.age<3900){
        dealer.position.set(beat.driver.x,showFloor+(dealer.userData.characterGroundOffsetY||0),beat.driver.z);
      }else{
        beat.returned=true;backToCounter();
      }
    }
    const actingIncident=beat&&!beat.returned?beat:null;
    const act=actingIncident?null:stagePose(seconds),nextClip=act?.moving?'walk':'idle';
    if(nextClip!==baseClip){baseClip=nextClip;setAnimation?.(dealer,baseClip);}
    const controller=dealer.userData?.animationController,bones=bonesOf?.(dealer);
    // Local mixer advances only near the lot rather than wasting animation
    // time each frame while the player is at the far end of the map.
    if(controller?.advanceSharedWalk)controller.advanceSharedWalk(seconds);
    else controller?.mixer?.update(seconds);
    if(talkAge<talkSpan)talkAge=Math.min(talkSpan,talkAge+seconds);
    const elapsed=speaker&&finite(speaker.currentTime)?speaker.currentTime:talkAge;
    const speaking=elapsed<talkSpan&&talkSpan>0&&(!speaker||!speaker.paused&&!speaker.ended);
    const gesturing=elapsed<talkSpan&&talkSpan>0;
    const look=gesturing&&talkPosition?talkPosition:pos;
    const gaze=actingIncident?Math.atan2(actingIncident.victim.x-dealer.position.x,actingIncident.victim.z-dealer.position.z):
      act?.facing??(inRange||gesturing?Math.atan2(look.x-dealer.position.x,look.z-dealer.position.z):0);
    dealer.rotation.y+=directionError(gaze,dealer.rotation.y)*(1-Math.exp(-seconds*7.5));
    dealer.updateMatrixWorld();
    const index=offers.findIndex(item=>item.id===talkKey);
    if(actingIncident)poseIncident(bones,actingIncident);
    else if(incidentActive&&!act?.moving)poseIncident(bones,{age:3900});
    else if(act&&!act.moving)poseVehicleContact(act,bones);
    if(!actingIncident&&!act&&gesturing&&bones&&solveArm){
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
      if(actingIncident&&actingIncident.age<1420){
        frame.lineElapsed=actingIncident.age/1000;frame.lineDuration=1.42;
        frame.lineText='Hadi canım, bu kadar da olmaz!';frame.speaking=true;frame.speechLevel=.36+.46*Math.abs(Math.sin(actingIncident.age*.033));
      }
      if(poseFace)poseFace(dealer,frame);else face.apply(dealer,frame);
    }
  }
  function setIncidentActive(active,incident=null,age=incident?.age){
    active=Boolean(active);
    if(active!==incidentActive){
      incidentActive=active;
      if(active){close('incident');clearCamera();restoreDealerPose();stopSpeech();prompt.hidden=true;aftermath.hidden=true;postShow=false;}
      else incidentBeat=null;
    }
    if(active&&incident?.source==='dealer'&&finite(age)&&incident.driver&&incident.victim){
      if(incidentBeat?.id!==incident.id){
        incidentBeat={id:incident.id,driver:incident.driver,victim:incident.victim,age,returned:false};
        routine=null;viewerWalk=null;
      }else incidentBeat.age=Math.max(age,incidentBeat.age);
    }
    // Interaction is disabled during recovery, but the real dealer, not a
    // camera-only double, remains a world actor for everyone in range.
    if(dealer)dealer.visible=true;
  }
  function actorPosition(){
    return dealer?{x:dealer.position.x,y:showFloor,z:dealer.position.z}:null;
  }
  function followFrame(position,dt){
    if(!open||incidentActive||!viewerWalk)return null;
    const frame=advanceDealerViewer(viewerWalk.path,viewerWalk.index,position,dt);
    if(frame){
      viewerWalk.index=frame.index;
      if(!frame.moving){
        const target=viewerWalk.look;
        frame.yaw=Math.atan2(position.x-target.x,position.z-target.z);
        viewerWalk=null;
      }
    }
    return frame;
  }
  function dispose(){
    if(disposed)return;close();disposed=true;stopSpeech();clearCamera();restoreDealerPose();
    if(dealer?.userData?.animationController)dealer.userData.animationController.mixer.stopAllAction();
    if(dealer)face?.dispose(dealer);
    for(const c of loadedColliders){const index=collisionBoxes?.indexOf(c);if(index>=0)collisionBoxes.splice(index,1);}
    group.removeFromParent();prompt.remove();layer.remove();aftermath.remove();
    doc.removeEventListener('keydown',key,true);doc.removeEventListener('keyup',handleUp,true);
  }
  prompt.onclick=()=>{if(lookPosition)interact(lookPosition);};
  closeButton.onclick=()=>close();cancel.onclick=()=>{ask=bargaining=false;setNotice();refresh();};action.onclick=()=>void commit();
  preview.onclick=startShow;skip.onclick=backToCatalog;
  compare.onclick=()=>{ask=bargaining=false;setNotice();setMode(mode==='compare'?'browse':'compare');refresh();};
  reopenButton.onclick=()=>{if(lookPosition)interact(lookPosition);};
  resumeButton.onclick=()=>{postShow=false;aftermath.hidden=true;onResume?.();};
  bargain.onclick=()=>{
    if(pending||bargain.hidden)return;
    bargaining=!bargaining;ask=false;setNotice();refresh();
    if(bargaining)options[0]?.focus({preventScroll:true});
  };
  doc.addEventListener('keydown',key,true);doc.addEventListener('keyup',handleUp,true);setMode('browse');refresh();
  return {plan,group,interact,update,followFrame,prepare,refresh,close,present,presentRemote,setIncidentActive,actorPosition,dispose,isOpen:()=>open};
}
