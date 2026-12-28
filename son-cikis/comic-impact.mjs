import {gameAudioDestination} from './game-master-audio.mjs?v=1';
// All scene time is in seconds. The host decides contact, never the visual effect.
const unit=x=>Math.min(1,Math.max(0,x));
const ease=x=>{x=unit(x);return x*x*(3-2*x);};
const RISE_SECONDS=1.52;
export function shockDuration(second){return (second?3.04:4.46)+RISE_SECONDS;}
export function shockBeat(age,second=false){
  const u=unit((age-(second?3.04:4.46))/RISE_SECONDS);
  const down=second?1:ease((age-1.22)/.57);
  const sit=ease(u/.39),plant=ease((u-.24)/.38),stand=ease((u-.55)/.45);
  return {fall:down*(1-stand),sit,plant,stand,
    shake:second?0:(1-ease((age-1.1)/.51)),
    slam:second&&age<.47?Math.sin(Math.PI*unit(age/.47)):0,
    flash:(second?.53:1.23)>age,charred:age<(second?1.12:2.48),
    done:age>=shockDuration(second)};
}

// This is a cosmetic animation only. Hit selection and networking remain host-owned.
export function electricTetherFrame(age,second=false){
  const travel=.115,fadeStart=second?.34:.51,finish=second?.53:.75;
  return {reach:ease(age/travel),impact:age>=travel,
    opacity:1-ease((age-fadeStart)/(finish-fadeStart)),
    burst:age>=travel?1-ease((age-travel)/.24):0,
    visible:age>=0&&age<finish};
}

// The pelvis moves relative to the idle body. The world root, collision
// center and network position never move during the fall or recovery.
export function poseShock(T,rig,b,beat,t,second,from,solve){
  const {shake:j,slam}=beat;
  const interrupt=second&&from?1-ease(t/.41):0;
  const sit=beat.sit+(from?.sit||0)*interrupt,plant=beat.plant+(from?.plant||0)*interrupt;
  const down=beat.fall*(1-(1-(from?.fall??1))*interrupt);
  const flat=down*(1-sit),brace=down*sit*(1-plant);
  const lean=down*plant,osc=Math.sin(t*58);
  const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),q=()=>new T.Quaternion();
  const hip=b.hips;
  if(!hip?.parent)return;
  const basis=rig.getWorldQuaternion(q()),floor=rig.getWorldPosition(v());
  const local=(x,y,z)=>v(x,y,z).applyQuaternion(basis).add(floor);
  const around=(joint,axis,angle)=>{
    if(!joint||!angle)return;
    const spin=q().setFromAxisAngle(axis.applyQuaternion(basis),angle);
    const parent=joint.parent.getWorldQuaternion(q());
    joint.quaternion.premultiply(parent.clone().invert().multiply(spin).multiply(parent));
  };
  const start=hip.getWorldPosition(v()),height=start.y-floor.y;
  const feet=down>.001?['left','right'].map(side=>{
    const foot=b[side+'foot'];
    return foot&&{p:foot.getWorldPosition(v()),q:foot.getWorldQuaternion(q())};
  }):null;
  const stride=Math.max(.68,Math.min(.93,height-.105));
  const dip=down*(.17+.055*sit+.24*plant);
  const back=stride*(flat+.89*brace+.36*lean);
  const next=start.clone().lerp(floor,down).add(v(0,0,-back).applyQuaternion(basis));
  next.y+=dip+.42*slam;
  hip.position.copy(hip.parent.worldToLocal(next));
  const pitch=-1.54*flat-.16*brace+.58*lean;
  around(hip,v(1),pitch);
  around(hip,v(0,0,1),.15*brace);
  around(b.spine1,v(1),.28*brace+.11*lean);
  around(b.neck,v(1),.14*flat+.13*brace-.31*lean);
  if(down>.001){
    const weight=ease(down*2);
    for(const side of ['left','right']){
      const sign=side==='left'?1:-1;
      const leg=b[side+'upleg'],knee=b[side+'leg'],foot=b[side+'foot'];
      if(leg&&knee&&foot){
        const ankle=feet[side==='left'?0:1];
        const target=local(sign*.142,.105+.022*flat+.42*slam,.03*flat-.11*brace+.06*lean*sign);
        target.lerp(ankle.p,1-weight);
        solve(rig,leg,knee,foot,target,1,sign,v(sign*.16,flat+.12,1.01-flat));
        const orientation=q().setFromAxisAngle(v(1).applyQuaternion(basis),-1.33*flat).multiply(ankle.q);
        foot.quaternion.copy(foot.parent.getWorldQuaternion(q()).invert().multiply(orientation));
      }
      const arm=b[side+'arm'],elbow=b[side+'forearm'],hand=b[side+'hand'];
      if(arm&&elbow&&hand){
        const palm=local(sign*(.32+.14*flat),.128+.04*flat+.42*slam+lean*(sign>0?.4:.53),
          -back+.07*flat-.19*brace+.45*lean);
        solve(rig,arm,elbow,hand,palm,weight,sign,v(sign,.04,-.32));
      }
    }
  }
  if(j>0)for(const [name,joint] of Object.entries(b)){
    if(!joint.isBone)continue;
    const sign=name.startsWith('left')?1:-1;
    if(/(forearm|hand)$/.test(name))joint.rotateZ(j*osc*.09*(1-ease(t/.56)));
    if(name.endsWith('arm'))joint.rotateZ(sign*.72*j);
    if(name.endsWith('leg'))joint.rotateX(sign*j*.27);
  }
}

// Keep mixer and network state live underneath one stable render pose.
export function capturePose(rig,bones){
  const pos=rig.position.clone(),rotation=rig.quaternion.clone();
  const joints=Object.values(bones).filter(b=>b?.isBone).map(b=>[b,b.position.clone(),b.quaternion.clone()]);
  return (weight=1)=>{
    rig.position.lerp(pos,weight);rig.quaternion.slerp(rotation,weight);
    for(const [b,p,q] of joints){b.position.lerp(p,weight);b.quaternion.slerp(q,weight);}
  };
}
export function shockVoice(model){
  if(!model||/school|student|child|kid/i.test(model))return null;
  return /-f$|^(barista|grandma|office-worker|receptionist|diner-waitress)$/.test(model)?'f':'m';
}
export function findShockTarget(actor,entries,blocked){
  let pick=null,score=Infinity;
  const yaw=actor.yaw+(actor.headYaw||0);
  for(const e of entries){
    if(e.unavailable||!e.rig||!shockVoice(e.model)||!e.rig.visible||!e.rig.parent)continue;
    const root=e.rig.position;
    if(Math.abs(root.y-(actor.y||0))>1.8)continue;
    for(const p of e.ground?[root,e.ground]:[root]){
      const x=p.x-actor.x,z=p.z-actor.z,d=Math.hypot(x,z);
      if(d>4.6)continue;
      const facing=d<.08?1:-(Math.sin(yaw)*x+Math.cos(yaw)*z)/d;
      // Forgive a close pass, prefer a directly aimed torso at range.
      if(facing<(d<1.25?.18:d<2.7?.50:.68))continue;
      const value=.56*d+5*(1-facing);
      if(value>=score||blocked(actor.x,actor.z,root.x,root.z,e.collider))continue;
      score=value;pick=e;
    }
  }
  return pick;
}
// A single five-second reaction window, with visible phases and a different
// silhouette for a fist, a large slapstick prop, and fantasy spark contact.
export const FLIGHT_DONE=4.65;
export function flightKind(kind){return kind==='fist'?'fist':kind==='blaster'?'blaster':'bat';}
const FLIGHT_STYLES={fist:{air:.69,hop:.31,apex:.72,bounce:.14,distance:2.36,rolls:0},bat:{air:1.06,hop:.46,apex:1.88,bounce:.29,distance:4.5,rolls:1},blaster:{air:.88,hop:.38,apex:1.12,bounce:.20,distance:3.25,rolls:1}};
export function flightFrame(age,kind='bat'){
  kind=flightKind(kind);const p=FLIGHT_STYLES[kind],t=Math.max(0,Number.isFinite(age)?age:0),first=unit(t/p.air),hop=unit((t-p.air)/p.hop);
  const height=4*first*(1-first)*p.apex+4*hop*(1-hop)*p.bounce;
  const recovering=ease((t-2.52)/2.13),rollOver=ease((t-2.52)/.47),rise=ease((t-2.86)/1.48),
    brace=ease((t-2.78)/.30)*(1-ease((t-3.62)/.54)),squat=ease((t-3.17)/.43)*(1-ease((t-3.81)/.72));
  const prone=ease(t/(kind==='fist'?.48:.49))*(1-rise),spin=2*Math.PI*p.rolls*ease(first);
  // After the first floor contact, a tiny rebound rolls the shoulders, then
  // the actor rests, rolls to one side, plants the hands and rises from a knee.
  const tumble=Math.sin(Math.PI*first),rebound=Math.sin(Math.PI*hop);
  const contact=age=>age>=0&&age<.14?Math.sin(Math.PI*age/.14):0;
  const squash=contact(t-p.air)+.45*contact(t-p.air-p.hop);
  const roll=(kind==='fist'?.67:.36)*tumble+.16*rebound+.54*rollOver*(1-ease((t-3.34)/.69));
  const pitch=spin+prone*1.48+.20*rebound;
  const travelTime=p.air+p.hop+.16;
  return {kind,distance:p.distance*(1-(1-unit(t/travelTime))**2),height,prone,spin,pitch,roll,
    tuck:Math.max(.65*tumble,.82*prone*(1-recovering),squat),brace,squat,squash,airborne:t<p.air+p.hop&&height>.025,
    impactAge:p.air,bounceAge:p.air+p.hop,dazed:t>=p.air&&t<3.25,done:t>=FLIGHT_DONE};
}
// Impacts are derived from the timestamp, so late packets cannot replay both
// landing events or extend the authoritative recovery window.
export function flightLandingEvents(f,age,last=0){
  return [f.impactAge,f.bounceAge].map((at,i)=>({at,i})).filter(e=>last<e.at&&age>=e.at&&age-e.at<=.34);
}
// Short, dry original Foley synthesized on the game's already unlocked bus.
export function foley(ctx,kind,level=1){
  if(ctx?.state!=='running'||level<.01)return;
  const tone=(wave,from,to,at,duration,vol)=>{
    const osc=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime+at;
    osc.type=wave;osc.frequency.setValueAtTime(from,t);osc.frequency.exponentialRampToValueAtTime(to,t+duration);
    gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(vol*level,t+.007);
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(gain);gain.connect(gameAudioDestination(ctx));osc.onended=()=>{osc.disconnect();gain.disconnect();};
    osc.start(t);osc.stop(t+duration+.01);
  };
  if(kind==='zap'){
    for(let i=0;i<7;i++)tone('sawtooth',810+(i%3)*310,65+i*17,i*.053,.092,.065);
    tone('square',110,44,0,.39,.049);
  }else if(kind==='land'){
    tone('sine',115,28,0,.23,.40);tone('triangle',430,95,.018,.09,.15);
  }else if(kind==='swing')tone('triangle',160,1420,0,.24,.20);
  else if(kind==='launch'){
    tone('sine',760,1820,0,.32,.13);tone('sine',1820,158,.29,.83,.108);
  }else{
    tone('sine',174,34,0,.34,.48);tone('triangle',510,84,.012,.135,.26);
    tone('square',1032,192,0,.056,.07);
  }
}
const pairs=['head neck','neck spine2','spine2 spine1','spine1 spine','spine hips'];
for(const side of ['left','right']){
  for(const [a,b] of [['spine2','arm'],['arm','forearm'],['forearm','hand'],['hips','upleg'],['upleg','leg'],['leg','foot'],['foot','toebase']])
    pairs.push((a==='spine2'||a==='hips'?a:side+a)+' '+side+b);
}
export function createComicEffects(T,{scene,bonesOf,solve,context,voiceEnabled,listener}){
  const active=new Map(),owners=new WeakMap(),overlays=[],voices=new Map(),speakers=new Set();
  const vector=()=>new T.Vector3(),up=vector().set(0,1,0);
  const coal=new T.MeshBasicMaterial({color:0x271d2b}),ivory=new T.MeshBasicMaterial({color:0xfff6bf,depthTest:false,depthWrite:false,toneMapped:false});
  const shaft=new T.CylinderGeometry(.022,.029,1,6),sphere=new T.SphereGeometry(1,10,7);
  const pool=[];
  function load(clip){
    const audio=context();if(!audio)return;
    if(!voices.has(clip))voices.set(clip,fetch(new URL('./assets/station-scenery/traffic-crash/'+clip+'.mp3',import.meta.url))
      .then(r=>r.arrayBuffer()).then(raw=>audio.decodeAudioData(raw)).catch(()=>null));
    return voices.get(clip);
  }
  function speak(e,volume){
    const audio=context();if(!voiceEnabled()||!audio||volume<.03)return;
    const when=audio.currentTime;
    load((e.short?'brr-':'zap-')+shockVoice(e.model))?.then(buffer=>{
      if(owners.get(e.rig)!==e||!buffer||audio.currentTime-when>.85||!voiceEnabled())return;
      const clip=audio.createBufferSource(),gain=audio.createGain();gain.gain.value=volume*.87;
      clip.buffer=buffer;clip.connect(gain);gain.connect(gameAudioDestination(audio));
      e.clip=clip;speakers.add(clip);clip.onended=()=>{speakers.delete(clip);clip.disconnect();gain.disconnect();};clip.start();
    });
  }
  function mesh(g,m,root){const o=new T.Mesh(g,m);o.renderOrder=38;root.add(o);return o;}
  function makeFX(){
    const root=new T.Group();root.name="Electroshock FX";
    const skull=mesh(sphere,ivory,root);skull.scale.set(.111,.132,.114);
    const dark=new T.MeshBasicMaterial({color:0x241526,depthTest:false,depthWrite:false});
    const eyes=[-1,1].map(()=>{const o=mesh(sphere,dark,root);o.scale.setScalar(.029);o.renderOrder=39;return o;});
    const sticks=pairs.map(()=>mesh(shaft,ivory,root));
    const points=new Float32Array(6*40),g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(points,3).setUsage(T.DynamicDrawUsage));
    const bolts=new T.LineSegments(g,new T.LineBasicMaterial({color:0x66eeff,toneMapped:false,depthWrite:false}));
    bolts.frustumCulled=false;root.add(bolts);
    const ember=new T.MeshBasicMaterial({color:0xff8225,toneMapped:false});
    const sparks=Array.from({length:12},()=>mesh(sphere,ember,root));
    // Two camera-facing ribbons form a vivid, thick electrical strand without
    // relying on WebGL lineWidth (which is unsupported on many phones).
    const ribbons=[{color:0x098bff,width:.048,opacity:.31},{color:0xcaffff,width:.013,opacity:1}].map(style=>{
      const geometry=new T.BufferGeometry(),positions=new Float32Array(14*18);
      geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
      const material=new T.MeshBasicMaterial({color:style.color,transparent:true,opacity:style.opacity,depthWrite:false,
        side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false});
      const ribbon=mesh(geometry,material,root);ribbon.frustumCulled=false;
      return {ribbon,positions,...style};
    });
    const tip=mesh(sphere,new T.MeshBasicMaterial({color:0xd7ffff,transparent:true,depthWrite:false,
      toneMapped:false,blending:T.AdditiveBlending}),root);
    const corona=mesh(new T.RingGeometry(.75,1,18),new T.MeshBasicMaterial({color:0x80eaff,transparent:true,
      depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false}),root);
    return {root,skull,eyes,sticks,bolts,sparks,ribbons,tip,corona,
      path:Array.from({length:15},vector),eye:vector(),forward:vector(),right:vector(),
      edgeNormal:Array.from({length:15},vector),leftA:vector(),rightA:vector(),leftB:vector(),rightB:vector()};
  }
  function tether(fx,e,age,center,camera){
    const state=electricTetherFrame(age,e.second);
    fx.tip.visible=fx.corona.visible=state.visible;
    for(const r of fx.ribbons)r.ribbon.visible=state.visible;
    if(!state.visible)return state;
    // A curved luminous tendril advances toward the confirmed target, then
    // flickers back along the complete strand. Stable endpoints follow the rig.
    camera.getWorldPosition(fx.eye);
    const path=fx.path,tip=path[14].lerpVectors(e.origin,center,state.reach);
    fx.forward.copy(center).sub(e.origin).normalize();
    fx.right.crossVectors(fx.forward,up).normalize();
    if(fx.right.lengthSq()<.01)fx.right.set(1,0,0);
    for(let i=0;i<14;i++){
      const u=i/14,envelope=Math.sin(Math.PI*u)*state.reach;
      path[i].lerpVectors(e.origin,tip,u).addScaledVector(up,envelope*(.16+.065*Math.sin(i*2.63+age*83)))
        .addScaledVector(fx.right,envelope*(.19*Math.sin(i*1.7-age*92)+.062*Math.sin(i*5.2+age*131)));
    }
    for(let i=0;i<15;i++){
      const here=path[i],before=path[Math.max(0,i-1)],after=path[Math.min(14,i+1)];
      fx.forward.subVectors(fx.eye,here);
      fx.edgeNormal[i].subVectors(after,before).cross(fx.forward).normalize().multiplyScalar(.63+.37*Math.sin(Math.PI*i/14));
    }
    for(const r of fx.ribbons){
      const {positions,width,ribbon}=r;
      ribbon.material.opacity=r.opacity*state.opacity*(.74+.26*Math.cos(age*74)**2);
      let k=0;
      const put=v=>{positions[k++]=v.x;positions[k++]=v.y;positions[k++]=v.z;};
      for(let i=0;i<14;i++){
        const a=path[i],b=path[i+1];
        fx.leftA.copy(a).addScaledVector(fx.edgeNormal[i],width);fx.rightA.copy(a).addScaledVector(fx.edgeNormal[i],-width);
        fx.leftB.copy(b).addScaledVector(fx.edgeNormal[i+1],width);fx.rightB.copy(b).addScaledVector(fx.edgeNormal[i+1],-width);
        put(fx.leftA);put(fx.rightA);put(fx.leftB);put(fx.rightA);put(fx.rightB);put(fx.leftB);
      }
      ribbon.geometry.attributes.position.needsUpdate=true;
    }
    fx.tip.position.copy(tip);fx.tip.scale.setScalar(.038+.045*state.burst);
    fx.tip.material.opacity=state.opacity;
    fx.corona.visible=state.burst>0;
    fx.corona.position.copy(tip);camera.getWorldQuaternion(fx.corona.quaternion);
    fx.corona.scale.setScalar(.08+(1-state.burst)*.58);fx.corona.material.opacity=state.burst*.75;
    return state;
  }
  function restore(){
    for(let i=overlays.length-1;i>=0;i--)overlays[i]();
    overlays.length=0;
  }
  // Preserve the exact Euler representation. Re-deriving XYZ from a
  // quaternion flips x/z by π when the AI writes just yaw past ±90°.
  function hold(rig,bones){
    const rotation=rig.rotation.clone(),p=rig.position.clone(),s=rig.scale.clone(),joints=[];
    for(const b of Object.values(bones))if(b?.isBone)joints.push([b,b.quaternion.clone(),b.position.clone()]);
    overlays.push(()=>{
      rig.position.copy(p);rig.rotation.copy(rotation);rig.scale.copy(s);
      for(const [b,q,p] of joints){b.position.copy(p);b.quaternion.copy(q);}
      rig.updateMatrixWorld(true);
    });
  }
  function stop(key){
    const e=active.get(key);if(!e)return;
    if(e.clip&&speakers.has(e.clip))e.clip.stop();
    if(!e.visualOnly){owners.delete(e.rig);e.rig.userData.shockUntil=0;}
    e.fx.root.removeFromParent();e.fx.root.visible=false;pool.push(e.fx);active.delete(key);
  }
  function begin(entry,second,origin,now,short=false){
    const rig=entry.rig,prior=owners.get(rig);
    if(prior&&(!second||prior.second))return false;
    const from=prior?shockBeat((now-prior.at)/1000):null;
    if(prior)stop(prior.key);
    stop(entry.key);
    const fx=pool.pop()||makeFX();
    fx.root.visible=false;
    const bones=bonesOf(rig),gain=1/(1+(listener().distanceTo(rig.position)/9)**2);
    rig.userData.shockUntil=now+1000*shockDuration(second);
    const e={...entry,pose:prior?.pose??capturePose(rig,bones),from,fx,bones,at:now,second,short,origin,thud:false,meshes:[],gain};
    rig.traverse(o=>{if(o.isMesh&&!o.isSprite)e.meshes.push(o);});
    active.set(entry.key,e);owners.set(rig,e);
    foley(context(),'zap',gain);
    if(!second)speak(e,gain);
    return true;
  }
  // Drivers have a separate state machine for knockdown and recovery. Add
  // only its cosmetic strike overlay, never write their pose or gameplay state.
  function beginTether(entry,origin,now){
    if(!entry?.rig?.visible||!entry.rig.parent)return false;
    stop(entry.key);
    const fx=pool.pop()||makeFX();fx.root.visible=false;
    const e={...entry,fx,bones:bonesOf(entry.rig),at:now,origin,second:false,visualOnly:true};
    active.set(entry.key,e);
    return true;
  }
  function draw(now,camera){
    if(!voiceEnabled())for(const clip of speakers)clip.stop();
    for(const [key,e] of active){
      const {rig,bones:b,fx,second}=e,t=(now-e.at)/1000,beat=shockBeat(t,second);
      if(beat.done||e.visualOnly&&t>=.75||!rig.parent||!rig.visible){stop(key);continue;}
      if(!e.visualOnly){
      hold(rig,b);
      e.pose(1-beat.stand);
      const poseBeat=!second&&t<.115?{...beat,shake:beat.shake*ease((t-.07)/.045)}:beat;
      poseShock(T,rig,b,poseBeat,t,second,e.from,solve);
      e.ground=beat.fall>.6?b.spine1?.getWorldPosition(e.ground||vector()):null;
      if(!e.thud&&t>=(second?.45:1.76)){foley(context(),'hit',e.gain);e.thud=true;}
      rig.updateWorldMatrix(true,true);
      if(beat.charred&&(second||t>=.115))for(const o of e.meshes){
        const m=o.material;o.material=coal;overlays.push(()=>o.material=m);
      }
      }
      // Never leave a second silhouette of the body in the world.
      if(t>=(second?.91:2.32)){fx.root.removeFromParent();continue;}
      if(!fx.root.parent)scene.add(fx.root);
      fx.root.visible=true;
      overlays.push(()=>{fx.root.visible=false;});
      const head=(b.head||rig).getWorldPosition(vector());
      const center=(b.spine1||rig).getWorldPosition(vector());
      const effect=tether(fx,e,t,center,camera);
      const xray=!e.visualOnly&&!second&&beat.flash&&effect.impact;
      fx.skull.visible=xray;fx.skull.position.copy(head);
      fx.eyes.forEach((eye,i)=>{eye.visible=xray;eye.position.set(i?.041:-.041,.027,.105).applyQuaternion(camera.getWorldQuaternion(new T.Quaternion())).add(head);});
      const pa=vector(),pb=vector();
      fx.sticks.forEach((o,i)=>{
        const [a,c]=pairs[i].split(' ');o.visible=!!(xray&&b[a]&&b[c]);if(!o.visible)return;
        b[a].getWorldPosition(pa);b[c].getWorldPosition(pb);
        o.position.lerpVectors(pa,pb,.5);o.scale.y=pa.distanceTo(pb);
        o.quaternion.setFromUnitVectors(up,pb.sub(pa).normalize());
      });
      fx.bolts.visible=beat.flash&&effect.impact;
      if(fx.bolts.visible){
        const pos=fx.bolts.geometry.attributes.position;
        for(let line=0;line<5;line++){
          const angle=line*1.6+t*8;
          const start=pa.copy(center).add(vector().set(.51*Math.sin(angle),.56,.51*Math.cos(angle)));
          const end=line===0?center:pb.copy(center).add(vector().set(.54*Math.sin(angle+.62),-.59,.54*Math.cos(angle+.62)));
          const pt=start.clone();
          for(let n=0;n<8;n++){
            const idx=(line*8+n)*2;pos.setXYZ(idx,pt.x,pt.y,pt.z);
            pt.lerpVectors(start,end,(n+1)/8);if(n<7)pt.add(vector().set((Math.random()-.5)*.26,(Math.random()-.5)*.16,(Math.random()-.5)*.18));
            pos.setXYZ(idx+1,pt.x,pt.y,pt.z);
          }
        }
        pos.needsUpdate=true;
      }
      fx.sparks.forEach((spark,i)=>{
        const a=i*2.39,p=(t*1.65+i/12)%1;
        spark.visible=effect.impact;
        spark.scale.set(.022,.067,.022).multiplyScalar((1-p)*(1+effect.burst));

        spark.position.copy(center).add(vector().set(Math.sin(a)*(.16+.5*p),p*.86+.18*Math.cos(i),Math.cos(a)*(.18+.5*p)));
        spark.rotation.z=Math.sin(a)*.72;
      });
    }
  }
  return {draw,begin,beginTether,restore,hold,active,forRig:rig=>owners.get(rig),prime:()=>{for(const key of ['zap-m','zap-f','brr-m','brr-f'])load(key);},
    clear(){restore();for(const key of active.keys())stop(key);for(const s of speakers)s.stop();}};
}

// Ground contact is solved against the real rig's visible extremities. No
// physics ragdoll is needed, making the same choreography cheap and stable on
// mobile and identical for a remote viewer regardless of render frame rate.
const contactPads={head:.13,neck:.07,hips:.11,spine:.09,spine1:.08,spine2:.09,
  lefthand:.052,righthand:.052,leftforearm:.044,rightforearm:.044,leftleg:.058,rightleg:.058,
  leftfoot:.050,rightfoot:.050,lefttoebase:.035,righttoebase:.035};
function flightFloor(T,body,bones){
  body.updateWorldMatrix(true,true);let low=Infinity;
  for(const [key,pad] of Object.entries(contactPads)){
    const b=bones[key];if(!b)continue;
    const y=b.matrixWorld.elements[13]-pad;low=Math.min(low,y);
  }
  return Number.isFinite(low)?low:body.getWorldPosition(new T.Vector3()).y;
}
// Cache a handful of extreme bind-space vertices per dominant skin joint.
// They catch shoes, headgear and other protrusions that a joint-only floor
// test misses, without CPU-skinning the whole character every frame.
const flightSupportCache=new WeakMap();
function supportIndices(geometry){
  let cached=flightSupportCache.get(geometry);if(cached)return cached;
  const pos=geometry.attributes.position,indices=geometry.attributes.skinIndex,weights=geometry.attributes.skinWeight;
  if(!pos){return [];}
  const axes=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],
    [1,1,1],[-1,-1,-1],[1,-1,1],[-1,1,-1],[1,1,-1],[-1,-1,1],[1,-1,-1],[-1,1,1]];
  const groups=new Map(),get=(a,i,j)=>j===0?a.getX(i):j===1?a.getY(i):j===2?a.getZ(i):a.getW(i);
  for(let i=0;i<pos.count;i++){
    let dominant=0;if(indices&&weights){let j=0;for(let k=1;k<4;k++)if(get(weights,i,k)>get(weights,i,j))j=k;dominant=get(indices,i,j);}
    let group=groups.get(dominant);if(!group){group=axes.map(()=>[-Infinity,0]);groups.set(dominant,group);}
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    for(let j=0;j<axes.length;j++){const a=axes[j],dot=x*a[0]+y*a[1]+z*a[2];if(dot>group[j][0])group[j]=[dot,i];}
  }
  cached=[...new Set([...groups.values()].flatMap(g=>g.map(e=>e[1])))];flightSupportCache.set(geometry,cached);return cached;
}
export function primeFlightRig(body){body?.traverse(o=>{if(o.isMesh&&o.geometry?.attributes.position)supportIndices(o.geometry);});}
function finishFlightSurface(T,body,ground){
  body.updateMatrixWorld(true);const v=new T.Vector3(),skeletons=new Set();let min=Infinity;
  body.traverseVisible(mesh=>{
    if(!mesh.isMesh||!mesh.geometry?.attributes.position||!mesh.getVertexPosition)return;
    if(mesh.isSkinnedMesh&&!skeletons.has(mesh.skeleton)){mesh.skeleton.update();skeletons.add(mesh.skeleton);}
    for(const i of supportIndices(mesh.geometry)){mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);min=Math.min(min,v.y);}
  });
  if(min<ground+.004){body.position.y+=ground+.004-min;body.updateMatrixWorld(true);}
}
export function poseFlight(T,fx,body,bones,flight,now,solve=null,remote=false){
  const t=Math.max(0,(now-flight.at)/1000),f=flightFrame(t,flight.kind);
  fx.hold(body,bones);
  const ground=body.getWorldPosition(new T.Vector3()).y,restFloor=flightFloor(T,body,bones);
  const yaw=flight.yaw-(remote?Math.PI:0),sideSign=Math.sin(flight.yaw*3.7)>=0?1:-1;
  // Rotate about the torso rather than the ankles, then lower the entire
  // posed body until its lowest padded contact lies on the ballistic arc.
  const center=body.position.clone().add(new T.Vector3(0,.88,0));
  body.rotation.set((remote?-1:1)*f.pitch,yaw,sideSign*f.roll,'YXZ');
  if(f.squash>.001){body.scale.x*=1+.075*f.squash;body.scale.y*=1-.095*f.squash;body.scale.z*=1+.055*f.squash;}
  body.position.copy(center).sub(new T.Vector3(0,.88,0).applyQuaternion(body.quaternion));
  const wind=Math.sin(t*13)*.33*(1-unit((t-1.05)/.52)),flail=f.airborne?wind:0;
  const down=f.prone*(1-f.brace),brace=f.brace;
  for(const [side,sign] of [['left',1],['right',-1]]){
    const asym=sign*sideSign;
    bones[side+'arm']?.rotateZ(sign*(.66*down+.48*f.tuck+.23*flail));
    bones[side+'arm']?.rotateX(-.65*brace+.27*flail*asym);
    bones[side+'forearm']?.rotateZ(sign*(.31*f.tuck+.37*brace+.18*flail));
    bones[side+'upleg']?.rotateX(-.68*f.tuck+.32*flail*sign+.24*f.squat*asym);
    bones[side+'leg']?.rotateX(.93*f.tuck+.62*f.squat-.14*flail*sign);
    bones[side+'foot']?.rotateX(-.24*f.squat);
  }
  bones.spine?.rotateX(-.31*f.squat-.14*brace);bones.head?.rotateX(.18*f.tuck-.10*brace);
  const floor=ground+Math.max(0,restFloor-ground)+f.height;
  // A floor-aligned knee/squat is posed before the arm contacts. The exact
  // original rig returns at the end of the animation without a pose snap.
  if(bones.hips&&f.squat>.001)bones.hips.position.y-=.13*f.squat;
  body.position.y+=floor-flightFloor(T,body,bones);
  body.updateWorldMatrix(true,true);
  if(solve&&brace>.001){
    const forward=new T.Vector3(Math.sin(flight.yaw),0,Math.cos(flight.yaw)),right=new T.Vector3(-forward.z,0,forward.x);
    for(const [side,sign] of [['left',1],['right',-1]]){
      const upper=bones[side+'arm'],lower=bones[side+'forearm'],hand=bones[side+'hand'];if(!upper||!lower||!hand)continue;
      const target=upper.getWorldPosition(new T.Vector3()).addScaledVector(right,sign*.20).addScaledVector(forward,-.14);
      target.y=ground+.075;
      solve(body,upper,lower,hand,target,brace,sign,new T.Vector3(sign*.35,-.65,.25));
    }
    body.position.y+=floor-flightFloor(T,body,bones);
  }
  if(f.height<.20&&!f.done&&t>.015)finishFlightSurface(T,body,ground);
  body.updateWorldMatrix(true,true);
  return f;
}
