// Small purely visual mascot pose. No audio/physics/input dependency and
// no per-frame allocations or scene traversals after the first equipped frame.
const rigs=new WeakMap();
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,Number(v)||0));
function getRig(obj){
  if(rigs.has(obj))return rigs.get(obj);
  const names=['MascotBlink_L','MascotBlink_R','MascotPupil_L','MascotPupil_R','MascotBrow_L','MascotBrow_R','MascotMouth'];
  const nodes=names.map(n=>obj.getObjectByName(n));
  if(nodes.some(n=>!n)){rigs.set(obj,null);return null;}
  const [left,right,pupilL,pupilR,browL,browR,mouth]=nodes;
  const samples=Array.from({length:5},(_,i)=>obj.getObjectByName('MascotSample_'+(i+1))).filter(Boolean);
  const rig={left,right,pupilL,pupilR,browL,browR,mouth,samples,sampleCount:-1,seed:((obj.id||0)*.6180339887)%1,last:-Infinity,
    brows:[browL.position.y,browR.position.y],angles:[browL.rotation.z,browR.rotation.z],talk:0};
  rigs.set(obj,rig);return rig;
}
// Exported for test: blink every few seconds with brief complete lid closure.
// Gaze alternates gently; the player still controls the held tool's aim.
export function vacuumFaceFrame(t,seed=.5,mouth=0,mood='idle'){
  const time=Math.max(0,Number.isFinite(t)?t:0),period=3.3+seed*2.2,cycle=(time+seed*period)%period;
  const blink=clamp(Math.abs(cycle-.22)/.104,.04,1);
  const angry=mood==='angry',excited=mood==='excited';
  const squint=angry?.78:1,open=clamp(mouth);
  return {blink:blink*squint,gazeX:Math.sin(time*1.37+seed*6.28)*.005,
    gazeY:Math.sin(time*1.07+seed*9.8)*.003,
    mouthX:1-.16*open,mouthY:.31+.69*open,
    browLift:(excited?.010:angry?-.006:0)+open*.003,
    browTilt:angry?.38:excited?-.13:.035*Math.sin(time*1.7+seed)};
}
export function animateVacuumCharacter(obj,now,{mouth=0,mood='idle',contents=0}={}){
  if(!obj?.visible)return false;
  const rig=getRig(obj);if(!rig)return false;
  const n=Math.floor(clamp(contents,0,rig.samples.length));
  if(n!==rig.sampleCount){rig.sampleCount=n;for(let i=0;i<rig.samples.length;i++)rig.samples[i].visible=i<n;}
  // 30 Hz is enough for short face cues; hand and camera still run at
  // normal game rate. Use absolute time so hiding/re-equipping stays sane.
  if(now-rig.last<31&&now>=rig.last)return true;
  const dt=Number.isFinite(rig.last)?Math.max(0,Math.min(180,now-rig.last)):100;
  rig.last=now;
  rig.talk+=(clamp(mouth)-rig.talk)*(1-Math.exp(-dt/39));
  const f=vacuumFaceFrame(now*.001,rig.seed,rig.talk,mood);
  rig.left.scale.y=rig.right.scale.y=f.blink;
  rig.pupilL.position.x=rig.pupilR.position.x=f.gazeX;
  rig.pupilL.position.y=rig.pupilR.position.y=f.gazeY;
  rig.browL.position.y=rig.brows[0]+f.browLift;rig.browR.position.y=rig.brows[1]+f.browLift;
  rig.browL.rotation.z=rig.angles[0]-f.browTilt;rig.browR.rotation.z=rig.angles[1]+f.browTilt;
  rig.mouth.scale.x=f.mouthX;rig.mouth.scale.y=f.mouthY;
  return true;
}
