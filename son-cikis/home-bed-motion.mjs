// Authored contact choreography. Time comes from the validated home action;
// the pose is measured against the same installed bed on every client.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const between=(t,a,b)=>smooth((t-a)/(b-a));
const mix=(a,b,t)=>a+(b-a)*t;
const lerp=(a,b,t)=>({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t)});
const yawDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const yawTo=(a,b,t)=>a+yawDelta(a,b)*t;

// Rising is not the entry played backwards: hold the brace, sweep the legs
// down first, hover briefly over the edge, then transfer weight to the floor.
const WAKE_KEYS=[[0,1],[.09,.955],[.24,.81],[.46,.62],[.61,.44],[.75,.32],[1,0]];
const sampleKeys=(time,keys)=>{
  for(let i=1;i<keys.length;i++){
    const [end,value]=keys[i], [begin,previous]=keys[i-1];
    if(time<=end)return mix(previous,value,between(time,begin,end));
  }
  return keys[keys.length-1][1];
};
export function homeBedMotion(time,timing,bed,from,startYaw=0){
  if(!bed||!from)return null;
  const seconds=clamp(Number(time)||0,0,timing.duration);
  const waking=seconds>=timing.stand;
  const u=waking?clamp((seconds-timing.stand)/(timing.duration-timing.stand)):0;
  const t=waking?sampleKeys(u,WAKE_KEYS):seconds<timing.lying?seconds/timing.lying:1;
  const approach=between(t,0,.32),sit=between(t,.235,.554),turn=between(t,.55,.77),
    reclineBase=between(t,.49,.98)*between(t,.49,.91);
  const bracing=between(t,.234,.48)*(1-between(t,.73,.95));
  const breath=seconds>timing.lying&&seconds<timing.stand?
    .007*Math.sin((seconds-timing.lying)*Math.PI*1.42)*between(seconds,timing.lying,timing.lying+.38)*(1-between(seconds,timing.stand-.41,timing.stand)):0;
  const wakePush=waking?between(u,.23,.51)*(1-between(u,.54,.75)):0;
  // The exposed side of this installed bed is +X; the pillow is on -Z.
  // First back up to the side of the mattress, then sit, then turn.
  const floor=Number(from.y)||.021, fromYaw=Number.isFinite(startYaw)?startYaw:0;
  const near={x:bed.edge+.19,y:floor,z:bed.hipZ};
  const root=lerp({...from,y:floor},near,approach);
  const pivot=lerp({x:bed.edge-.105,y:bed.mattress+.219,z:bed.hipZ},
    {x:bed.x,y:bed.mattress+.168,z:bed.hipZ},between(t,.61,.85));
  pivot.y+=.044*between(t,.57,.68)*(1-between(t,.74,.89))+.014*wakePush+breath;
  // Unwrap each stationary fixture heading once, not the moving heading on
  // every frame. Re-selecting the shortest arc to that moving heading
  // crosses the ±PI branch on approaches from the other side of the bed.
  const seatYaw=-Math.PI/2;
  const bedYaw=bed.pillowZ<bed.hipZ?-Math.PI:0;
  const edgeTurn=yawDelta(fromYaw,seatYaw),pillowTurn=yawDelta(seatYaw,bedYaw);
  const edgeAmount=waking?1-between(u,.50,1):between(t,.015,.46);
  const yaw=fromYaw+edgeTurn*edgeAmount+pillowTurn*turn;
  // Don't drop the shoulders across the side rail while still facing out.
  const alignment=Math.cos((1-turn)*Math.PI*.5);
  const recline=reclineBase*(.58+.42*alignment*alignment);
  const footSwing=[0,1].map(i=>clamp((t-(i===1?.50:.565))/(i===1?.44:.435)));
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
    foot.y=mix(standing.y,rotating.y,elevation)+(.105+(i===1?.023:0))*Math.sin(Math.PI*v);
    return foot;
  });
  const lean=Math.min(Math.PI*.5,
    .13*Math.sin(Math.PI*sit)*(1-recline)+Math.PI*.5*recline);
  const asym=(waking?-.22:.24)*Math.sin(Math.PI*recline);
  const hands=feet.map((_,i)=>{
    const s=i===0?1:-1;
    const reach={x:bed.edge-.21,y:bed.mattress+.065,z:bed.hipZ+(i?.29:-.27)};
    const atSide={x:bed.x+s*.19,y:bed.mattress+.176+breath,z:bed.hipZ+(i?.23:.17)};
    return {point:lerp(reach,atSide,between(t,i?.57:.61,i?.91:.97)),
      weight:between(t,i?.235:.28,i?.47:.58),wrist:waking?bracing*wakePush:bracing};
  });
  return {t,root,pivot,near,yaw,approach,sit,turn,recline,feet,footSwing,step:approach<1&&t>.025&&t<.30,
    bed,lean,asym,waking,wakePush,breath,hands,headingOffset:edgeTurn*edgeAmount+pillowTurn*turn};

}

export function homeBedEye(frame,start,startYaw,startPitch=0){
  const {root,bed,approach,sit,recline}=frame;
  const prep={x:root.x,y:start.y-.065*Math.sin(approach*Math.PI),z:root.z};
  const seated={x:bed.edge-.073,y:bed.mattress+.73,z:bed.hipZ-.054};
  const head={x:bed.x,y:bed.pillowY+.125+frame.breath,z:bed.pillowZ+.04};
  // Low, smooth arc, synchronized to sitting/lying rather than a linear
  // teleport from standing eyes to a separate pillow camera.
  const eye=lerp(lerp(prep,seated,sit),head,recline);
  return {eye,yaw:startYaw+frame.headingOffset,pitch:mix(startPitch,1.34,recline)-sit*(1-recline)*.14,
    roll:frame.asym*.43};
}

export const DEPOT_CHAIR_SECONDS={sit:.82,stand:.68};
// The same phase sample drives the local camera and the remote contact rig.
export function depotChairMotion(progress,rising=false){
  const t=clamp(progress);
  if(rising)return {
    seat:1-between(t,.21,.76),
    stance:1-between(t,.70,1),
    brace:between(t,0,.25)*(1-between(t,.53,.85)),
    lean:between(t,0,.27)*(1-between(t,.4,.8)),
    step:between(t,.64,1),
  };
  return {
    seat:between(t,.29,.83),
    stance:between(t,0,.47),
    brace:between(t,.19,.52)*(1-between(t,.81,1)),
    lean:between(t,.21,.53)*(1-between(t,.62,.94)),
    step:between(t,0,.44),
  };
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
      rig={b,armMeshes,head:b.head||actor.getObjectByName('mixamorigHead')};rigs.set(actor,rig);
    }
    const {b}=rig;
    if(!b.hips)return false;
    const joints=[rig.head,b.spine,b.spine1,'left','right'].flatMap(k=>typeof k==='string'?
      ['UpLeg','Leg','Foot','Arm','ForeArm','Hand'].map(n=>b[k+n]):[k]).filter(Boolean);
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
    const head=rig.head??=b.head||actor.getObjectByName('mixamorigHead');
    if(head?.parent&&actor.userData.playableQuaternius){
      const neckLocal=worldQ(head.parent).invert().multiply(worldRotation);
      head.quaternion.slerp(neckLocal,between(f.recline,.18,.89));
      head.updateWorldMatrix(true,true);
    }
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
        const action=f.hands[i];
        limb(shoulder,elbow,hand,point(action.point),v(sign*.65,.22,-.29),action.weight);
        if(action.wrist>.001){
          hand.quaternion.multiply(q().setFromAxisAngle(X,-.25*action.wrist));
          hand.updateWorldMatrix(true,false);
        }
      }
    }
    return true;
  }
  function applyChair(actor,f,fixture){
    restore(actor);
    if(!actor?.parent||!f||!fixture?.chair||f.stance<.001)return false;
    let rig=rigs.get(actor);
    if(!rig){
      rig={b:bonesOf(actor),armMeshes:[],head:actor.getObjectByName('mixamorigHead')};rigs.set(actor,rig);
    }
    const {b}=rig;
    if(!b.hips)return false;
    const joints=[b.spine,b.spine1,'left','right'].flatMap(k=>typeof k==='string'?
      ['UpLeg','Leg','Foot','Arm','ForeArm'].map(n=>b[k+n]):[k]).filter(Boolean);
    active.set(actor,{position:actor.position.clone(),rotation:actor.quaternion.clone(),
      bones:joints.map(j=>[j,j.quaternion.clone()]),armMeshes:[]});
    const {chair}=fixture;
    const onChair=(x,y,z)=>chair.localToWorld(v(x,y,z));
    const facing=onChair(0,0,-1).sub(onChair(0,0,0)).normalize();
    const chairQ=worldQ(chair);
    const startHip=w(b.hips),origin=w(actor),restY=startHip.y-origin.y;
    const standing=onChair(0,restY,-.235);
    const seated=onChair(0,.672,.035);
    const pelvis=startHip.clone().lerp(standing,f.stance).lerp(seated,f.seat);
    // Bend over the thighs on the way down and on the first push to stand.
    pelvis.addScaledVector(facing,.073*f.lean);
    actor.position.copy(actor.parent.worldToLocal(origin.add(pelvis.sub(startHip))));
    for(const [part,amount] of [[b.spine,.27],[b.spine1,.15]])
      part?.quaternion.multiply(q().setFromAxisAngle(X,amount*f.lean+.028*f.seat));
    actor.updateWorldMatrix(true,true);
    rig.chairShoe??=['left','right'].map(side=>b[side+'Foot']?worldQ(actor).invert().multiply(worldQ(b[side+'Foot'])):null);
    for(const [i,side] of ['left','right'].entries()){
      const sign=i===0?-1:1;
      const thigh=b[side+'UpLeg'],knee=b[side+'Leg'],foot=b[side+'Foot'];
      const right=onChair(sign,0,0).sub(onChair(0,0,0)).normalize();
      const shoe=onChair(sign*.14,.101,-.35-(i===1?.025:0)*f.seat);
      const legWeight=between(f.stance,.22,.92);
      limb(thigh,knee,foot,shoe,facing.clone().addScaledVector(right,.10),legWeight);
      if(foot&&rig.chairShoe[i]){
        const expected=chairQ.clone().multiply(q().setFromAxisAngle(Y,Math.PI)).multiply(rig.chairShoe[i]);
        foot.quaternion.slerp(worldQ(foot.parent).invert().multiply(expected),legWeight);
        foot.updateWorldMatrix(true,true);
      }
      const arm=b[side+'Arm'],elbow=b[side+'ForeArm'],hand=b[side+'Hand'];
      const rest=onChair(sign*.18,.737,-.233);
      const brace=onChair(sign*.305,.78,-.13);
      const aim=rest.lerp(brace,f.brace);
      limb(arm,elbow,hand,aim,right.clone().add(v(0,-.38,.04)),Math.max(f.brace,f.seat));
    }
    return true;
  }
  return {apply,applyChair,restore};
}
