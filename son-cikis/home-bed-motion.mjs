// One reversible bed sequence. The time comes from the validated home action;
// the pose is measured against the same installed bed on every client.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const between=(t,a,b)=>smooth((t-a)/(b-a));
const mix=(a,b,t)=>a+(b-a)*t;
const lerp=(a,b,t)=>({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t)});
const yawTo=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;

export function homeBedMotion(time,timing,bed,from,startYaw=0){
  if(!bed||!from)return null;
  const seconds=clamp(Number(time)||0,0,timing.duration);
  const t=seconds<timing.lying?seconds/timing.lying:seconds<timing.stand?1:1-(seconds-timing.stand)/(timing.duration-timing.stand);
  const approach=between(t,0,.32),sit=between(t,.24,.57),turn=between(t,.54,.75),
    recline=between(t,.56,1);
  // The exposed side of this installed bed is +X; the pillow is on -Z.
  // First back up to the side of the mattress, then sit, then turn.
  const floor=Number(from.y)||.021, fromYaw=Number.isFinite(startYaw)?startYaw:0;
  const near={x:bed.edge+.19,y:floor,z:bed.hipZ};
  const root=lerp({...from,y:floor},near,approach);
  const pivot=lerp({x:bed.edge-.105,y:bed.mattress+.219,z:bed.hipZ},
    {x:bed.x,y:bed.mattress+.168,z:bed.hipZ},between(t,.61,.85));
  pivot.y+=.068*between(t,.58,.69)*(1-between(t,.79,.91));
  const yaw=yawTo(yawTo(fromYaw,-Math.PI/2,between(t,.055,.37)),-Math.PI,turn);
  const footSwing=[0,1].map(i=>clamp((t-(i===1?.51:.58))/(i===1?.43:.42)));
  const feet=footSwing.map((v,i)=>{
    const sign=i===0?1:-1,elevation=between(v,0,.52);
    const standing={x:near.x+.065,y:floor+.111,z:near.z-sign*.13};
    const direction={x:-Math.sin(yaw),z:-Math.cos(yaw)};
    const lateral={x:direction.z,z:-direction.x};
    // Rotate the thigh/ankle lane with the seated torso, rather than
    // dragging the left boot through the right knee along opposite lanes.
    const length=mix(.34,.53,between(v,.12,.9));
    const rotating={x:pivot.x+direction.x*length+lateral.x*sign*.127,
      y:bed.mattress+.155,z:pivot.z+direction.z*length+lateral.z*sign*.127};
    const foot=lerp(standing,rotating,between(v,.12,.64));
    foot.y=mix(standing.y,rotating.y,elevation)+.13*Math.sin(Math.PI*v);
    return foot;
  });
  return {t,root,pivot,near,yaw,approach,sit,turn,recline,feet,footSwing,step:approach<1&&t>.025&&t<.30,
    bed,lean:.10*Math.sin(Math.PI*sit)*(1-recline)+Math.PI*.5*recline,
    asym:Math.sin(Math.PI*recline)*.20,waking:seconds>=timing.stand};
}

export function homeBedEye(frame,start,startYaw,startPitch=0){
  const {root,bed,approach,sit,recline}=frame;
  const prep={x:root.x,y:start.y-.065*Math.sin(approach*Math.PI),z:root.z};
  const seated={x:bed.edge-.073,y:bed.mattress+.73,z:bed.hipZ-.054};
  const head={x:bed.x,y:bed.pillowY+.125,z:bed.pillowZ+.04};
  // Low, smooth arc, synchronized to sitting/lying rather than a linear
  // teleport from standing eyes to a separate pillow camera.
  const eye=lerp(lerp(prep,seated,sit),head,recline);
  return {eye,yaw:yawTo(startYaw,frame.yaw,(approach+sit)*.5),pitch:mix(startPitch,1.34,recline)-sit*(1-recline)*.14,
    roll:frame.asym*.43};
}

export function createHomeBedRig(T,bonesOf){
  const rigs=new WeakMap(),active=new WeakMap();
  const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),q=()=>new T.Quaternion();
  const Y=v(0,1,0),X=v(1,0,0),Z=v(0,0,1);
  const point=p=>v(p.x,p.y,p.z),w=b=>b.getWorldPosition(v());
  const worldQ=b=>b.getWorldQuaternion(q());
  function restore(actor){
    const old=actor&&active.get(actor);
    if(!old)return;
    actor.position.copy(old.position);actor.quaternion.copy(old.rotation);
    for(const [b,rotation] of old.bones)b.quaternion.copy(rotation);
    for(const [m,visible] of old.armMeshes)m.visible=visible;
    active.delete(actor);
  }
  function aim(b,child,target,weight){
    const origin=w(b),from=w(child).sub(origin),to=target.clone().sub(origin);
    if(Math.min(from.lengthSq(),to.lengthSq())<1e-8)return;
    const hit=q().setFromUnitVectors(from.normalize(),to.normalize())
      .multiply(worldQ(b)).premultiply(worldQ(b.parent).invert());
    b.quaternion.slerp(hit,weight);b.updateWorldMatrix(true,false);
  }
  function limb(a,b,c,goal,pole,weight,straight=0){
    if(!a||!b||!c||weight<=.001)return;
    const source=w(a),b0=w(b),c0=w(c),r=goal.clone().sub(source);
    const d0=r.length(),aa=source.distanceTo(b0),bb=b0.distanceTo(c0);
    if(Math.min(d0,aa,bb)<.002)return;
    r.divideScalar(d0);const d=clamp(d0,Math.abs(aa-bb)+.003,aa+bb-mix(.003,.00065,straight));
    pole.addScaledVector(r,-pole.dot(r));
    if(pole.lengthSq()<.001)pole.set(1,0,0).addScaledVector(r,-r.x);
    if(pole.lengthSq()<.001)pole.set(0,0,1).addScaledVector(r,-r.z);
    const along=(aa*aa-bb*bb+d*d)/(2*d);
    aim(a,b,source.clone().addScaledVector(r,along).addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,aa*aa-along*along))),weight);
    aim(b,c,source.clone().addScaledVector(r,d),weight);
  }
  function apply(actor,f,{local=false}={}){
    restore(actor);
    if(!actor?.parent||!f)return false;
    let rig=rigs.get(actor);
    if(!rig){
      const b=bonesOf(actor),armMeshes=[];
      actor.traverse(n=>{
        if(n.isMesh&&/^(arm|hand|wrist|finger)/i.test(n.name))armMeshes.push(n);
      });
      rig={b,armMeshes};rigs.set(actor,rig);
    }
    const {b}=rig;
    if(!b.hips)return false;
    const joints=[b.spine,b.spine1,'left','right'].flatMap(k=>typeof k==='string'?
      ['UpLeg','Leg','Foot','Arm','ForeArm'].map(n=>b[k+n]):[k]).filter(Boolean);
    active.set(actor,{position:actor.position.clone(),rotation:actor.quaternion.clone(),
      bones:joints.map(j=>[j,j.quaternion.clone()]),armMeshes:local?rig.armMeshes.map(m=>[m,m.visible]):[]});
    if(local)for(const mesh of rig.armMeshes)mesh.visible=true;
    const root=point(f.root);
    // Measure standing hip height once from the sampled original rig. The
    // entire sleeping turn is applied around the pelvis, never around feet.
    actor.updateWorldMatrix(true,true);
    rig.hipHeight??=w(b.hips).y-w(actor).y;
    if(!rig.shoeBase){
      const inverse=worldQ(actor).invert();
      rig.shoeBase=['left','right'].map(side=>b[side+'Foot']?inverse.clone().multiply(worldQ(b[side+'Foot'])):null);
    }
    const restHip=w(b.hips);
    const bedHip=point(f.pivot),hip=root.clone().add(v(0,rig.hipHeight,0)).lerp(bedHip,f.sit);
    const worldRotation=q().setFromAxisAngle(Y,f.yaw)
      .multiply(q().setFromAxisAngle(Z,f.asym))
      .multiply(q().setFromAxisAngle(X,f.lean))
      .multiply(q().setFromAxisAngle(Y,Math.PI));
    // Blend the few millimeters of the authored gait back toward the bed
    // layout when taking the final seated step.
    if(f.step)hip.y+=clamp(restHip.y-w(actor).y-rig.hipHeight,-.048,.048);
    actor.quaternion.copy(worldQ(actor.parent).invert().multiply(worldRotation));
    actor.position.copy(actor.parent.worldToLocal(root));
    actor.updateWorldMatrix(true,true);
    const base=w(actor).add(hip.sub(w(b.hips)));
    actor.position.copy(actor.parent.worldToLocal(base));actor.updateWorldMatrix(true,true);
    const front=v(-Math.sin(f.yaw),0,-Math.cos(f.yaw));
    for(const [i,side] of ['left','right'].entries()){
      const a=b[side+'UpLeg'],k=b[side+'Leg'],foot=b[side+'Foot'];
      const legWeight=between(f.t,.24,.43), swing=f.footSwing[i];
      const kneePole=front.clone().multiplyScalar(1-f.recline).add(v(0,.24+f.recline,0));
      if(a&&k&&foot&&legWeight>.001){
        const hip=w(a),upper=hip.distanceTo(w(k)),lower=w(k).distanceTo(w(foot));
        const laid=between(swing,.55,.94)*between(f.turn,.76,1);
        const goal=point(f.feet[i]);
        // Never collapse the knee into a tight folded triangle during the
        // seated turn. Open it toward the actual direction of the thigh.
        const minSpan=(upper+lower)*.67;
        const height=goal.y-hip.y,distance=goal.distanceTo(hip);
        if(distance<minSpan){
          const radial=Math.sqrt(Math.max(0,minSpan**2-height**2));
          const along=goal.clone().sub(hip).setY(0).lerp(front,.66).normalize();
          if(along.lengthSq()<.001)along.copy(front);
          goal.x=hip.x+along.x*radial;goal.z=hip.z+along.z*radial;
        }
        // At rest each boot stays in its own hip lane. Use this avatar's
        // measured lengths for a relaxed, nearly straight leg.
        const sign=i===0?1:-1, dx=sign*.012, dy=f.bed.mattress+.148-hip.y;
        const span=Math.sqrt(Math.max(.02,(upper+lower-.0009)**2-dx*dx-dy*dy));
        const rest=v(hip.x+dx,f.bed.mattress+.148,hip.z+span);
        goal.lerp(rest,laid);
        if(laid>.99)kneePole.set(0,1,0);
        limb(a,k,foot,goal,kneePole,legWeight,laid);
        if(rig.shoeBase[i]){
          const shoeSwing=between(swing,.13,.96);
          const flat=between(shoeSwing,.5,1)*between(f.recline,.5,1);
          const shoeWorld=q().setFromAxisAngle(Y,yawTo(-Math.PI/2,f.yaw,shoeSwing))
            .multiply(q().setFromAxisAngle(X,Math.PI*.598*flat))
            .multiply(q().setFromAxisAngle(Y,Math.PI)).multiply(rig.shoeBase[i]);
          const target=worldQ(foot.parent).invert().multiply(shoeWorld);
          foot.quaternion.slerp(target,legWeight);foot.updateWorldMatrix(true,false);
        }
      }
      const hand=b[side+'Hand'],shoulder=b[side+'Arm'],elbow=b[side+'ForeArm'];
      if(hand&&shoulder&&elbow){
        const sign=i===0?1:-1;
        // The right hand supports the descent and gets off the mattress
        // last on rising. Both arms settle near the actual hips.
        const brace=v(f.bed.edge-.22,f.bed.mattress+.052,f.bed.hipZ+(i?.26:-.24));
        const tucked=v(f.bed.x+sign*.201,f.bed.mattress+.19,f.bed.hipZ+(i?.25:.19));
        limb(shoulder,elbow,hand,brace.lerp(tucked,between(f.t,.64,.96)),v(sign*.65,.2,-.28),f.sit);
      }
    }
    return true;
  }
  return {apply,restore};
}
