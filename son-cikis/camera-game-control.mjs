// Camera is solely an opt-in avatar expression source. No gameplay input API.
import {createCameraTracker} from './camera-tracker.mjs?v=4';
import {createCameraFaceControl,cameraExpressionPacket} from './camera-face-control.mjs?v=4';
const fresh=(now,stamp,limit)=>Number.isFinite(stamp)&&now-stamp>=-80&&now-stamp<=limit;
export function createCameraExpressionBridge({face=createCameraFaceControl(),onStatus=()=>{}}={}){
 let enabled=false,lastStamp=-Infinity,lastReceipt=-Infinity,result=null,packet=null;
 const report=(label,ready=false)=>onStatus({label,ready});
 function calibrate(){if(!enabled)return false;face.calibrate();lastStamp=lastReceipt=-Infinity;result=null;packet=null;report('Kalibrasyon: rahat bir yüzle kameraya bak');return true;}
 function enable(){enabled=true;calibrate();}
 function disable(){enabled=false;face.reset();result=null;packet=null;lastStamp=lastReceipt=-Infinity;report('Kamera kapalı');}
 function feed(frame,arrived=frame?.arrivalTime??frame?.time){
  const stamp=frame?.faceTime;
  if(!enabled||!Number.isFinite(stamp)||!Number.isFinite(arrived)||stamp<=lastStamp||!fresh(arrived,stamp,1200))return;
  lastStamp=stamp;lastReceipt=arrived;result=face.sample({...frame,time:stamp},{mirror:false});packet=cameraExpressionPacket(result);
  report(result.valid&&result.calibrated?'Yüz mimikleri açık':result.calibrated?'Yüz bekleniyor':'Kalibrasyon: kameraya bak',Boolean(result.valid&&result.calibrated));
 }
 function expression(now,active){
  if(!enabled||!active||!fresh(now,lastStamp,1200)||!fresh(now,lastReceipt,800)||!result?.valid||!result.calibrated)return null;
  return packet;
 }
 return {enable,disable,calibrate,feed,expression,get ready(){return enabled&&Boolean(result?.valid&&result?.calibrated);}};
}
export function mountCameraGameControl({mobile=false,settings,gameplay,quickToggle=null}={}){
 const root=document.createElement('section');
 root.className='menu-graphics-performance camera-control-settings';
 root.innerHTML='<label class="menu-field">Kamera ile yüz mimikleri</label><p class="camera-control-note">Kameran yalnızca karakterinin yüz mimiklerini, baş hareketlerini ve konuşurken dudaklarını canlandırır. Yürüyüş, kamera yönü ve etkileşimler normal kontrollerle çalışır. Görüntü cihazında işlenir; diğer oyunculara sadece animasyon değerleri gider.</p><div class="camera-control-buttons"><button type="button" id="camera-control-enable">Kamerayı aç</button><button type="button" id="camera-control-calibrate" disabled>Yeniden kalibre et</button></div><div class="camera-preview-wrap" hidden><video playsinline muted autoplay></video></div><p id="camera-control-status" class="camera-control-note">Kamera kapalı</p><small id="camera-control-rates"></small>';
 const style=document.createElement('style');
 style.textContent='.camera-input-hud .camera-hud-info{display:flex;flex-direction:column;min-width:0}.camera-control-settings{display:grid;gap:7px}.camera-control-settings small{font-size:10px;color:#d9b783;border:1px solid #806b49;padding:2px 5px;border-radius:4px}.camera-control-note,.camera-control-settings details p{font:12px/1.45 system-ui,sans-serif;margin:2px 0;color:#c3b7a6}.camera-control-settings output{font:600 12px/1.4 system-ui,sans-serif;color:#dfc08e}.camera-control-settings .camera-control-buttons{display:grid;grid-template-columns:1fr 1fr;gap:8px}.camera-control-buttons button{margin:0;padding:9px 10px;font:600 12px system-ui,sans-serif;letter-spacing:0;border-radius:7px}.camera-control-buttons button:disabled{opacity:.45;cursor:default}.camera-preview-wrap{position:relative;overflow:hidden;border-radius:7px;background:#101012}.camera-preview-wrap[hidden]{display:none}.camera-preview-wrap video{display:block;width:100%;max-height:132px;object-fit:contain;transform:scaleX(-1)}.camera-preview-wrap span{display:block;text-align:center;padding:5px;font:11px system-ui,sans-serif;color:#ccb897}.camera-input-hud{position:fixed;z-index:8;left:50%;top:max(7px,env(safe-area-inset-top));transform:translateX(-50%);max-width:min(260px,40vw);display:flex;align-items:center;justify-content:center;gap:6px;background:#1b150ee0;border:1px solid #ac8659;color:#f2d9b0;border-radius:16px;font:600 10px/1.15 system-ui,sans-serif;padding:4px 6px;pointer-events:auto}.camera-input-hud[hidden]{display:none}.camera-input-hud span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.camera-input-hud button{margin:0;padding:5px 8px;letter-spacing:0;font:600 10px system-ui;border-radius:12px;background:#552f24;white-space:nowrap}.camera-input-hud i{display:block;flex:none;width:6px;height:6px;border-radius:50%;background:#7fdaa2}.camera-input-hud[data-ready="false"] i{background:#f6b35e}';
 document.head.append(style);
 if(settings){const help=settings.querySelector('#menu-control-help');settings.insertBefore(root,help||null);}
 const video=root.querySelector('video'),enable=root.querySelector('#camera-control-enable'),calibrate=root.querySelector('#camera-control-calibrate'),preview=root.querySelector('.camera-preview-wrap'),status=root.querySelector('#camera-control-status'),rates=root.querySelector('#camera-control-rates');
 const hud=document.createElement('aside');hud.className='camera-input-hud';hud.hidden=true;hud.innerHTML='<i></i><div class="camera-hud-info"><span>Yüz mimikleri hazırlanıyor</span></div><button type="button" title="Kamerayı kapat">Kapat</button>';document.body.append(hud);
 const sink=document.createElement('div');sink.id='camera-video-sink';sink.style.cssText='position:fixed;bottom:0;left:0;width:2px;height:2px;opacity:.015;pointer-events:none;overflow:hidden;z-index:0';sink.setAttribute('aria-hidden','true');document.body.append(sink);
 let tracker=null,generation=0,running=false,starting=false,enteredGame=false,lastStatus='Kamera kapalı',fps=0,cameraFps=0,cameraConfiguredFps=0,latency=0,backend='',trackerMessage='',noticeUntil=0;
 function show(){
  const text=lastStatus+(running&&fps>0?' · '+fps.toFixed(1)+' FPS':'');
  if(status.textContent!==text)status.textContent=text;const hudText=hud.querySelector('span');if(hudText.textContent!==text)hudText.textContent=text;
  const rateText=running?'Yüz '+fps.toFixed(1)+' FPS · '+(cameraFps>0?'Kamera '+cameraFps.toFixed(1)+' FPS · ':cameraConfiguredFps>0?'Kamera ayarı '+cameraConfiguredFps.toFixed(0)+' FPS · ':'')+Math.round(latency)+' ms'+(backend?' · '+backend:''):'';
  if(rates.textContent!==rateText)rates.textContent=rateText;
  if(quickToggle){const state=starting?'starting':running?'on':noticeUntil>performance.now()?'error':'off';if(quickToggle.dataset.state!==state){quickToggle.dataset.state=state;quickToggle.setAttribute('aria-pressed',String(running||starting));quickToggle.setAttribute('aria-label',starting?'Yüz kamerasını iptal et':running?'Yüz kamerasını kapat':'Yüz kamerasını aç');}if(quickToggle.title!==lastStatus)quickToggle.title=lastStatus;}
 }
 const bridge=createCameraExpressionBridge({onStatus:s=>{lastStatus=s.label;hud.dataset.ready=String(s.ready);show();}});
 function stop(reason='Kamera kapalı.'){
  generation++;const old=tracker;tracker=null;old?.stop();running=false;starting=false;enteredGame=false;fps=cameraFps=cameraConfiguredFps=latency=0;backend='';bridge.disable();
  if(video.parentNode!==preview)preview.prepend(video);video.removeAttribute('style');preview.hidden=true;
  enable.textContent='Kamerayı aç';calibrate.disabled=true;hud.hidden=true;lastStatus=reason;noticeUntil=reason.startsWith('Kamera kapalı')?0:performance.now()+4500;show();
 }
 async function start(){
  const id=++generation;starting=true;running=false;noticeUntil=0;enable.textContent='İptal';lastStatus='Kamera izni ve yüz modeli hazırlanıyor…';preview.hidden=false;
  if(gameplay?.()&&video.parentNode!==sink){sink.append(video);video.style.cssText='width:2px;height:2px';}
  show();
  try{
   const instance=createCameraTracker({mobile,maxFps:30,hands:false,pose:false,face:true,
    onFrame(f){if(generation===id&&running)bridge.feed(f,Number.isFinite(f.arrivalTime)?f.arrivalTime:performance.now());},
    onStatus(s){if(generation!==id)return;trackerMessage=s?.message||'';if(s?.state==='stopped'){stop(trackerMessage||'Kamera kapalı.');return;}fps=Number.isFinite(s?.rates?.face)?s.rates.face:Number.isFinite(s?.fps)?s.fps:0;latency=s?.latencies?.face||0;cameraFps=s?.cameraFps||0;cameraConfiguredFps=s?.cameraConfiguredFps||0;backend=s?.delegate?String(s.delegate)+(s.worker?' · arka plan':' · hafif mod'):backend;if(!running){lastStatus=trackerMessage;show();}else show();},
    onError(error){if(generation===id)stop(error?.message||'Kamera açılamadı. Normal kontroller çalışır.');}});
   tracker=instance;
   if(!await instance.start({video})){if(generation===id)stop(trackerMessage||'Kamera açılamadı.');return;}
   if(generation!==id){instance.stop();return;}
   starting=false;running=true;enable.textContent='Kamerayı kapat';calibrate.disabled=false;bridge.enable();
  }catch(error){if(generation===id)stop('Kamera açılamadı: '+(error?.message||'izin veya model hatası'));}
 }
 const toggle=()=>running||starting?stop():void start();
 enable.addEventListener('click',toggle);
 if(quickToggle){quickToggle.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();if(gameplay?.())toggle();});quickToggle.addEventListener('click',e=>{if(e.detail===0&&gameplay?.())toggle();});show();}
 calibrate.addEventListener('click',()=>bridge.calibrate());
 hud.querySelector('button').addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();});
 hud.querySelector('button').addEventListener('click',e=>{e.stopPropagation();stop();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&(running||starting))stop('Sayfa gizlendiği için kamera kapatıldı.');});
 addEventListener('pagehide',()=>stop());
 return {tick(now,ctx){
   const game=Boolean(gameplay?.());hud.hidden=!game||!(running||starting||noticeUntil>now);
   if(quickToggle?.dataset.state==='error'&&noticeUntil<=now)show();
   if(running&&game&&video.parentNode!==sink){sink.append(video);video.style.cssText='width:2px;height:2px';void video.play()?.catch(()=>{});}
   else if(running&&!game&&video.parentNode!==preview){preview.prepend(video);video.removeAttribute('style');void video.play()?.catch(()=>{});}
   if(game)enteredGame=true;if(enteredGame&&!game&&ctx?.exited)stop();
   if(running&&!bridge.expression(now,true)&&bridge.ready&&lastStatus!=='Yüz bekleniyor'){lastStatus='Yüz bekleniyor';show();}
 },expression(now=performance.now()){return running?bridge.expression(now,Boolean(gameplay?.())):null;},stop,get active(){return running;}};
}
