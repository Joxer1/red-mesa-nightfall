// Player-only authored locomotion; no sampled or retargeted motion donor.
// The two exported avatar geometries supply physical segment lengths.
const TAU=Math.PI*2;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{const t=clamp(x);return t*t*(3-2*t);};
const wrap=x=>x-Math.floor(x);
const gait=Object.freeze({
  walk:{duration:1.03,reach:.285,swing:.104,duty:.60,drop:.056,arm:.34,cycleMeters:4.28},
  run:{duration:.66,reach:.418,swing:.185,duty:.445,drop:.109,arm:.63,cycleMeters:5.62},
});
export function authoredStep(mode,phase,side=0){
  const style=gait[mode]??gait.walk,t=wrap(phase+side*.5);
  // On the ground, the foot sweeps backwards; only its return lifts.
  if(t<style.duty){
    const stance=t/style.duty;
    const heel=.115*(1-smooth(stance/.19)),toe=.15*smooth((stance-.72)/.28);
    return {z:style.reach*(1-2*stance),y:.009*Math.sin(stance*Math.PI),pitch:toe-heel};
  }
  const tSwing=(t-style.duty)/(1-style.duty),r=smooth(tSwing);
  return {z:style.reach*(2*r-1),y:style.swing*Math.sin(Math.PI*tSwing)**1.37,
    pitch:.15*(1-r)-.115*r};
}

const aliases=name=>String(name).toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z0-9]/g,'');
const locomotionKeys=['hips','spine','spine1','spine2','neck','head',
  ...['left','right'].flatMap(s=>['shoulder','arm','forearm','hand','upleg','leg','foot','toebase'].map(k=>s+k))];
export function buildPlayerLocomotion(THREE,root){
  const V=THREE.Vector3,Q=THREE.Quaternion;
  const b={};root.traverse(node=>{if(node.isBone)b[aliases(node.name)]=node;});
  if(locomotionKeys.some(key=>!b[key]))return [];
  root.updateWorldMatrix(true,true);
  const rest=Object.fromEntries(locomotionKeys.map(key=>[key,{q:b[key].quaternion.clone(),p:b[key].position.clone()}]));
  const position=key=>b[key].getWorldPosition(new V());
  const hip0=position('hips'),left0=position('leftfoot'),right0=position('rightfoot');
  const x=new V(1,0,0),y=new V(0,1,0),z=new V(0,0,1);
  const qx=a=>new Q().setFromAxisAngle(x,a),qy=a=>new Q().setFromAxisAngle(y,a),qz=a=>new Q().setFromAxisAngle(z,a);
  const leg=['left','right'].map((side,i)=>{
    const thigh=side+'upleg',shin=side+'leg',ankle=side+'foot';
    return {thigh,shin,ankle,toe:side+'toebase',start:i?right0:left0,i,
      upper:position(thigh).distanceTo(position(shin)),lower:position(shin).distanceTo(position(ankle))};
  });
  const restore=()=>{
    for(const key of locomotionKeys){b[key].quaternion.copy(rest[key].q);b[key].position.copy(rest[key].p);}
    root.updateWorldMatrix(true,true);
  };
  const jointTo=(bone,child,target)=>{
    const origin=bone.getWorldPosition(new V());
    const from=child.getWorldPosition(new V()).sub(origin).normalize();
    const to=target.clone().sub(origin).normalize();
    const targetQ=new Q().setFromUnitVectors(from,to).multiply(bone.getWorldQuaternion(new Q()));
    bone.quaternion.copy(targetQ.premultiply(bone.parent.getWorldQuaternion(new Q()).invert()));
    bone.updateWorldMatrix(true,false);
  };
  function setLeg(l,phase,mode){
    const style=gait[mode],step=style?authoredStep(mode,phase,l.i):{z:0,y:0,pitch:0};
    const ankle=l.start.clone();ankle.z+=step.z;ankle.y+=step.y;
    // Allow tiny metatarsal rocker without dropping the toe beneath the sole.
    ankle.y+=Math.max(0,step.pitch)*.12+Math.max(0,-step.pitch)*.036;
    const upper=b[l.thigh],shin=b[l.shin],foot=b[l.ankle],head=position(l.thigh);
    const axis=ankle.clone().sub(head),distance=axis.length();
    if(distance<.001)return;
    axis.multiplyScalar(1/distance);
    const span=clamp(distance,Math.abs(l.upper-l.lower)+.002,l.upper+l.lower-.0045);
    const kneeGuide=new V(l.i?-.10:.10,0,1);
    kneeGuide.addScaledVector(axis,-kneeGuide.dot(axis)).normalize();
    const along=(l.upper*l.upper-l.lower*l.lower+span*span)/(2*span);
    const bend=Math.sqrt(Math.max(0,l.upper*l.upper-along*along));
    jointTo(upper,shin,head.clone().addScaledVector(axis,along).addScaledVector(kneeGuide,bend));
    jointTo(shin,foot,head.clone().addScaledVector(axis,span));
    foot.quaternion.copy(foot.parent.getWorldQuaternion(new Q()).invert().multiply(qx(step.pitch)));
    b[l.toe].quaternion.copy(rest[l.toe].q).multiply(qx(-.56*Math.max(0,step.pitch)));
  }
  function frame(mode,phase){
    restore();
    const style=gait[mode],a=phase*TAU,run=mode==='run',walking=mode==='walk';
    const rhythm=Math.sin(a),double=Math.cos(a*2);
    const hip=hip0.clone();
    hip.x+=(style?.018:.013)*rhythm;
    hip.y+=(style?-style.drop+(run?.024:.017)*(-double):.003+.003*Math.sin(a*2));
    hip.z+=style?(run?.031:.012)*Math.sin(2*a+.38):.005*Math.cos(a);
    b.hips.position.copy(b.hips.parent.worldToLocal(hip));
    b.hips.quaternion.copy(rest.hips.q).multiply(qz(rhythm*(run?.045:.021))).multiply(qy(rhythm*(run?.06:.032)));
    b.spine.quaternion.copy(rest.spine.q).multiply(qx(run?.15:walking?.055:.014)).multiply(qy(rhythm*(run?-.082:walking?-.05:.015)));
    b.spine1.quaternion.copy(rest.spine1.q).multiply(qx(run?.055:walking?.028:.009));
    b.spine2.quaternion.copy(rest.spine2.q).multiply(qz(rhythm*(run?-.023:-.015)));
    b.neck.quaternion.copy(rest.neck.q).multiply(qx(run?-.10:walking?-.03:0));
    b.head.quaternion.copy(rest.head.q).multiply(qy(.022*Math.cos(a+.7)));
    for(const [i,side] of ['left','right'].entries()){
      const sign=i?-1:1;const swing=style?style.arm*Math.cos(a+i*Math.PI+.18):.03*Math.sin(a+i*.8);
      b[side+'shoulder'].quaternion.copy(rest[side+'shoulder'].q).multiply(qz(-sign*.04));
      b[side+'arm'].quaternion.copy(qx(swing+(run?.18:.035))).multiply(qz(-sign*(run?1.26:1.31))).multiply(rest[side+'arm'].q);
      b[side+'forearm'].quaternion.copy(rest[side+'forearm'].q).multiply(qy(-sign*(run?.98+.17*Math.cos(a+i*Math.PI):walking?.25+.10*Math.cos(a+i*Math.PI):.16)));
      b[side+'hand'].quaternion.copy(rest[side+'hand'].q).multiply(qz(sign*.05));
    }
    b.hips.updateWorldMatrix(true,true);
    leg.forEach(l=>setLeg(l,phase,mode));
  }
  const clips=[];
  try{
    for(const mode of ['idle','walk','run']){
      const n=mode==='idle'?36:40,duration=gait[mode]?.duration??4.6;
      const times=Array.from({length:n+1},(_,i)=>duration*i/n),hip=[],rot={};
      for(let i=0;i<=n;i++){
        frame(mode,i/n);hip.push(...b.hips.position.toArray());
        for(const key of locomotionKeys){
          rot[key]??=[];
          const q=b[key].quaternion;
          if(rot[key].length&&[q.x,q.y,q.z,q.w].reduce((sum,value,j)=>sum+value*rot[key].at(-4+j),0)<0)rot[key].push(-q.x,-q.y,-q.z,-q.w);
          else rot[key].push(q.x,q.y,q.z,q.w);
        }
      }
      const tracks=locomotionKeys.map(key=>new THREE.QuaternionKeyframeTrack(b[key].name+'.quaternion',times,rot[key]));
      tracks.push(new THREE.VectorKeyframeTrack(b.hips.name+'.position',times,hip));
      clips.push(new THREE.AnimationClip('player-authored-'+mode,duration,tracks));
    }
  }finally{restore();}
  return clips;
}
export const isAuthoredPlayerLocomotion=clip=>/^player-authored-(idle|walk|run)$/.test(clip?.name??'');
const phases=new WeakMap();
// Resolved distance drives the same gait on both clients. Turning still
// follows the untouched view/controller yaw; it cannot queue planted steps.
export function stepPlayerLocomotion(owner,mixer,action,delta,travel,crouch=0){
  if(!owner||!mixer)return;
  const state=phases.get(owner)??{phase:.05,quiet:.30};phases.set(owner,state);
  const dt=clamp(Number(delta)||0,0,.12);
  const c=action?.getClip?.();
  const mode=isAuthoredPlayerLocomotion(c)?c.name.slice(16):null;
  if(mode==='walk'||mode==='run'){
    if(travel>.0005&&travel<=Math.max(.40,12*dt)){
      if(state.quiet>.26)state.phase=.05;
      state.phase=wrap(state.phase+travel/(gait[mode].cycleMeters*(1-clamp(crouch))+2.68*clamp(crouch)));state.quiet=0;
    }else state.quiet+=dt;
    action.time=state.phase*c.duration-dt*action.getEffectiveTimeScale();
  }else state.quiet+=dt;
  mixer.update(dt);
}

const turns=new WeakMap();
export function stepPlayerTurn(owner,yaw,dt,free=true){
  if(!owner||!Number.isFinite(yaw))return 0;
  const memo=turns.get(owner)??{yaw,lean:0};turns.set(owner,memo);
  const delta=Math.atan2(Math.sin(yaw-memo.yaw),Math.cos(yaw-memo.yaw));memo.yaw=yaw;
  const wanted=free?clamp(delta/Math.max(1/240,Number(dt)||0)*.026,-.18,.18):0;
  memo.lean+=(wanted-memo.lean)*(-Math.expm1(-Math.max(0,dt)*13));
  return memo.lean;
}
export function applyPlayerTurn(bones,turn,remember=()=>{}){
  if(!bones||Math.abs(turn)<.001)return;
  for(const [key,yaw,roll] of [['spine',-.32,.035],['spine1',-.43,.10],['spine2',-.25,.19],['neck',.33,0]]){
    const bone=bones[key];if(!bone)continue;
    remember(bone);bone.rotateY(turn*yaw);bone.rotateZ(turn*roll);
  }
}
