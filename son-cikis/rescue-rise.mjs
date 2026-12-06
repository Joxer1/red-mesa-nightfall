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
    tuck:1-ease((progress-.55)/.39),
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
        const sign=s==='left'?-1:1;
        const foot=v(frame.position.x,(frame.surfaceY??frame.destination?.y??frame.position.y)+.085,frame.position.z)
          .addScaledVector(right,sign*.11).addScaledVector(forward,-.052);
        const quaternion=new T.Quaternion();
        const worldKnee=forward.clone().addScaledVector(right,sign*.19);
        const pole=worldKnee.applyQuaternion(actor.getWorldQuaternion(quaternion).invert());
        remember(u);remember(k);remember(f);
        const weight=shape.squat*.82;
        solveArm(actor,u,k,f,foot,weight,sign,pole);
        // The rebased UBC shoe is level when its bone is upright.
        if(actor.userData.playableQuaternius){
          const upright=new T.Quaternion().setFromAxisAngle(v(0,1,0),frame.yaw);
          f.quaternion.slerp(f.parent.getWorldQuaternion(quaternion).invert().multiply(upright),weight);
          f.updateWorldMatrix(false,true);
        }
      }
      if(b.spine){remember(b.spine);b.spine.rotateX(-shape.squat*.27);}
    }
    for(const s of ['left','right']){
      const u=b[s+'arm'],k=b[s+'forearm'],f=b[s+'hand'];
      if(!u||!k||!f)continue;
      const sign=s==='right'?1:-1,shoulder=u.getWorldPosition(v());
      const goal=shoulder.clone().addScaledVector(right,(sign>0?.11:-.15)).addScaledVector(forward,sign>0?.12:.20);
      goal.y=sign>0?(frame.surfaceY??frame.destination?.y??frame.position.y)+.054:shoulder.y-.22;
      remember(u);remember(k);remember(f);
      solveArm(actor,u,k,f,goal,shape.brace*(sign>0?1:.36),s==='left'?1:-1,v(sign*.36,-.72,.35));
    }
  }
  function braceAfterSupport(actor,frame,shape){
    if(!Number.isFinite(frame?.surfaceY)||shape.brace<.12)return;
    const b=bonesOf(actor),u=b?.rightarm,k=b?.rightforearm,f=b?.righthand;
    if(!u||!k||!f)return;
    const target=f.getWorldPosition(v());target.y=frame.surfaceY+.071;
    const a=u.getWorldPosition(v()),elbow=k.getWorldPosition(v()),wrist=f.getWorldPosition(v());
    // Don't stretch the arm back to the floor after the transfer of weight.
    const reach=a.distanceTo(elbow)+elbow.distanceTo(wrist)-a.distanceTo(target);
    if(reach<-.026)return;
    const weight=shape.brace*ease((reach+.026)/.080);
    remember(u);remember(k);
    solveArm(actor,u,k,f,target,weight,-1,v(.23,-.72,.42));
    return weight>.001;
  }
  return {pose,braceAfterSupport,restore};
}
