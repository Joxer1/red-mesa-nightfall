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
  // The dimensions change after contact with the teeth, not during the lift.
  const firstBite=phase(t,.408,.505),secondBite=phase(t,.704,.792);
  return {
    hold,
    reach:phase(t,.055,.19)*(1-phase(t,.82,.975)),
    carry:phase(t,.217,.345),
    width:1-.24*firstBite-.23*secondBite,
    portion:1-.24*firstBite-.30*secondBite,
  };
}
export function homeMealContact(T,fixture,mouth,facing,frame){
  const state=homeMealStage(frame.t),forward=new T.Vector3(0,0,-1).applyQuaternion(facing);
  const up=new T.Vector3(0,1,0),right=new T.Vector3(1,0,0);
  const bite=state.hold?clamp(frame.mouth):0;
  const tilt=-.10+.28*bite;
  const roll=.11*(1-bite)*state.carry;
  const orientation=facing.clone().multiply(new T.Quaternion().setFromAxisAngle(right,tilt*state.carry))
    .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),roll));
  const rest=fixture.clone(),hover=mouth.clone().addScaledVector(forward,.18).addScaledVector(up,-.26);
  const tip=new T.Vector3(.081*state.width,.004,.079*state.portion).applyQuaternion(orientation);
  const biting=mouth.clone().addScaledVector(forward,.006).sub(tip);
  const center=rest.lerp(hover,state.carry).lerp(biting,bite);
  const hands=[-1,1].map(side=>{
    // The shipped toast is a triangle: its long outer side is at +X,
    // while the opposite edge follows x≈1.05z. A mirrored rectangle
    // leaves the left fingers in open air, even with perfect wrist IK.
    // These two contact points were raycast against the fitted GLB.
    const x=(side<0?-.051:.094)*state.width,z=side<0?-.049:-.027;
    const pad=new T.Vector3(x,.006,z*state.portion).applyQuaternion(orientation).add(center);
    // Keep the fingers tangential to the corresponding bread edge.
    // Portion scales its depth, so the diagonal changes during bites.
    const along=(side<0?new T.Vector3(-1.05*state.width,.12,-state.portion):new T.Vector3(0,.12,-1))
      .normalize().applyQuaternion(orientation);
    const palm=(side<0?new T.Vector3(state.portion,0,-1.05*state.width):new T.Vector3(-1,0,0))
      .normalize().applyQuaternion(orientation)
      // Turn palms slightly toward the underside; the palm pads stay locked
      // to the bread and the fingers follow without twisting the wrist.
      .applyAxisAngle(along,-side*.18);
    return {pad,along,palm,side};
  });
  return {...state,center,orientation,hands};
}
export function createHomeMealRig(T,bonesOf,solveArm,makeGrip){
  const active=new WeakMap(),slots=new WeakMap(),scratch=new T.Matrix4();
  const vp=b=>b.getWorldPosition(new T.Vector3());
  const gripScale=.64;
  // Fit the skin surface, not a nominal joint/palm distance. Both ready
  // hands have slightly different mesh/weighting; each uses its own pad.
  function samplePad(visual){
    const position=visual.geometry?.attributes.position;
    const v=new T.Vector3(),pad=new T.Vector3(0,-.032,-.067);
    if(!position||!visual.getVertexPosition)return pad;
    let best=Infinity;
    visual.updateMatrixWorld(true);
    for(let i=0;i<position.count;i++){
      visual.getVertexPosition(i,v);
      if(v.y>=-.006||v.z<-.14||v.z>-.032||Math.abs(v.x)>.070)continue;
      const score=3*v.x*v.x+2*(v.z+.067)**2+(v.y+.055)**2;
      if(score<best){best=score;pad.copy(v);}
    }
    return pad;
  }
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
      const pad=samplePad(visual);
      hand.add(visual);
      return pair[key]={native,visual,pad};
    }
    return pair[key]=null;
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
      const world=basis(grip.along,grip.palm);
      const padOffset=(pair?.pad??new T.Vector3(0,-.032,-.067)).clone()
        .multiplyScalar(gripScale*hand.getWorldScale(new T.Vector3()).x).applyQuaternion(world);
      const wrist=grip.pad.clone().sub(padOffset);
      grip.wrist=wrist;
      const shoulderSide=Math.sign(actor.worldToLocal(vp(upper)).x)||-grip.side;
      for(const bone of [upper,fore,hand])saved.push([bone,bone.quaternion.clone()]);
      solveArm(actor,upper,fore,hand,wrist,pose.reach,shoulderSide,new T.Vector3(shoulderSide*1.45,-.42,.25));
      if(pair&&pose.reach>.60){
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
