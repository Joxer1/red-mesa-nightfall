// Camera input is optional. It is never a replacement for the existing input state.
// Frames remain in this client. Only the compact animation coefficients may go in room state.
import {createCameraTracker} from './camera-tracker.mjs?v=3';
import {createCameraGestures} from './camera-gestures.mjs?v=2';
import {createCameraFaceControl,cameraExpressionPacket} from './camera-face-control.mjs?v=2';
const clamp=(n,a,b)=>Math.min(b,Math.max(a,Number.isFinite(n)?n:0));
const motion=()=>({moveX:0,moveY:0,sprint:false,interact:false,punch:false});
const stamp=(frame,key)=>!frame?null:Number.isFinite(frame[key])?frame[key]:key in frame?null:frame.time;
const recent=(now,time,limit)=>Number.isFinite(time)&&now-time>=-80&&now-time<=limit;
export const CAMERA_INPUT_LIMITS=Object.freeze({receipt:530,gestureCapture:900,moveReceipt:470,moveCapture:850,face:900,faceReceipt:650,manual:320});
export function createCameraInputBridge({gestures=createCameraGestures(),face=createCameraFaceControl(),onLook=()=>{},onStatus=()=>{}}={}){
 let mode='all',latest=null,received=-Infinity,serial=0,consumed=0,gesturePending=false,gestureReady=false,calibrating=false,calibrationStarted=false;
 let faceState=null,lastFaceStamp=-Infinity,faceReceived=-Infinity,gestureState=motion(),look=null,activeLast=false,enabled=false;
 let label='Kamera kapalı',focusLabel='',lastStatus=0,lastTick=null,manualUntil=-Infinity,lastActionAt=-Infinity,actionLabel='';
 let settings={headGain:1.35,eyeGain:1.0,edgeTurn:true,invertEyes:false};
 const hasGestures=()=>mode!=='face',hasFace=()=>mode==='all'||mode==='face'||mode==='hands-face';
 const vision=(now)=>({hand:recent(now,stamp(latest,'handsTime'),1000)&&Boolean(latest?.hands?.length),
  body:recent(now,stamp(latest,'poseTime'),1000)&&Boolean(latest?.pose?.length),
  face:recent(now,lastFaceStamp,CAMERA_INPUT_LIMITS.face)&&Boolean(faceState?.valid)});
 const faceFresh=now=>recent(now,lastFaceStamp,CAMERA_INPUT_LIMITS.face)&&recent(now,faceReceived,CAMERA_INPUT_LIMITS.faceReceipt)&&faceState?.valid&&faceState?.calibrated;
 function publish(now=performance.now(),force=false){
  if(force||now-lastStatus>180){
   lastStatus=now;onStatus({label:now-lastActionAt<900&&actionLabel?actionLabel:label,focusLabel,calibrating,gestureReady,faceReady:Boolean(faceState?.calibrated),active:enabled,seen:vision(now)});
  }
 }
 function resetMotion(){gestureState=motion();look=null;activeLast=false;lastTick=null;focusLabel='';}
 function resetSamples(){latest=null;received=-Infinity;consumed=serial;faceState=null;lastFaceStamp=-Infinity;faceReceived=-Infinity;lastActionAt=-Infinity;actionLabel='';}
 function enable(next='all'){mode=['all','face','motion','hand','body','hands-face'].includes(next)?next:'all';enabled=true;resetSamples();face.reset();gestures.reset();gestureReady=false;calibrating=false;calibrationStarted=false;gesturePending=false;resetMotion();label='Kameraya karşı dur, sonra kalibre et';publish(performance.now(),true);}
 function disable(){enabled=false;resetSamples();face.reset();gestures.reset();gestureReady=false;gesturePending=false;calibrating=false;calibrationStarted=false;resetMotion();label='Kamera kapalı';publish(performance.now(),true);}
 function configure(values={}){settings={headGain:clamp(values.headGain??settings.headGain,.6,2),eyeGain:clamp(values.eyeGain??settings.eyeGain,0,2),edgeTurn:values.edgeTurn??settings.edgeTurn,invertEyes:values.invertEyes??settings.invertEyes};look=null;}
 function noteManualLook(now=performance.now()){manualUntil=now+CAMERA_INPUT_LIMITS.manual;look=null;}
 function calibrate(){
  if(!enabled)return false;
  gestures.reset();face.reset();if(hasFace())face.calibrate();
  gestureReady=false;gesturePending=hasGestures();calibrating=true;calibrationStarted=true;faceState=null;lastFaceStamp=-Infinity;faceReceived=-Infinity;resetMotion();
  label='Yüzünü ve omuzlarını kameraya çevir, kollarını gevşet';publish(performance.now(),true);return true;
 }
 function feed(frame,arrived=frame?.time){
  if(!enabled||!frame||!Number.isFinite(frame.time)||!Number.isFinite(arrived)||frame.time<(latest?.time??-Infinity))return;
  latest=frame;received=arrived;serial++;
  if(gesturePending&&gestures.calibrate(frame,{mirror:true})){gestureReady=true;gesturePending=false;}
  // A fresh pose/hand result can repeat the last face observation. Never let
  // cached face data train calibration or falsely refresh gaze.
  const ft=stamp(frame,'faceTime');
  if(hasFace()&&calibrationStarted&&Number.isFinite(ft)&&ft>lastFaceStamp){faceState=face.sample({...frame,time:ft},{mirror:false,headGain:settings.headGain,eyeGain:settings.eyeGain});lastFaceStamp=ft;faceReceived=arrived;}
  if(calibrating&&(!hasGestures()||gestureReady)&&(!hasFace()||faceState?.calibrated)){
   calibrating=false;label='Kalibrasyon hazır';publish(arrived,true);
  }else if(calibrating){
   label=gestureReady?'El/vücut hazır · yüz bekleniyor':faceState?.calibrated?'Yüz hazır · el/vücut bekleniyor':'Kalibrasyon: kameraya bak';
   publish(arrived);
  }
 }
 function applyLook(now,allowed){
  const dt=lastTick===null?0:clamp((now-lastTick)/1000,0,.075);
  lastTick=now;
  if(!hasFace()||!allowed||now<manualUntil||!faceFresh(now)){look=null;return;}
  const eyeSign=settings.invertEyes?-1:1;
  const target={yaw:clamp((faceState.lookHeadYaw??faceState.headYaw*settings.headGain)+(faceState.lookEyeYaw??faceState.eyeYaw*settings.eyeGain)*eyeSign,-1.9,1.9),
   pitch:clamp((faceState.lookHeadPitch??faceState.headPitch*settings.headGain)+(faceState.lookEyePitch??faceState.eyePitch*settings.eyeGain)*eyeSign,-1.05,1.05)};
  if(!look){look=target;return;} // no snap on first frame/reacquire
  // Consume target error on *every game frame*, not just ML samples.
  // At 4 FPS the old version only moved once and discarded residual error.
  const errorYaw=target.yaw-look.yaw,errorPitch=target.pitch-look.pitch;
  const alpha=1-Math.exp(-dt*15);
  const dy=clamp(errorYaw*alpha,-3.5*dt,3.5*dt),dp=clamp(errorPitch*alpha,-2.6*dt,2.6*dt);
  look.yaw+=dy;look.pitch+=dp;
  // Turning the head to the edge for a moment permits a full body turn,
  // without treating tiny eye jitter as a continuous rotation.
  const head=faceState.headYaw;
  const edge=settings.edgeTurn&&Math.abs(head)>.38?Math.sign(head)*Math.min(1.9,(Math.abs(head)-.38)*3.4)*dt:0;
  if(Math.abs(dy+edge)>.0002||Math.abs(dp)>.0002)onLook(dy+edge,dp);
 }
 function tick(now,{active=false,canMove=false,canLook=false,canInteract=()=>false,canPunch=false,interact=()=>{},punch=()=>{}}={}){
  const usable=enabled&&calibrationStarted&&active&&recent(now,received,CAMERA_INPUT_LIMITS.receipt)&&recent(now,latest?.time,CAMERA_INPUT_LIMITS.gestureCapture);
  if(!usable){
   if(activeLast){gestures.sample(latest,{context:{active:false,canInteract:false,canPunch:false},mirror:true});resetMotion();}
   if(enabled&&active&&(!recent(now,received,CAMERA_INPUT_LIMITS.receipt)||!recent(now,latest?.time,CAMERA_INPUT_LIMITS.gestureCapture))){label=latest?'Kamera yavaş · tek takip modunu dene':'Kamera görüntüsü bekleniyor';publish(now);}
   consumed=serial;return motion();
  }
  if(!activeLast){look=null;gestureState=motion();activeLast=true;lastTick=null;}
  applyLook(now,canLook);
  // Allow independent calibrated sub-controls. Lack of a visible face must
  // never block a working hand or torso, and the opposite is also true.
  if(serial!==consumed){
   consumed=serial;
   const focus=hasGestures()&&gestureReady?(typeof canInteract==='function'?canInteract():canInteract):null;
   const interactAllowed=Boolean(focus);focusLabel=focus?.label||'';
   if(hasGestures()&&gestureReady){
    const v=gestures.sample(latest,{context:{active:true,canInteract:interactAllowed,canPunch:Boolean(canPunch),targetKey:focus?.key,interactKind:focus?.kind},mirror:true});
    gestureState={moveX:clamp(v?.moveX,-1,1),moveY:clamp(v?.moveY,0,1),sprint:v?.sprint===true,interact:v?.interact===true,punch:v?.punch===true};
    if(gestureState.interact&&interactAllowed){interact(focus);gestureState=motion();lastActionAt=now;actionLabel='Etkileşim algılandı';}
    else if(gestureState.punch&&canPunch){punch();gestureState=motion();lastActionAt=now;actionLabel='Yumruk algılandı';}
    gestureState.interact=false;gestureState.punch=false;
    label=v?.status||'Kamera kontrolü hazır';
   }else label=faceFresh(now)?'Yüz ve bakış açık':'Kalibrasyon gerekiyor';
   publish(now);
  }
  if(!canMove||!recent(now,received,CAMERA_INPUT_LIMITS.moveReceipt)||!recent(now,stamp(latest,'poseTime'),CAMERA_INPUT_LIMITS.moveCapture))return motion();
  return {...gestureState,interact:false,punch:false};
 }
 function expression(now,active){
  if(!enabled||!active||!hasFace()||!faceFresh(now))return null;
  return cameraExpressionPacket(faceState);
 }
 return {enable,disable,calibrate,configure,noteManualLook,feed,tick,expression,get ready(){return enabled&&(gestureReady||Boolean(faceState?.calibrated));}};
}
export function mountCameraGameControl({THREE,mobile=false,settings,gameplay,onLook=()=>{}}={}){
 const root=document.createElement('section');
 root.className='menu-graphics-performance camera-control-settings';
 root.innerHTML='<label class="menu-field" for="camera-control-mode">Kamera ile hareket <small>Deneysel</small></label><select id="camera-control-mode"><option value="all">El + vücut + yüz</option><option value="hands-face">El + yüz (hızlı)</option><option value="motion">El + vücut</option><option value="hand">Yalnız el</option><option value="body">Yalnız vücut</option><option value="face">Yalnız yüz ve bakış</option></select><p class="camera-control-note">İlk açılışta takip modelleri indirilir (yaklaşık 26 MB). Kamera görüntüsü ve yüz noktaları cihazında kalır; odada sadece oyun hareketleri ve mimik değerleri paylaşılır. Her zaman normal tuşları kullanabilirsin.</p><div class="camera-preview-wrap" hidden><video autoplay muted playsinline aria-label="Yerel kamera önizlemesi"></video><span>Yüzün, omuzların ve ellerin görünsün.</span></div><div class="camera-control-buttons"><button type="button" id="camera-control-enable">Kamerayı aç</button><button type="button" id="camera-control-calibrate" disabled>Kalibre et</button></div><output id="camera-control-status" role="status" aria-live="polite">Kamera kapalı.</output><output id="camera-control-rates" aria-live="off"></output><div class="camera-sensitivity"><label>Baş hassasiyeti <input id="camera-head-gain" type="range" min="0.6" max="2" step="0.05" value="1.35"></label><label>Göz hassasiyeti <input id="camera-eye-gain" type="range" min="0" max="2" step="0.1" value="1"></label><label><input type="checkbox" id="camera-edge-turn" checked> Başını yana çevirip tutunca sürekli dön</label><label><input type="checkbox" id="camera-invert-eyes"> Göz yönünü ters çevir</label></div><details><summary>Hareketler</summary><p>Yakındaki nesneye bakıp havada düğmeye bas veya elinle tutup çek. Yumruk hareketi V tuşu gibi çalışır. Kollarını ritimli salla: yavaş yürüyüş, hızlı koşu. Gövdeni yana çevirerek yön ver. Başın kamerayı, gözlerin küçük bakışları kontrol eder. Kamera kontrolü araç sürmez.</p></details>';
 const style=document.createElement('style');
 style.textContent='.camera-sensitivity{display:grid;gap:5px;font:12px system-ui;color:#e2cba9}.camera-sensitivity label{display:flex;align-items:center;gap:8px}.camera-sensitivity input[type=range]{max-width:50%;accent-color:#d6ab79}.camera-focus-hint[hidden]{display:none}.camera-focus-hint{display:block;max-width:180px;overflow:hidden;text-overflow:ellipsis;color:#ffdf91;font-size:10px;line-height:1.2}.camera-input-hud .camera-hud-info{display:flex;flex-direction:column;min-width:0}.camera-control-settings{display:grid;gap:7px}.camera-control-settings small{font-size:10px;color:#d9b783;border:1px solid #806b49;padding:2px 5px;border-radius:4px}.camera-control-note,.camera-control-settings details p{font:12px/1.45 system-ui,sans-serif;margin:2px 0;color:#c3b7a6}.camera-control-settings output{font:600 12px/1.4 system-ui,sans-serif;color:#dfc08e}.camera-control-settings .camera-control-buttons{display:grid;grid-template-columns:1fr 1fr;gap:8px}.camera-control-buttons button{margin:0;padding:9px 10px;font:600 12px system-ui,sans-serif;letter-spacing:0;border-radius:7px}.camera-control-buttons button:disabled{opacity:.45;cursor:default}.camera-preview-wrap{position:relative;overflow:hidden;border-radius:7px;background:#101012}.camera-preview-wrap[hidden]{display:none}.camera-preview-wrap video{display:block;width:100%;max-height:132px;object-fit:contain;transform:scaleX(-1)}.camera-preview-wrap span{display:block;text-align:center;padding:5px;font:11px system-ui,sans-serif;color:#ccb897}.camera-input-hud{position:fixed;z-index:8;left:50%;top:max(7px,env(safe-area-inset-top));transform:translateX(-50%);max-width:min(260px,40vw);display:flex;align-items:center;justify-content:center;gap:6px;background:#1b150ee0;border:1px solid #ac8659;color:#f2d9b0;border-radius:16px;font:600 10px/1.15 system-ui,sans-serif;padding:4px 6px;pointer-events:auto}.camera-input-hud[hidden]{display:none}.camera-input-hud span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.camera-input-hud button{margin:0;padding:5px 8px;letter-spacing:0;font:600 10px system-ui;border-radius:12px;background:#552f24;white-space:nowrap}.camera-input-hud i{display:block;flex:none;width:6px;height:6px;border-radius:50%;background:#7fdaa2}.camera-input-hud[data-ready="false"] i{background:#f6b35e}';
 document.head.append(style);
 if(settings){const help=settings.querySelector('#menu-control-help');settings.insertBefore(root,help||null);}
 const video=root.querySelector('video'),mode=root.querySelector('select'),enable=root.querySelector('#camera-control-enable'),calibrate=root.querySelector('#camera-control-calibrate'),preview=root.querySelector('.camera-preview-wrap'),status=root.querySelector('output');
 const hud=document.createElement('aside');hud.className='camera-input-hud';hud.hidden=true;hud.innerHTML='<i></i><div class="camera-hud-info"><span>Kamera hazırlanıyor</span><small class="camera-focus-hint" hidden></small></div><button type="button" title="Kamerayı kapat">Kapat</button>';document.body.append(hud);
 const sink=document.createElement('div');sink.id='camera-video-sink';sink.style.cssText='position:fixed;bottom:0;left:0;width:2px;height:2px;opacity:.015;pointer-events:none;overflow:hidden;z-index:0';sink.setAttribute('aria-hidden','true');document.body.append(sink);
 let tracker=null,generation=0,running=false,starting=false,enteredGame=false,trackerFps=0,modelFps={},modelLatency={},backend='',lastStatus='Kamera kapalı',trackerMessage='',lastSeen={},lastFocus='';
 const rateRows=()=>[['El','hands','hand'],['Vücut','pose','body'],['Yüz','face','face']].filter(([,key])=>Number.isFinite(modelFps[key])&&({hands:['all','motion','hand','hands-face'],pose:['all','motion','body'],face:['all','face','hands-face']}[key]).includes(mode.value));
 function showRates(){
  if(!running)return;
  const rows=rateRows(),compact=rows.map(([name,key])=>name+' '+Math.round(modelFps[key])).join(' / ');
  const text=lastStatus+(compact?' · '+compact+' FPS':trackerFps>0?' · '+trackerFps.toFixed(1)+' FPS':'');
  if(status.textContent!==text)status.textContent=text;
  const hudText=hud.querySelector('span');if(hudText.textContent!==text)hudText.textContent=text;
  const focus=hud.querySelector('small');focus.hidden=!lastFocus;focus.textContent=lastFocus?'Hedef: '+lastFocus:'';
  const rates=root.querySelector('#camera-control-rates');
  rates.textContent=rows.map(([name,key,seen])=>name+' '+modelFps[key].toFixed(1)+' FPS'+(Number.isFinite(modelLatency[key])?' / '+Math.round(modelLatency[key])+' ms':'')+' '+(lastSeen?.[seen]?'✓':'–')).join(' · ')+(backend?' · '+backend:'');
 }
 const bridge=createCameraInputBridge({onLook,onStatus:s=>{
  lastStatus=s.label;lastSeen=s.seen;lastFocus=s.focusLabel;hud.dataset.ready=String(s.gestureReady||s.faceReady);
  showRates();
 }});
 function statusText(text){status.textContent=text;hud.querySelector('span').textContent=text;}
 function stop(reason='Kamera kapalı.'){
  generation++;const old=tracker;tracker=null;old?.stop();running=false;starting=false;enteredGame=false;trackerFps=0;modelFps={};modelLatency={};backend='';root.querySelector('#camera-control-rates').textContent='';bridge.disable();
  if(video.parentNode!==preview)preview.prepend(video);video.removeAttribute('style');
  preview.hidden=true;enable.textContent='Kamerayı aç';calibrate.disabled=true;mode.disabled=false;hud.hidden=true;statusText(reason);
 }
 async function start(){
  const id=++generation,selected=mode.value;starting=true;running=false;mode.disabled=true;enable.textContent='İptal';statusText('Kamera izni ve modeller hazırlanıyor…');preview.hidden=false;
  try{
   const instance=createCameraTracker({mobile,maxFps:mobile?15:24,hands:['all','motion','hand','hands-face'].includes(selected),pose:['all','motion','body'].includes(selected),face:['all','face','hands-face'].includes(selected),
    onFrame(f){if(generation===id)bridge.feed(f,Number.isFinite(f.arrivalTime)?f.arrivalTime:performance.now());},
    onStatus(s){if(generation!==id)return;trackerMessage=s?.message||'';trackerFps=Number.isFinite(s?.fps)?s.fps:0;modelFps=s?.rates||s?.modelFps||s?.fpsByModel||modelFps;modelLatency=s?.latencies||modelLatency;backend=s?.delegate?String(s.delegate)+(s.worker?' · arka plan':' · hafif mod'):backend;if(starting&&trackerMessage)statusText(trackerMessage);if(running&&['idle','stopped','error'].includes(s?.state))stop(trackerMessage||'Kamera kapandı.');else showRates();},
    onError(error){if(generation===id)stop(error?.message||'Kamera açılamadı. Normal kontroller çalışır.');}});
   tracker=instance;
   if(!await instance.start({video})){if(generation===id)stop(trackerMessage||'Kamera açılamadı.');return;}
   if(generation!==id){instance.stop();return;}
   starting=false;running=true;bridge.enable(selected);enable.textContent='Kamerayı kapat';calibrate.disabled=false;statusText('Kameraya bak ve Kalibre et düğmesine bas.');
  }catch(error){if(generation===id)stop('Kamera açılamadı: '+(error?.message||'izin veya model hatası'));}
 }
 enable.addEventListener('click',()=>running||starting?stop():void start());
 calibrate.addEventListener('click',()=>bridge.calibrate());
 const prefKey='son-cikis.camera-controls.preferences.v2';
 const prefControls=[['camera-head-gain','headGain'],['camera-eye-gain','eyeGain'],['camera-edge-turn','edgeTurn'],['camera-invert-eyes','invertEyes']];
 const readSensitivity=()=>{const values={};for(const [id,key] of prefControls){const control=root.querySelector('#'+id);values[key]=control.type==='checkbox'?control.checked:Number(control.value);}bridge.configure(values);try{localStorage.setItem(prefKey,JSON.stringify({...values,mode:mode.value}));}catch{}};
 try{const saved=JSON.parse(localStorage.getItem(prefKey)||'null');if(saved){if([...mode.options].some(o=>o.value===saved.mode))mode.value=saved.mode;for(const [id,key] of prefControls){const control=root.querySelector('#'+id);if(control.type==='checkbox'&&typeof saved[key]==='boolean')control.checked=saved[key];else if(control.type==='range'&&Number.isFinite(saved[key]))control.value=String(saved[key]);}}}catch{}
 readSensitivity();mode.addEventListener('change',readSensitivity);
 for(const [id] of prefControls)root.querySelector('#'+id).addEventListener('input',readSensitivity);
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
 },noteManualLook:now=>bridge.noteManualLook(now),expression(now=performance.now()){return running?bridge.expression(now,Boolean(gameplay?.())):null;},stop,get active(){return running;}};
}
