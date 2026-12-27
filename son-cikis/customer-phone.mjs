import {setGameMediaVolume} from './game-master-audio.mjs?v=1';
import {CUSTOMER_PHONE_LINES as raw} from './customer-phone-lines.mjs?v=1';
import {createCampFacialActing} from './camp-facial-acting.mjs?v=1';
import {ROOM_AVATAR_FACE_PROFILES} from './room-avatar-face-profiles.mjs?v=1';

const RAISE=.66,LOWER=.63, LISTEN=.62;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
// Socket positions measured in the eight shipped head meshes (m). Relative to
// the Head joint, so the phone and the earpiece follow the moving skull.
const ears={
  'office-worker':[.149,.093,.065],student:[.123,.090,.064],barista:[.120,.086,.062],
  receptionist:[.146,.090,.067],schoolboy:[.126,.103,.062],schoolgirl:[.144,.100,.064],
  'camper-f':[.126,.090,.064],'gas-attendant':[.133,.102,.068]
};
export const CUSTOMER_PHONE_IDENTITIES=Object.freeze(Object.keys(raw));
export function customerPhoneLine(id,index){
  if(!Object.hasOwn(raw,id)||!Number.isInteger(index)||!raw[id][index])return null;
  const [text,duration,envelope]=raw[id][index];
  return {text,duration,envelope,url:new URL('./assets/station-scenery/customer-phone/'+id+'-'+index+'.mp3',import.meta.url).href};
}
export function phoneCallFrame(id,index,ageMs){
  const line=customerPhoneLine(id,index);
  if(!line||!Number.isFinite(ageMs)||ageMs<0)return null;
  const t=ageMs/1000,elapsed=t-RAISE,end=RAISE+line.duration+LISTEN;
  if(t>=end+LOWER)return null;
  return {line,t,elapsed,end,contact:smooth(t/RAISE)*smooth((end+LOWER-t)/LOWER),
    speaking:elapsed>=0&&elapsed<line.duration,holding:t<end};
}
export function createCustomerPhoneSchedule(){
  const seen=new Map();
  let position=0;
  return {
    next(id,now){
      if(!Object.hasOwn(raw,id)||!Number.isFinite(now))return null;
      // One candidate in four. Each voice rotates its own stock of stories.
      if(++position%4!==2)return null;
      const index=seen.get(id)||0;seen.set(id,(index+1)%raw[id].length);
      return {index,at:now};
    }
  };
}
export function customerPhonePacket(call,id,now){
  const age=now-call?.at;
  return phoneCallFrame(id,call?.index,age)?{index:call.index,age}:null;
}
export function readCustomerPhone(packet,id,now,previous){
  if(!packet||!phoneCallFrame(id,packet.index,packet.age))return null;
  if(previous?.index===packet.index&&Math.abs(previous.at-(now-packet.age))<500)return previous;
  return {index:packet.index,at:now-packet.age};
}

export function createCustomerPhoneView(THREE,{root,getPhone,bonesOf,solveArm,voiceEnabled=()=>true,createAudio=url=>new Audio(url)}={}){
  const face=createCampFacialActing(THREE,{profiles:ROOM_AVATAR_FACE_PROFILES});
  const headQ=new THREE.Quaternion(),phoneQ=new THREE.Quaternion(),homeQ=new THREE.Quaternion(),
    handQ=new THREE.Quaternion(),parentQ=new THREE.Quaternion(),actorQ=new THREE.Quaternion();
  const ear=new THREE.Vector3(),up=new THREE.Vector3(),normal=new THREE.Vector3(),side=new THREE.Vector3(),forward=new THREE.Vector3();
  const center=new THREE.Vector3(),wrist=new THREE.Vector3(),wanted=new THREE.Vector3(),actual=new THREE.Vector3();
  const rest=new THREE.Vector3(),patch=new THREE.Matrix4(),direction=new THREE.Vector3(),
    wristNormal=new THREE.Vector3(),wristForward=new THREE.Vector3();
  let actor=null,phone=null,source=null,voice=null,voiceKey=null,voiceAt=0,started=false,lastPoseAt=0,lockedFace=false,changed=[];
  function restore(){
    for(const [bone,q] of changed)bone.quaternion.copy(q);
    changed.length=0;
  }
  function conceal(){
    if(phone)phone.visible=false;
    if(voice){voice.pause();voice=null;}
    voiceKey=null;started=false;
    if(actor&&lockedFace)face.dispose(actor);
    actor=null;lockedFace=false;lastPoseAt=0;
  }
  function draw(customer,listener,now){
    const next=customer?.instance,call=customer?.phoneCall,id=customer?.characterId;
    const frame=phoneCallFrame(id,call?.index,now-call?.at);
    const distance=listener&&next?Math.hypot(next.position.x-listener.x,next.position.z-listener.z):Infinity;
    const model=getPhone?.();
    if(!frame||!next?.visible||distance>16||!model){conceal();return;}
    if(actor!==next){conceal();actor=next;}
    const b=bonesOf(actor),{head,rightarm:shoulder,rightforearm:elbow,righthand:hand}=b;
    if(!head||!shoulder||!elbow||!hand?.parent){conceal();return;}
    if(source!==model){
      phone?.removeFromParent();source=model;phone=model.clone(true);phone.name='Customer call · Quaternius phone';
      root.add(phone);
    }
    const child=id==='schoolboy'||id==='schoolgirl',length=child?.126:.149;
    phone.scale.setScalar(length/.907);
    const contact=frame.contact;
    changed.push([head,head.quaternion.clone()],[shoulder,shoulder.quaternion.clone()],[elbow,elbow.quaternion.clone()],[hand,hand.quaternion.clone()]);
    head.rotateZ(-.075*contact);
    head.rotateY(-.045*contact+Math.sin(frame.t*1.4)*.035*contact);
    head.getWorldQuaternion(headQ);actor.getWorldQuaternion(actorQ);
    // +Z is the display normal of the imported prop; point the glass inwards.
    const [width,height,z]=ears[id];
    ear.set(-width,height,z).applyQuaternion(headQ).add(head.getWorldPosition(actual));
    normal.set(1,0,0).applyQuaternion(headQ);up.set(0,.986,.167).applyQuaternion(headQ).normalize();
    side.crossVectors(up,normal).normalize();
    phoneQ.setFromRotationMatrix(patch.makeBasis(side,up,normal));
    center.copy(ear).addScaledVector(normal,-.014).addScaledVector(up,-length*.34);
    // Place the wrist below/outboard of the device, then place the device in
    // the resulting palm during the lift; no independently hovering prop.
    wrist.copy(center).addScaledVector(normal,child?-.037:-.049).addScaledVector(up,child?-.056:-.071);
    hand.getWorldPosition(rest);
    wanted.copy(rest).lerp(wrist,contact);
    solveArm(actor,shoulder,elbow,hand,wanted,1,-1,new THREE.Vector3(-.88,-.53,.55));
    hand.getWorldPosition(actual);hand.getWorldQuaternion(homeQ);
    const expected=rest.lerp(wrist,contact);
    center.add(actual.sub(expected));
    direction.copy(center).sub(wanted).normalize().negate(); // resting right hand points along local -X.
    wristNormal.copy(normal).addScaledVector(direction,-normal.dot(direction)).normalize();
    if(wristNormal.lengthSq()<.01)wristNormal.set(0,0,1).applyQuaternion(actorQ);
    wristForward.crossVectors(direction,wristNormal).normalize();
    handQ.setFromRotationMatrix(patch.makeBasis(direction,wristNormal,wristForward));
    hand.quaternion.copy(homeQ.slerp(handQ,contact).premultiply(hand.parent.getWorldQuaternion(parentQ).invert()));
    hand.updateWorldMatrix(true,true);
    forward.set(-.085,.018,.055).applyQuaternion(actorQ).add(hand.getWorldPosition(actual));
    center.lerpVectors(forward,center,contact);
    homeQ.copy(actorQ).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-.72));
    phone.position.copy(root.worldToLocal(center));phone.quaternion.copy(root.getWorldQuaternion(parentQ).invert().multiply(homeQ.slerp(phoneQ,contact)));
    phone.visible=contact>.07;
    const key=id+':'+call.at+':'+call.index;
    if(voiceKey!==key){if(voice)voice.pause();voice=null;voiceKey=key;voiceAt=0;started=false;}
    if(voice&&!voiceEnabled()){voice.pause();voice=null;started=false;}
    const vol=.72*clamp(1-distance/12);
    if(frame.elapsed<frame.line.duration&&distance<11&&voiceEnabled()&&!voice&&now-voiceAt>900){
      voiceAt=now;
      try{voice=createAudio(frame.line.url);voice.preload='auto';setGameMediaVolume(voice,vol);started=false;}
      catch{voice=null;}
    }
    if(voice){
      setGameMediaVolume(voice,vol);
      if(frame.speaking&&!started){
        const audio=voice;started=true;
        const sync=()=>{if(voice!==audio)return;
          const age=frame.elapsed+(performance.now()-now)/1000;
          audio.currentTime=clamp(age,0,Math.max(0,audio.duration-.10));
        };
        if(audio.readyState)sync();else audio.addEventListener('loadedmetadata',sync,{once:true});
        audio.play().catch(()=>{if(voice===audio){voice=null;started=false;}});
      }else if(!frame.speaking&&started&&!voice.paused)voice.pause();
    }
    if(now-lastPoseAt>=34){
      lastPoseAt=now;
      const elapsed=voice&&!voice.paused&&voice.currentTime>.02?voice.currentTime:frame.elapsed;
      const a=frame.line.envelope[Math.floor(clamp(elapsed,0,frame.line.duration-.001)*25)];
      const level=parseInt(a||'0',16)/15;
      lockedFace=face.apply(actor,{time:frame.t,speaking:frame.speaking,lineElapsed:elapsed,lineDuration:frame.line.duration,
        lineText:frame.line.text,strictSpeech:true,speechLevel:level,expressiveSpeech:true,lookX:-.16*contact})||lockedFace;
    }
  }
  return {draw,restore,conceal,dispose(){restore();conceal();phone?.removeFromParent();phone=source=null;}};
}
