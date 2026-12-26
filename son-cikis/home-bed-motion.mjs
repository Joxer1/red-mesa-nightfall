// One bed sequence with a separate forward wake exit. The time comes from the validated home action;
// the pose is measured against the same installed bed on every client.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const between=(t,a,b)=>smooth((t-a)/(b-a));
const mix=(a,b,t)=>a+(b-a)*t;
const lerp=(a,b,t)=>({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t)});
const yawDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const yawTo=(a,b,t)=>a+yawDelta(a,b)*t;
const BEDSIDE_YAW=-Math.PI/2, PILLOW_YAW=-Math.PI;

export function homeBedMotion(time,timing,bed,from,startYaw=0){
  if(!bed||!from)return null;
  const seconds=clamp(Number(time)||0,0,timing.duration);
  const waking=seconds>=timing.stand;
  const t=seconds<timing.lying?seconds/timing.lying:seconds<timing.stand?1:1-(seconds-timing.stand)/(timing.duration-timing.stand);
  const approach=between(t,0,.32),sit=between(t,.24,.57),turn=between(t,.54,.75),
    recline=between(t,.56,1);
  // The exposed side of this installed bed is +X; the pillow is on -Z.
  // First back up to the side of the mattress, then sit, then turn.
  const floor=Number(from.y)||.021, fromYaw=Number.isFinite(startYaw)?startYaw:0;
  const near={x:bed.edge+.19,y:floor,z:bed.hipZ};
  // Rise at the open side, then take one step directly away from the
  // mattress. Never reverse all the way into the original interaction view.
  const exit={x:bed.edge+.48,y:floor,z:bed.hipZ};
  const root=lerp(waking?exit:{...from,y:floor},near,waking?between(t,0,.22):approach);
  const pivot=lerp({x:bed.edge-.105,y:bed.mattress+.219,z:bed.hipZ},
    {x:bed.x,y:bed.mattress+.168,z:bed.hipZ},between(t,.61,.85));
  pivot.y+=.068*between(t,.58,.69)*(1-between(t,.79,.91));
  // Pick the branch for each turn once. Never interpolate directly from the
  // initial view to the pillow yaw while the body is already turning.
  const sideYaw=fromYaw+yawDelta(fromYaw,BEDSIDE_YAW);
  const bedYaw=sideYaw+yawDelta(BEDSIDE_YAW,PILLOW_YAW);
  const yaw=(waking?sideYaw:mix(fromYaw,sideYaw,between(t,.055,.37)))+(bedYaw-sideYaw)*turn;
  const feet=[-1,1].map((sign,i)=>{
    const v=clamp((t-(i===0?.52:.59))/(i===0?.41:.40));
    const s=between(v,.12,.71),elevation=between(v,0,.51);
    const standing={x:near.x+.065,y:floor+.111,z:near.z+sign*.13};
    // Keep each leg on the same side of its hip while swinging in from the
    // open edge. A fixed world left/right target crossed the knees before.
    const forward={x:-Math.sin(yaw),z:-Math.cos(yaw)};
    const side={x:-forward.z,z:forward.x},span=mix(.33,.54,between(v,.12,.94));
    const rotating={x:pivot.x+forward.x*span+side.x*sign*.127,
      y:bed.mattress+.128,z:pivot.z+forward.z*span+side.z*sign*.127};
    const foot=lerp(standing,rotating,s);
    foot.y=mix(standing.y,rotating.y,elevation)+.105*Math.sin(Math.PI*v);
    return foot;
  });
  return {t,root,pivot,near,yaw,bodyStartYaw:fromYaw,approach,sit,turn,recline,feet,step:approach<1&&t>.025&&t<.30,
    bed,lean:.10*Math.sin(Math.PI*sit)*(1-recline)+Math.PI*.5*recline,
    asym:Math.sin(Math.PI*recline)*.20,waking};
}

export const homeBedHeadWeight=frame=>frame.waking?0:1-between(frame.t,0,.35);

export function homeBedEye(frame,start,startYaw,startPitch=0){
  const {root,bed,approach,sit,recline}=frame;
  const prep={x:root.x,y:(frame.waking?root.y+1.66:start.y)-.065*Math.sin(approach*Math.PI),z:root.z};
  const seated={x:bed.edge-.073,y:bed.mattress+.73,z:bed.hipZ-.054};
  const head={x:bed.x,y:bed.pillowY+.125,z:bed.pillowZ+.04};
  // Low, smooth arc, synchronized to sitting/lying rather than a linear
  // teleport from standing eyes to a separate pillow camera.
  const eye=lerp(lerp(prep,seated,sit),head,recline);
  // Inherit torso yaw throughout the action. Only fade the ordinary
  // head-look offset from the incoming view. Wake looking into the room.
  const headLook=yawDelta(frame.bodyStartYaw,startYaw)*homeBedHeadWeight(frame);
  const headPitch=startPitch*homeBedHeadWeight(frame);
  return {eye,yaw:frame.yaw+headLook,pitch:mix(headPitch,1.34,recline)-sit*(1-recline)*.14,
    roll:frame.asym*.43};
}

export function createHomeBedRig(T,bonesOf){
  const rigs=new WeakMap(),active=new WeakMap();
  const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),q=()=>new T.Quaternion();
  const Y=v(0,1,0),X=v(1,0,0),Z=v(0,0,1);
  const point=p=>v(p.x,p.y,p.z),w=b=>b.getWorldPosition(v());
  const worldQ=b=>b.getWorldQuaternion(q());
  const sample=new T.Vector3(),supportSamples=new WeakMap();
  // Sample only the small relevant mesh chunks near blanket contact.
  // Exact vertices matter more than an oriented bounding cube on these shoes.
  function supportMinimum(objects,visibleOnly=false){
    let y=Infinity;
    for(const mesh of objects){
      if(visibleOnly&&!mesh.visible)continue;
      const vertices=mesh.geometry?.getAttribute('position');
      if(!vertices)continue;
      mesh.updateMatrixWorld(true);
      let contacts=supportSamples.get(mesh);
      if(!contacts){
        // Find back/heel vertices across a small range either side of the
        // first support angle. Later frames don't scan entire skinned meshes.
        const candidates=[[],[],[]];
        for(let index=0;index<vertices.count;index++){
          mesh.getVertexPosition(index,sample).applyMatrix4(mesh.matrixWorld);
          for(let slope=-1;slope<=1;slope++)candidates[slope+1].push([index,sample.y+slope*.22*sample.z]);
        }
        contacts=[...new Set(candidates.flatMap(points=>points.sort((a,b)=>a[1]-b[1]).slice(0,12).map(([index])=>index)))];
        supportSamples.set(mesh,contacts);
      }
      for(const index of contacts){
        mesh.getVertexPosition(index,sample).applyMatrix4(mesh.matrixWorld);
        y=Math.min(y,sample.y);
      }
    }
    return y;
  }
  function restore(actor){
    const old=actor&&active.get(actor);
    if(!old)return;
    // Restoring through a quaternion can express a pure 180° yaw as
    // X/Z half-turns. The standing controllers edit yaw independently.
    actor.position.copy(old.position);actor.rotation.copy(old.rotation);
    for(const [b,rotation] of old.bones)b.quaternion.copy(rotation);
    if(old.headPosition)old.headPosition.joint.position.copy(old.headPosition.value);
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
    r.divideScalar(d0);const d=clamp(d0,Math.abs(aa-bb)+.003,aa+bb-mix(.003,.0007,straight));
    pole.addScaledVector(r,-pole.dot(r));
    if(pole.lengthSq()<.001)pole.set(1,0,0).addScaledVector(r,-r.x);
    if(pole.lengthSq()<.001)pole.set(0,0,1).addScaledVector(r,-r.z);
    const along=(aa*aa-bb*bb+d*d)/(2*d);
    aim(a,b,source.clone().addScaledVector(r,along).addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,aa*aa-along*along))),weight);
    aim(b,c,source.clone().addScaledVector(r,d),weight);
  }
  function apply(actor,f,{local=false,headYaw=0,headPitch=0}={}){
    restore(actor);
    if(!actor?.parent||!f)return false;
    let rig=rigs.get(actor);
    if(!rig){
      const b=bonesOf(actor),armMeshes=[],trunk=[],bootMeshes=[[],[]];
      actor.traverse(n=>{
        if(!n.isMesh)return;
        if(/^((upper|lower|fore)?arm|hand|wrist|finger)/i.test(n.name))armMeshes.push(n);
        if(/^(hips|chest|upperChest)$/i.test(n.name))trunk.push(n);
        const nativeFoot=/^foot_([lr])$/i.exec(n.name);
        if(nativeFoot)bootMeshes[nativeFoot[1].toLowerCase()==='l'?0:1].push(n);
        let parent=n.parent;
        while(parent&&parent!==actor){
          const fitted=/^RED MESA fitted low-poly work shoe (left|right)Foot$/i.exec(parent.name);
          if(fitted){bootMeshes[fitted[1].toLowerCase()==='left'?0:1].push(n);break;}
          parent=parent.parent;
        }
      });
      rig={b,armMeshes,trunk,bootMeshes};rigs.set(actor,rig);
    }
    const {b}=rig;
    if(!b.hips)return false;
    const joints=[b.spine,b.spine1,b.neck,b.head,'left','right'].flatMap(k=>typeof k==='string'?
      ['UpLeg','Leg','Foot','Arm','ForeArm'].map(n=>b[k+n]):[k]).filter(Boolean);
    active.set(actor,{position:actor.position.clone(),rotation:actor.rotation.clone(),
      bones:joints.map(j=>[j,j.quaternion.clone()]),headPosition:b.head?{joint:b.head,value:b.head.position.clone()}:null,armMeshes:local?rig.armMeshes.map(m=>[m,m.visible]):[]});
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
    const release=between(f.recline,.76,1)*between(f.turn,.76,1);
    if(release>.001){
      // Rest on the surface, not at a generic height measured from the hip
      // joint. Actual coat/belt geometry differs between playable models.
      const trunkMin=supportMinimum(rig.trunk);
      const settle=Number.isFinite(trunkMin)?clamp(f.bed.mattress+.006-trunkMin,-.095,.018):-.035;
      const shifted=w(actor).add(v(0,settle*release,0));
      actor.position.copy(actor.parent.worldToLocal(shifted));
      actor.updateWorldMatrix(true,true);
    }
    if(release>.001&&b.head?.parent&&b.neck){
      // The pillow is higher than the blanket. Preserve anatomical
      // skull heading and let the neck settle with the torso supported.
      const headY=f.bed.pillowY+.128;
      const head=w(b.head),headDirection=worldQ(b.head);
      const offset=clamp(headY-head.y,-.061,.072)*release;
      aim(b.neck,b.head,head.clone().add(v(0,offset,0)),.83*release);
      const joined=w(b.head);
      joined.y+=clamp(head.y+offset-joined.y,-.025,.025);
      b.head.position.copy(b.head.parent.worldToLocal(joined));
      b.head.quaternion.copy(worldQ(b.head.parent).invert().multiply(headDirection));
      b.head.updateWorldMatrix(true,true);
    }
    const front=v(-Math.sin(f.yaw),0,-Math.cos(f.yaw));
    for(const [i,side] of ['left','right'].entries()){
      const a=b[side+'UpLeg'],k=b[side+'Leg'],foot=b[side+'Foot'];
      const kneePole=front.clone().multiplyScalar(1-f.recline).add(v((i?1:-1)*.055,.22+f.recline,0));
      const legWeight=between(f.t,.24,.43),goal=point(f.feet[i]);
      if(a&&k&&foot&&legWeight>.001){
        const hip=w(a),upper=hip.distanceTo(w(k)),lower=w(k).distanceTo(w(foot));
        const len=upper+lower, sign=i===0?1:-1;
        const relaxedX=hip.x+sign*.012;
        const makeRest=y=>{
          const rise=y-hip.y, dx=relaxedX-hip.x;
          return v(relaxedX,y,hip.z+Math.sqrt(Math.max(.02,(len-.0018)**2-dx*dx-rise*rise)));
        };
        // Long and short rigs each extend by their measured limb lengths.
        goal.lerp(makeRest(f.bed.mattress+.116),release);
        const height=goal.y-hip.y,minSpan=len*.66;
        if(goal.distanceTo(hip)<minSpan){
          const flat=goal.clone().sub(hip).setY(0).lerp(front,.65).normalize();
          const radius=Math.sqrt(Math.max(0,minSpan*minSpan-height*height));
          goal.x=hip.x+flat.x*radius;goal.z=hip.z+flat.z*radius;
        }
        if(release>.99)kneePole.set(0,1,0);
        limb(a,k,foot,goal,kneePole,legWeight,release);
        if(rig.shoeBase[i]){
          const legSwing=between(f.t,i?.59:.52,i?.99:.93);
          const shoeWorld=q().setFromAxisAngle(Y,yawTo(-Math.PI/2,-Math.PI,legSwing))
            .multiply(q().setFromAxisAngle(X,Math.PI*(.38*legSwing+.19*release)))
            .multiply(q().setFromAxisAngle(Y,Math.PI)).multiply(rig.shoeBase[i]);
          const target=worldQ(foot.parent).invert().multiply(shoeWorld);
          foot.quaternion.slerp(target,legWeight);foot.updateWorldMatrix(true,true);
          if(release>.001){
            const lowest=supportMinimum(rig.bootMeshes[i],true);
            if(Number.isFinite(lowest)){
              const restY=w(foot).y+clamp(f.bed.mattress+.009-lowest,-.11,.07);
              const fitted=goal.clone().lerp(makeRest(restY),release);
              limb(a,k,foot,fitted,kneePole.clone(),legWeight,release);
              foot.quaternion.slerp(worldQ(foot.parent).invert().multiply(shoeWorld),legWeight);
              foot.updateWorldMatrix(true,true);
            }
          }
        }
      }
      const hand=b[side+'Hand'],shoulder=b[side+'Arm'],elbow=b[side+'ForeArm'];
      if(hand&&shoulder&&elbow){
        // Derive the actual side from the shoulder, even on mirrored rigs.
        // The +X side of the bed is not necessarily the right arm.
        const shoulderAt=w(shoulder),hipAt=w(b.hips);
        const other=b[(i?'left':'right')+'Arm'];
        const outward=other?shoulderAt.clone().sub(w(other)):v(i?-1:1,0,0);
        outward.y=0;
        if(outward.lengthSq()<.001)outward.set(i?-1:1,0,0);
        outward.normalize();
        const width=clamp(Math.abs(shoulderAt.clone().sub(hipAt).dot(outward))+.105,.285,.385);
        const brace=v(f.bed.edge-.19,f.bed.mattress+.095,f.bed.hipZ).addScaledVector(outward,width);
        const resting=v(hipAt.x,f.bed.mattress+.135,hipAt.z+.095).addScaledVector(outward,width);
        const goal=brace.lerp(resting,between(f.t,.53,.88));
        const guide=outward.clone().multiplyScalar(.95).add(v(0,.32,-.14));
        limb(shoulder,elbow,hand,goal,guide,f.sit);

      }
    }
    // Use the same head/neck convention as the normal observer view, but
    // decay the look offset in bed. Restore both joints before the next mixer sample.
    const look=homeBedHeadWeight(f);
    for(const [joint,share] of [[b.neck,.30],[b.head,.70]]){
      if(!joint||look<.001)continue;
      joint.quaternion.multiply(q().setFromEuler(new T.Euler(-headPitch*look*share,headYaw*look*share,0,'YXZ')));
    }
    actor.updateWorldMatrix(true,true);
    return true;
  }
  return {apply,restore};
}
