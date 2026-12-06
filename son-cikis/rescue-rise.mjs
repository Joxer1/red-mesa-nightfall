// Original rescue key poses. No animation clip is borrowed for this sequence.
// POSE = [left wrist, right wrist, left ankle, right ankle, torso curl, head nod].
// Points are metres from the pelvis in the patient's anatomical X/Y/Z frame:
// +X left, +Y headward, +Z forward. Curves/holds express intent, not footage.
const IDLE = [[.245,.03,.045],[-.245,.03,.045],[.106,-.815,-.052],[-.106,-.815,-.052],0,0];
const FLINCH = [[.27,.37,.31],[-.22,.44,.27],[.14,-.80,.075],[-.116,-.78,-.16],-.18,.19];
const RECOIL = [[.35,.29,.29],[-.29,.16,.30],[.143,-.78,.17],[-.102,-.82,-.13],-.14,-.12];
const DESCEND = [[.37,.15,.25],[-.30,.30,.26],[.132,-.77,.18],[-.148,-.82,.10],.09,.25];
const LIMPDOWN = [[.20,.19,.17],[-.21,.04,.18],[.132,-.81,.04],[-.121,-.82,.085],.035,.13];
const LOOSEN = [[.23,.095,.18],[-.24,.045,.21],[.127,-.79,.08],[-.132,-.81,.11],.075,.09];
const MATTRESS = [[.166,.19,.245],[-.18,.11,.25],[.105,-.83,.035],[-.105,-.83,.05],.013,.105];
const SLIDE = [[.154,.25,.26],[-.169,.165,.25],[.108,-.79,.11],[-.115,-.82,.05],.11,.20];
const ROLL = [[.27,.28,.21],[-.24,.15,.23],[.14,-.65,.29],[-.118,-.71,.16],.22,.15];
const ELBOW = [[.24,.30,.31],[-.27,.14,.12],[.153,-.61,.33],[-.147,-.66,.27],.28,.13];
const KNEEL = [[.27,.23,.32],[-.24,.20,.30],[.133,-.64,.21],[-.13,-.63,.13],.28,.17];
const RISE = [[.233,.135,.24],[-.24,.115,.21],[.113,-.76,.055],[-.117,-.75,.04],.15,.06];
const unit=n=>Math.min(1,Math.max(0,n));
const ease=n=>{const t=unit(n);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const poseMix=(a,b,t)=>a.map((x,i)=>Array.isArray(x)?x.map((n,j)=>mix(n,b[i][j],t)):mix(x,b[i],t));
function keyed(p,keys){
  if(p<=keys[0][0])return keys[0][1];
  if(p>=keys.at(-1)[0])return keys.at(-1)[1];
  for(let i=1;i<keys.length;i++){
    if(p<=keys[i][0])return poseMix(keys[i-1][1],keys[i][1],ease((p-keys[i-1][0])/(keys[i][0]-keys[i-1][0])));
  }
  return keys.at(-1)[1];
}
const STAGGER=[[0,IDLE],[.52,FLINCH],[1,RECOIL]];
const FALL=[[0,RECOIL],[.49,DESCEND],[1,LIMPDOWN]];
const TRANSFER=[[0,LIMPDOWN],[.25,LOOSEN],[1,MATTRESS]];
const OFFDECK=[[0,MATTRESS],[.53,SLIDE],[1,LOOSEN]];
const DOWNTOFLOOR=[[0,LOOSEN],[1,LIMPDOWN]];
const GET_UP=[[0,LIMPDOWN],[.20,ROLL],[.36,ELBOW],[.62,KNEEL],[.81,RISE],[1,IDLE]];

export function rescueVictimMotion(frame){
  const t=unit(Number(frame?.motionProgress)||0);
  const stand=unit(Number(frame?.standProgress)||0);
  let posture,weight=1;
  switch(frame?.motionStage){
    case 'stagger':posture=keyed(t,STAGGER);weight=ease(t/.3);break;
    case 'fall':posture=keyed(t,FALL);if(!frame.motionIntro)weight=ease(t/.19);break;
    case 'pickup':posture=keyed(t,TRANSFER);break;
    case 'stretcher':posture=MATTRESS;break;
    case 'slide':posture=keyed(t,OFFDECK);break;
    case 'lower':posture=keyed(t,DOWNTOFLOOR);break;
    case 'rise':posture=keyed(stand,GET_UP);weight=1-ease((stand-.89)/.11);break;
    case 'clear':posture=IDLE;weight=0;break;
    default:posture=LIMPDOWN;
  }
  const breath=Number.isFinite(frame?.motionClock)&&weight>0&&
    ['floor','stretcher'].includes(frame.motionStage)?Math.sin(frame.motionClock*.0067)*.008:0;
  return {posture,weight,breath};
}
export function rescueRisePose(frame){
  const progress=frame?.transferPhase==='get-up'&&Number.isFinite(frame.standProgress)?unit(frame.standProgress):null;
  const down=unit(Number(frame?.blend)||0);
  if(progress===null){
    const t=unit(Number(frame?.motionProgress)||0);
    if(frame?.motionStage==='stagger'){
      // Anticipate, recoil, and recover the initial balance for the fall cut.
      return {pitch:-.115*Math.sin(Math.PI*t),roll:.12*Math.sin(Math.PI*t),brace:0,tuck:0,squat:0};
    }
    const roll=frame?.motionStage==='fall'?-.13*Math.sin(t*Math.PI):0;
    return {pitch:1.51*down,roll,brace:0,tuck:down,squat:0};
  }
  const upright=ease((progress-.09)/.80);
  return {pitch:1.51*(1-upright),
    roll:.26*ease(progress/.20)*(1-ease((progress-.39)/.51)),
    tuck:1-ease((progress-.55)/.39),
    brace:ease((progress-.09)/.22)*(1-ease((progress-.53)/.35)),
    squat:ease((progress-.25)/.27)*(1-ease((progress-.55)/.45))};
}

export function createRescueRiseRig(T,bonesOf,solveArm){
  const touched=new Map(),v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  const q=()=>new T.Quaternion(),e=(x=0,y=0,z=0)=>new T.Euler(x,y,z,'YXZ');
  function remember(b){
    if(b&&!touched.has(b))touched.set(b,[b.position.clone(),b.quaternion.clone()]);
  }
  function restore(){
    for(const [b,[p,r]] of touched){b.position.copy(p);b.quaternion.copy(r);}
    touched.clear();
  }
  function pose(actor,frame,shape=rescueRisePose(frame)){
    if(!actor||!frame?.position)return;
    const b=bonesOf(actor),h=b?.hips;if(!h)return;
    const authored=rescueVictimMotion(frame);
    const {posture,weight,breath}=authored;
    const support=frame.surfaceY??frame.destination?.y??frame.position.y;
    const forward=v(Math.sin(frame.yaw),0,Math.cos(frame.yaw));
    const across=v(forward.z,0,-forward.x);
    const worldBasis=actor.getWorldQuaternion(q());
    const wantWorld=(x,y,z)=>v(x,y,z).applyQuaternion(worldBasis);
    if(weight<.001)return;
    if(shape.squat>.001){
      remember(h);
      const hip=h.getWorldPosition(v());
      hip.y-=.205*shape.squat;hip.addScaledVector(forward,-.075*shape.squat);
      h.position.copy(h.parent.worldToLocal(hip));h.updateWorldMatrix(true,true);
    }
    const core=(bone,x,y,z)=>{
      if(!bone)return;
      remember(bone);bone.quaternion.slerp(q().setFromEuler(e(x,y,z)),weight);
      bone.updateWorldMatrix(true,true);
    };
    core(b.spine,posture[4]+breath,-shape.roll*.24,-shape.roll*.19);
    core(b.spine1,posture[4]*.44+breath,shape.roll*.24,shape.roll*.23);
    core(b.spine2,posture[4]*.24,shape.roll*.15,0);
    core(b.neck,posture[5]*.56,-shape.roll*.22,-shape.roll*.13);
    core(b.head,posture[5]*.48,-shape.roll*.22,0);
    const hip=h.getWorldPosition(v());
    for(const [i,s] of ['left','right'].entries()){
      const sign=i===0?1:-1;
      const orient=(bone,desiredWorld,amount=weight)=>{
        remember(bone);
        bone.quaternion.slerp(bone.parent.getWorldQuaternion(q()).invert().multiply(desiredWorld),amount);
        bone.updateWorldMatrix(false,true);
      };
      const u=b[s+'arm'],elbow=b[s+'forearm'],hand=b[s+'hand'];
      if(u&&elbow&&hand){
        const target=hip.clone().add(wantWorld(...posture[i]));
        remember(u);remember(elbow);remember(hand);
        solveArm(actor,u,elbow,hand,target,weight,sign,v(sign*.85,-.32,.31));
        if(actor.userData.playableQuaternius)
          orient(hand,worldBasis.clone().multiply(q().setFromEuler(e(-.28+shape.brace*.24,sign*.18,-sign*.18))));
      }
      const thigh=b[s+'upleg'],knee=b[s+'leg'],foot=b[s+'foot'];
      if(thigh&&knee&&foot){
        const p=posture[i+2];
        const target=hip.clone().add(wantWorld(...p));
        const stand=unit(frame.standProgress||0);
        const plant=frame.motionStage==='rise'?ease((stand-.30-i*.045)/.26)*(1-ease((stand-.88)/.12)):0;
        const grounded=v(frame.position.x,support+.085,frame.position.z)
          .addScaledVector(across,sign*.113).addScaledVector(forward,-.055+sign*.035*shape.squat);
        target.lerp(grounded,plant);
        const groundedPole=forward.clone().addScaledVector(across,sign*.18).applyQuaternion(worldBasis.clone().invert());
        const kneePole=v(sign*.18,-.12,1).lerp(groundedPole,plant);
        remember(thigh);remember(knee);remember(foot);
        solveArm(actor,thigh,knee,foot,target,weight,sign,kneePole);
        if(actor.userData.playableQuaternius){
          const angle=frame.motionStage==='stretcher'?.11:.17;
          const shoe=worldBasis.clone().multiply(q().setFromEuler(e(angle,sign*.055,0)));
          orient(foot,shoe.slerp(q().setFromAxisAngle(v(0,1,0),frame.yaw),plant));
        }
      }
    }
  }
  function braceAfterSupport(actor,frame,shape){
    if(!Number.isFinite(frame?.surfaceY)||shape.brace<.12)return false;
    const b=bonesOf(actor),u=b?.rightarm,k=b?.rightforearm,f=b?.righthand;
    if(!u||!k||!f)return false;
    const target=f.getWorldPosition(v());target.y=frame.surfaceY+.073;
    const a=u.getWorldPosition(v()),elbow=k.getWorldPosition(v()),wrist=f.getWorldPosition(v());
    const reach=a.distanceTo(elbow)+elbow.distanceTo(wrist)-a.distanceTo(target);
    if(reach<-.026)return false;
    const blend=shape.brace*ease((reach+.026)/.080);
    remember(u);remember(k);
    solveArm(actor,u,k,f,target,blend,-1,v(-.35,-.72,.42));
    return blend>.001;
  }
  return {pose,braceAfterSupport,restore};
}
