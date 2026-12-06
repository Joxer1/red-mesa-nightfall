const saturate=x=>Math.max(0,Math.min(1,x));
const ease=x=>{const t=saturate(x);return t*t*(3-2*t);};

export const MEDIC_LOWER_MS=720;
export const MEDIC_RISE_MS=850;
export function medicTreatmentWeight(age,walkEnd,careEnd){
  return ease((age-walkEnd)/MEDIC_LOWER_MS)*ease((careEnd-age)/MEDIC_RISE_MS);
}

// Overlay for the original Poly Molly walk/idle clips. Sample after the mixer and
// world placement; restore before the next mixer update (and during cleanup).
export function createMedicTreatment({THREE}){
  const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
  const q=()=>new THREE.Quaternion();
  const rigs=new WeakMap(),active=new Map();
  const world=b=>b.getWorldPosition(v());
  const worldQ=b=>b.getWorldQuaternion(q());
  const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));

  function rigFor(actor){
    if(rigs.has(actor))return rigs.get(actor);
    const byName=new Map();
    actor.traverse(b=>{
      if(b.isBone)byName.set(b.name.toLowerCase().replace(/^mixamorig[:_]?/,'').split(/[:_]/).at(-1),b);
    });
    const find=(name)=>byName.get(name.toLowerCase());
    function chain(side,parts){return parts.map(b=>find(side+b));}
    const left=chain('left',['UpLeg','Leg','Foot','ToeBase']);
    const right=chain('right',['UpLeg','Leg','Foot','ToeBase']);
    const armL=chain('left',['Arm','ForeArm','Hand']);
    const armR=chain('right',['Arm','ForeArm','Hand']);
    const spine=find('spine'),chest=find('spine1'),neck=find('neck'),head=find('head');
    const bones=[...left.slice(0,3),...right.slice(0,3),...armL.slice(0,2),...armR.slice(0,2),spine,neck];
    const rig=[...left,...right,...armL,...armR,spine,chest,neck,head].every(Boolean)
      ?{left,right,armL,armR,spine,chest,neck,head,bones}:null;
    rigs.set(actor,rig);
    return rig;
  }

  function setWorldRotation(b,rotation){
    b.quaternion.copy(worldQ(b.parent).invert().multiply(rotation));
    b.updateWorldMatrix(false,true);
  }

  function aim(b,child,target){
    const a=world(b),from=world(child).sub(a),to=target.clone().sub(a);
    if(from.lengthSq()<1e-9||to.lengthSq()<1e-9)return;
    const turn=q().setFromUnitVectors(from.normalize(),to.normalize());
    setWorldRotation(b,turn.multiply(worldQ(b)));
  }

  // Analytic two-link IK. The pole controls which way the elbow/knee bends.
  function twoBone([upper,joint,end],target,pole){
    const a=world(upper),b=world(joint),c=world(end);
    const l1=a.distanceTo(b),l2=b.distanceTo(c);
    if(Math.min(l1,l2)<1e-4)return;
    const dir=target.clone().sub(a),dist=dir.length();
    if(dist<1e-6)return;
    dir.multiplyScalar(1/dist);
    const d=clamp(dist,Math.abs(l1-l2)+.001,l1+l2-.001);
    const along=(d*d+l1*l1-l2*l2)/(2*d);
    const normal=pole.clone().addScaledVector(dir,-pole.dot(dir));
    if(normal.lengthSq()<1e-7){
      normal.set(Math.abs(dir.x)<.8?1:0,0,Math.abs(dir.x)<.8?0:1);
      normal.addScaledVector(dir,-normal.dot(dir));
    }
    const knee=a.clone().addScaledVector(dir,along)
      .addScaledVector(normal.normalize(),Math.sqrt(Math.max(0,l1*l1-along*along)));
    aim(upper,joint,knee);
    aim(joint,end,a.addScaledVector(dir,d));
  }

  function restoreActor(actor,snapshot){
    actor.position.copy(snapshot.position);
    for(let i=0;i<snapshot.bones.length;i++)snapshot.bones[i].quaternion.copy(snapshot.local[i]);
    actor.updateWorldMatrix(true,true);
  }
  function restore(){
    for(const [actor,snapshot] of active)restoreActor(actor,snapshot);
    active.clear();
  }

  function apply(actor,{weight=0,age=0,index=0,victim,groundAt,patientContact,sceneAge,lowReach=0}={}){
    // Idempotent even when called twice in the same drawing pass.
    const previous=active.get(actor);
    if(previous){restoreActor(actor,previous);active.delete(actor);}
    if(!(weight>0)||!actor||!victim)return false;
    const rig=rigFor(actor);
    if(!rig)return false;
    const {left,right,armL,armR,spine,chest,neck,head,bones}=rig;
    const rear=index%2===0?left:right, front=rear===left?right:left;
    const snapshot={position:actor.position.clone(),bones,local:bones.map(b=>b.quaternion.clone())};
    active.set(actor,snapshot);
    actor.updateWorldMatrix(true,true);
    const origin=world(actor),forward=v(victim.x-origin.x,0,victim.z-origin.z);
    if(forward.lengthSq()<1e-8)forward.set(0,0,1).applyQuaternion(worldQ(actor)).setY(0);
    forward.normalize();
    const leftward=v(forward.z,0,-forward.x),rearSide=rear===left?1:-1;
    const mode=(sceneAge??age)/1000+index*.71;
    const rearHip=world(rear[0]),rearKnee=world(rear[1]),rearAnkle=world(rear[2]);
    const frontAnkle=world(front[2]),frontToe=world(front[3]);
    const upperLength=rearHip.distanceTo(rearKnee),shinLength=rearKnee.distanceTo(rearAnkle);
    const scale=(upperLength+shinLength)/.62;
    const ground=p=>{
      const h=groundAt?.(p.x,p.z);
      return Number.isFinite(h)?h:(Number.isFinite(victim.y)?victim.y:origin.y);
    };
    // Calibrated to the knee bulk and sole height of the two shipped boots.
    const knee=origin.clone().addScaledVector(forward,.028*scale).addScaledVector(leftward,.134*rearSide*scale);
    knee.y=ground(knee)+.045*scale;
    const back=forward.clone().negate();
    let rearFoot=knee.clone().addScaledVector(back,shinLength);
    rearFoot.y=ground(rearFoot)+.190*scale;
    const rearRun=Math.sqrt(Math.max(.006,shinLength*shinLength-(rearFoot.y-knee.y)**2));
    rearFoot.copy(knee).addScaledVector(back,rearRun);
    rearFoot.y=ground(rearFoot)+.190*scale;
    const plant=origin.clone().addScaledVector(forward,.36*scale).addScaledVector(leftward,-.139*rearSide*scale);
    plant.y=ground(plant)+.139*scale;
    const frontBoot=worldQ(front[2]),rearBoot=worldQ(rear[2]);
    const bootDir=frontToe.clone().sub(frontAnkle).setY(0).normalize();
    // For unrelated rigs facing backwards, don't use their incorrect world heading.
    const footHeading=bootDir.dot(forward)>.7?bootDir:forward;
    const toePoint=plant.clone().addScaledVector(footHeading,.17*scale);
    const heelPoint=plant.clone().addScaledVector(footHeading,-.065*scale);
    const pitch=Math.atan2(ground(toePoint)-ground(heelPoint),.235*scale);
    const lateral=v(forward.z,0,-forward.x);

    const d=Math.hypot(knee.x-rearHip.x,knee.z-rearHip.z);
    const wantedHipY=knee.y+Math.sqrt(Math.max(.007,upperLength**2-d*d))-.205*saturate(lowReach);
    const parent=actor.parent;
    const offset=parent?parent.worldToLocal(origin.clone().setY(origin.y+wantedHipY-rearHip.y)).sub(snapshot.position)
      :v(0,wantedHipY-rearHip.y,0);
    actor.position.add(offset);
    actor.updateWorldMatrix(true,true);
    aim(rear[0],rear[1],knee);
    aim(rear[1],rear[2],rearFoot);
    twoBone(front,plant,forward.clone().addScaledVector(leftward,-rearSide*.14));
    setWorldRotation(front[2],q().setFromAxisAngle(lateral,-pitch).multiply(frontBoot));
    setWorldRotation(rear[2],q().setFromAxisAngle(lateral,.43-pitch).multiply(rearBoot));

    // Different gestures for the two characters and a slow, small change of focus.
    const lean=(patientContact?(index%2===0?2.65:2.85):index%2===0?.56:.43)+.055*Math.sin(mode*1.65);
    const torsoDir=v(0,1,0).addScaledVector(forward,lean);
    aim(spine,chest,world(spine).add(torsoDir));
    aim(neck,head,world(neck).add(v(0,1,0).addScaledVector(forward,.83+.13*Math.sin(mode*1.2))));

    const target=v(victim.x,Number.isFinite(victim.y)?victim.y:ground(origin),victim.z);
    const close=origin.distanceTo(target);
    const near=target.clone().addScaledVector(forward,-clamp(close*.40,.19,.32)*scale);
    near.y=Math.max(ground(near),target.y)+(.25+.025*Math.sin(mode*2))*scale;
    const gestureArm=rearSide>0?armL:armR, braceArm=rearSide>0?armR:armL;
    const contact=patientContact&&[patientContact.x,patientContact.y,patientContact.z].every(Number.isFinite)
      ?v(patientContact.x,patientContact.y,patientContact.z):near.addScaledVector(leftward,.095*rearSide*scale);
    twoBone(gestureArm,contact,
      leftward.clone().multiplyScalar(rearSide).add(v(0,-.28,0)));
    const brace=world(front[1]).addScaledVector(forward,.045*scale);
    brace.y+=.107*scale;
    twoBone(braceArm,brace,leftward.clone().multiplyScalar(-rearSide).add(v(0,-.25,0)));

    const blend=saturate(weight);
    if(blend<1){
      actor.position.lerp(snapshot.position,1-blend);
      for(let i=0;i<bones.length;i++){
        const solved=bones[i].quaternion.clone();
        bones[i].quaternion.copy(snapshot.local[i]).slerp(solved,blend);
      }
      actor.updateWorldMatrix(true,true);
    }
    return true;
  }

  return {apply,restore};
}
