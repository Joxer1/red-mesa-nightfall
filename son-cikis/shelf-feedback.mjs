import {gameAudioDestination} from './game-master-audio.mjs?v=1';
const RANGE=12, MAX_EFFECTS=4, MAX_SEEN=64;
const themes=Object.freeze({
  install:{color:0xffe3a5,ring:.75,life:.54,tones:[[.00,.115,106,42,'triangle',.45],[.028,.073,220,126,'sine',.19]]},
  remove:{color:0x8de5ef,ring:1.12,life:.46,tones:[[.00,.058,295,180,'triangle',.24],[.035,.129,124,226,'sine',.29]]},
  move:{color:0xb0f0be,ring:.84,life:.41,tones:[[.00,.089,124,69,'triangle',.38],[.035,.058,183,135,'sine',.14]]}
});
const finite=Number.isFinite;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
export function shelfFeedbackEvent(action,id,prior,after,shelfId,y){
  if(!Object.hasOwn(themes,action)||!shelfId)return null;
  const before=prior?.poses?.[shelfId],next=after?.poses?.[shelfId];
  if(action==='install'&&(before||!next)||action==='remove'&&(!before||next)||
    action==='move'&&(!before||!next||['x','z','turn'].every(p=>before[p]===next[p])))return null;
  const at=action==='remove'?before:next;
  return readShelfFeedback({kind:action,id,x:at.x,y,z:at.z,turn:at.turn});
}
export function readShelfFeedback(raw){
  if(!raw||typeof raw.kind!=='string'||!Object.hasOwn(themes,raw.kind)||typeof raw.id!=='string'||!/^sf-[a-z0-9]{1,40}-[0-9]{1,12}$/.test(raw.id)||
     ![raw.x,raw.y,raw.z].every(finite)||Math.abs(raw.x)>2000||Math.abs(raw.z)>2000||Math.abs(raw.y)>125||
     !Number.isInteger(raw.turn)||raw.turn<0||raw.turn>3)return null;
  const {kind,id,x,y,z,turn}=raw;
  return {kind,id,x,y,z,turn};
}
export function shelfFeedbackLevel(event,listener){
  if(![listener?.x,listener?.z].every(finite))return 0;
  const metres=Math.hypot(event.x-listener.x,event.z-listener.z,finite(listener.y)?event.y-listener.y:0);
  return metres<RANGE ? (1-(metres/RANGE)**2)**2 : 0;
}
function playSound(ctx,event,listener,yaw,level){
  if(ctx?.state!=='running'||level<=0)return;
  try{
    const mix=ctx.createGain(),panner=ctx.createStereoPanner?.();
    const t=ctx.currentTime+0.008;
    mix.gain.value=.32*level;
    const pan=clamp(((event.x-listener.x)*Math.cos(yaw)-(event.z-listener.z)*Math.sin(yaw))/7,-.67,.67);
    if(panner){panner.pan.value=pan;mix.connect(panner);panner.connect(gameAudioDestination(ctx));}
    else mix.connect(gameAudioDestination(ctx));
    const tones=themes[event.kind].tones;
    let remaining=tones.length;
    for(const [delay,length,from,to,type,vol] of tones){
      const osc=ctx.createOscillator(),amp=ctx.createGain(),start=t+delay,end=start+length;
      osc.type=type;osc.frequency.setValueAtTime(from,start);osc.frequency.exponentialRampToValueAtTime(to,end);
      amp.gain.setValueAtTime(.0001,start);
      amp.gain.exponentialRampToValueAtTime(vol,start+.008);
      amp.gain.exponentialRampToValueAtTime(.0001,end);
      osc.connect(amp);amp.connect(mix);
      osc.onended=()=>{osc.disconnect();amp.disconnect();if(--remaining===0){mix.disconnect();panner?.disconnect();}};
      osc.start(start);osc.stop(end+.003);
    }
  }catch{/* Audio may be unavailable; the spatial animation still runs. */}
}
export function createShelfFeedback({THREE,root,getAudio,getListener,getYaw,compact=false}){
  const active=[],seen=new Set();
  let ringGeo,chipGeo;
  function clear(row){
    row.group.removeFromParent();row.ring.material.dispose();row.bits[0].material.dispose();
  }
  function receive(raw,now=performance.now()){
    const event=readShelfFeedback(raw);
    if(!event||!finite(now)||seen.has(event.id))return false;
    seen.add(event.id);if(seen.size>MAX_SEEN)seen.delete(seen.values().next().value);
    const listener=getListener?.(),strength=shelfFeedbackLevel(event,listener);
    if(!strength)return false;
    const style=themes[event.kind];
    if(active.length===MAX_EFFECTS)clear(active.shift());
    ringGeo??=new THREE.RingGeometry(.84,1,24).rotateX(-Math.PI/2);
    chipGeo??=new THREE.BoxGeometry(.078,.023,.036);
    const group=new THREE.Group();
    group.name='Shelf '+event.kind+' short-lived feedback';
    group.position.set(event.x,event.y+.03,event.z);group.rotation.y=event.turn*Math.PI/2;
    const material=()=>new THREE.MeshBasicMaterial({color:style.color,transparent:true,depthWrite:false,
      side:THREE.DoubleSide,opacity:.0,toneMapped:false});
    const ring=new THREE.Mesh(ringGeo,material());
    const bits=[],chips=material(),num=compact?4:7;
    group.add(ring);
    for(let i=0;i<num;i++){const m=new THREE.Mesh(chipGeo,chips);group.add(m);bits.push(m);}
    root.add(group);
    active.push({event,group,ring,bits,style,now});
    tick(now);
    const yaw=getYaw?.();
    playSound(getAudio?.(),event,listener,finite(yaw)?yaw:0,strength);
    return true;
  }
  function tick(now){
    for(let i=active.length-1;i>=0;i--){
      const row=active[i], t=clamp((now-row.now)/(row.style.life*1000),0,1);
      if(t>=1){active.splice(i,1);clear(row);continue;}
      const lift=row.event.kind==='remove';
      const k=lift?1-t:t;
      row.ring.scale.set(1.22*(.48+.62*k)*row.style.ring,1,(.54+.38*k)*row.style.ring);
      row.ring.position.y=.018+(lift?.28*t:0);
      row.ring.material.opacity=(.7-.14*t)*(1-t)**1.5;
      row.bits[0].material.opacity=.75*(1-t);
      for(const [j,bit] of row.bits.entries()){
        const a=(j+.35)*Math.PI*2/row.bits.length;
        const k=lift?1.1-t*.49:.43+t*.64;
        bit.position.set(Math.cos(a)*1.27*k,.05+(lift?t*.61:Math.sin(Math.PI*t)*.25),Math.sin(a)*.64*k);
        bit.rotation.y=-a+1.4*t;
      }
    }
  }
  function reset(){while(active.length)clear(active.pop());seen.clear();}
  return {receive,tick,reset};
}
