// Cartoon-only mechanic. Flight is a local vertical visual offset: the real
// walk position remains grounded, which also keeps save/room recovery safe.
export const GAS={liftAfter:.9,puffEvery:.44,riseSpeed:9,maxHeight:2048,hover:.65,gravity:28,poopLife:8};
export function createGasFlight(){
  let held=false,phase='idle',elapsed=0,height=0,velocity=0,puff=0,charge=0;
  function press(){if(held||!(phase==='idle'||phase==='hover'))return false;held=true;elapsed=0;puff=0;if(phase==='hover')phase='rise';else charge=Math.min(GAS.liftAfter,charge+.32);return true;}
  function release(){held=false;if(phase==='rise'){phase='hover';elapsed=0;}else if(phase==='idle')elapsed=0;}
  function reset(){held=false;phase='idle';elapsed=height=velocity=puff=charge=0;}
  function step(dt){
    dt=Number.isFinite(dt)?Math.max(0,Math.min(.1,dt)):0;
    const events=[];
    if(held&&(phase==='idle'||phase==='rise')){
      elapsed+=dt;puff+=dt;if(phase==='idle')charge+=dt;
      if(puff>=GAS.puffEvery){puff-=GAS.puffEvery;events.push('gas');}
      if(phase==='idle'&&charge>=GAS.liftAfter){phase='rise';elapsed=0;events.push('lift');}
      if(phase==='rise')height=Math.min(GAS.maxHeight,height+GAS.riseSpeed*dt);
    }else if(phase==='idle'){charge=Math.max(0,charge-dt*.45);}
    else if(phase==='hover'){
      elapsed+=dt;
      if(elapsed>=GAS.hover){phase='fall';velocity=0;events.push('boom');}
    }else if(phase==='fall'){
      velocity+=GAS.gravity*dt;height=Math.max(0,height-velocity*dt);
      if(height<=0){reset();events.push('land');}
    }
    return {phase,height,held,events};
  }
  return {press,release,reset,step,get phase(){return phase;},get height(){return height;},get held(){return held;},get active(){return phase!=='idle';}};
}
const kinds=new Set(['gas','poop','lift','boom','land']);
export function readGasEvent(value){
  if(!value||!Number.isSafeInteger(value.seq)||value.seq<1||!kinds.has(value.kind))return null;
  return {seq:value.seq,kind:value.kind};
}
export function acceptGasEvent(previous,value,now){
  const event=readGasEvent(value);
  if(!event||event.seq<=(previous?.seq||0)||!Number.isFinite(now))return null;
  if(previous&&now-previous.at<160&&!(event.kind==='lift'&&previous.kind==='gas'))return null;
  return {...event,at:now};
}
export function gasEffectAlive(kind,age){return age>=0&&age<(kind==='poop'?GAS.poopLife:kind==='boom'?1.1:kind==='land'?.55:.75);}
export function gasSound(ctx,kind,gain=1){
  if(ctx?.state!=='running'||gain<.015)return;
  const t=ctx.currentTime,d=kind==='boom'?.47:kind==='land'?.24:.32;
  // Original non-musical squeak/buzzy rasp and cartoon pop, no audio download.
  const osc=ctx.createOscillator(),amp=ctx.createGain(),filter=ctx.createBiquadFilter();
  const mod=ctx.createOscillator(),depth=ctx.createGain();
  osc.type=kind==='boom'||kind==='land'?'triangle':'sawtooth';mod.frequency.value=kind==='boom'?26:31;depth.gain.value=kind==='boom'?40:29;
  mod.connect(depth);depth.connect(osc.frequency);
  osc.frequency.setValueAtTime(kind==='boom'?210:kind==='land'?84:113,t);
  osc.frequency.exponentialRampToValueAtTime(kind==='boom'?34:kind==='land'?32:46,t+d);
  filter.type='lowpass';filter.frequency.value=kind==='boom'?1050:580;
  amp.gain.setValueAtTime(.0001,t);amp.gain.linearRampToValueAtTime(.16*gain,t+.018);
  amp.gain.exponentialRampToValueAtTime(.0001,t+d);
  osc.connect(filter);filter.connect(amp);amp.connect(ctx.destination);
  osc.onended=()=>{osc.disconnect();filter.disconnect();amp.disconnect();mod.disconnect();depth.disconnect();};
  osc.start(t);mod.start(t);osc.stop(t+d+.01);mod.stop(t+d+.01);
}
const audioFiles=['fart-1','fart-2','fart-3','plop','boom','lift','fall','land'];
const audioCache=new WeakMap();
export function warmGasAudio(ctx){
  if(!ctx?.decodeAudioData||typeof fetch!=='function')return null;
  let bank=audioCache.get(ctx);
  if(!bank){
    bank={buffers:new Map(),index:0};audioCache.set(ctx,bank);
    for(const name of audioFiles){
      void fetch(new URL('./assets/station-scenery/gas-comedy/'+name+'.mp3',import.meta.url))
        .then(r=>{if(!r.ok)throw Error('audio unavailable');return r.arrayBuffer();})
        .then(raw=>ctx.decodeAudioData(raw)).then(buffer=>bank.buffers.set(name,buffer)).catch(()=>{});
    }
  }
  return bank;
}
export function playGasAudio(ctx,kind,level){
  if(ctx?.state!=='running'||level<.015)return;
  try{
    const bank=warmGasAudio(ctx);
    const fart=()=> 'fart-'+(1+((bank?bank.index++:0)%3));
    const cues=kind==='gas'?[[fart(),0,.95]]:kind==='poop'?[[fart(),0,.7],['plop',.26,1]]:
      kind==='lift'?[['lift',0,.76]]:kind==='boom'?[['boom',0,1],['fall',.33,.73]]:[['land',0,.95]];
    let played=false;
    for(const [name,delay,volume] of cues){
      const buffer=bank?.buffers.get(name);if(!buffer)continue;
      const source=ctx.createBufferSource(),gain=ctx.createGain();
      source.buffer=buffer;gain.gain.value=level*volume*.72;
      source.connect(gain);gain.connect(ctx.destination);
      source.onended=()=>{source.disconnect();gain.disconnect();};
      source.start(ctx.currentTime+delay);played=true;
    }
    if(!played)gasSound(ctx,kind,level);
  }catch{/* Sound must never cancel the visible render frame. */}
}
export function createGasVisuals(T,scene,{audio=()=>null,listener=()=>null}={}){
  const entries=[],pool=[],sphere=new T.SphereGeometry(1,8,6);
  const mats={gas:new T.MeshBasicMaterial({color:0x99b453,transparent:true,opacity:.7,depthWrite:false}),
    poop:new T.MeshStandardMaterial({color:0x734021,roughness:.94}),
    boom:new T.MeshBasicMaterial({color:0xffb141,transparent:true,opacity:.8,depthWrite:false}),
    land:new T.MeshBasicMaterial({color:0xc8a97f,transparent:true,opacity:.65,depthWrite:false})};
  function recycle(e){e.group.visible=false;scene.remove(e.group);pool.push(e.group);}
  function clear(){while(entries.length)recycle(entries.pop());}
  function emit(kind,position,yaw,now){
    const visualKind=kind==='lift'?'gas':kind;
    if(!mats[visualKind]||![position.x,position.y,position.z,yaw,now].every(Number.isFinite))return;
    if(entries.length>=32)recycle(entries.shift());
    const group=pool.pop()||new T.Group();
    if(!group.children.length)for(let i=0;i<6;i++)group.add(new T.Mesh(sphere,mats.gas));
    const poo=kind==='poop',amount=poo?3:kind==='boom'?6:4;
    group.position.set(position.x+Math.sin(yaw)*(poo?.31:.18),position.y+(poo?.07:kind==='gas'?.48:.35),position.z+Math.cos(yaw)*(poo?.31:.18));
    group.rotation.set(0,yaw,0);group.scale.setScalar(1);group.visible=true;
    for(let i=0;i<6;i++){const m=group.children[i];m.visible=i<amount;m.material=mats[visualKind];
      if(poo){const r=[.17,.12,.075][i]||.04;m.position.set(i===1?.035:0,i*.098,0);m.scale.set(r,r*.68,r);}
      else{m.position.set(0,0,0);m.scale.setScalar(.13);}}
    scene.add(group);entries.push({kind:visualKind,group,at:now});
    const p=listener(),distance=p?Math.hypot(p.x-position.x,p.y-position.y,p.z-position.z):0;
    playGasAudio(audio(),kind,1/(1+(distance/8)**2));
  }
  function tick(now){
    for(let i=entries.length-1;i>=0;i--){
      const e=entries[i],age=(now-e.at)/1000;
      if(!gasEffectAlive(e.kind,age)){recycle(e);entries.splice(i,1);continue;}
      if(e.kind==='poop'){e.group.scale.setScalar(Math.min(1,(GAS.poopLife-age)*3));continue;}
      const boom=e.kind==='boom',land=e.kind==='land',u=age/(boom?1.1:land?.55:.75);
      for(let j=0;j<e.group.children.length;j++){
        const m=e.group.children[j],a=j*2.399;
        const spread=(boom?2.1:land?.75:.65)*u;
        m.position.set(Math.cos(a)*spread,boom?Math.sin(a)*spread:land?.04:-u*.65,Math.sin(a)*spread+(e.kind==='gas'?u*.38:0));
        m.scale.setScalar((.1+u*(boom?.6:.26))*Math.max(.08,1-u));
      }
    }
  }
  return {emit,tick,clear,get count(){return entries.length;}};
}
