// A standing two-handed sandwich action, anchored to the counter, both
// palms and the near (bite) edge. No avatar bone is translated or scaled.
// Choreography reference: 3DTexel's "Idle Eat Animation (Male)" preview;
// no third-party animation data is bundled. Hand targets and elbow hints
// follow the standard two-bone IK position + rotation constraint pattern.
const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
const smooth=(x)=>{const t=clamp(x);return t*t*(3-2*t);};
const phase=(t,a,b)=>smooth((t-a)/(b-a));
export function homeMealStage(t){
  const hold=t>=.217&&t<.806;
  return {
    hold,
    reach:phase(t,.055,.19)*(1-phase(t,.82,.975)),
    carry:phase(t,.217,.345),
    portion:1-.36*phase(t,.445,.520)-.23*phase(t,.735,.804),
  };
}
export function homeMealContact(T,fixture,mouth,facing,frame){
  const state=homeMealStage(frame.t),forward=new T.Vector3(0,0,-1).applyQuaternion(facing);
  const up=new T.Vector3(0,1,0),right=new T.Vector3(1,0,0);
  const bite=state.hold?clamp(frame.mouth):0;
  const tilt=.26*bite;
  const orientation=facing.clone().multiply(new T.Quaternion().setFromAxisAngle(right,tilt));
  const rest=fixture.clone(),hover=mouth.clone().addScaledVector(forward,.26).addScaledVector(up,-.31);
  const tip=new T.Vector3(0,0,.095*state.portion).applyQuaternion(orientation);
  const biting=mouth.clone().addScaledVector(forward,.006).sub(tip);
  const center=rest.lerp(hover,state.carry).lerp(biting,bite);
  const hands=[-1,1].map(side=>{
    // The pads lie beside the bread instead of entering its interior.
    // Wrists are farther out and back, and a low elbow guides the arm.
    const pad=new T.Vector3(side*.121,-.015,-.004).applyQuaternion(orientation).add(center);
    const along=new T.Vector3(0,.10,-.995).normalize().applyQuaternion(orientation);
    const palm=new T.Vector3(-side,0,0).applyQuaternion(orientation);
    return {pad,along,palm,side};
  });
  return {...state,center,orientation,hands};
}
export function createHomeMealRig(T,bonesOf,solveArm,makeGrip){
  const active=new WeakMap(),slots=new WeakMap(),scratch=new T.Matrix4();
  const vp=b=>b.getWorldPosition(new T.Vector3());
  const gripScale=.64,wristToPalm=.081;
  function basis(direction,palm){
    const z=direction.clone().negate().normalize();
    const y=palm.clone().negate().addScaledVector(z,palm.dot(z)).normalize();
    const x=new T.Vector3().crossVectors(y,z).normalize();
    return new T.Quaternion().setFromRotationMatrix(scratch.makeBasis(x,y,z));
  }
  function getGrip(actor,key,hand){
    if(!slots.has(actor))slots.set(actor,{});
    const pair=slots.get(actor);
    if(Object.hasOwn(pair,key))return pair[key];
    const native=actor.getObjectByName(key==='left'?'hand_L':'hand_R');
    const visual=native&&makeGrip?.(key,native);
    if(visual){
      visual.castShadow=visual.receiveShadow=false;
      visual.layers.mask=native.layers.mask;
      visual.scale.setScalar(gripScale);
      visual.visible=false;
      hand.add(visual);
    }
    return pair[key]=visual?{native,visual}:null;
  }
  function restore(actor){
    const state=active.get(actor);
    if(!state)return;
    for(const [bone,rotation] of state.saved)bone.quaternion.copy(rotation);
    for(const [pair,visible] of state.parts){
      pair.visual.visible=false;
      pair.native.visible=visible;
    }
    active.delete(actor);
  }
  function apply(actor,pose){
    if(!actor||pose.reach<.001)return false;
    const b=bonesOf(actor),saved=[],parts=[];
    for(const [i,key] of ['left','right'].entries()){
      const upper=b[key+'arm'],fore=b[key+'forearm'],hand=b[key+'hand'];
      if(!upper||!fore||!hand)continue;
      const grip=pose.hands[i],pair=getGrip(actor,key,hand);
      const wrist=grip.pad.clone().addScaledVector(grip.along,-wristToPalm);
      const shoulderSide=Math.sign(actor.worldToLocal(vp(upper)).x)||-grip.side;
      for(const bone of [upper,fore,hand])saved.push([bone,bone.quaternion.clone()]);
      solveArm(actor,upper,fore,hand,wrist,pose.reach,shoulderSide,new T.Vector3(shoulderSide,-.66,.10));
      if(pair&&pose.reach>.60){
        const world=basis(grip.along,grip.palm);
        const desired=hand.getWorldQuaternion(new T.Quaternion()).invert().multiply(world);
        pair.visual.quaternion.copy(desired);
        pair.visual.visible=true;
        parts.push([pair,pair.native.visible]);
        pair.native.visible=false;
      }
    }
    active.set(actor,{saved,parts});
    return saved.length===6;
  }
  return {apply,restore};
}
