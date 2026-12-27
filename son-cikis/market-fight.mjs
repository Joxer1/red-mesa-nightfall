import {capturePose,shockVoice,foley} from './comic-impact.mjs?v=masteraudio1';

const duration=11.65,firstHit=7.77,interval=.46,hits=7;
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const pulse=(t,width)=>smooth(1-Math.abs(t)/width);

// Host rolls once per encounter, regardless of the frame rate or queue order.
export function createQueueDisputes(random=Math.random){
  let next=0,serial=0;
  const seen=new Set();
  return {
    pick(people,now){
      if(now<next)return null;
      for(let i=0;i<people.length;i++)for(const b of people.slice(i+1)){
        const a=people[i],pair=[a.key,b.key].sort().join('|');
        if(a.rig===b.rig||seen.has(pair)||!shockVoice(a.model)||!shockVoice(b.model))continue;
        const d=a.rig.position.distanceTo(b.rig.position);
        if(d<.65||d>1.68)continue;
        seen.add(pair);if(seen.size>48)seen.delete(seen.values().next().value);
        if(random()>=.38)continue;
        next=now+65000;
        return {id:++serial,keys:[a.key,b.key],age:0};
      }
      return null;
    },
    reset(){seen.clear();next=serial=0;}
  };
}

// One reusable cloud and two hand-drawn burst sprites. No cloned actors.
function drawBurst(T,label,fill){
  const c=document.createElement('canvas');c.width=384;c.height=256;
  const g=c.getContext('2d');g.translate(192,128);g.lineJoin='round';
  g.strokeStyle='#28172d';g.lineWidth=10;g.fillStyle=fill;g.beginPath();
  for(let i=0;i<26;i++){
    const a=i*Math.PI/13,r=i%2?.67:1;
    g.lineTo(182*r*Math.cos(a),119*r*Math.sin(a));
  }
  g.closePath();g.fill();g.stroke();
  g.font='italic 1000 76px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.fillStyle='#fffbed';g.lineWidth=12;g.strokeText(label,0,0);g.fillText(label,0,0);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  return new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,toneMapped:false}));
}
function createCloud(T){
  const root=new T.Group();root.name='Sıra kavgası';
  const geometry=new T.IcosahedronGeometry(1,1);
  const material=new T.MeshBasicMaterial({color:0xfce1b9,transparent:true,depthWrite:false});
  const dust=new T.InstancedMesh(geometry,material,12);dust.frustumCulled=false;
  const bursts=[drawBurst(T,'PAT!','#ff6542'),drawBurst(T,'GÜM!','#ffcf36')];
  const dummy=new T.Object3D();root.add(dust,...bursts);
  return {root,draw(t,center){
    root.position.copy(center);
    const k=Math.max(0,Math.min(hits-1,Math.floor((t-firstHit)/interval)));
    const phase=t-firstHit-k*interval,pop=pulse(phase-.085,.31);
    const opacity=smooth((t-firstHit+.24)/.46)*smooth((11.25-t)/.73);
    material.opacity=.66*opacity;
    for(let i=0;i<12;i++){
      const a=i*2.4+t*1.93;
      dummy.position.set(Math.cos(a)*.57,.53+.32*Math.sin(i*4+t*4),Math.sin(a)*.53);
      dummy.scale.setScalar((.25+.08*Math.sin(i+t*6)+.1*pop)*opacity);
      dummy.updateMatrix();dust.setMatrixAt(i,dummy.matrix);
    }
    dust.instanceMatrix.needsUpdate=true;
    bursts.forEach((o,i)=>{
      o.visible=k%2===i&&pop>.02;if(!o.visible)return;
      o.position.y=1.95+.38*phase;o.material.rotation=i?-.21:.21;
      o.scale.set(1.02,.68,1).multiplyScalar(.52+pop*.58);
    });
  }};
}
export function createMarketFight(T,{scene,hold,bonesOf,solve,context,listener,anchor}){
  let fight=null,cloud=null;
  const v=(...a)=>new T.Vector3(...a);
  function clear(){
    if(fight)for(const {rig} of fight.pair)rig.userData.fightUntil=0;
    cloud?.root.removeFromParent();fight=null;
  }
  function sync(packet,people,now){
    if(!packet){clear();return;}
    const {id,keys,age}=packet;
    if(!Number.isSafeInteger(id)||id<1||!Array.isArray(keys)||keys.length!==2||
       !Number.isFinite(age)||age<0||age>=duration)return clear();
    if(fight?.id===id)return;
    const pair=keys.map(k=>people.find(e=>e.key===k));
    if(pair.some(e=>!e?.rig?.parent||!shockVoice(e.model)||e.rig.userData.shockUntil>now)||pair[0].rig===pair[1].rig)return;
    clear();
    const center=v().lerpVectors(pair[0].rig.position,pair[1].rig.position,.5);
    const lines=pair.map(({model,rig},i)=>({
      key:i?'fight_reply':'fight_line',voice:shockVoice(model),name:'Müşteri',mood:'angry',at:i?4.08:.31,
      speaker:()=>rig,anchor:()=>anchor(rig)
    }));
    const actors=pair.map(({rig,key},i)=>{
      const other=pair[1-i].rig;
      const dir=other.position.clone().sub(rig.position);dir.y=0;
      const step=Math.max(0,(dir.length()-.81)*.5);dir.normalize();
      const chin=bonesOf(other).head?.getWorldPosition(v()).y??other.position.y+1.52;
      const bones=bonesOf(rig),goal=new T.Quaternion().setFromAxisAngle(v(0,1,0),Math.atan2(dir.x,dir.z));
      rig.userData.fightUntil=now+(duration-age)*1000;
      return {rig,key,dir,goal,bones,step,chin};
    });
    fight={id,keys,at:now-age*1000,pair:actors,center,lines,last:age-.01};
  }
  function update(now,people){
    if(!fight)return;
    if(now-fight.at>=duration*1000||fight.pair.some(({rig,key})=>!rig.parent||!rig.visible||
      rig.userData.shockUntil>now||!people.some(e=>e.rig===rig&&e.key===key)))clear();
  }
  function draw(now){
    if(!fight)return;
    const {pair,center,at,last}=fight,t=(now-at)/1000;
    if(t>=duration)return clear();
    const blend=smooth(t/.4)*smooth((duration-t)/.65);
    const guard=smooth((t-6.9)/.56)*smooth((11.25-t)/.58);
    const level=1/(1+(center.distanceTo(listener())/7)**2);
    for(let k=0;k<hits;k++){
      const hit=firstHit+k*interval;
      if(t-hit>.25||level<.06)continue;
      if(last<hit-.16&&t>=hit-.16)foley(context(),'swing',level*.57);
      if(last<hit&&t>=hit)foley(context(),'hit',level*.78);
    }
    fight.last=t;
    pair.forEach((actor,i)=>{
      const {rig,dir,bones:b,goal,step,chin}=actor;
      hold(rig,b);
      // The first animation mixer update happens after the queue simulation.
      actor.pose??=capturePose(rig,b);
      actor.pose(blend);rig.quaternion.slerp(goal,blend);
      let strike=0,recoil=0,wind=0,hand=1;
      for(let k=0;k<hits;k++){
        const a=t-firstHit-k*interval;
        if(k%2===i){
          if(Math.abs(a)<.41)hand=k%4<2?-1:1;
          strike+=pulse(a,.21);wind+=pulse(a+.19,.19);
        }else recoil+=pulse(a-.09,.235);
      }
      const talk=t-(i?4.08:.31),point=smooth(talk/.32)*smooth((3.55-talk)/.46);
      const emphasis=point*(.62+.38*Math.sin(6*talk));
      rig.position.addScaledVector(dir,step*guard+.15*strike-.067*recoil-.05*wind);
      rig.position.y+=.105*recoil+.04*guard*Math.abs(Math.sin(6.8*t));
      b.spine1?.rotateX(.14*emphasis+.22*strike-.31*recoil+.09*guard);
      b.spine2?.rotateY(hand*(.37*wind-.36*strike));
      b.head?.rotateX(.12*emphasis-.3*recoil);
      b.head?.rotateZ((i?-1:1)*(.22*recoil+.09*point));
      rig.updateWorldMatrix(true,true);
      const head=b.head?.getWorldPosition(v());if(!head)return;
      for(const side of [-1,1]){
        const name=side===1?'left':'right',punch=side===hand?strike:0;
        const gesture=side===-1?point:point*.46;
        const target=head.clone().add(v(side*(.21-.16*punch),-.27+.15*guard+.13*emphasis,
          .26+.26*emphasis+.56*punch-.21*wind).applyQuaternion(rig.quaternion));
        target.y+=(chin-.035-target.y)*punch;
        solve(rig,b[name+'arm'],b[name+'forearm'],b[name+'hand'],target,Math.max(guard,gesture),side,v(side,-.64,.22));
      }
    });
    if(t>firstHit-.24&&t<11.26){
      cloud??=createCloud(T);
      if(!cloud.root.parent)scene.add(cloud.root);
      cloud.draw(t,center);
    }else cloud?.root.removeFromParent();
  }
  return {clear,draw,sync,update,get active(){return !!fight;},
    packet(now){return fight&&{id:fight.id,keys:fight.keys,age:Math.max(0,(now-fight.at)/1000)};},
    timeline(listener,now){
      if(!fight||fight.center.distanceTo(listener)>12)return null;
      return {id:'fight-'+fight.id,elapsed:(now-fight.at)/1000,x:fight.center.x,z:fight.center.z,listener,range:12,lines:fight.lines};
    }};
}
