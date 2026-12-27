// Capture movement only. Escape and all other browser controls stay available.
export function createGameScreen({doc,win,keyboard,mobile,playing}){
  let locked=false,pending=false,generation=0,started=false;
  const warn=event=>{
    if(!playing()||locked)return;
    event.preventDefault();
    event.returnValue=true;
  };
  function release(){
    generation++;pending=false;
    if(locked)try{keyboard.unlock();}catch{}
    locked=false;
  }
  async function capture(){
    if(!playing()||!doc.fullscreenElement||doc.hidden){release();return;}
    if(mobile||locked||pending||!keyboard?.lock)return;
    const request=++generation;
    pending=true;
    try{
      await keyboard.lock(['KeyW','KeyA','KeyS','KeyD']);
      if(request===generation&&playing()&&doc.fullscreenElement&&!doc.hidden)locked=true;
      else if(request===generation||(!locked&&!pending))keyboard.unlock();
    }catch{/* Keep C and the normal browser exit confirmation available. */}
    finally{if(request===generation)pending=false;}
  }
  function enter(){
    if(mobile)return;
    if(!started){
      started=true;
      doc.addEventListener('fullscreenchange',capture);
      doc.addEventListener('visibilitychange',capture);
      win.addEventListener('beforeunload',warn);
    }
    if(doc.fullscreenElement){void capture();return;}
    try{
      const el=doc.documentElement;
      if(el.requestFullscreen)void Promise.resolve(el.requestFullscreen({navigationUI:'hide'})).then(capture,()=>{});
    }catch{}
  }
  function leave(){
    if(!started)return;
    started=false;release();
    doc.removeEventListener('fullscreenchange',capture);
    doc.removeEventListener('visibilitychange',capture);
    win.removeEventListener('beforeunload',warn);
  }
  return {enter,leave,get locked(){return locked;}};
}
