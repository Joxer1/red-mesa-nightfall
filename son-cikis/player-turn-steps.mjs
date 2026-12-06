// Directional turning using the live Mixamo ankles. Work in world space:
// a support foot keeps its floor point and facing while the other foot steps.
export const turnAngle=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
const ease=x=>x*x*(3-2*x);
const START_ANGLE=.19,STEP_ANGLE=.27;
const boneName=b=>String(b.name||'').toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z]/g,'');

export function createTurnSteps(T,actor,{groundAt}={}){
  const v=()=>new T.Vector3(),q=()=>new T.Quaternion(),up=v().set(0,1,0);
  const bones={};actor.traverse(b=>{if(b.isBone)bones[boneName(b)]=b;});
  const legs=['left','right'].map(side=>{
    const upper=bones[side+'upleg'],shin=bones[side+'leg'],foot=bones[side+'foot'];
    return {upper,shin,foot,neutral:v(),native:q(),plant:v(),plantRotation:q(),
      from:v(),fromQ:q(),target:v(),targetQ:q(),soleOffset:null,plantYaw:0};
  });
  const valid=legs.every(l=>l.upper&&l.shin&&l.foot);
  const base=new Map(),origin=v(),previousOrigin=v(),heading=v(),hip=v(),middle=v(),current=v(),ray=v(),pole=v(),wanted=v(),knee=v();
  const tmp=v(),aimOrigin=v(),aimFrom=v(),aimTo=v(),rootQ=q(),desiredQ=q(),partQ=q(),parentQ=q(),yawQ=q();
  let ready=false,lastYaw=0,active=false,rest=0,swing=null,lastSide=-1,yawSpeed=0,heldRootY=0,idle=0;
  function reset(){ready=false;active=false;rest=0;swing=null;lastSide=-1;yawSpeed=0;idle=0;}
  function hold(b){
    if(!base.has(b))base.set(b,[b.position.clone(),b.quaternion.clone()]);
  }
  function restore(){
    for(const [b,[p,r]] of base){b.position.copy(p);b.quaternion.copy(r);}
    base.clear();
  }
  function aim(b,child,target,weight){
    b.getWorldPosition(aimOrigin);child.getWorldPosition(aimFrom).sub(aimOrigin);
    aimTo.copy(target).sub(aimOrigin);
    if(Math.min(aimFrom.lengthSq(),aimTo.lengthSq())<1e-8)return;
    hold(b);
    desiredQ.setFromUnitVectors(aimFrom.normalize(),aimTo.normalize()).multiply(b.getWorldQuaternion(partQ));
    desiredQ.premultiply(b.parent.getWorldQuaternion(parentQ).invert());
    b.quaternion.slerp(desiredQ,weight);b.updateWorldMatrix(true,false);
  }
  function floor(p){const y=groundAt?.(p.x,p.z);return Number.isFinite(y)?y:origin.y;}
  function rememberPlant(l,yaw){
    l.foot.getWorldPosition(l.plant);l.foot.getWorldQuaternion(l.plantRotation);
    l.plantYaw=yaw;l.soleOffset=clamp(l.plant.y-floor(l.plant),.035,.27);
  }
  function seed(yaw){
    for(const l of legs)rememberPlant(l,yaw);
    lastYaw=yaw;previousOrigin.copy(origin);ready=true;
    heldRootY=bones.hips?.getWorldPosition(v()).y??origin.y;
  }
  function solve(l,point,rotation,weight){
    l.upper.getWorldPosition(hip);l.shin.getWorldPosition(middle);l.foot.getWorldPosition(current);
    const a=hip.distanceTo(middle),b=middle.distanceTo(current),dist=ray.copy(point).sub(hip).length();
    if(Math.min(a,b,dist)<.001)return;
    ray.divideScalar(dist);
    // Keep knees aligned with toes; a stationary foot points independently
    // of the newly rotated torso, not sideways under the planted leg.
    pole.set(0,0,1).applyQuaternion(rotation).setY(0).normalize();
    pole.addScaledVector(ray,-pole.dot(ray));
    if(pole.lengthSq()<1e-7)pole.copy(heading).addScaledVector(ray,-heading.dot(ray));
    if(pole.lengthSq()<1e-7)return;
    pole.normalize();
    const reach=clamp(dist,Math.abs(a-b)+.002,a+b-.002),mid=(a*a-b*b+reach*reach)/(2*reach);
    knee.copy(hip).addScaledVector(ray,mid).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-mid*mid)));
    wanted.copy(hip).addScaledVector(ray,reach);
    aim(l.upper,l.shin,knee,weight);aim(l.shin,l.foot,wanted,weight);
    hold(l.foot);
    desiredQ.copy(l.foot.parent.getWorldQuaternion(parentQ)).invert().multiply(rotation);
    l.foot.quaternion.slerp(desiredQ,weight);l.foot.updateWorldMatrix(true,false);
  }
  function setTarget(l,yaw,extra=0){
    yawQ.setFromAxisAngle(up,extra);
    l.target.copy(l.neutral).sub(origin).applyQuaternion(yawQ).add(origin);
    l.target.y=floor(l.target)+l.soleOffset;
    l.targetQ.copy(l.native).premultiply(yawQ);
    return yaw+extra;
  }
  function pose(dt,enabled=true){
    if(!enabled||!valid){reset();return null;}
    dt=clamp(Number(dt)||0,0,.11);
    actor.getWorldPosition(origin);
    heading.set(0,0,1).applyQuaternion(actor.getWorldQuaternion(rootQ)).setY(0).normalize();
    if(heading.lengthSq()<.01){reset();return null;}
    const yaw=Math.atan2(heading.x,heading.z);
    if(!ready){seed(yaw);return null;}
    const delta=turnAngle(lastYaw,yaw);
    lastYaw=yaw;
    // A teleport, seated-camera exit or a discontinuous pose must never
    // ask the legs to reach toward the last room/device position.
    if(Math.abs(delta)>1.36||Math.hypot(origin.x-previousOrigin.x,origin.z-previousOrigin.z)>.32||
        Math.abs(origin.y-previousOrigin.y)>.28){reset();seed(yaw);return null;}
    previousOrigin.copy(origin);
    yawSpeed+=(clamp(delta/Math.max(.001,dt),-8,8)-yawSpeed)*(1-Math.exp(-dt*17));
    const needs=legs.map(l=>turnAngle(l.plantYaw,yaw));
    const strongest=Math.max(...needs.map(Math.abs));
    if(!active&&strongest<START_ANGLE){
      // At rest, refresh the position from the idle animation without
      // flattening tiny repeated input into 'no turn'.
      idle=Math.abs(delta)<1e-5?idle+dt:0;
      if(idle>.24&&strongest<.045){seed(yaw);idle=0;}
      return null;
    }
    for(const l of legs){l.foot.getWorldPosition(l.neutral);l.foot.getWorldQuaternion(l.native);}
    if(!active){active=true;rest=0;lastSide=-1;heldRootY=bones.hips?.getWorldPosition(v()).y??origin.y;}
    if(!swing){
      const peak=Math.abs(needs[0])>=Math.abs(needs[1])?0:1;
      const sign=Math.sign(needs[peak]||yawSpeed);
      let i=lastSide<0?(sign>0?0:1):1-lastSide;
      const needed=k=>Math.abs(needs[k])>(lastSide<0?START_ANGLE:STEP_ANGLE)||
        (Math.abs(yawSpeed)<.32&&(Math.abs(needs[k])>.112||Math.hypot(legs[k].neutral.x-legs[k].plant.x,legs[k].neutral.z-legs[k].plant.z)>.045));
      if(!needed(i)&&needed(1-i))i=1-i;
      if(needed(i)){
        const l=legs[i],extra=clamp(yawSpeed*.089,-.43,.43);
        l.from.copy(l.plant);l.fromQ.copy(l.plantRotation);
        const targetYaw=setTarget(l,yaw,extra);
        const duration=clamp(.225-Math.abs(yawSpeed)*.013,.138,.225);
        swing={i,t:0,duration,targetYaw};
        rest=0;
      }else{
        rest+=dt;
        if(rest>.145){reset();seed(yaw);return null;}
      }
    }
    let lift=0,phase=0,swingSide=null;
    if(swing){
      const step=swing,l=legs[step.i];
      step.t+=dt;phase=clamp(step.t/step.duration);swingSide=step.i;
      lift=Math.sin(phase*Math.PI)*(.069+Math.min(.030,Math.abs(yawSpeed)*.005));
      // Track toward the real resting stance as input slows or reverses.
      // Only the airborne foot may retarget; the support foot is untouched.
      step.targetYaw=setTarget(l,yaw,clamp(yawSpeed*.055*(1-phase),-.23,.23));
      l.plant.copy(l.from).lerp(l.target,ease(phase));
      l.plant.y+=lift;
      l.plantRotation.copy(l.fromQ).slerp(l.targetQ,ease(phase));
      if(phase>=1){l.plant.copy(l.target);l.plantYaw=step.targetYaw;lastSide=step.i;swing=null;}
    }
    const weight=1-clamp(rest/.145);
    if(bones.hips){
      // Give both actual leg lengths enough slack to reach the locks rather
      // than dragging the fixed ankle when the animated pelvis sways.
      const h=bones.hips,hipWorld=h.getWorldPosition(tmp);
      let maxY=Infinity;
      for(const l of legs){
        l.upper.getWorldPosition(hip);l.shin.getWorldPosition(middle);l.foot.getWorldPosition(current);
        const length=hip.distanceTo(middle)+middle.distanceTo(current)-.010;
        const dx=hip.x-l.plant.x,dz=hip.z-l.plant.z;
        const reachY=Math.sqrt(Math.max(.01,length*length-dx*dx-dz*dz))+l.plant.y;
        maxY=Math.min(maxY,reachY+(hipWorld.y-hip.y));
      }
      const dip=.030+(swingSide===null?0:Math.sin(phase*Math.PI)*.027);
      const adjust=clamp(Math.min(heldRootY-dip,maxY)-hipWorld.y,-.17,.035)*weight;
      if(Math.abs(adjust)>.001){
        hold(h);hipWorld.y+=adjust;h.position.copy(h.parent.worldToLocal(hipWorld));h.updateWorldMatrix(true,true);
      }
    }
    for(const l of legs)solve(l,l.plant,l.plantRotation,weight);
    return {swingSide,lift,phase,weight,direction:Math.sign(yawSpeed)};
  }
  return {pose,restore,reset};
}
