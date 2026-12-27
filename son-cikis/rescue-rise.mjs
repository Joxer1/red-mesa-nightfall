// Exaggerated game recovery: roll, brace, then stand on the existing idle rig.
const unit=n=>Math.min(1,Math.max(0,n));
const ease=n=>{const t=unit(n); return t*t*(3-2*t);};
export function rescueRisePose(frame){
  const progress=frame?.transferPhase==='get-up'&&Number.isFinite(frame.standProgress)?unit(frame.standProgress):null;
  const down=unit(Number(frame?.blend)||0);
  if(progress===null)return {pitch:1.51*down,roll:0,brace:0,tuck:down,squat:0};
  const upright=ease((progress-.09)/.80);
  return {pitch:1.51*(1-upright),
    roll:.28*ease(progress/.20)*(1-ease((progress-.39)/.51)),
    tuck:1-ease(progress/.54),
    brace:ease((progress-.09)/.22)*(1-ease((progress-.53)/.35)),
    squat:ease((progress-.25)/.27)*(1-ease((progress-.55)/.45))};
}
export function createRescueRiseRig(T,bonesOf,solveArm){
  const touched=new Map(),v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  function remember(b){
    if(!b||touched.has(b))return;
    touched.set(b,[b.position.clone(),b.quaternion.clone()]);
  }
  function restore(){
    for(const [b,[p,q]] of touched){b.position.copy(p);b.quaternion.copy(q);}
    touched.clear();
  }
  function pose(actor,frame,shape=rescueRisePose(frame)){
    if(!actor||shape.brace+shape.squat<.001)return;
    const b=bonesOf(actor),h=b?.hips;if(!h)return;
    const forward=v(Math.sin(frame.yaw),0,Math.cos(frame.yaw)),right=v(-forward.z,0,forward.x);
    if(shape.squat>.001){
      remember(h);
      const hip=h.getWorldPosition(v());
      hip.y-=.19*shape.squat;
      hip.addScaledVector(forward,-.072*shape.squat);
      h.position.copy(h.parent.worldToLocal(hip));h.updateWorldMatrix(true,true);
      for(const s of ['left','right']){
        const u=b[s+'upleg'],k=b[s+'leg'],f=b[s+'foot'];
        if(!u||!k||!f)continue;
        const foot=f.getWorldPosition(v());
        foot.y=Math.max(frame.position.y+.072,foot.y-.11*shape.squat);
        foot.addScaledVector(forward,.16*shape.squat);
        remember(u);remember(k);remember(f);
        solveArm(actor,u,k,f,foot,shape.squat*.9,s==='left'?1:-1,v(s==='left'?.21:-.21,-.10,1));
      }
      if(b.spine){remember(b.spine);b.spine.rotateX(-shape.squat*.27);}
    }
    for(const s of ['left','right']){
      const u=b[s+'arm'],k=b[s+'forearm'],f=b[s+'hand'];
      if(!u||!k||!f)continue;
      const sign=s==='right'?1:-1,shoulder=u.getWorldPosition(v());
      const goal=shoulder.clone().addScaledVector(right,(sign>0?.26:-.18)).addScaledVector(forward,sign>0?-.08:.23);
      goal.y=sign>0?Math.max((frame.destination?.y??frame.position.y)+.085,shoulder.y-.47):shoulder.y-.21;
      remember(u);remember(k);remember(f);
      solveArm(actor,u,k,f,goal,shape.brace*(sign>0?1:.75),s==='left'?1:-1,v(sign*.36,-.72,.35));
    }
  }
  return {pose,restore};
}


// Identical foot pivot and world orientation for self and remote patients.
// Remote GLTF avatars have an authored PI yaw under their network group.
export function rescuePatientTransform(frame,remote=false){
  if(!frame?.position||![frame.position.x,frame.position.y,frame.position.z,frame.yaw].every(Number.isFinite))return null;
  const posture=rescueRisePose(frame);
  return {position:{...frame.position},yaw:frame.yaw-(remote?Math.PI:0),
    pitch:(remote?1:-1)*posture.pitch,roll:(remote?1:-1)*posture.roll,visible:!frame.hidden,posture};
}

// The host-authored route outranks the guest's generic idle/seat packets
// during transport, even if a packet was sent just before the incident.
export function rescuePlayerNetworkPose(frame){
  if(!frame?.stretcher||!frame.position||![frame.position.x,frame.position.y,frame.position.z,frame.yaw].every(Number.isFinite))return null;
  return {activity:'rescue',seated:false,position:{...frame.position},yaw:frame.yaw-Math.PI,
    headYaw:0,pitch:0,seatPosition:null,seatYaw:null};
}
