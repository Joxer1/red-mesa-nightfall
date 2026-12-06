const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=t=>{t=clamp(t);return t*t*(3-2*t);};
const finite=Number.isFinite;
export const MARKET_DOOR_REACH=2.6;
export const BUSINESS_PLACARD_RANGE=1.92;
export const MARKET_OPEN_PASSABLE=.36;
const EGRESS_HOLD=670;

export function entranceCoordinates(door,position){
  if(!door||!position||![position.x,position.z,door.x,door.z,door.yaw].every(finite))return null;
  const dx=position.x-door.x,dz=position.z-door.z,c=Math.cos(door.yaw),s=Math.sin(door.yaw);
  return {side:dx*c-dz*s,depth:dx*s+dz*c};
}
export function nighttimeDoorWitness(door,position,{alreadyOpen=false,alreadyInside=false,escorted=false}={}){
  const p=entranceCoordinates(door,position);
  if(!p||Math.abs(p.side)>1.48)return false;
  // Front (+depth) is outside. A closed door must never open just because
  // somebody presses against its exterior mesh/collider.
  if(p.depth<-.20&&p.depth>-(escorted?2.5:1.83))return true;
  if(escorted&&p.depth>=0&&p.depth<1.5)return true;
  if(alreadyInside&&Math.abs(p.depth)<.33)return true;
  return alreadyOpen&&Math.abs(p.depth)<.32;
}
export function marketDoorManualAllowed(door,position,closed){
  const p=entranceCoordinates(door,position);
  if(!p||Math.hypot(p.side,p.depth)>MARKET_DOOR_REACH)return false;
  return !closed||(p.depth<-.12&&Math.abs(p.side)<1.72);
}
export function makeBusinessEgress(){return {holdUntil:0};}
export function holdBusinessEgress(state,now,duration=EGRESS_HOLD){
  if(finite(now))state.holdUntil=Math.max(state.holdUntil,now+duration);
}
export function stepBusinessEgress(state,{door,closed,progress,positions=[],escorts=[],now}){
  if(!closed||!door){
    state.holdUntil=0;
    return null; // ordinary stock/customer/script door controller still owns it
  }
  const alreadyOpen=progress>=MARKET_OPEN_PASSABLE;
  if(positions.some(pos=>nighttimeDoorWitness(door,pos,{alreadyOpen}))||
     escorts.some(pos=>nighttimeDoorWitness(door,pos,{alreadyOpen,escorted:true})))holdBusinessEgress(state,now);
  return now<state.holdUntil;
}
export function placardAim(position,eye,forward,target,touch=false){
  if(!position||!eye||!forward||!target||
    ![position.x,position.z,eye.x,eye.y,eye.z,forward.x,forward.y,forward.z,target.x,target.y,target.z].every(finite))return false;
  const feet=Math.hypot(target.x-position.x,target.z-position.z);
  if(feet>BUSINESS_PLACARD_RANGE)return false;
  const dx=target.x-eye.x,dy=target.y-eye.y,dz=target.z-eye.z;
  const length=Math.hypot(dx,dy,dz);
  return length<.045||(dx*forward.x+dy*forward.y+dz*forward.z)>=length*(touch?.72:.84);
}
export function finishPlacardFlip(value,goal,delta){
  if(!finite(delta)||delta<=0)return value;
  const next=value+Math.sign(goal-value)*Math.min(Math.abs(goal-value),Math.min(delta,.125)*2.65);
  return Math.abs(next-goal)<.001?goal:next;
}
export function placardAngle(value){return ease(value)*Math.PI;}
function plaqueFace(THREE,doc,closed){
  const canvas=doc.createElement('canvas');canvas.width=512;canvas.height=252;
  const ctx=canvas.getContext('2d');
  const red=closed?'#672f2c':'#31534b',cream='#ffefd2';
  ctx.fillStyle=red;ctx.fillRect(0,0,512,252);
  ctx.strokeStyle='#b8a482';ctx.lineWidth=9;ctx.strokeRect(14,14,484,224);
  ctx.strokeStyle=cream;ctx.lineWidth=3;ctx.strokeRect(32,33,448,185);
  ctx.fillStyle=cream;ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='600 33px Arial, sans-serif';ctx.fillText('MARKET',256,81);
  ctx.font='900 76px Arial, sans-serif';ctx.fillText(closed?'KAPALI':'AÇIK',256,157);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({map:texture,roughness:.82,metalness:.025});
}
export function createMarketEntranceHardware(THREE,doc,doorRoot,leaves){
  const hardware=new THREE.Group();hardware.name='Market · cam giriş durum levhası';
  // Fixed jamb: always in the same place whether sliding leaves are in or out,
  // local +Z is the forecourt side. No freestanding pillar or floating sprite.
  hardware.position.set(-1.62,1.56,.116);doorRoot.add(hardware);
  const bronze=new THREE.MeshStandardMaterial({color:0xb69967,roughness:.49,metalness:.48});
  const frameMat=new THREE.MeshStandardMaterial({color:0x8f7d5e,roughness:.74,metalness:.28});
  const mesh=(geo,material,parent,x,y,z)=>{
    const o=new THREE.Mesh(geo,material);o.position.set(x,y,z);parent.add(o);return o;
  };
  const hinge=new THREE.Group();hinge.position.z=.075;hardware.add(hinge);
  const frame=mesh(new THREE.BoxGeometry(.692,.345,.025),frameMat,hinge,0,0,0);
  frame.name='Enamel two-sided market placard';
  const board=new THREE.PlaneGeometry(.665,.318);
  const open=plaqueFace(THREE,doc,false),closed=plaqueFace(THREE,doc,true);
  const outside=mesh(board,open,hinge,0,0,.0134);
  const inside=mesh(board,open,hinge,0,0,-.0134);
  inside.rotation.y=Math.PI;
  outside.name='Market levhası · dış yüz';inside.name='Market levhası · iç yüz';
  const mount=new THREE.BoxGeometry(.075,.055,.094);
  const pin=new THREE.CylinderGeometry(.015,.015,.092,7);
  for(const x of [-.346,.346]){
    mesh(mount,bronze,hardware,x,0,.025);
    const stud=mesh(pin,bronze,hardware,x,0,.065);stud.rotation.z=Math.PI/2;
  }
  const boltGroup=new THREE.Group();boltGroup.name='Market · kayan kapı mandalı';
  const leaf=leaves?.find(v=>v.direction<0)?.node;
  if(leaf){boltGroup.position.set(.557,-.18,.064);leaf.add(boltGroup);}
  else{boltGroup.position.set(-.054,1.07,.064);doorRoot.add(boltGroup);}
  const cradle=mesh(new THREE.BoxGeometry(.10,.052,.033),frameMat,boltGroup,-.020,0,0);
  cradle.name='Door lock carriage';
  const bolt=mesh(new THREE.BoxGeometry(.071,.026,.031),bronze,boltGroup,-.041,0,.021);
  const pinTo=mesh(new THREE.BoxGeometry(.027,.074,.033),bronze,boltGroup,-.065,0,.023);
  const opposite=leaves?.find(v=>v.direction>0)?.node;
  if(opposite)mesh(new THREE.BoxGeometry(.072,.056,.028),frameMat,opposite,-.543,-.18,.064);
  const position=hardware.getWorldPosition(new THREE.Vector3());
  let phase=0,goal=0,latch=0,faceClosed=false;
  function paintFace(){
    const next=phase>=.5,angle=placardAngle(phase);
    hinge.rotation.x=angle;
    hinge.position.z=.075+Math.sin(angle)*.123;
    if(next!==faceClosed){
      faceClosed=next;
      outside.material=inside.material=next?closed:open;
      // The text remains upright on either side of the pane after a half-turn.
      outside.rotation.z=inside.rotation.z=next?Math.PI:0;
    }
  }
  return {
    root:hardware,position,
    setClosed(value){goal=value?1:0;},
    sync(value){goal=phase=value?1:0;paintFace();},
    tick(delta,opening){
      phase=finishPlacardFlip(phase,goal,delta);
      paintFace();
      // Pin only engages once the two moving glass leaves meet.
      const contact=goal&&opening<.028?1:0;
      latch=finishPlacardFlip(latch,contact,delta*1.95);
      bolt.position.x=-.041+.071*ease(latch);pinTo.position.x=-.065+.071*ease(latch);
    }
  };
}
