// Camera input is optional. It is never a replacement for the existing input state.
// Frames remain in this client. Only the compact animation coefficients may go in room state.
import {createCameraTracker} from './camera-tracker.mjs?v=1';
import {createCameraGestures} from './camera-gestures.mjs?v=1';
import {createCameraFaceControl,cameraExpressionPacket} from './camera-face-control.mjs?v=1';
const clamp=(n,a,b)=>Math.min(b,Math.max(a,Number.isFinite(n)?n:0));
const motion=()=>({moveX:0,moveY:0,sprint:false,interact:false,punch:false});
const fresh=(now,frame)=>frame&&Number.isFinite(frame.time)&&now-frame.time>=-80&&now-frame.time<400;
export function createCameraInputBridge({gestures=createCameraGestures(),face=createCameraFaceControl(),onLook=()=>{},onStatus=()=>{}}={}){
 let mode='all',latest=null,serial=0,consumed=0,gesturePending=false,gestureReady=false,calibrating=false,calibrationStarted=false;
 let faceState=null,gestureState=motion(),look=null,activeLast=false,enabled=false;
 let label='Kamera kapalı',lastStatus=0;
 const hasGestures=()=>mode!=='face',hasFace=()=>mode==='all'||mode==='face';
 function publish(now=performance.now(),force=false){
  if(force||now-lastStatus>250){
   lastStatus=now;onStatus({label,calibrating,gestureReady,faceReady:Boolean(faceState?.calibrated),active:enabled});
  }
 }
 function resetMotion(){gestureState=motion();look=null;activeLast=false;}
 function enable(next='all'){mode=['all','face','motion','hand','body'].includes(next)?next:'all';enabled=true;latest=null;consumed=serial;face.reset();gestures.reset();gestureReady=false;faceState=null;calibrating=false;calibrationStarted=false;gesturePending=false;resetMotion();label='Kameraya karşı dur, sonra kalibre et';publish(performance.now(),true);}
 function disable(){enabled=false;latest=null;consumed=serial;face.reset();gestures.reset();faceState=null;gestureReady=false;gesturePending=false;calibrating=false;calibrationStarted=false;resetMotion();label='Kamera kapalı';publish(performance.now(),true);}
 function calibrate(){
  if(!enabled)return false;
  gestures.reset();face.reset();if(hasFace())face.calibrate();
  gestureReady=false;gesturePending=hasGestures();calibrating=true;calibrationStarted=true;faceState=null;resetMotion();
  label='Yüzünü ve omuzlarını kameraya çevir, kollarını gevşet';publish(performance.now(),true);return true;
 }
 function feed(frame){
  if(!enabled||!frame||!Number.isFinite(frame.time))return;
  latest=frame;serial++;
  if(gesturePending&&gestures.calibrate(frame,{mirror:true})){gestureReady=true;gesturePending=false;}
  if(hasFace()&&calibrationStarted)faceState=face.sample(frame,{mirror:false});
  if(calibrating&&(!hasGestures()||gestureReady)&&(!hasFace()||faceState?.calibrated)){
   calibrating=false;label='Kalibrasyon hazır';publish(frame.time,true);
  }else if(calibrating)publish(frame.time);
 }
 function tick(now,{active=false,canMove=false,canLook=false,canInteract=()=>false,canPunch=false,interact=()=>{},punch=()=>{}}={}){
  const usable=enabled&&calibrationStarted&&active&&fresh(now,latest)&&!calibrating;
  if(!usable){
   if(activeLast){gestures.sample(latest,{context:{active:false,canInteract:false,canPunch:false},mirror:true});resetMotion();}
   if(enabled&&active&&!fresh(now,latest)){label=latest?'Kamera yavaş · tek takip modunu dene':'Kamera görüntüsü bekleniyor';publish(now);}
   consumed=serial;return motion();
  }
  if(!activeLast){look=null;gestureState=motion();activeLast=true;}
  if(serial!==consumed){
   consumed=serial;
   if(hasFace()&&faceState?.valid&&faceState?.calibrated&&canLook){
    const target={yaw:clamp(faceState.headYaw+faceState.eyeYaw,-1.35,1.35),pitch:clamp(faceState.headPitch+faceState.eyePitch,-.9,.9)};
    if(look){
     const dy=clamp(target.yaw-look.yaw,-.19,.19),dp=clamp(target.pitch-look.pitch,-.14,.14);
     onLook(dy,dp);look.yaw+=dy;look.pitch+=dp;
    }else look=target;
   }else look=null;
   const focus=hasGestures()&&gestureReady?(typeof canInteract==='function'?canInteract():canInteract):null;
   const interactAllowed=Boolean(focus);
   if(hasGestures()&&gestureReady){
    const v=gestures.sample(latest,{context:{active:true,canInteract:interactAllowed,canPunch:Boolean(canPunch),targetKey:focus?.key,interactKind:focus?.kind},mirror:true});
    gestureState={moveX:clamp(v?.moveX,-1,1),moveY:clamp(v?.moveY,0,1),sprint:v?.sprint===true,interact:v?.interact===true,punch:v?.punch===true};
    if(gestureState.interact&&interactAllowed){interact(focus);gestureState=motion();}
    else if(gestureState.punch&&canPunch){punch();gestureState=motion();}
    // Edge commands are consumed exactly once, continuous movement can survive until next sample.
    gestureState.interact=false;gestureState.punch=false;
    label=v?.status||'Kamera kontrolü hazır';
   }else label=faceState?.valid&&faceState?.calibrated?'Yüz ve bakış açık':'Kalibrasyon gerekiyor';
   publish(now);
  }
  if(!canMove)return motion();
  return {...gestureState,interact:false,punch:false};
 }
 function expression(now,active){
  if(!enabled||!active||calibrating||!fresh(now,latest)||!hasFace()||!faceState?.valid||!faceState?.calibrated)return null;
  return cameraExpressionPacket(faceState);
 }
 return {enable,disable,calibrate,feed,tick,expression,get ready(){return enabled&&!calibrating&&(gestureReady||Boolean(faceState?.calibrated));}};
}
export function mountCameraGameControl({THREE,mobile=false,settings,gameplay,onLook=()=>{}}={}){
 const root=document.createElement('section');
 root.className='menu-graphics-performance camera-control-settings';
 root.innerHTML='<label class="menu-field" for="camera-control-mode">Kamera ile hareket <small>Deneysel</small></label><select id="camera-control-mode"><option value="all">El + vücut + yüz</option><option value="motion">El + vücut</option><option value="hand">Yalnız el</option><option value="body">Yalnız vücut</option><option value="face">Yalnız yüz ve bakış</option></select><p class="camera-control-note">İlk açılışta takip modelleri indirilir (yaklaşık 26 MB). Kamera görüntüsü ve yüz noktaları cihazında kalır; odada sadece oyun hareketleri ve mimik değerleri paylaşılır. Her zaman normal tuşları kullanabilirsin.</p><div class="camera-preview-wrap" hidden><video autoplay muted playsinline aria-label="Yerel kamera önizlemesi"></video><span>Yüzün, omuzların ve ellerin görünsün.</span></div><div class="camera-control-buttons"><button type="button" id="camera-control-enable">Kamerayı aç</button><button type="button" id="camera-control-calibrate" disabled>Kalibre et</button></div><output id="camera-control-status" role="status" aria-live="polite">Kamera kapalı.</output><details><summary>Hareketler</summary><p>Yakındaki nesneye bakıp havada düğmeye bas veya elinle tutup çek. Yumruk hareketi V tuşu gibi çalışır. Kollarını ritimli salla: yavaş yürüyüş, hızlı koşu. Gövdeni yana çevirerek yön ver. Başın kamerayı, gözlerin küçük bakışları kontrol eder. Kamera kontrolü araç sürmez.</p></details>';
 const style=document.createElement('style');
 style.textContent='.camera-control-settings{display:grid;gap:7px}.camera-control-settings small{font-size:10px;color:#d9b783;border:1px solid #806b49;padding:2px 5px;border-radius:4px}.camera-control-note,.camera-control-settings details p{font:12px/1.45 system-ui,sans-serif;margin:2px 0;color:#c3b7a6}.camera-control-settings output{font:600 12px/1.4 system-ui,sans-serif;color:#dfc08e}.camera-control-settings .camera-control-buttons{display:grid;grid-template-columns:1fr 1fr;gap:8px}.camera-control-buttons button{margin:0;padding:9px 10px;font:600 12px system-ui,sans-serif;letter-spacing:0;border-radius:7px}.camera-control-buttons button:disabled{opacity:.45;cursor:default}.camera-preview-wrap{position:relative;overflow:hidden;border-radius:7px;background:#101012}.camera-preview-wrap[hidden]{display:none}.camera-preview-wrap video{display:block;width:100%;max-height:132px;object-fit:contain;transform:scaleX(-1)}.camera-preview-wrap span{display:block;text-align:center;padding:5px;font:11px system-ui,sans-serif;color:#ccb897}.camera-input-hud{position:fixed;z-index:8;left:50%;top:max(7px,env(safe-area-inset-top));transform:translateX(-50%);max-width:min(260px,40vw);display:flex;align-items:center;justify-content:center;gap:6px;background:#1b150ee0;border:1px solid #ac8659;color:#f2d9b0;border-radius:16px;font:600 10px/1.15 system-ui,sans-serif;padding:4px 6px;pointer-events:auto}.camera-input-hud[hidden]{display:none}.camera-input-hud span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.camera-input-hud button{margin:0;padding:5px 8px;letter-spacing:0;font:600 10px system-ui;border-radius:12px;background:#552f24;white-space:nowrap}.camera-input-hud i{display:block;flex:none;width:6px;height:6px;border-radius:50%;background:#7fdaa2}.camera-input-hud[data-ready="false"] i{background:#f6b35e}';
 document.head.append(style);
 if(settings){const help=settings.querySelector('#menu-control-help');settings.insertBefore(root,help||null);}
 const video=root.querySelector('video'),mode=root.querySelector('select'),enable=root.querySelector('#camera-control-enable'),calibrate=root.querySelector('#camera-control-calibrate'),preview=root.querySelector('.camera-preview-wrap'),status=root.querySelector('output');
 const hud=document.createElement('aside');hud.className='camera-input-hud';hud.hidden=true;hud.innerHTML='<i></i><span>Kamera hazırlanıyor</span><button type="button" title="Kamerayı kapat">Kapat</button>';document.body.append(hud);
 const sink=document.createElement('div');sink.id='camera-video-sink';sink.style.cssText='position:fixed;bottom:0;left:0;width:2px;height:2px;opacity:.015;pointer-events:none;overflow:hidden;z-index:0';sink.setAttribute('aria-hidden','true');document.body.append(sink);
 let tracker=null,generation=0,running=false,starting=false,enteredGame=false,trackerFps=0,lastStatus='Kamera kapalı',trackerMessage='';
 const bridge=createCameraInputBridge({onLook,onStatus:s=>{
  lastStatus=s.label;hud.dataset.ready=String(s.gestureReady||s.faceReady);
  if(running){const text=s.label+(trackerFps>0?' · '+trackerFps.toFixed(1)+' FPS':'');status.textContent=text;hud.querySelector('span').textContent=text;}
 }});
 function statusText(text){status.textContent=text;hud.querySelector('span').textContent=text;}
 function stop(reason='Kamera kapalı.'){
  generation++;const old=tracker;tracker=null;old?.stop();running=false;starting=false;enteredGame=false;trackerFps=0;bridge.disable();
  if(video.parentNode!==preview)preview.prepend(video);video.removeAttribute('style');
  preview.hidden=true;enable.textContent='Kamerayı aç';calibrate.disabled=true;mode.disabled=false;hud.hidden=true;statusText(reason);
 }
 async function start(){
  const id=++generation,selected=mode.value;starting=true;running=false;mode.disabled=true;enable.textContent='İptal';statusText('Kamera izni ve modeller hazırlanıyor…');preview.hidden=false;
  try{
   const instance=createCameraTracker({mobile,maxFps:mobile?10:16,hands:['all','motion','hand'].includes(selected),pose:['all','motion','body'].includes(selected),face:['all','face'].includes(selected),
    onFrame(f){if(generation===id)bridge.feed(f);},
    onStatus(s){if(generation!==id)return;trackerMessage=s?.message||'';trackerFps=Number.isFinite(s?.fps)?s.fps:0;if(starting&&trackerMessage)statusText(trackerMessage);if(running&&['idle','stopped','error'].includes(s?.state))stop(trackerMessage||'Kamera kapandı.');},
    onError(error){if(generation===id)stop(error?.message||'Kamera açılamadı. Normal kontroller çalışır.');}});
   tracker=instance;
   if(!await instance.start({video})){if(generation===id)stop(trackerMessage||'Kamera açılamadı.');return;}
   if(generation!==id){instance.stop();return;}
   starting=false;running=true;bridge.enable(selected);enable.textContent='Kamerayı kapat';calibrate.disabled=false;statusText('Kameraya bak ve Kalibre et düğmesine bas.');
  }catch(error){if(generation===id)stop('Kamera açılamadı: '+(error?.message||'izin veya model hatası'));}
 }
 enable.addEventListener('click',()=>running||starting?stop():void start());
 calibrate.addEventListener('click',()=>bridge.calibrate());
 hud.querySelector('button').addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();});
 hud.querySelector('button').addEventListener('click',e=>{e.stopPropagation();stop();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&(running||starting))stop('Sayfa gizlendiği için kamera kapatıldı.');});
 addEventListener('pagehide',()=>stop());
 return {tick(now,ctx){
   const game=Boolean(gameplay?.());hud.hidden=!game||!running;
   // WebKit may suspend a video under display:none. Keep capture video attached
   // to a real, unobtrusive in-game surface while its menu is closed.
   if(running&&game&&video.parentNode!==sink){sink.append(video);video.style.cssText='width:2px;height:2px';void video.play()?.catch(()=>{});}
   else if(running&&!game&&video.parentNode!==preview){preview.prepend(video);video.removeAttribute('style');void video.play()?.catch(()=>{});}
   if(game)enteredGame=true;
   if(enteredGame&&!game&&ctx?.exited)stop();
   return running?bridge.tick(now,ctx):motion();
 },expression(now=performance.now()){return running?bridge.expression(now,Boolean(gameplay?.())):null;},stop,get active(){return running;}};
}
