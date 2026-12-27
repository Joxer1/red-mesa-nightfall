// Optional local camera control. The default game never loads the vision
// runtime, never starts a camera, and never publishes raw camera information.
import {CAMERA_ASSETS,createTrackingEngine} from './camera-tracker-engine.mjs';
const min=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const errText=error=>{
  if(error?.name==='NotAllowedError'||error?.name==='SecurityError')return 'Kamera izni verilmedi. Tarayıcı ayarından izin verebilirsin.';
  if(error?.name==='NotFoundError'||error?.name==='DevicesNotFoundError')return 'Kamera bulunamadı.';
  if(error?.name==='NotReadableError'||error?.name==='TrackStartError')return 'Kamera başka bir uygulamada açık olabilir.';
  if(error?.name==='AbortError')return 'Kamera takibi durduruldu.';
  return 'Kamera takibi başlatılamadı. Normal kontroller kullanılabilir.';
};
const labels={hands:'El',pose:'Vücut',face:'Yüz'};

/**
 * onFrame({time,pose,poseWorld,hands,face,blendshapes,faceMatrix,width,height,processingMs})
 * onStatus({state,message,camera,delegate,fps,worker})
 * State: idle, permission, loading, active, stopped, error.
 * Enabled tracking is exclusively local. start may only be invoked by game
 * opt-in UI (never auto-start on page load or visibility change).
 */
export function createCameraTracker({
  onFrame=()=>{},onStatus=()=>{},onError=()=>{},
  mobile=globalThis.matchMedia?.('(pointer: coarse)')?.matches??false,
  maxFps=mobile?12:18,face=true,pose=true,hands=true,preferWorker=true,
  // Injection points are for deterministic lifecycle tests; no remote API.
  env=globalThis,loadEngine=createTrackingEngine,workerFactory=url=>new env.Worker(url)
}={}){
  let enabled={hands:!!hands,pose:!!pose,face:!!face};
  let generation=0,state='idle',startPromise=null;
  let video=null,ownsVideo=false,stream=null,worker=null,engine=null,timer=null,initReject=null;
  let delegate=null,inWorker=false,startedAt=0,frameAt=0,lastTime=-1,lastMediaTime=-1,bitmapCanvas=null,bitmapDirect=true;
  let nextFps=0,fps=0,avgCost=0,metricsAt=-Infinity,busy=false,targetFps=0,workerFrameAt=0;
  let listeners=[],firstFrame=false;
  const docs=env.document;
  const now=()=>env.performance?.now?.()??Date.now();
  const limit=min(Number(maxFps)||12,5,30);
  const alive=epoch=>epoch===generation&&(state==='permission'||state==='loading'||state==='active');
  const safe=(fn,arg)=>{try{fn(arg);}catch(error){console.warn('Son Çıkış kamera callback',error);}};
  function report(s,message){
    state=s;safe(onStatus,{state:s,message,camera:!!stream,delegate,fps:Math.round(fps*10)/10,worker:inWorker});
  }
  function listen(target,type,fn,opts){
    target?.addEventListener?.(type,fn,opts);
    listeners.push(()=>target?.removeEventListener?.(type,fn,opts));
  }
  function closeStream(s){try{for(const track of s?.getTracks?.()||[])track.stop();}catch{}}
  function dispose(){
    generation++;
    if(timer!==null){env.clearTimeout(timer);timer=null;}
    if(initReject){const reject=initReject;initReject=null;reject(Object.assign(Error('Kamera durduruldu.'),{name:'AbortError'}));}
    if(worker){try{worker.terminate();}catch{}worker=null;}
    if(engine){try{engine.close();}catch{}engine=null;}
    for(const remove of listeners.splice(0)){try{remove();}catch{}}
    closeStream(stream);
    if(video){
      try{if(video.srcObject===stream){video.pause?.();video.srcObject=null;}}catch{}
      if(ownsVideo){try{video.remove();}catch{}}
    }
    video=null;ownsVideo=false;stream=null;delegate=null;inWorker=false;busy=false;startPromise=null;bitmapCanvas=null;bitmapDirect=true;
    lastTime=-1;lastMediaTime=-1;fps=0;avgCost=0;metricsAt=-Infinity;firstFrame=false;workerFrameAt=0;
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
  function schedule(epoch,delay=0){
    if(!alive(epoch)||state!=='active')return;
    if(timer!==null)env.clearTimeout(timer);
    timer=env.setTimeout(()=>{timer=null;void capture(epoch);},Math.max(0,delay));
  }
  function accept(frame,epoch){
    if(!alive(epoch)||state!=='active')return;
    busy=false;workerFrameAt=0;
    const t=now(),elapsed=Math.max(0,t-startedAt);
    // Backpressure: never queue multiple camera frames or let the game wait.
    const cost=Math.max(0,Number(frame.processingMs)||elapsed);
    avgCost=avgCost?avgCost*.8+elapsed*.2:elapsed;
    if(frameAt>0&&t>frameAt){
      const instantaneous=1000/(t-frameAt);
      fps=fps?fps*.82+instantaneous*.18:instantaneous;
    }
    frameAt=t;
    const cap=Math.max(5,targetFps);
    // Leave spare CPU/GPU time for the renderer. If inference slows down,
    // capture slows too; when it recovers the budget climbs gradually.
    const factor=inWorker?1.45:3.0,floor=inWorker?5:2;
    const wanted=min(1000/Math.max(1,avgCost*factor),floor,cap);
    nextFps=nextFps?min(wanted<nextFps?Math.max(wanted,nextFps*.75):nextFps+.28,floor,cap):wanted;
    if(Math.abs(wanted-nextFps)<1)nextFps=wanted;
    frame.processingMs=cost;
    safe(onFrame,frame);
    if(!alive(epoch))return;
    if(!firstFrame||t-metricsAt>=1300){
      firstFrame=true;metricsAt=t;report('active','Kamera takibi açık.');
    }
    schedule(epoch,Math.max(0,1000/nextFps-elapsed));
  }
  async function makeBitmap(source){
    if(bitmapDirect){try{return await env.createImageBitmap(source);}catch{bitmapDirect=false;}}
    // Older WebKit can accept a canvas bitmap but not a video element source.
    bitmapCanvas??=docs?.createElement?.('canvas');
    if(!bitmapCanvas)throw Error('Kamera kare aktarımı desteklenmiyor.');
    if(bitmapCanvas.width!==source.videoWidth)bitmapCanvas.width=source.videoWidth;
    if(bitmapCanvas.height!==source.videoHeight)bitmapCanvas.height=source.videoHeight;
    const ctx=bitmapCanvas.getContext('2d',{alpha:false});
    if(!ctx)throw Error('Kamera kare aktarımı desteklenmiyor.');
    ctx.drawImage(source,0,0);return env.createImageBitmap(bitmapCanvas);
  }
  async function capture(epoch){
    if(!alive(epoch)||state!=='active'||busy)return;
    if(docs?.hidden){stop('Sayfa arka planda; kamera kapatıldı.');return;}
    if(!video||video.readyState<2||!video.videoWidth){schedule(epoch,40);return;}
    const mediaTime=video.currentTime;
    if(mediaTime===lastMediaTime){schedule(epoch,25);return;}
    lastMediaTime=mediaTime;
    busy=true;startedAt=now();
    const time=Math.max(startedAt,lastTime+.001);lastTime=time;
    try{
      if(worker){
        const bitmap=await makeBitmap(video);
        if(!alive(epoch)||state!=='active'){bitmap.close();return;}
        workerFrameAt=now();
        worker.postMessage({type:'frame',image:bitmap,time},[bitmap]);
        // A stuck worker must not leave the webcam running with stale controls.
        timer=env.setTimeout(()=>{
          timer=null;if(alive(epoch)&&workerFrameAt)fail(Error('Worker timed out'),epoch,'Kamera takibi yanıt vermiyor; kapatıldı.');
        },3000);
      }else{
        const frame=engine.detect(video,time);
        frame.width=video.videoWidth;frame.height=video.videoHeight;
        frame.processingMs=now()-startedAt;
        accept(frame,epoch);
      }
    }catch(error){fail(error,epoch,'Kamera takibi sırasında hata oldu; kamera kapatıldı.');}
  }
  function createWorker(epoch,preferred){
    return new Promise((resolve,reject)=>{
      let settled=false;
      const url=new URL('./camera-tracker-worker.js?v=1',import.meta.url);
      const w=workerFactory(url);
      worker=w;
      const finishError=error=>{
        if(settled){if(alive(epoch))fail(error,epoch,'Kamera izleme işleyicisi durdu; kamera kapatıldı.');return;}
        settled=true;env.clearTimeout(deadline);initReject=null;try{w.terminate();}catch{}if(worker===w)worker=null;reject(error);
      };
      const deadline=env.setTimeout(()=>finishError(Error('Kamera modelleri zaman aşımına uğradı.')),90000);
      initReject=finishError;
      w.onerror=e=>finishError(Error(e.message||'Worker başlatılamadı.'));
      w.onmessageerror=()=>finishError(Error('Kamera izleme verisi okunamadı.'));
      w.onmessage=e=>{
        if(!alive(epoch)||worker!==w)return;
        const d=e.data||{};
        if(d.type==='loading')progress(d,epoch);
        else if(d.type==='ready'&&!settled){settled=true;env.clearTimeout(deadline);initReject=null;resolve(d.delegate);}
        else if(d.type==='failure')finishError(Error(d.message||'Kamera izleme hatası.'));
        else if(d.type==='frame'&&settled){
          if(timer!==null){env.clearTimeout(timer);timer=null;}
          accept(d.frame,epoch);
        }
      };
      w.postMessage({type:'init',assets,enabled,preferred});
    });
  }
  const timeout=(promise,ms,label)=>new Promise((resolve,reject)=>{
    const deadline=env.setTimeout(()=>reject(Error(label)),ms);
    Promise.resolve(promise).then(v=>{env.clearTimeout(deadline);resolve(v);},e=>{env.clearTimeout(deadline);reject(e);});
  });
  async function run(epoch,provided){
    try{
      const media=env.navigator?.mediaDevices;
      if(!media?.getUserMedia)throw Object.assign(Error('Kamera API yok'),{name:'SecurityError'});
      if(docs?.hidden)throw Object.assign(Error('Sayfa arka planda'),{name:'AbortError'});
      const constraints={audio:false,video:{facingMode:{ideal:'user'},width:{ideal:640,max:960},height:{ideal:480,max:720},frameRate:{ideal:24,max:30}}};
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
      if(!alive(epoch))return false;
      report('loading','Yerel kamera modelleri yükleniyor…');
      const preferred=mobile?'CPU':'GPU';
      // Worker is the default to keep synchronous inference off the game/render
      // thread. Classic Worker + ImageBitmap is supported in current Chrome;
      // unsupported WebKit/OffscreenCanvas gracefully falls back.
      if(preferWorker&&typeof env.Worker==='function'&&typeof env.createImageBitmap==='function'){
        try{
          if(video.readyState>=2&&video.videoWidth){const sample=await makeBitmap(video);sample.close();}
          if(!alive(epoch))return false;
          delegate=await createWorker(epoch,preferred);inWorker=true;
        }
        catch(error){
          if(!alive(epoch))return false;
          report('loading','Arka plan izleyici desteklenmiyor; hafif mod hazırlanıyor…');
        }
      }
      if(!alive(epoch))return false;
      if(!worker){
        const loading=Promise.resolve(loadEngine({assets,enabled,preferred:mobile?'CPU':'GPU',isCurrent:()=>alive(epoch),onProgress:d=>progress(d,epoch)}));
        // If the page is closed or a network/decode stalls, any eventual late
        // detector is closed rather than re-enabling camera controls.
        loading.then(initialized=>{if(!alive(epoch))try{initialized.close();}catch{}},()=>{});
        const initialized=await timeout(loading,90000,'Kamera modelleri zaman aşımına uğradı.');
        if(!alive(epoch)){initialized.close();return false;}
        engine=initialized;delegate=engine.delegate;inWorker=false;
      }
      if(!alive(epoch))return false;
      targetFps=inWorker?limit:Math.min(limit,mobile?7:10);
      nextFps=targetFps;frameAt=0;metricsAt=-Infinity;
      report('active',inWorker?'Kamera takibi hazır.':'Hafif kamera takibi hazır.');schedule(epoch);
      return true;
    }catch(error){
      if(alive(epoch))fail(error,epoch);
      return false;
    }
  }
  function start({video:provided}={}){
    if(state==='active')return Promise.resolve(true);
    if(startPromise)return startPromise;
    const epoch=++generation;
    listen(docs,'visibilitychange',()=>{if(docs.hidden)stop('Sayfa arka planda; kamera kapatıldı.');});
    listen(env,'pagehide',()=>stop('Sayfa kapatıldı.'));
    report('permission','Kamera izni bekleniyor…');
    const running=run(epoch,provided);
    startPromise=running;
    running.finally(()=>{if(startPromise===running)startPromise=null;});
    return running;
  }
  return {start,stop,get active(){return state==='active';},get state(){return state;},get delegate(){return delegate;},get fps(){return fps;}};
}
