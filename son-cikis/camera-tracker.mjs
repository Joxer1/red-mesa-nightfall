// Optional local camera control. Nothing is downloaded or opened before opt-in.
// Independent camera detectors use honest capture times. No raw images leave
// this client, and no detector blocks the game render when Worker is available.
import {CAMERA_ASSETS,createTrackingEngine} from './camera-tracker-engine.mjs?v=3';
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const labels={hands:'El',pose:'Vücut',face:'Yüz'},kinds=['hands','face','pose'];
const stamps={hands:'handTime',pose:'poseTime',face:'faceTime'};
const weights={hands:1,face:.90,pose:.72};
const errText=error=>{
  if(error?.name==='NotAllowedError'||error?.name==='SecurityError')return 'Kamera izni verilmedi. Tarayıcı ayarından izin verebilirsin.';
  if(error?.name==='NotFoundError'||error?.name==='DevicesNotFoundError')return 'Kamera bulunamadı.';
  if(error?.name==='NotReadableError'||error?.name==='TrackStartError')return 'Kamera başka bir uygulamada açık olabilir.';
  if(error?.name==='AbortError')return 'Kamera takibi durduruldu.';
  return 'Kamera takibi başlatılamadı. Normal kontroller kullanılabilir.';
};
export function cameraWorkerGroups(enabled,{mobile=false,hardwareConcurrency=4,deviceMemory=0}={}){
  const list=kinds.filter(k=>enabled[k]);
  // Existing model count is unchanged: each model is still initialized exactly
  // once. Small devices use one Worker; keep two as an upper bound even
  // on desktop. Three concurrent CPU engines worsened hand latency during
  // contention testing and compete with the game's renderer.
  if(list.length<2||hardwareConcurrency<4||(deviceMemory>0&&deviceMemory<=2))return [list];
  if(list.length===2)return list.map(k=>[k]);
  return [['hands'],['face','pose']];
}
export function cameraHardwareGPU(env=globalThis){
  // Query only capability locally to avoid choosing a software GPU delegate.
  // Do not log, retain or transmit a renderer string.
  let gl;
  try{
    const canvas=new env.OffscreenCanvas(1,1);gl=canvas.getContext('webgl2');
    if(!gl)return false;
    const info=gl.getExtension('WEBGL_debug_renderer_info');
    if(!info)return false;
    const renderer=String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)||'');
    return !!renderer&&!/(swiftshader|llvmpipe|softpipe|software|virtualbox|mesa offscreen)/i.test(renderer);
  }catch{return false;}
  finally{try{gl?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}}
}
export function createTrackingFrameMerger(){
  let cache={},lastCapture=-Infinity;
  const ingest=(frame,arrivalTime=frame.time)=>{
    if(!Number.isFinite(frame?.time)||!Number.isFinite(arrivalTime))return null;
    const updated=[];
    for(const kind of kinds){
      const stamp=frame[stamps[kind]]??(kind==='hands'?frame.handsTime:null);
      if(!Number.isFinite(stamp)||stamp>frame.time+1||stamp<=(cache[kind]?.stamp??-Infinity))continue;
      const data=kind==='hands'?{hands:frame.hands||[]}:kind==='pose'?{pose:frame.pose||[],poseWorld:frame.poseWorld||[]}:
        {face:frame.face||[],blendshapes:frame.blendshapes||{},faceMatrix:frame.faceMatrix||null};
      cache[kind]={stamp,data};updated.push(kind);lastCapture=Math.max(lastCapture,stamp);
    }
    if(!updated.length)return null;
    const out={time:lastCapture,arrivalTime,updated,pose:[],poseWorld:[],hands:[],face:[],blendshapes:{},faceMatrix:null,
      width:frame.width,height:frame.height,processingMs:frame.processingMs};
    for(const kind of kinds){
      const c=cache[kind];if(!c)continue;
      // The timestamp is never refreshed by another detector. Expired arrays
      // are withheld instead of masquerading as current measurements.
      out[stamps[kind]]=c.stamp;
      if(kind==='hands')out.handsTime=c.stamp;
      if(arrivalTime-c.stamp<=650)Object.assign(out,c.data);
    }
    return out;
  };
  return {ingest,reset(){cache={};lastCapture=-Infinity;}};
}
/**
 * Frame: {time,arrivalTime,updated,pose,poseWorld,hands,face,blendshapes,faceMatrix,
 * poseTime,handsTime,handTime,faceTime,width,height,processingMs}.
 * Each detector time is its actual frame capture, not the next detector's time.
 * Status: {state,message,camera,delegate,fps,rates,latencies,worker}.
 * fps is the minimum measured cadence among enabled detectors, not aggregate.
 */
export function createCameraTracker({
  onFrame=()=>{},onStatus=()=>{},onError=()=>{},
  mobile=globalThis.matchMedia?.('(pointer: coarse)')?.matches??false,
  maxFps=mobile?15:24,face=true,pose=true,hands=true,preferWorker=true,
  env=globalThis,loadEngine=createTrackingEngine,workerFactory=url=>new env.Worker(url)
}={}){
  const enabled={hands:!!hands,pose:!!pose,face:!!face},selected=kinds.filter(k=>enabled[k]),docs=env.document;
  const limit=clamp(Number(maxFps)||15,4,30),now=()=>env.performance?.now?.()??Date.now();
  let generation=0,state='idle',startPromise=null,video=null,ownsVideo=false,stream=null;
  let cameraFps=0,cameraRateAt=0,cameraConfiguredFps=0,videoFrameId=null,lastVideoMeta=null;
  let slots=[],delegate=null,inWorker=false,metricsAt=-Infinity,listeners=[],fps=0,eventLag=0,disabledKinds=[];
  let preflightCanvas=null,bitmapDirect=true,firstFrame=false,lastCapture=-Infinity,lastMediaTime=-1;
  const merger=createTrackingFrameMerger();
  const measurements=()=>Object.fromEntries(selected.map(k=>[k,{last:-Infinity,rate:0,latency:0,seen:0}]));
  let measures=measurements();
  const alive=e=>e===generation&&(state==='permission'||state==='loading'||state==='active');
  const safe=(fn,arg)=>{try{fn(arg);}catch(error){console.warn('Son Çıkış kamera callback',error);}};
  function report(s,message){
    state=s;
    const round=v=>Math.round(v*10)/10,rates=Object.fromEntries(selected.map(k=>[k,now()-measures[k].last>1200?0:round(measures[k].rate)])),
      latencies=Object.fromEntries(selected.map(k=>[k,Math.round(measures[k].latency)]));
    fps=selected.length?Math.min(...selected.map(k=>rates[k])):0;
    safe(onStatus,{state:s,message,camera:!!stream,delegate,fps,rates,latencies,cameraFps:now()-cameraRateAt<1200?Math.round(cameraFps*10)/10:0,cameraConfiguredFps,worker:inWorker});
  }
  function listen(target,type,fn,opts){
    target?.addEventListener?.(type,fn,opts);
    listeners.push(()=>target?.removeEventListener?.(type,fn,opts));
  }
  function closeStream(s){try{for(const track of s?.getTracks?.()||[])track.stop();}catch{}}
  function stopSlot(slot){
    slot.closed=true;
    if(slot.timer!==null){env.clearTimeout(slot.timer);slot.timer=null;}
    if(slot.deadline!==null){env.clearTimeout(slot.deadline);slot.deadline=null;}
    if(slot.initReject){const reject=slot.initReject;slot.initReject=null;reject(Object.assign(Error('Kamera durduruldu.'),{name:'AbortError'}));}
    try{slot.worker?.terminate();}catch{}
    try{slot.engine?.close();}catch{}
    slot.worker=null;slot.engine=null;slot.bitmapCanvas=null;
  }
  function stopSlots(){for(const slot of slots)stopSlot(slot);slots=[];}
  function observeCameraRate(epoch){
    if(typeof video?.requestVideoFrameCallback!=='function')return;
    const loop=(t,meta)=>{
      if(!alive(epoch)||!video)return;
      if(lastVideoMeta&&meta.mediaTime>lastVideoMeta.mediaTime&&meta.presentedFrames>lastVideoMeta.presentedFrames){
        const fps=(meta.presentedFrames-lastVideoMeta.presentedFrames)/(meta.mediaTime-lastVideoMeta.mediaTime);
        if(Number.isFinite(fps)&&fps>0&&fps<=120){cameraFps=cameraFps?cameraFps*.85+fps*.15:fps;cameraRateAt=now();}
      }
      lastVideoMeta=meta;
      // The single facial Worker can take the next decoded frame immediately.
      // No queued frames and no duplicate inference while busy.
      if(state==='active'&&selected.length===1&&selected[0]==='face'&&inWorker){
        const slot=slots[0];
        if(slot?.ready&&!slot.closed&&!slot.busy&&now()>=slot.due.face)void capture(slot,epoch);
      }
      videoFrameId=video.requestVideoFrameCallback(loop);
    };
    videoFrameId=video.requestVideoFrameCallback(loop);
  }
  function dispose(){
    generation++;stopSlots();
    if(videoFrameId!==null)video?.cancelVideoFrameCallback?.(videoFrameId);
    videoFrameId=null;lastVideoMeta=null;cameraConfiguredFps=cameraFps=cameraRateAt=0;
    for(const remove of listeners.splice(0)){try{remove();}catch{}}
    closeStream(stream);
    if(video){
      try{if(video.srcObject===stream){video.pause?.();video.srcObject=null;}}catch{}
      if(ownsVideo){try{video.remove();}catch{}}
    }
    video=null;ownsVideo=false;stream=null;delegate=null;inWorker=false;startPromise=null;preflightCanvas=null;bitmapDirect=true;
    fps=0;eventLag=0;disabledKinds=[];metricsAt=-Infinity;firstFrame=false;lastCapture=-Infinity;lastMediaTime=-1;measures=measurements();merger.reset();
  }
  function stop(message='Kamera kapalı.'){
    if(state==='idle'||state==='stopped')return;
    dispose();report('stopped',message);
  }
  function fail(error,epoch,message=errText(error)){
    if(!alive(epoch))return;
    dispose();report('error',message);safe(onError,{message,name:error?.name||'Error'});
  }
  const assets=new URL(CAMERA_ASSETS,import.meta.url).href;
  function progress({kind,delegate:d},epoch){
    if(!alive(epoch))return;
    delegate=d;report('loading',`${labels[kind]||'Hareket'} algılama hazırlanıyor…`);
  }
  function activeMessage(){
    if(disabledKinds.length)return 'Kamera takibi kısmi: '+disabledKinds.map(k=>labels[k]).join(', ')+' durdu. Diğer kontroller açık.';
    return inWorker?'Kamera takibi açık.':'Hafif kamera takibi açık.';
  }
  function disableSlot(slot,epoch,error){
    if(!alive(epoch)||slot.closed)return;
    if(!slots.some(other=>other!==slot&&!other.closed)){
      fail(error,epoch,'Kamera takibi yanıt vermiyor; kapatıldı.');return;
    }
    disabledKinds.push(...slot.kinds.filter(k=>!disabledKinds.includes(k)));
    for(const k of slot.kinds)measures[k]={last:-Infinity,rate:0,latency:0,seen:0};
    stopSlot(slot);
    report('active',activeMessage());
  }
  function slotFor(list){return {kinds:list,ready:false,closed:false,worker:null,engine:null,timer:null,deadline:null,initReject:null,
    due:Object.fromEntries(list.map(k=>[k,0])),cost:Object.fromEntries(list.map(k=>[k,0])),busy:false,mediaTime:Object.fromEntries(list.map(k=>[k,-1])),captureAt:0,startedAt:0,kind:null,delegate:null,bitmapCanvas:null};}
  function schedule(slot,epoch,delay=0){
    if(!alive(epoch)||state!=='active'||slot.closed)return;
    if(slot.timer!==null)env.clearTimeout(slot.timer);
    const target=now()+Math.max(0,delay);
    slot.timer=env.setTimeout(()=>{slot.timer=null;const lag=Math.max(0,now()-target);eventLag=eventLag*.92+lag*.08;void capture(slot,epoch);},Math.max(0,delay));
  }
  function chooseKind(slot,list=slot.kinds){
    // Pick most overdue detector; hands break ties. A single slow detector
    // cannot force the others to run in the same expensive batch.
    return list.reduce((a,b)=>slot.due[b]<slot.due[a]?b:a);
  }
  function accept(slot,frame,epoch){
    if(!alive(epoch)||state!=='active'||slot.closed)return;
    const kind=slot.kind,t=now(),captureAt=slot.startedAt,elapsed=Math.max(1,t-captureAt);
    slot.busy=false;slot.kind=null;
    if(slot.deadline!==null){env.clearTimeout(slot.deadline);slot.deadline=null;}
    const cost=Math.max(1,Number(frame.processingMs)||elapsed);
    slot.cost[kind]=slot.cost[kind]?slot.cost[kind]*.75+elapsed*.25:elapsed;
    // Parallel Workers already provide backpressure; avoid the old extra 45%
    // delay per combined frame. Keep spare processing time, particularly on
    // main-thread fallback. The latest decoded camera frame always wins.
    let cap=Math.max(3,(inWorker?limit:Math.min(limit,mobile?7:10))*(selected.length===1?1:weights[kind]));
    const handLatency=measures.hands?.latency||0;
    // Do not flood independent CPU Workers on a loaded phone/desktop. When
    // real hand latency rises, keep the gesture detector responsive and give
    // face/body tasks a bounded steady cadence rather than saturating cores.
    // This changes sampling only, never the model or gesture confidence.
    if(inWorker&&selected.length>1&&kind!=='hands'){
      const moderate=handLatency>135||eventLag>28,severe=handLatency>200||eventLag>55;
      if(moderate)cap=Math.min(cap,kind==='face'?7:6);
      if(severe)cap=Math.min(cap,kind==='face'?5:4.5);
    }
    const factor=inWorker?(selected.length===1?1.01:mobile?1.12:1.07):2.7;
    slot.due[kind]=Math.max(t+2,captureAt+Math.max(1000/cap,slot.cost[kind]*factor));
    const merged=merger.ingest(frame,t);
    for(const k of merged?.updated||[]){
      const stamp=merged[stamps[k]],m=measures[k];
      if(stamp>m.last){
        if(Number.isFinite(m.last)){const rate=1000/Math.max(1,stamp-m.last);m.rate=m.rate?m.rate*.75+rate*.25:rate;}
        m.last=stamp;m.latency=m.latency?m.latency*.75+(t-stamp)*.25:t-stamp;m.seen++;
      }
    }
    if(merged)safe(onFrame,merged);
    if(!alive(epoch))return;
    if(!firstFrame||t-metricsAt>=1000){firstFrame=true;metricsAt=t;
      report('active',activeMessage());
    }
    schedule(slot,epoch,Math.max(0,Math.min(...Object.values(slot.due))-t));
  }
  async function makeBitmap(source,kind,slot){
    // Hold hand detail at 640px. Resize only when a camera supplies a larger
    // picture; ML model inputs are considerably smaller (224/256px).
    const target=kind==='hands'?640:640;
    const width=source.videoWidth,height=source.videoHeight,scale=Math.min(1,target/Math.max(width,height)),
      w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    if(bitmapDirect){
      try{return scale<1?await env.createImageBitmap(source,{resizeWidth:w,resizeHeight:h,resizeQuality:'low'}):await env.createImageBitmap(source);}
      catch{bitmapDirect=false;}
    }
    // Separate staging canvas per Worker is important on older WebKit:
    // simultaneous bitmap promises must never read another task's frame.
    const bitmapCanvas=slot?(slot.bitmapCanvas??=docs?.createElement?.('canvas')):
      (preflightCanvas??=docs?.createElement?.('canvas'));
    if(!bitmapCanvas)throw Error('Kamera kare aktarımı desteklenmiyor.');
    if(bitmapCanvas.width!==w)bitmapCanvas.width=w;if(bitmapCanvas.height!==h)bitmapCanvas.height=h;
    const ctx=bitmapCanvas.getContext('2d',{alpha:false});
    if(!ctx)throw Error('Kamera kare aktarımı desteklenmiyor.');
    // Drawing and createImageBitmap initiate synchronously; each worker gets
    // a separate immutable bitmap before the shared staging canvas is reused.
    ctx.drawImage(source,0,0,w,h);return env.createImageBitmap(bitmapCanvas);
  }
  async function capture(slot,epoch){
    if(!alive(epoch)||state!=='active'||slot.closed||slot.busy)return;
    if(docs?.hidden){stop('Sayfa arka planda; kamera kapatıldı.');return;}
    if(!video||video.readyState<2||!video.videoWidth){schedule(slot,epoch,30);return;}
    const at=now(),mediaTime=video.currentTime;
    // A decoded camera frame can legitimately feed several different models.
    // Never re-run the same model on it, but do not artificially wait for a
    // new video frame when another model has not seen this one yet.
    const eligible=slot.kinds.filter(k=>slot.mediaTime[k]!==mediaTime&&slot.due[k]<=at);
    if(!eligible.length){
      const due=Math.min(...slot.kinds.filter(k=>slot.mediaTime[k]!==mediaTime).map(k=>slot.due[k]));
      schedule(slot,epoch,Number.isFinite(due)?Math.max(1,Math.min(12,due-at)):12);return;
    }
    const kind=chooseKind(slot,eligible);
    slot.mediaTime[kind]=mediaTime;slot.busy=true;slot.kind=kind;
    // Give all detectors reading the same decoded frame its actual shared
    // sample timestamp. Repeated captures never refresh another model's time.
    if(mediaTime!==lastMediaTime){lastMediaTime=mediaTime;lastCapture=Math.max(at,lastCapture+.001);}
    const time=lastCapture;slot.captureAt=time;slot.startedAt=at;
    try{
      if(slot.worker){
        const bitmap=await makeBitmap(video,kind,slot);
        if(!alive(epoch)||state!=='active'||slot.closed){bitmap.close();return;}
        try{slot.worker.postMessage({type:'frame',image:bitmap,time,kinds:[kind]},[bitmap]);}catch(error){bitmap.close();throw error;}
        slot.deadline=env.setTimeout(()=>{
          slot.deadline=null;if(alive(epoch)&&slot.busy)disableSlot(slot,epoch,Error('Worker timed out'));
        },12000);
      }else{
        const result=slot.engine.detect(video,time,[kind]);
        result.width=video.videoWidth;result.height=video.videoHeight;
        result.processingMs=now()-slot.startedAt;accept(slot,result,epoch);
      }
    }catch(error){if(slot.worker)disableSlot(slot,epoch,error);else fail(error,epoch,'Kamera takibi sırasında hata oldu; kamera kapatıldı.');}
  }
  function createWorker(slot,epoch,preferred){
    return new Promise((resolve,reject)=>{
      let settled=false;
      const url=new URL('./camera-tracker-worker.js?v=3',import.meta.url),w=workerFactory(url);
      slot.worker=w;
      const finishError=error=>{
        if(settled){if(alive(epoch)&&!slot.closed)disableSlot(slot,epoch,error);return;}
        settled=true;if(slot.deadline!==null)env.clearTimeout(slot.deadline);
        slot.deadline=null;slot.initReject=null;try{w.terminate();}catch{}slot.worker=null;reject(error);
      };
      slot.deadline=env.setTimeout(()=>finishError(Error('Kamera modelleri zaman aşımına uğradı.')),90000);
      slot.initReject=finishError;
      w.onerror=e=>finishError(Error(e.message||'Worker başlatılamadı.'));
      w.onmessageerror=()=>finishError(Error('Kamera izleme verisi okunamadı.'));
      w.onmessage=e=>{
        if(!alive(epoch)||slot.closed||slot.worker!==w)return;
        const d=e.data||{};
        if(d.type==='loading')progress(d,epoch);
        else if(d.type==='ready'&&!settled){settled=true;env.clearTimeout(slot.deadline);slot.deadline=null;slot.initReject=null;slot.ready=true;slot.delegate=d.delegate;resolve(d.delegate);}
        else if(d.type==='failure')finishError(Error(d.message||'Kamera izleme hatası.'));
        else if(d.type==='frame'&&settled&&slot.busy)accept(slot,d.frame,epoch);
      };
      const subset=Object.fromEntries(kinds.map(k=>[k,slot.kinds.includes(k)]));
      w.postMessage({type:'init',assets,enabled:subset,preferred});
    });
  }
  async function initWorkers(groups,epoch){
    slots=groups.map(slotFor);
    // On a split plan each worker owns independent CPU inference. Avoid
    // competing three GPU contexts with Three.js. GPU remains a fallback.
    const hardware=(!mobile||(selected.length===1&&selected[0]==='face'))&&cameraHardwareGPU(env);
    for(const slot of slots){
      if(!alive(epoch))throw Object.assign(Error('Kamera durduruldu.'),{name:'AbortError'});
      // Let only the latency-critical hands (or a sole enabled model) use
      // a confirmed hardware GPU. Other tasks keep the game's GPU budget
      // available and can process on independent CPU Workers.
      const preferred=hardware&&(slot.kinds.includes('hands')||selected.length===1)?'GPU':'CPU';
      await createWorker(slot,epoch,preferred);
    }
    inWorker=true;delegate=[...new Set(slots.map(s=>s.delegate))].join('+');
  }
  const timeout=(promise,ms,label)=>new Promise((resolve,reject)=>{
    const deadline=env.setTimeout(()=>reject(Error(label)),ms);
    Promise.resolve(promise).then(v=>{env.clearTimeout(deadline);resolve(v);},e=>{env.clearTimeout(deadline);reject(e);});
  });
  async function run(epoch,provided){
    try{
      const media=env.navigator?.mediaDevices;
      if(!selected.length)throw Error('Takip türü seçilmedi.');
      if(!media?.getUserMedia)throw Object.assign(Error('Kamera API yok'),{name:'SecurityError'});
      if(docs?.hidden)throw Object.assign(Error('Sayfa arka planda'),{name:'AbortError'});
      const constraints={audio:false,video:{facingMode:{ideal:'user'},width:{ideal:640,max:960},height:{ideal:480,max:720},frameRate:{ideal:selected.length===1&&face?30:24,max:30}}};
      let acquired;
      try{acquired=await media.getUserMedia(constraints);}
      catch(error){
        if(!alive(epoch))throw error;
        if(error?.name!=='OverconstrainedError')throw error;
        acquired=await media.getUserMedia({audio:false,video:{facingMode:'user'}});
      }
      if(!alive(epoch)){closeStream(acquired);return false;}
      stream=acquired;
      if(!stream.getVideoTracks?.().length)throw Error('Kamera görüntü kanalı yok.');
      for(const track of stream.getVideoTracks?.()||[]){listen(track,'ended',()=>stop('Kamera bağlantısı kapandı.'));}
      video=provided||docs?.createElement?.('video');
      if(!video)throw Error('Kamera görüntü öğesi oluşturulamadı.');
      ownsVideo=!provided;
      if(ownsVideo){
        video.setAttribute('aria-hidden','true');video.style.cssText='position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:.01;pointer-events:none;z-index:-1';
        docs.body?.appendChild(video);
      }
      video.muted=true;video.autoplay=true;video.playsInline=true;
      video.setAttribute?.('playsinline','');video.srcObject=stream;
      await timeout(video.play(),12000,'Kamera görüntüsü başlatılamadı.');
      cameraConfiguredFps=Number(stream?.getVideoTracks?.()[0]?.getSettings?.()?.frameRate)||0;
      observeCameraRate(epoch);
      if(!alive(epoch))return false;
      report('loading','Yerel kamera modelleri yükleniyor…');
      if(preferWorker&&typeof env.Worker==='function'&&typeof env.createImageBitmap==='function'){
        try{
          if(video.readyState>=2&&video.videoWidth){const sample=await makeBitmap(video,'hands');sample.close();}
          if(!alive(epoch))return false;
          const groups=cameraWorkerGroups(enabled,{mobile,hardwareConcurrency:env.navigator?.hardwareConcurrency||4,deviceMemory:env.navigator?.deviceMemory||0});
          try{await initWorkers(groups,epoch);}
          catch(error){
            if(!alive(epoch))return false;
            stopSlots();inWorker=false;
            if(groups.length<=1)throw error;
            report('loading','Tek işleyicili kamera modu hazırlanıyor…');
            await initWorkers([selected],epoch);
          }
        }catch(error){
          if(!alive(epoch))return false;
          stopSlots();inWorker=false;report('loading','Arka plan izleyici desteklenmiyor; hafif mod hazırlanıyor…');
        }
      }
      if(!alive(epoch))return false;
      if(!inWorker){
        const slot=slotFor(selected);slots=[slot];
        const loading=Promise.resolve(loadEngine({assets,enabled,preferred:!mobile&&cameraHardwareGPU(env)?'GPU':'CPU',isCurrent:()=>alive(epoch),onProgress:d=>progress(d,epoch)}));
        loading.then(initialized=>{if(!alive(epoch))try{initialized.close();}catch{}},()=>{});
        const initialized=await timeout(loading,90000,'Kamera modelleri zaman aşımına uğradı.');
        if(!alive(epoch)){initialized.close();return false;}
        slot.engine=initialized;slot.ready=true;slot.delegate=initialized.delegate;delegate=slot.delegate;
      }
      if(!alive(epoch))return false;
      report('active',inWorker?'Kamera takibi hazır.':'Hafif kamera takibi hazır.');
      for(const slot of slots)schedule(slot,epoch);
      return true;
    }catch(error){if(alive(epoch))fail(error,epoch);return false;}
  }
  function start({video:provided}={}){
    if(state==='active')return Promise.resolve(true);
    if(startPromise)return startPromise;
    const epoch=++generation;
    listen(docs,'visibilitychange',()=>{if(docs.hidden)stop('Sayfa arka planda; kamera kapatıldı.');});
    listen(env,'pagehide',()=>stop('Sayfa kapatıldı.'));
    report('permission','Kamera izni bekleniyor…');
    const running=run(epoch,provided);startPromise=running;
    running.finally(()=>{if(startPromise===running)startPromise=null;});
    return running;
  }
  return {start,stop,get active(){return state==='active';},get state(){return state;},get delegate(){return delegate;},get fps(){return fps;},
    get rates(){return Object.fromEntries(selected.map(k=>[k,measures[k].rate]));}};
}
