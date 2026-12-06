// Gait follows resolved horizontal movement, not keys or wall time. A
// rounded heel-to-toe cycle is shared with footstep audio. The mouse-look
// yaw and pitch pivots never receive these view-only offsets.
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
const blend=(x,y,t)=>x+(y-x)*t;
const smooth=(x,y,rate,dt)=>blend(x,y,-Math.expm1(-rate*dt));
export const GAIT_SPEED=Object.freeze({walk:4.2,run:8,crouch:2.1});
const STEP=Object.freeze({walk:2.14,run:2.81,crouch:1.34});
const TAU=Math.PI*2;
export function viewSwayMode(value){
  return ['normal','light','off'].includes(value)?value:'auto';
}
export function viewSwayStrength(mode,systemReduced=false){
  switch(viewSwayMode(mode)){
    case 'normal':return 1;
    case 'light':return .43;
    case 'off':return 0;
    default:return systemReduced?0:1;
  }
}

export function makeViewGait(){return {steps:0,weight:0,run:0,crouch:0,quiet:0};}
export function resetViewGait(state){Object.assign(state,makeViewGait());}
export function stepViewGait(state,{delta,travel=0,sprinting=false,crouch=0,mobile=false,reduceMotion=false,cameraSway=1}){
  const dt=clamp(Number(delta)||0,0,.1);
  const go=Number.isFinite(travel)&&travel>.0005&&travel<=GAIT_SPEED.run*dt*1.28;
  const speed=go?travel/Math.max(.001,dt):0;
  const targetRun=sprinting?clamp((speed-2.7)/4.8):0;
  state.run=smooth(state.run,targetRun,6.5,dt);
  state.crouch=smooth(state.crouch,clamp(Number(crouch)||0),9,dt);
  const pace=blend(blend(GAIT_SPEED.walk,GAIT_SPEED.run,state.run),GAIT_SPEED.crouch,state.crouch);
  // Use a fraction of the full bob when brushing a wall/crouch-walking,
  // and let the eyes settle without freezing a large offset on release.
  const moving=go?clamp(speed/pace)**.68:0;
  state.weight=smooth(state.weight,moving,go?8.8:15.4,dt);
  let footfall=false;
  if(go){
    if(state.quiet>.27)state.steps=.09;
    state.quiet=0;
    const before=Math.floor(state.steps);
    const each=blend(blend(STEP.walk,STEP.run,state.run),STEP.crouch,state.crouch);
    state.steps+=Math.min(travel/each,dt*3.16);
    footfall=Math.floor(state.steps)>before;
    // Actual gameplay would take hours to reach this; keep trig stable
    // without ever cutting a half-stride or changing left-right parity.
    if(state.steps>=256)state.steps-=256;
  }else state.quiet+=dt;
  const force=reduceMotion?0:state.weight*(1-.42*state.crouch);
  const cameraForce=force*(mobile?.76:1)*clamp(cameraSway);
  const armForce=force*(mobile?.68:1);
  const step=state.steps*TAU,stride=step*.5;
  // Rounded heel plant and rise on pass-through. Walk rocks gently from
  // foot to foot; run has more vertical lift and a longer fore/aft rebound.
  const vertical=(-.86*Math.cos(step)-.14*Math.sin(2*step+.18))*blend(.065,.100,state.run)*cameraForce;
  const side=Math.sin(stride+.20)*blend(.035,.044,state.run)*cameraForce;
  const fore=Math.sin(step-.40)*blend(.012,.023,state.run)*cameraForce;
  const roll=Math.sin(stride-.35)*blend(.021,.031,state.run)*cameraForce;
  // A small, rounded heel-strike recoil. It follows the same step counter
  // as sound/limbs rather than jittering at a fixed time interval.
  const strike=Math.cos(step-.22),settle=Math.cos(2*step-.46);
  const pitch=-(.78*strike+.22*settle)*blend(.013,.023,state.run)*cameraForce;
  const swing=Math.sin(stride+.52)*armForce, lift=Math.cos(stride+.52)*armForce;
  return {x:side,y:vertical,z:fore,roll,pitch,stridePhase:state.steps*.5,footfall,run:state.run,
    freeArmDepth:swing*blend(.041,.098,state.run),
    freeArmLift:lift*blend(.024,.055,state.run),
    freeArmRoll:swing*blend(.029,.068,state.run)};
}
export function gaitActivityRate(previous,delta,travel){
  const dt=clamp(Number(delta)||0,0,.1);
  const speed=Number.isFinite(travel)&&travel>.0002&&dt>.0001?clamp(travel/dt,0,8.4):0;
  return smooth(Number(previous)||0,speed,11,dt);
}
export function nativeGaitSpeed(mode,speed,clipDuration){
  if(mode!=='walk'&&mode!=='run')return 1;
  const d=clamp(Number(clipDuration)||1,.64,1.45);
  const expected=(mode==='run'?2.81:2.14)*2;
  return clamp(speed*d/expected,mode==='run'?.83:.74,mode==='run'?1.28:1.20);
}
export function sampleRunActing(phase,strength){
  const t=(Number(phase)||0)*TAU,w=clamp(Number(strength)||0);
  return {
    lean:(.097+.020*Math.sin(t*2-.44))*w,
    upperLean:.048*w,
    counterRoll:Math.cos(t)*.039*w,
    twist:Math.sin(t+.20)*.041*w,
    leftPump:(.052+Math.sin(t+.75)*.067)*w,
    rightPump:(.056+Math.sin(t+Math.PI+.52)*.072)*w,
    elbowOut:(.069+.020*Math.sin(t*2+.25))*w,
    headCounter:-.038*w
  };
}

// An upper-body accent only: authored walk legs keep their original plant.
export function sampleWalkActing(phase,strength){
  const t=(Number(phase)||0)*TAU,w=clamp(Number(strength)||0),counter=Math.sin(t);
  return {lean:(.024-.008*Math.cos(t*2))*w,upperLean:.015*w,
    counterRoll:counter*.024*w,twist:Math.sin(t+.23)*.036*w,
    leftPump:counter*.042*w,rightPump:-counter*.042*w,
    elbowOut:.018*w,headCounter:-.014*w};
}
