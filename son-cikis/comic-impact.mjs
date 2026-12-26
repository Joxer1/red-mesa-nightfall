// All scene time is in seconds. The host decides contact, never the visual effect.
const unit=x=>Math.min(1,Math.max(0,x));
const ease=x=>{x=unit(x);return x*x*(3-2*x);};
export function shockBeat(age,second=false){
  const fall=second?1:ease((age-1.22)/.57),rise=ease((age-(second?3.04:4.46))/.83);
  return {fall:fall*(1-rise),shake:second?0:(1-ease((age-1.1)/.51)),
    slam:second&&age<.47?Math.sin(Math.PI*unit(age/.47)):0,
    flash:(second?.56:1.27)>age,done:age>=(second?3.87:5.29)};
}
export function shockVoice(model){
  if(!model||/school|student|child|kid/i.test(model))return null;
  return /-f$|^(barista|grandma|office-worker|receptionist|diner-waitress)$/.test(model)?'f':'m';
}
export function findShockTarget(actor,entries,blocked){
  let pick=null,score=Infinity;
  const yaw=actor.yaw+(actor.headYaw||0);
  for(const e of entries){
    if(!e.rig||!shockVoice(e.model)||!e.rig.visible||!e.rig.parent)continue;
    const p=e.rig.position,x=p.x-actor.x,z=p.z-actor.z,d=Math.hypot(x,z);
    if(d<.04||d>3.15||Math.abs(p.y-(actor.y||0))>1.8)continue;
    const facing=-(Math.sin(yaw)*x+Math.cos(yaw)*z)/d;
    const value=d+4*(1-facing);
    if(facing<.76||value>=score||blocked(actor.x,actor.z,p.x,p.z,e.collider))continue;
    score=value;pick=e;
  }
  return pick;
}
export function flightFrame(t){
  const first=unit(t/1.06),hop=unit((t-1.06)/.46);
  const ballistic=4*first*(1-first)*1.88+4*hop*(1-hop)*.29;
  const prone=ease(t/.49)*(1-ease((t-2.91)/1.08));
  return {distance:4.5*(1-(1-unit(t/1.68))**2),height:ballistic,prone,
    spin:2*Math.PI*ease(t/1.06),done:t>=4.05};
}
// Short, dry original Foley synthesized on the game's already unlocked bus.
export function foley(ctx,kind,level=1){
  if(ctx?.state!=='running'||level<.01)return;
  const tone=(wave,from,to,at,duration,vol)=>{
    const osc=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime+at;
    osc.type=wave;osc.frequency.setValueAtTime(from,t);osc.frequency.exponentialRampToValueAtTime(to,t+duration);
    gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(vol*level,t+.007);
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(gain);gain.connect(ctx.destination);osc.onended=()=>{osc.disconnect();gain.disconnect();};
    osc.start(t);osc.stop(t+duration+.01);
  };
  if(kind==='zap'){
    for(let i=0;i<7;i++)tone('sawtooth',810+(i%3)*310,65+i*17,i*.053,.092,.065);
    tone('square',110,44,0,.39,.049);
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
export function createComicEffects(T,{scene,bonesOf,context,voiceEnabled,listener}){
  const active=new Map(),overlays=[],voices=new Map(),speakers=new Set();
  const vector=()=>new T.Vector3(),up=vector().set(0,1,0);
  const coal=new T.MeshBasicMaterial({color:0x271d2b}),ivory=new T.MeshBasicMaterial({color:0xfff6bf,depthTest:false,depthWrite:false,toneMapped:false});
  const shaft=new T.CylinderGeometry(.022,.029,1,6),sphere=new T.SphereGeometry(1,10,7);
  const pool=[];
  function load(sex){
    const audio=context();if(!audio)return;
    if(!voices.has(sex))voices.set(sex,fetch(new URL('./assets/station-scenery/traffic-crash/zap-'+sex+'.mp3',import.meta.url))
      .then(r=>r.arrayBuffer()).then(raw=>audio.decodeAudioData(raw)).catch(()=>null));
    return voices.get(sex);
  }
  function speak(sex,volume){
    const audio=context();if(!voiceEnabled()||!audio||volume<.03)return;
    const when=audio.currentTime;
    load(sex)?.then(buffer=>{
      if(!buffer||audio.currentTime-when>.85||!voiceEnabled())return;
      const clip=audio.createBufferSource(),gain=audio.createGain();gain.gain.value=volume*.87;
      clip.buffer=buffer;clip.connect(gain);gain.connect(audio.destination);
      speakers.add(clip);clip.onended=()=>{speakers.delete(clip);clip.disconnect();gain.disconnect();};clip.start();
    });
  }
  function mesh(g,m,root){const o=new T.Mesh(g,m);o.renderOrder=38;root.add(o);return o;}
  function makeFX(){
    const root=new T.Group();scene.add(root);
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
    return {root,skull,eyes,sticks,bolts,sparks};
  }
  function restore(){
    for(let i=overlays.length-1;i>=0;i--)overlays[i]();
    overlays.length=0;
  }
  function hold(rig,bones){
    const order=rig.rotation.order,p=rig.position.clone(),q=rig.quaternion.clone(),s=rig.scale.clone(),joints=[];
    for(const b of Object.values(bones))if(b?.isBone)joints.push([b,b.quaternion.clone()]);
    overlays.push(()=>{rig.position.copy(p);rig.rotation.order=order;rig.quaternion.copy(q);rig.scale.copy(s);for(const [b,q] of joints)b.quaternion.copy(q);});
  }
  function stop(key){const e=active.get(key);if(!e)return;e.rig.userData.shockUntil=0;e.fx.root.visible=false;pool.push(e.fx);active.delete(key);}
  function begin(entry,second,origin,now){
    const prior=active.get(entry.key),from=prior?shockBeat((now-prior.at)/1000,prior.second).fall:0;
    stop(entry.key);const fx=pool.pop()||makeFX();fx.root.visible=true;
    const rig=entry.rig,bones=bonesOf(rig),p=rig.position;
    rig.userData.shockUntil=now+(second?3870:5290);
    const gain=1/(1+(listener().distanceTo(p)/9)**2);
    const e={...entry,from,fx,bones,at:now,second,origin,thud:false,meshes:[],gain};
    rig.traverse(o=>{if(o.isMesh&&!o.isSprite)e.meshes.push(o);});active.set(entry.key,e);
    foley(context(),'zap',gain);
    if(!second)speak(shockVoice(entry.model),gain);
  }
  function draw(now,camera){
    if(!voiceEnabled())for(const clip of speakers)clip.stop();
    for(const [key,e] of active){
      const {rig,bones:b,fx,second}=e,t=(now-e.at)/1000,beat=shockBeat(t,second);
      if(beat.done||!rig.parent||!rig.visible){stop(key);continue;}
      hold(rig,b);
      const j=beat.shake,down=beat.fall*(second?e.from+(1-e.from)*ease(t/.41):1),osc=Math.sin(t*58);
      rig.rotation.reorder('YXZ');
      rig.rotation.x+=-1.53*down+.06*j*osc;
      rig.rotation.z+=.064*j*Math.sin(t*46);
      rig.position.y+=.18*down+.055*Math.abs(osc)*j+.48*beat.slam;
      if(second)rig.scale.z*=.72+.28*ease((t-.64)/.42);
      if(!e.thud&&t>=(second?.45:1.76)){foley(context(),'hit',e.gain);e.thud=true;}
      for(const [name,joint] of Object.entries(b)){
        if(!joint.isBone)continue;
        const sign=name.startsWith('left')?1:-1;
        joint.rotateZ(j*Math.sin(t*49+name.length)*.08);
        if(name.endsWith('arm'))joint.rotateZ(sign*(.72*j+.21*down));
        if(name.endsWith('leg'))joint.rotateX(sign*(j*.27+down*.09));
      }
      rig.updateWorldMatrix(true,true);
      for(const o of e.meshes){
        const m=o.material;o.material=coal;overlays.push(()=>o.material=m);
      }
      const head=(b.head||rig).getWorldPosition(vector());
      const center=(b.spine1||rig).getWorldPosition(vector());
      fx.skull.visible=beat.flash;fx.skull.position.copy(head);
      fx.eyes.forEach((eye,i)=>{eye.visible=beat.flash;eye.position.set(i?.041:-.041,.027,.105).applyQuaternion(camera.getWorldQuaternion(new T.Quaternion())).add(head);});
      const pa=vector(),pb=vector();
      fx.sticks.forEach((o,i)=>{
        const [a,c]=pairs[i].split(' ');o.visible=!!(beat.flash&&b[a]&&b[c]);if(!o.visible)return;
        b[a].getWorldPosition(pa);b[c].getWorldPosition(pb);
        o.position.lerpVectors(pa,pb,.5);o.scale.y=pa.distanceTo(pb);
        o.quaternion.setFromUnitVectors(up,pb.sub(pa).normalize());
      });
      fx.bolts.visible=beat.flash;
      if(beat.flash){
        const pos=fx.bolts.geometry.attributes.position;
        for(let line=0;line<5;line++){
          const angle=line*1.6+t*8;
          const start=line===0&&t<.32?e.origin:pa.copy(center).add(vector().set(.51*Math.sin(angle),.56,.51*Math.cos(angle)));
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
        spark.visible=t<2.8;spark.scale.set(.022,.067,.022).multiplyScalar(1-p);
        spark.position.copy(center).add(vector().set(Math.sin(a)*(.16+.5*p),p*.86+.18*Math.cos(i),Math.cos(a)*(.18+.5*p)));
        spark.rotation.z=Math.sin(a)*.72;
      });
    }
  }
  return {draw,begin,restore,hold,active,prime:()=>{load('m');load('f');},
    clear(){restore();for(const key of active.keys())stop(key);for(const s of speakers)s.stop();}};
}

// Damped angular springs. Integrate in short steps so contact impulses don't
// depend on frame rate. The root's horizontal sweep is resolved by the world.
export function poseFlight(T,fx,body,bones,flight,now){
  const t=(now-flight.at)/1000,f=flightFrame(t);
  fx.hold(body,bones);
  body.rotation.set(f.spin+f.prone*1.48,flight.yaw,.32*f.height,'YXZ');
  const pivot=new T.Vector3(0,.88,0);
  body.position.y+=.88+f.height-.68*f.prone;
  body.position.sub(pivot.applyQuaternion(body.quaternion));
  const limbs=flight.limbs??=Object.entries(bones).filter(([n])=>/^(left|right)(arm|forearm|upleg|leg)$/.test(n))
    .map(([n,b],i)=>({b,n,a:0,v:(i%2?-1:1)*(6+i*.65),side:n.startsWith('left')?1:-1}));
  for(let u=flight.time??0;u<t;){
    const dt=Math.min(1/90,t-u);
    const hit=(u<1.06&&u+dt>=1.06)||(u<1.52&&u+dt>=1.52);
    for(const l of limbs){
      if(hit)l.v+=l.side*(u<1.06?7:2);
      l.v+=dt*(Math.sin(7*u+l.side)*9*Math.max(0,1-u)-47*l.a-6*l.v);
      l.a=Math.min(1,Math.max(-1,l.a+l.v*dt));
    }
    u+=dt;
  }
  flight.time=t;
  for(const {b,n,a,side} of limbs){
    if(n.endsWith('arm'))b.rotateZ(side*((n.endsWith('forearm')?.14:.62)*f.prone+a));
    else b.rotateX(a+(n.endsWith('upleg')?.18*side:-.15)*f.prone);
  }
}
