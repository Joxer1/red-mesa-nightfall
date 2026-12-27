import {gameAudioDestination} from './game-master-audio.mjs?v=1';
import {foley} from './comic-impact.mjs?v=masteraudio1';
import {COLLAPSE_TIMING,collapseMotionFrame,applyStinkCollapseMotion} from './stink-collapse-motion.mjs?v=1';
// Fictional cartoon odor reactions. Bounded host state; no real gas behavior.
const collapseDuration=COLLAPSE_TIMING.fall+COLLAPSE_TIMING.rest+COLLAPSE_TIMING.bridge+COLLAPSE_TIMING.rise+COLLAPSE_TIMING.finish;
export const STINK=Object.freeze({life:26000,radius:3.5,zoneCap:12,reactionCap:4,fallAt:7200,downAt:7200+COLLAPSE_TIMING.impact,retireAt:11700,recoverAt:7200+collapseDuration,cooldown:17000});
export const stinkTiming=gender=>gender==='m'?{fallAt:3500,downAt:3500+COLLAPSE_TIMING.impact,recoverAt:3500+collapseDuration,retireAt:8000}:STINK;
const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const goodPoint=p=>p&&[p.x,p.y,p.z].every(n=>Number.isFinite(n)&&Math.abs(n)<5000);
const safeKey=k=>typeof k==='string'&&k.length>0&&k.length<=180;
export const FLEE=Object.freeze({wait:650,speed:3.6,fade:550,returnSpeed:1.6,min:3,max:10});
// Search outward from the odor. A candidate is only accepted if the host's
// world geometry says the whole foot-width route is walkable; otherwise the
// ordinary reaction remains in place rather than running through a wall.
export function planStinkEscape(e,z,clear=()=>true,height=(x,z)=>e.y){
  if(!goodPoint(e)||!goodPoint(z))return null;
  const dx=e.x-z.x,dz=e.z-z.z,angle=Math.hypot(dx,dz)>.05?Math.atan2(dx,dz):0;
  for(const dist of [FLEE.max,8,6,4,3])for(const offset of [0,.36,-.36,.72,-.72,1.12,-1.12]){
    const a=angle+offset,x=e.x+Math.sin(a)*dist,z2=e.z+Math.cos(a)*dist;
    const y=height(x,z2);const end={x,y,z:z2};
    if(!goodPoint(end)||Math.hypot(end.x-z.x,end.z-z.z)<STINK.radius+2||Math.abs(y-e.y)>1.2||!clear(e,end))continue;
    return end;
  }
  return null;
}
const validEscape=(r,p)=>goodPoint(p)&&Math.abs(r.y-p.y)<=1.2&&Math.hypot(p.x-r.x,p.z-r.z)>=FLEE.min&&Math.hypot(p.x-r.x,p.z-r.z)<=FLEE.max+.001;
const escapeDistance=r=>Math.hypot(r.escape.x-r.x,r.escape.z-r.z);
const escapeRunEnd=r=>FLEE.wait+1000*escapeDistance(r)/FLEE.speed;
const escapeReturnStart=r=>Math.max(escapeRunEnd(r)+1200,r.escape.returnAt??0);
export function stinkEnd(r){return r.escape?(r.escape.retire?escapeRunEnd(r)+FLEE.fade:escapeReturnStart(r)+1000*escapeDistance(r)/FLEE.returnSpeed):(r.lethal?stinkTiming(r.gender).retireAt:stinkTiming(r.gender).recoverAt);}
export function stinkEscapeFrame(r,age){
  if(!r.escape||!validEscape(r,r.escape)||!Number.isFinite(age)||age<0||age>=stinkEnd(r))return null;
  const distance=escapeDistance(r),runAge=age-FLEE.wait,returning=!r.escape.retire&&age>=escapeReturnStart(r);
  const travel=returning?1-clamp((age-escapeReturnStart(r))*FLEE.returnSpeed/1000/distance):clamp(runAge*FLEE.speed/1000/distance);
  const yaw=Math.atan2(r.escape.x-r.x,r.escape.z-r.z)+(returning?Math.PI:0);
  return {x:r.x+(r.escape.x-r.x)*travel,y:r.y+(r.escape.y-r.y)*travel,z:r.z+(r.escape.z-r.z)*travel,yaw,
    travel,run:runAge>=0&&travel<1&&!returning,returning,caption:age<FLEE.wait+1300,fade:r.escape.retire?1-smooth((age-(stinkEnd(r)-FLEE.fade))/FLEE.fade):1};
}
export const stinkLine=gender=>gender==='f'?'Ay bu ne lan! Kokudan gözümün feri söndü! Öğğh! Ne yedin sen? Şimdi belanı sikeceğim!':'Ulan bu ne amına koyayım, metan gazı mı yuttun orospu çocuğu?!';
export function createStinkState(){
  const zones=new Map(),reactions=new Map(),cooldowns=new Map();let serial=0,nextCueAt=0,escapeTurn=0;
  function add(key,p,yaw,now){
    if(!safeKey(key)||!goodPoint(p)||!Number.isFinite(now)||!Number.isFinite(yaw)||zones.has(key))return false;
    if(zones.size>=STINK.zoneCap)zones.delete(zones.keys().next().value);
    zones.set(key,{key,x:p.x,y:p.y,z:p.z,yaw,at:now});return true;
  }
  function step(now,entries,{blocked=()=>false,escapeRoute=()=>null,onRetire=()=>{}}={}){
    if(!Number.isFinite(now))return false;
    let changed=false;
    for(const [key,r] of reactions){
      if(now-r.at>=stinkEnd(r)){
        if(r.lethal||r.escape?.retire)onRetire(key);
        reactions.delete(key);cooldowns.set(key,now+STINK.cooldown);changed=true;
      }
    }
    for(const [key,z] of zones)if(now-z.at>=STINK.life){zones.delete(key);changed=true;}
    for(const [key,end] of cooldowns)if(now>=end)cooldowns.delete(key);
    if(zones.size&&reactions.size<STINK.reactionCap&&now>=nextCueAt){
      const candidates=[];
      for(const e of entries||[]){
        if(!safeKey(e?.key)||!goodPoint(e)||e.busy||!['f','m'].includes(e.gender)||reactions.has(e.key)||(cooldowns.get(e.key)||0)>now)continue;
        let near=null,d=Infinity;
        for(const z of zones.values()){
          const gap=Math.hypot(z.x-e.x,z.z-e.z);
          if(now-z.at<220||Math.abs(z.y-e.y)>1.8||gap>STINK.radius||gap>=d||blocked(z,e))continue;
          d=gap;near=z;
        }
        if(near)candidates.push({e,near,d});
      }
      candidates.sort((a,b)=>a.d-b.d||a.e.key.localeCompare(b.e.key));
      for(const {e,near} of candidates){
        if(reactions.size>=STINK.reactionCap)break;
        const candidate=e.fleeEligible?escapeRoute(e,near):null;
        const retire=/^(walker:|street:)/.test(e.key);
        const escape=validEscape(e,candidate)&&((escapeTurn++)%2===1)?{x:candidate.x,y:candidate.y,z:candidate.z,retire,
          ...(retire?{}:{returnAt:Math.max(FLEE.wait,near.at+STINK.life-now)})}:null;
        const reaction={id:++serial,key:e.key,zone:near.key,gender:e.gender,lethal:!!e.lethal&&!escape,
          x:e.x,y:e.y,z:e.z,yaw:Math.atan2(near.x-e.x,near.z-e.z),at:now,...(escape?{escape}: {})};
        reactions.set(e.key,reaction);
        changed=true;nextCueAt=now+stinkTiming(e.gender).fallAt+100;break;
      }
    }
    return changed;
  }
  function snapshot(now){
    return {zones:[...zones.values()].map(z=>({...z,age:Math.max(0,now-z.at),at:undefined})),
      reactions:[...reactions.values()].map(r=>({...r,age:Math.max(0,now-r.at),at:undefined}))};
  }
  return {add,step,snapshot,clear(){zones.clear();reactions.clear();cooldowns.clear();serial=0;nextCueAt=0;escapeTurn=0;},get active(){return zones.size>0||reactions.size>0;}};
}
export function readStinkPacket(raw){
  const zones=[],reactions=[],seen=new Set();
  for(const z of (Array.isArray(raw?.zones)?raw.zones:[]).slice(0,STINK.zoneCap)){
    if(!safeKey(z?.key)||seen.has(z.key)||!goodPoint(z)||!Number.isFinite(z.yaw)||!Number.isFinite(z.age)||z.age<0||z.age>=STINK.life)continue;
    seen.add(z.key);zones.push({key:z.key,x:z.x,y:z.y,z:z.z,yaw:z.yaw,age:z.age});
  }
  seen.clear();
  for(const r of (Array.isArray(raw?.reactions)?raw.reactions:[]).slice(0,STINK.reactionCap)){
    if(!safeKey(r?.key)||seen.has(r.key)||!safeKey(r.zone)||!goodPoint(r)||!Number.isSafeInteger(r.id)||r.id<=0||
       !['m','f'].includes(r.gender)||!Number.isFinite(r.yaw)||!Number.isFinite(r.age)||r.age<0)continue;
    if(r.escape!==undefined&&(!validEscape(r,r.escape)||r.lethal===true||!(/^(walker:|street:|parking:|queue:|shop:)/.test(r.key))||
       r.escape.retire!==/^(walker:|street:)/.test(r.key)||(!r.escape.retire&&(!Number.isFinite(r.escape.returnAt)||r.escape.returnAt<0||r.escape.returnAt>STINK.life))))continue;
    const value={key:r.key,id:r.id,zone:r.zone,gender:r.gender,lethal:r.lethal===true,x:r.x,y:r.y,z:r.z,yaw:r.yaw,age:r.age,
      ...(r.escape?{escape:{x:r.escape.x,y:r.escape.y,z:r.escape.z,retire:r.escape.retire,...(r.escape.retire?{}:{returnAt:r.escape.returnAt})}}:{})};
    if(r.age>=stinkEnd(value))continue;
    seen.add(r.key);reactions.push(value);
  }
  return {zones,reactions};
}
export function stinkFrame(age,lethal,gender='f'){
  const t=stinkTiming(gender);
  if(age<0||age>=(lethal?t.retireAt:t.recoverAt))return null;
  const motion=collapseMotionFrame(age,t.fallAt,lethal);
  const fall=motion?(motion.phase==='fall'?motion.progress:motion.weight*(motion.phase==='bridge'?1:1-motion.progress)):0;
  return {raise:smooth(age/280)*(1-smooth((age-(t.fallAt-260))/260)),
    shudder:Math.sin(age*.015)*smooth(age/350)*(1-smooth((age-(t.fallAt-360))/360)),
    motion,fall,caption:age<t.fallAt,down:motion?.down===true,
    fade:lethal?1-smooth((age-(t.retireAt-550))/550):1};
}
export function createStinkView(T,{scene,listener,context,voiceEnabled=()=>true,bonesOf,solve,hold,setAnimation,retireVisual=()=>{},groundAt=null}){
  const active=new Map(),maps=new Map(),audioCache=new WeakMap(),overlays=[],speaking=new Set();let voiceBusy=0;
  const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  function load(clip){
    const a=context();if(!a?.decodeAudioData)return null;
    let c=audioCache.get(a);if(!c){c=new Map();audioCache.set(a,c);}
    if(!c.has(clip))c.set(clip,fetch(new URL(clip,import.meta.url)).then(r=>r.ok?r.arrayBuffer():null).then(b=>b?a.decodeAudioData(b):null).catch(()=>null));
    return c.get(clip);
  }
  function sprite(text,death=false){
    const key=text+death;
    if(!maps.has(key)){
      const c=document.createElement('canvas');c.width=death?128:768;c.height=death?128:160;const x=c.getContext('2d');
      if(!x)return null;
      if(death){
        x.font='bold 92px system-ui,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle='#f8edc3';x.strokeStyle='#22180d';x.lineWidth=8;x.strokeText('☠',64,64);x.fillText('☠',64,64);
      }else{
        x.fillStyle='rgba(24,19,14,.95)';x.fillRect(0,0,768,160);x.strokeStyle='#e1a65e';x.lineWidth=5;x.strokeRect(3,3,762,154);
        x.font='bold 34px system-ui,sans-serif';x.fillStyle='#ffedcc';x.textAlign='center';x.textBaseline='middle';
        const words=text.split(' '),lines=[''];for(const word of words){const i=lines.length-1,test=lines[i]+' '+word;if(x.measureText(test).width>718&&lines[i])lines.push(word);else lines[i]=test.trim();}
        lines.slice(0,3).forEach((line,i)=>x.fillText(line,384,80+(i-(Math.min(3,lines.length)-1)/2)*41,715));
      }
      const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;maps.set(key,map);
    }
    const object=new T.Sprite(new T.SpriteMaterial({map:maps.get(key),transparent:true,depthWrite:false,toneMapped:false}));
    scene.add(object);return object;
  }
  function clearEntry(e,retire=false){
    const rig=e.rig;
    if(e.escape&&!e.escape.retire&&rig?.parent&&performance.now()-e.at>=stinkEnd(e)-220){
      rig.position.copy(rig.parent.worldToLocal(v(e.x,e.y,e.z)));
      if(e.collider){e.collider.x=e.x;e.collider.z=e.z;}
    }
    if(rig?.userData?.stinkOwner===e.id){
      if(rig.userData.shockUntil===rig.userData.stinkUntil)rig.userData.shockUntil=0;
      delete rig.userData.stinkUntil;delete rig.userData.stinkOwner;
      if(!retire&&e.clip)setAnimation?.(rig,e.clip);
    }
    if(retire&&(e.lethal||e.escape?.retire)&&rig?.parent)retireVisual(e.key,rig);
    for(const o of [e.caption,e.skull])if(o){o.removeFromParent();o.material.dispose();}
    if(e.source){try{e.source.stop();}catch{}}
    active.delete(e.key);
  }
  function sync(raw,now,entries){
    const data=readStinkPacket(raw),byKey=new Map(entries.map(e=>[e.key,e])),next=new Set(data.reactions.map(r=>r.key));
    for(const e of [...active.values()])if(!next.has(e.key))clearEntry(e,e.escape?.retire===true||e.lethal&&now-e.at>stinkTiming(e.gender).downAt);
    for(const r of data.reactions){
      const entry=byKey.get(r.key);let e=active.get(r.key),rig=entry?.rig;
      if(e&&e.id!==r.id){clearEntry(e);e=null;}
      if(!e){e={...r,at:now-r.age,rig:null,sound:false,thud:false};active.set(r.key,e);}
      else e.at=Math.min(e.at,now-r.age);
      if(entry?.model)e.model=entry.model;
      if(rig&&!e.rig){
        e.rig=rig;e.collider=entry?.collider||rig.userData.collider;e.clip=rig.userData.animationController?.current?.getClip()?.name||null;
        rig.userData.stinkOwner=e.id;setAnimation?.(rig,'idle');
      }
      if(e.rig?.userData.stinkOwner===e.id){
        const end=e.at+stinkEnd(e)+300;
        e.rig.userData.stinkUntil=end;e.rig.userData.shockUntil=end;
      }
    }
  }
  function speak(e,d,age){
    if(e.sound||age>1200||d>16||!voiceEnabled()||speaking.size>=1||performance.now()<voiceBusy)return;
    const a=context();if(a?.state!=='running')return;
    e.sound=true;voiceBusy=performance.now()+550;
    // Full male spoken line unavailable; reuse the existing adult voice excerpt and CC0 nonverbal reaction,
    // matching full Turkish caption. No misleading text-to-speech substitution.
    const clip=e.gender==='f'?'./assets/station-scenery/stink-comedy/disgust-f.mp3':'./assets/station-scenery/stink-comedy/disgust-m.mp3';
    load(clip)?.then(b=>{
      if(!b||active.get(e.key)!==e||speaking.size>=1||!voiceEnabled())return;
      const src=a.createBufferSource(),gain=a.createGain();src.buffer=b;gain.gain.value=.7/(1+(d/9)**2);
      src.connect(gain);gain.connect(gameAudioDestination(a));e.source=src;speaking.add(src);src.onended=()=>{speaking.delete(src);src.disconnect();gain.disconnect();};src.start();
    });
  }
  function draw(now){
    let captionShown=false;
    for(const e of active.values()){
      const rig=e.rig,age=now-e.at;
      if(e.escape){
        const f=stinkEscapeFrame(e,age);
        if(!f||!rig?.parent||!rig.visible)continue;
        // Persist the root transform during the escape: simulation, spatial
        // queries and the walker collider see the same position as the camera.
        const hp=groundAt?.(f.x,f.z);
        if(e.groundOffset===undefined){const originGround=groundAt?.(e.x,e.z);e.groundOffset=Number.isFinite(originGround)?e.y-originGround:null;}
        const y=Number.isFinite(hp)&&Number.isFinite(e.groundOffset)?hp+e.groundOffset:f.y;
        rig.position.copy(rig.parent.worldToLocal(v(f.x,y,f.z)));
        rig.rotation.set(0,age<FLEE.wait?e.yaw:f.yaw,0);
        if(e.collider){e.collider.x=f.x;e.collider.z=f.z;}
        const controller=rig.userData.animationController;
        setAnimation?.(rig,f.run?'run':f.returning?'walk':'idle');
        // Street/parking actors have local mixers; walker mixers are paused by
        // the common shockUntil guard. Advance just once here in all cases.
        const dt=Math.max(0,Math.min(.10,(age-(e.lastFrameAge??age))/1000));e.lastFrameAge=age;
        controller?.mixer?.update(dt);
        const d=Math.hypot(f.x-listener().x,f.z-listener().z);
        const bones=bonesOf(rig);
        if(age<FLEE.wait){
          hold(rig,bones);
          if(bones.head)bones.head.rotateX(-.14*smooth(age/240));
          if(bones.head&&bones.rightarm&&bones.rightforearm&&bones.righthand){
            rig.updateWorldMatrix(true,true);
            const face=bones.head.getWorldPosition(v()),q=rig.getWorldQuaternion(new T.Quaternion());
            const wrist=face.addScaledVector(v(0,0,1).applyQuaternion(q),.13).addScaledVector(v(-1,0,0).applyQuaternion(q),.11);wrist.y-=.07;
            solve(rig,bones.rightarm,bones.rightforearm,bones.righthand,wrist,smooth(age/240),-1,v(-1,-.65,.45));
          }
        }
        if(f.caption&&!captionShown&&d<=32){
          captionShown=true;e.caption??=sprite(stinkLine(e.gender));if(e.caption){e.caption.visible=true;e.caption.position.set(f.x,y+2.03,f.z);e.caption.scale.set(3.4,.71,1);}
          speak(e,d,age);
        }
        // No fall, skull, or impact. Ambient walkers exit safely; service
        // actors wait at the far end and return once the odor expires.
        if(f.fade<1){overlays.push([rig,rig.position.clone(),rig.quaternion.clone(),rig.scale.clone()]);rig.scale.multiplyScalar(Math.max(.02,f.fade));}
        continue;
      }
      const f=stinkFrame(age,e.lethal,e.gender);
      if(!f||!rig?.parent||!rig.visible)continue;
      const distance=Math.hypot(e.x-listener().x,e.z-listener().z);
      if(distance>32)continue;
      const bones=bonesOf(rig);
      overlays.push([rig,rig.position.clone(),rig.quaternion.clone(),rig.scale.clone()]);
      hold(rig,bones);
      rig.position.copy(rig.parent.worldToLocal(v(e.x,e.y,e.z)));
      rig.rotation.set(0,e.yaw,.03*f.shudder);
      if(f.motion)applyStinkCollapseMotion(T,rig,bones,f.motion,groundAt,e.model);
      else {
        if(bones.head)bones.head.rotateX(-.12*f.raise);
        if(bones.spine1)bones.spine1.rotateX(.16*f.raise);
      }
      rig.updateWorldMatrix(true,true);
      if(f.raise>.02&&bones.head&&bones.rightarm&&bones.rightforearm&&bones.righthand){
        const face=bones.head.getWorldPosition(v()),forward=v(0,0,1).applyQuaternion(rig.getWorldQuaternion(new T.Quaternion()));
        const side=v(-1,0,0).applyQuaternion(rig.getWorldQuaternion(new T.Quaternion()));
        const wrist=face.addScaledVector(forward,.13).addScaledVector(side,.11);wrist.y-=.07;
        solve(rig,bones.rightarm,bones.rightforearm,bones.righthand,wrist,f.raise,-1,v(-1,-.65,.45));
      }
      if(f.caption&&!captionShown){
        captionShown=true;
        e.caption??=sprite(stinkLine(e.gender));if(e.caption){e.caption.visible=true;e.caption.position.set(e.x,e.y+2.03,e.z);e.caption.scale.set(3.4,.71,1);}
        speak(e,distance,age);
      }
      if(f.down&&!e.thud){e.thud=true;foley(context(),'hit',1/(1+(distance/9)**2));}
      if(f.down&&e.lethal){
        e.skull??=sprite('skull',true);if(e.skull){e.skull.visible=true;if(bones.head){bones.head.getWorldPosition(e.skull.position);e.skull.position.y+=.53+Math.sin(age*.006)*.06;}else e.skull.position.set(e.x,e.y+.75,e.z);e.skull.scale.setScalar(.48*f.fade);}
      }
    }
  }
  function hidePose(){
    for(const [rig,pos,q,scale] of overlays.reverse()){rig.position.copy(pos);rig.quaternion.copy(q);rig.scale.copy(scale);}
    overlays.length=0;for(const e of active.values()){if(e.caption)e.caption.visible=false;if(e.skull)e.skull.visible=false;}
  }
  return {sync,draw,hidePose,clear(){hidePose();for(const e of [...active.values()])clearEntry(e);for(const src of speaking)try{src.stop();}catch{}speaking.clear();},
    prime(){load('./assets/station-scenery/stink-comedy/disgust-f.mp3');load('./assets/station-scenery/stink-comedy/disgust-m.mp3');},get count(){return active.size;}};
}
