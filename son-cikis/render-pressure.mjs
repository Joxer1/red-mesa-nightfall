// Bound GPU submissions without waiting on a fence on the main thread.
// Simulation and input never participate in this gate.
export function createRenderPressure(gl,{maxPending=2,clock=()=>performance.now()}={}){
  const supported=Boolean(gl&&typeof gl.fenceSync==='function'&&typeof gl.clientWaitSync==='function');
  const fences=[];
  let enabled=supported,blockedAt=null;
  function reset(){
    for(const f of fences)gl.deleteSync(f);
    fences.length=0;blockedAt=null;
  }
  function check(visible){
    if(!enabled)return true;
    // A lost context has no valid sync objects. A restored renderer can
    // continue normally without this optional hardware optimization.
    if(gl.isContextLost?.()){fences.length=0;blockedAt=null;return true;}
    while(fences.length){
      const result=gl.clientWaitSync(fences[0],0,0);
      if(result===gl.TIMEOUT_EXPIRED)break;
      gl.deleteSync(fences.shift());
      if(result===gl.WAIT_FAILED){reset();enabled=false;break;}
    }
    if(fences.length<maxPending){blockedAt=null;return true;}
    const now=clock();
    blockedAt??=now;
    // Some drivers report TIMEOUT forever after tab suspension. Drop stale
    // markers and allow one fresh submission without a synchronous GPU wait.
    // A background mesh primer must not spend the recovery draw.
    if(visible&&now-blockedAt>=120){reset();return true;}
    return false;
  }
  function disable(){
    enabled=false;
    try{reset();}catch{fences.length=0;blockedAt=null;}
  }
  function ready(visible=true){
    try{return check(visible);}catch{disable();return true;}
  }
  function submit(){
    if(!enabled||gl.isContextLost?.())return;
    const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(!sync){reset();enabled=false;return;}
    fences.push(sync);gl.flush();
  }
  function submitted(){
    try{submit();}catch{disable();}
  }
  return {ready,submitted,reset};
}

const ratios=[1,.88,.76,.66];
export function createAdaptiveSceneScale(){
  let tier=0,slow=0,fast=0,last=0,next=0;
  function reset(){tier=slow=fast=last=next=0;}
  function sample(now,gpuBusy=false){
    if(!last){last=now;return ratios[tier];}
    const dt=now-last;last=now;
    // Background tabs or a detached debugger must not leave a blurred frame.
    if(dt>1500){slow=fast=0;return ratios[tier];}
    if(dt>28||gpuBusy){slow+=dt;fast=0;}
    else if(dt<21){fast+=dt;slow=Math.max(0,slow-dt);}
    else{slow=Math.max(0,slow-dt*.5);fast=0;}
    if(now>=next&&slow>=540&&tier<ratios.length-1){
      tier++;next=now+1050;slow=fast=0;
    }else if(now>=next&&fast>=7000&&tier>0){
      tier--;next=now+4000;slow=fast=0;
    }
    return ratios[tier];
  }
  return {sample,reset};
}


// Browser software backends have no GPU to absorb the startup burst.
// This does not disable WebGL or change an explicitly selected preset.
export function isSoftwareWebGL(gl){
  try{
    const info=gl.getExtension('WEBGL_debug_renderer_info');
    if(!info)return false;
    const name=String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)||'');
    return /swiftshader|llvmpipe|softpipe|software rasterizer|basic render driver/i.test(name);
  }catch{return false;}
}
