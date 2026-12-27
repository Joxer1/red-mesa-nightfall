// Cartoon witness reactions: the host selects existing adult NPCs; clients
// animate the same bounded event without changing movement, inventory or saves.
import {shockVoice} from './comic-impact.mjs?v=rise2';
import {recordedNpcSpeechFrame} from './npc-speech-face.mjs?v=1';
export const WITNESS_LIFETIME=6200;
const MAX=3,RANGE=9.0,COOLDOWN=8500;
const validKey=k=>typeof k==='string'&&/^(shop:|queue:|walker:|pump-worker:)[a-zA-Z0-9_.:-]{1,80}$/.test(k);
const finitePoint=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const smooth=n=>{n=clamp(n);return n*n*(3-2*n);};
export function createWitnessPlanner(){
  const last=new Map();let id=0;
  return {
    select(victim,entries,now,{blocked=()=>false,busy=()=>false,point=e=>e.rig.position}={}){
      if(!victim?.rig||!Number.isFinite(now))return null;
      const target=point(victim);if(!finitePoint(target))return null;
      for(const [key,until] of last)if(now>=until)last.delete(key);
      const eligible=[],seen=new Set([victim.rig]);
      for(const e of entries){
        if(!validKey(e.key)||!e.rig?.visible||!e.rig.parent||seen.has(e.rig)||last.has(e.key)||busy(e))continue;
        const gender=shockVoice(e.model);if(!gender)continue;
        const p=point(e);if(!finitePoint(p)||Math.abs(p.y-target.y)>1.25)continue;
        const d=Math.hypot(p.x-target.x,p.z-target.z);
        if(d<.65||d>RANGE||blocked(p,target,e,victim))continue;
        seen.add(e.rig);eligible.push({e,gender,d});
      }
      eligible.sort((a,b)=>a.d-b.d||a.e.key.localeCompare(b.e.key));
      const picked=eligible.slice(0,MAX);if(!picked.length)return null;
      const seq=++id;
      const actors=picked.map(({e,gender},i)=>{
        last.set(e.key,now+COOLDOWN);
        // One recognisable photographer, other people recoil or hold a hand
        // to their mouth. Alternate a lone witness over successive incidents.
        const photographer=picked.length>1?(seq%2===1?0:1):0;
        const mode=i===photographer?'phone':(i+seq)%2===0?'shock':'panic';
        return {key:e.key,gender,mode,delay:i*170,voice:i===photographer,arm:e.freeArm==='left'?'left':'right'};
      });
      return {id:seq,target:[target.x,target.y,target.z],actors};
    },
    reset(){last.clear();/* Keep event IDs monotonic in this host session. */}
  };
}
export function readWitnessPacket(raw){
  if(!raw||!Number.isSafeInteger(raw.id)||raw.id<=0||
    !Array.isArray(raw.target)||raw.target.length!==3||!raw.target.every(n=>Number.isFinite(n)&&Math.abs(n)<=100000)||
    !Array.isArray(raw.actors))return null;
  const actors=[],seen=new Set();
  for(const e of raw.actors.slice(0,MAX)){
    if(!e||!validKey(e.key)||seen.has(e.key)||!['phone','panic','shock'].includes(e.mode)||
      !['m','f'].includes(e.gender)||!['left','right'].includes(e.arm)||
      !Number.isInteger(e.delay)||e.delay<0||e.delay>500)continue;
    actors.push({key:e.key,mode:e.mode,gender:e.gender,delay:e.delay,voice:e.voice===true&&actors.every(a=>!a.voice),arm:e.arm});
    seen.add(e.key);
  }
  return actors.length?{id:raw.id,target:[...raw.target],actors}:null;
}
export function witnessFrame(ms,mode){
  if(!Number.isFinite(ms)||ms<0||ms>=WITNESS_LIFETIME)return null;
  const t=ms/1000,fade=smooth((6.2-t)/.65),turn=smooth(t/.26)*fade;
  const jump=Math.sin(Math.PI*clamp(t/.42))*(1-smooth((t-.32)/.12));
  const raise=smooth((t-.34)/.58)*smooth((5.70-t)/.65);
  const photo=mode==='phone'&&raise>.75;
  const shutter=[2.24,3.42].find(a=>t>=a&&t<a+.14);
  return {t,fade,turn,jump,raise,phone:photo,flash:photo&&shutter!==undefined?1-(t-shutter)/.14:0,
    shot:shutter??null,mark:smooth(t/.16)*smooth((1.22-t)/.33)};
}
export function witnessVoiceName(mode,gender,eventId){
  if(mode!=='phone')return 'witness-shock-'+gender;
  return gender==='m'&&eventId%2===0?'witness-photo-karim-m':'witness-photo-trafo-'+gender;
}
export function createShockWitnessView(T,{scene,phoneModel,bonesOf,solve,hold,listener,context,voiceEnabled=()=>true,
  createMark=defaultMark,fetcher=globalThis.fetch}={}){
  const active=new Map(),buffers=new Map(),recent=new Set();
  let speaker=null,highest=0;
  const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),q=()=>new T.Quaternion();
  function load(name){
    const audio=context?.();if(!audio)return null;
    if(!buffers.has(name))buffers.set(name,fetcher(new URL('./assets/station-scenery/shock-witnesses/'+name+'.mp3',import.meta.url))
      .then(r=>r.ok?r.arrayBuffer():Promise.reject()).then(b=>audio.decodeAudioData(b)).catch(()=>null));
    return buffers.get(name);
  }
  function clearVoice(){if(speaker){try{speaker.stop();}catch{}speaker=null;}}
  function speak(e,now,distance){
    if(e.sounded||!e.voice||now-e.at<1500||now-e.at>2700||distance>12||speaker||!voiceEnabled())return;
    const audio=context?.();if(audio?.state!=='running')return;
    e.sounded=true;const name=witnessVoiceName(e.mode,e.gender,e.eventId);
    load(name)?.then(buffer=>{
      if(!buffer||speaker||!voiceEnabled()||active.get(e.key)!==e)return;
      const src=audio.createBufferSource(),gain=audio.createGain();src.buffer=buffer;
      gain.gain.value=.62*clamp(1-distance/16,.15,1);src.connect(gain);gain.connect(audio.destination);
      e.speech={buffer,ctx:audio,start:audio.currentTime};speaker=src;src.onended=()=>{if(speaker===src)speaker=null;e.speech=null;src.disconnect();gain.disconnect();};src.start();
    });
  }
  function click(distance){
    const audio=context?.();if(audio?.state!=='running'||distance>10)return;
    // Camera shutter: a tiny original, band-limited non-musical click.
    const n=Math.ceil(audio.sampleRate*.054),buf=audio.createBuffer(1,n,audio.sampleRate),data=buf.getChannelData(0);
    let low=0;for(let i=0;i<n;i++){low=.64*low+.36*(Math.random()*2-1);data[i]=low*Math.exp(-i/(n*.13))*(i<n*.46?1:.28);}
    const src=audio.createBufferSource(),gain=audio.createGain();src.buffer=buf;
    gain.gain.value=.18*clamp(1-distance/13);src.connect(gain);gain.connect(audio.destination);
    src.onended=()=>{src.disconnect();gain.disconnect();};src.start();
  }
  function remove(e){
    e.phone?.removeFromParent();e.mark?.removeFromParent();e.spark?.removeFromParent();
    for(const o of [e.mark,e.spark]){o?.material?.map?.dispose();o?.material?.dispose();}
    active.delete(e.key);
  }
  function begin(raw,now,entries=[]){
    const p=readWitnessPacket(raw);if(!p||!Number.isFinite(now)||p.id<=highest||recent.has(p.id))return false;
    highest=p.id;recent.add(p.id);if(recent.size>32)recent.delete(recent.values().next().value);
    for(const a of p.actors){if(active.has(a.key))remove(active.get(a.key));
      // Bound listeners even if many shocks occur at once.
      if(active.size>=6)remove(active.values().next().value);
      active.set(a.key,{...a,eventId:p.id,target:v(...p.target),at:now+a.delay,shots:new Set(),rig:entries.find(e=>e.key===a.key)?.rig});
    }
    return true;
  }
  function hide(e){if(e.phone)e.phone.visible=false;if(e.mark)e.mark.visible=false;if(e.spark)e.spark.visible=false;}
  function draw(now,entries){
    if(!voiceEnabled())clearVoice();
    const byKey=new Map(entries.map(e=>[e.key,e]));
    for(const e of active.values()){
      hide(e);
      if(now-e.at>=WITNESS_LIFETIME){remove(e);continue;}
      const frame=witnessFrame(now-e.at,e.mode),entry=byKey.get(e.key),rig=entry?.rig;
      e.rig=rig;
      if(!frame||!rig?.visible||!rig.parent||rig.userData.shockUntil>now)continue;
      const root=rig.getWorldPosition(v()),distance=root.distanceTo(listener());
      if(distance>23)continue;
      const b=bonesOf(rig);if(!b.head||!b[e.arm+'arm']||!b[e.arm+'forearm']||!b[e.arm+'hand'])continue;
      const direction=e.target.clone().sub(root);direction.y=0;if(direction.lengthSq()<.1)continue;direction.normalize();
      hold(rig,b);
      // Turn the complete existing rig in render only, with a small elastic
      // recoil. Collision and replicated walking state remain untouched.
      const localDir=direction.clone().applyQuaternion(rig.parent.getWorldQuaternion(q()).invert());
      const yaw=Math.atan2(localDir.x,localDir.z),old=rig.rotation.y;
      // Capture one turn direction, not a fresh shortest-path choice from the
      // changing walk yaw on every frame (which can flip around the ±pi seam).
      if(!e.heading){const delta=Math.atan2(Math.sin(yaw-old),Math.cos(yaw-old));e.heading={start:old,goal:old+delta};}
      const entrance=smooth(frame.t/.30),exit=1-smooth((6.2-frame.t)/.65);
      const stable=e.heading.start+(e.heading.goal-e.heading.start)*entrance;
      const release=Math.atan2(Math.sin(old-stable),Math.cos(old-stable));
      rig.rotation.y=stable+release*exit;
      // Keep settled upper-body bones on one pose across walking mixer samples.
      if(entrance>=1&&!e.upperPose){
        e.upperPose=new Map();for(const name of ['head','neck','spine','spine1','spine2','leftarm','leftforearm','lefthand','rightarm','rightforearm','righthand']){
          const joint=b[name];if(joint)e.upperPose.set(name,[joint.position.clone(),joint.quaternion.clone()]);
        }
      }
      if(e.upperPose)for(const [name,[pos,rotation]] of e.upperPose){const joint=b[name];if(joint){joint.position.lerp(pos,1-exit);joint.quaternion.slerp(rotation,1-exit);}}
      if(b.hips)b.hips.position.y+=.055*frame.jump;
      if(b.spine1)b.spine1.rotateX(-.33*frame.jump+(e.mode==='phone'?.045:e.mode==='panic'?-.23:-.14)*frame.raise);
      b.head.rotateX(-.12*frame.jump+.07*frame.raise);b.head.rotateZ((e.mode==='phone'?.025:.075)*frame.raise);
      rig.updateWorldMatrix(true,true);
      const head=b.head.getWorldPosition(v()),side=v(e.arm==='left'?1:-1,0,0).applyQuaternion(rig.getWorldQuaternion(q()));
      const arm=b[e.arm+'arm'],elbow=b[e.arm+'forearm'],hand=b[e.arm+'hand'];
      const wrist=head.clone().addScaledVector(direction,e.mode==='phone'?.28:.15).addScaledVector(side,e.mode==='phone'?.19:e.mode==='panic'?.32:.18);
      wrist.y-=e.mode==='phone'?.14:e.mode==='panic'?.18:.08;
      solve(rig,arm,elbow,hand,wrist,frame.raise,e.arm==='left'?1:-1,v(e.arm==='left'?1:-1,-.65,.45));
      if(e.mode!=='phone'&&!entry.freeArm){
        const other=e.arm==='left'?'right':'left';
        const p=head.clone().addScaledVector(side,e.mode==='panic'?-.33:-.18).addScaledVector(direction,.13);p.y-=e.mode==='panic'?.22:.06;
        solve(rig,b[other+'arm'],b[other+'forearm'],b[other+'hand'],p,frame.raise*.92,other==='left'?1:-1);
      }
      if(frame.mark>.01){
        if(!e.mark){e.mark=createMark(T,'!',false);scene.add(e.mark);}
        e.mark.visible=true;e.mark.position.copy(head).add(v(0,.39+.12*frame.jump,0));
        e.mark.scale.setScalar(.46*(.7+.3*frame.mark));
      }
      if(e.mode==='phone'){
        if(!e.phone&&phoneModel?.()){
          const model=phoneModel().clone(true);model.scale.setScalar(1);model.updateMatrixWorld(true);
          const bounds=new T.Box3().setFromObject(model),size=bounds.getSize(v()),center=bounds.getCenter(v());
          const scale=size.y>1e-6?.178/size.y:1;
          model.scale.setScalar(scale);model.position.addScaledVector(center,-scale);
          e.phone=new T.Group();e.phone.name='Witness photo phone';e.phone.add(model);scene.add(e.phone);
        }
        if(e.phone&&frame.raise>.12){
          const palm=hand.getWorldPosition(v()),normal=direction.clone().negate(),up=v(0,1,0),right=up.clone().cross(normal).normalize();
          e.phone.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(right,up,normal));
          // Prop follows the solved wrist, rather than floating at an ideal target.
          e.phone.position.copy(palm).addScaledVector(up,.046).addScaledVector(direction,.035);
          e.phone.visible=true;
          if(!entry.freeArm){
            const other=e.arm==='left'?'right':'left';
            const support=e.phone.position.clone().addScaledVector(up,-.055).addScaledVector(side,-.052);
            solve(rig,b[other+'arm'],b[other+'forearm'],b[other+'hand'],support,frame.raise*.86,other==='left'?1:-1,v(other==='left'?1:-1,-.7,.44));
          }
          if(frame.flash>0){
            if(!e.spark){e.spark=createMark(T,'✦',true);scene.add(e.spark);}
            e.spark.visible=true;e.spark.position.copy(e.phone.position).addScaledVector(direction,.08).add(v(0,.055,0));
            e.spark.scale.setScalar(.52*frame.flash);
            if(!e.shots.has(frame.shot)){e.shots.add(frame.shot);click(distance);}
          }
        }
      }
      speak(e,now,distance);
    }
  }
  function face(now){
    // Reuse the existing single facial controller; never add a second head
    // mesh. The sound sample is derived from the actual speech buffer.
    let nearest=null,d=Infinity;
    for(const e of active.values()){
      if(!e.rig?.visible||!e.rig.parent||e.rig.userData.shockUntil>now||!witnessFrame(now-e.at,e.mode))continue;
      const distance=e.rig.getWorldPosition(v()).distanceTo(listener());
      if(distance>12)continue;
      if(e.speech){
        const frame=recordedNpcSpeechFrame(e.speech);
        if(frame)return {actor:e.rig,frame:{...frame,expression:'startle',actionElapsed:1.5}};
      }
      if(now-e.at<1100&&distance<d){nearest=e;d=distance;}
    }
    return nearest?{actor:nearest.rig,frame:{time:(now-nearest.at)/1000,expression:'startle',actionElapsed:(now-nearest.at)/1000}}:null;
  }
  return {begin,draw,face,active,isActing(rig,now){if(!rig)return false;for(const e of active.values())if(e.rig===rig&&now>=e.at&&now-e.at<WITNESS_LIFETIME)return true;return false;},prime(){for(const name of ['witness-shock-m','witness-shock-f','witness-photo-trafo-m','witness-photo-trafo-f','witness-photo-karim-m'])load(name);},
    hide(){for(const e of active.values())hide(e);},
    reset(){for(const e of active.values())remove(e);clearVoice();highest=0;recent.clear();}};
}
function defaultMark(T,text,spark){
  const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
  g.textAlign='center';g.textBaseline='middle';g.font='900 104px system-ui,sans-serif';
  g.lineJoin='round';g.lineWidth=12;g.strokeStyle=spark?'#ffcb45':'#331d20';g.fillStyle=spark?'#fffde5':'#ffdb48';
  g.strokeText(text,64,65);g.fillText(text,64,65);
  return new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c),transparent:true,depthTest:true,depthWrite:false,toneMapped:false}));
}
