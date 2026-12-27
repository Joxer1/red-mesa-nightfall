// Classic Worker so MediaPipe may use importScripts for Emscripten WASM.
// Only transient ImageBitmap objects cross this local process boundary.
let engine=null,initializing=false,compactFace=null;
self.onmessage=async event=>{
  const data=event.data||{};
  if(data.type==='init'&&!engine&&!initializing){
    initializing=true;
    try{
      const mod=await import('./camera-tracker-engine.mjs?v=3');
      compactFace=data.enabled?.face&&!data.enabled?.pose&&!data.enabled?.hands?mod.compactFaceLandmarks:null;
      engine=await mod.createTrackingEngine({
        assets:data.assets,enabled:data.enabled,preferred:data.preferred,
        onProgress:arg=>self.postMessage({type:'loading',...arg})
      });
      self.postMessage({type:'ready',delegate:engine.delegate});
    }catch(error){
      self.postMessage({type:'failure',message:String(error?.message||error).slice(0,400)});
    }finally{initializing=false;}
  }else if(data.type==='frame'){
    const image=data.image;
    try{
      if(!engine)throw Error('Kamera modeli henüz hazır değil.');
      const t=performance.now(),frame=engine.detect(image,data.time,data.kinds);
      if(compactFace)frame.face=compactFace(frame.face);
      frame.width=image.width;frame.height=image.height;
      frame.processingMs=performance.now()-t;
      self.postMessage({type:'frame',frame});
    }catch(error){
      self.postMessage({type:'failure',message:String(error?.message||error).slice(0,400)});
    }finally{try{image?.close();}catch{}}
  }else if(data.type==='close'){
    engine?.close();engine=null;
  }
};
