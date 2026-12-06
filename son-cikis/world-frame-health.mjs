// Keep canvas presentation independent of optional late-frame animations.
// Diagnostic samples stay local; never include players, saves or room codes.
export function createWorldFrameHealth({now=()=>performance.now(),capacity=48,verbose=false,onLoadState=()=>{}}={}){
  const samples=[],lastError=new Map();
  let fallbackAt=-Infinity;
  let phase='start',started=0,previous=NaN,phaseAt=0,presented=false,lost=false,worst=null,shouldPresent=false,lastDraw=0;
  const round=n=>Math.round(n*10)/10;
  function record(kind,values={}){
    if(samples.length===capacity)samples.shift();
    samples.push({kind,...values});
  }
  function begin(at,visible,drawDue=visible){
    started=phaseAt=now();
    if(visible&&Number.isFinite(previous)&&at-previous>=160)record('raf-gap',{ms:round(at-previous)});
    previous=visible?at:NaN;phase='start';presented=false;shouldPresent=drawDue;worst=null;
  }
  function mark(next){
    const end=now(),spent=end-phaseAt;
    if(!worst||worst.ms<spent)worst={phase,ms:round(spent)};
    phase=next;phaseAt=end;
  }
  function fault(error){
    const message=String(error?.message||error||'unknown').replace(/[\r\n]+/g,' ').slice(0,140);
    const last=lastError.get(phase)??-Infinity;
    if(now()-last>=1000){lastError.set(phase,now());record('frame-error',{phase,message});}
  }
  function onLost(event){
    event?.preventDefault?.();
    if(lost)return;
    lost=true;onLoadState(true);record('context-lost');
  }
  function onRestored(){
    if(!lost)return;
    lost=false;onLoadState(false);record('context-restored');
  }
  function run(update,draw){
    try{update();}
    catch(error){
      fault(error);
      // Movement and state should not be applied a second time. Present
      // the already advanced world if a cosmetic phase threw after it.
      if(shouldPresent&&!presented&&!lost&&phase!=='render'){
        mark('recovery-render');
        try{
          draw();
          if(presented&&now()-fallbackAt>=750){fallbackAt=now();record('fallback-render');}
        }
        catch(recoveryError){fault(recoveryError);}
      }
    }finally{
      mark('done');
      const spent=now()-started;
      if(spent>=55)record('slow-frame',{ms:round(spent),phase:worst?.phase,phaseMs:worst?.ms});
    }
  }
  return {
    begin,mark,run,onLost,onRestored,
    report: fault,
    get lost(){return lost;},
    present(){
      presented=true;
      lastDraw=now()-phaseAt;
    },
    snapshot:()=>samples.map(e=>({...e})),
    get drawCost(){return lastDraw;},
    // Browser-supplied long frames distinguish JS/idle debt from a gap in
    // RAF delivery. Keep only measured duration and whether a render began.
    longFrame(entry){
      if(verbose&&entry?.duration>=55)record('browser-long-frame',
        {ms:round(entry.duration),renderStarted:entry.renderStart>0});
    }
  };
}

export function safeIdleWarmup({playing=false,visible=true,lost=false,deadline,drawCost=0}={}){
  if(!visible||lost)return false;
  if(!playing)return true;
  return deadline?.didTimeout===false&&Number(deadline.timeRemaining?.())>Math.max(4,Math.min(10,drawCost*.40));
}
