import {foley} from './comic-impact.mjs';
// Fictional cartoon odor reactions. Bounded host state; no real gas behavior.
export const STINK=Object.freeze({life:26000,radius:3.5,zoneCap:12,reactionCap:4,fallAt:7200,downAt:7900,retireAt:11700,recoverAt:10000,cooldown:17000});
export const stinkTiming=gender=>gender==='m'?{fallAt:3500,downAt:4200,recoverAt:6300,retireAt:8000}:STINK;
const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const goodPoint=p=>p&&[p.x,p.y,p.z].every(n=>Number.isFinite(n)&&Math.abs(n)<5000);
const safeKey=k=>typeof k==='string'&&k.length>0&&k.length<=180;
export const stinkLine=gender=>gender==='f'?'Ay bu ne lan! Kokudan gözümün feri söndü! Öğğh! Ne yedin sen? Şimdi belanı sikeceğim!':'Ulan bu ne amına koyayım, metan gazı mı yuttun orospu çocuğu?!';
export function createStinkState(){
  const zones=new Map(),reactions=new Map(),cooldowns=new Map();let serial=0,nextCueAt=0;
  function add(key,p,yaw,now){
    if(!safeKey(key)||!goodPoint(p)||!Number.isFinite(now)||!Number.isFinite(yaw)||zones.has(key))return false;
    if(zones.size>=STINK.zoneCap)zones.delete(zones.keys().next().value);
    zones.set(key,{key,x:p.x,y:p.y,z:p.z,yaw,at:now});return true;
  }
  function step(now,entries,{blocked=()=>false,onRetire=()=>{}}={}){
    if(!Number.isFinite(now))return false;
    let changed=false;
    for(const [key,r] of reactions){
      const timing=stinkTiming(r.gender);
      if(now-r.at>=(r.lethal?timing.retireAt:timing.recoverAt)){
        if(r.lethal)onRetire(key);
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
        reactions.set(e.key,{id:++serial,key:e.key,zone:near.key,gender:e.gender,lethal:!!e.lethal,
          x:e.x,y:e.y,z:e.z,yaw:Math.atan2(near.x-e.x,near.z-e.z),at:now});
        changed=true;nextCueAt=now+stinkTiming(e.gender).fallAt+100;break;
      }
    }
    return changed;
  }
  function snapshot(now){
    return {zones:[...zones.values()].map(z=>({...z,age:Math.max(0,now-z.at),at:undefined})),
      reactions:[...reactions.values()].map(r=>({...r,age:Math.max(0,now-r.at),at:undefined}))};
  }
  return {add,step,snapshot,clear(){zones.clear();reactions.clear();cooldowns.clear();serial=0;nextCueAt=0;},get active(){return zones.size>0||reactions.size>0;}};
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
       !['m','f'].includes(r.gender)||!Number.isFinite(r.yaw)||!Number.isFinite(r.age)||r.age<0||r.age>=(r.lethal?stinkTiming(r.gender).retireAt:stinkTiming(r.gender).recoverAt))continue;
    seen.add(r.key);reactions.push({key:r.key,id:r.id,zone:r.zone,gender:r.gender,lethal:r.lethal===true,x:r.x,y:r.y,z:r.z,yaw:r.yaw,age:r.age});
  }
  return {zones,reactions};
}
export function stinkFrame(age,lethal,gender='f'){
  const t=stinkTiming(gender);
  if(age<0||age>=(lethal?t.retireAt:t.recoverAt))return null;
  const fall=smooth((age-t.fallAt)/(t.downAt-t.fallAt))*(lethal?1:1-smooth((age-(t.recoverAt-1250))/950));
  return {raise:smooth(age/280)*(1-smooth((age-t.fallAt)/350)),
    shudder:Math.sin(age*.024)*smooth(age/350)*(1-smooth((age-t.fallAt)/380)),
    fall,caption:age<t.fallAt,down:age>=t.downAt&&fall>.8,
    fade:lethal?1-smooth((age-(t.retireAt-550))/550):1};
}
export function createStinkView(T,{scene,listener,context,voiceEnabled=()=>true,bonesOf,solve,hold,setAnimation,retireVisual=()=>{}}){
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
    if(rig?.userData?.stinkOwner===e.id){
      if(rig.userData.shockUntil===rig.userData.stinkUntil)rig.userData.shockUntil=0;
      delete rig.userData.stinkUntil;delete rig.userData.stinkOwner;
      if(!retire&&e.clip)setAnimation?.(rig,e.clip);
    }
    if(retire&&e.lethal&&rig?.parent)retireVisual(e.key,rig);
    for(const o of [e.caption,e.skull])if(o){o.removeFromParent();o.material.dispose();}
    if(e.source){try{e.source.stop();}catch{}}
    active.delete(e.key);
  }
  function sync(raw,now,entries){
    const data=readStinkPacket(raw),byKey=new Map(entries.map(e=>[e.key,e])),next=new Set(data.reactions.map(r=>r.key));
    for(const e of [...active.values()])if(!next.has(e.key))clearEntry(e,e.lethal&&now-e.at>stinkTiming(e.gender).downAt);
    for(const r of data.reactions){
      let e=active.get(r.key),rig=byKey.get(r.key)?.rig;
      if(e&&e.id!==r.id){clearEntry(e);e=null;}
      if(!e){e={...r,at:now-r.age,rig:null,sound:false,thud:false};active.set(r.key,e);}
      else e.at=now-r.age;
      if(rig&&!e.rig){
        e.rig=rig;e.clip=rig.userData.animationController?.current?.getClip()?.name||null;
        rig.userData.stinkOwner=e.id;setAnimation?.(rig,'idle');
      }
      if(e.rig?.userData.stinkOwner===e.id){
        const end=e.at+(e.lethal?stinkTiming(e.gender).retireAt:stinkTiming(e.gender).recoverAt)+300;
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
      src.connect(gain);gain.connect(a.destination);e.source=src;speaking.add(src);src.onended=()=>{speaking.delete(src);src.disconnect();gain.disconnect();};src.start();
    });
  }
  function draw(now){
    let captionShown=false;
    for(const e of active.values()){
      const rig=e.rig,age=now-e.at,f=stinkFrame(age,e.lethal,e.gender);
      if(!f||!rig?.parent||!rig.visible)continue;
      const distance=Math.hypot(e.x-listener().x,e.z-listener().z);
      if(distance>32)continue;
      const bones=bonesOf(rig);
      overlays.push([rig,rig.position.clone(),rig.quaternion.clone(),rig.scale.clone()]);
      hold(rig,bones);
      rig.position.copy(rig.parent.worldToLocal(v(e.x,e.y,e.z)));
      rig.rotation.y=e.yaw;rig.rotation.z=f.fall*1.57+.035*f.shudder;
      rig.scale.multiplyScalar(Math.max(.02,f.fade));
      if(bones.head)bones.head.rotateX(-.12*f.raise);
      if(bones.spine1)bones.spine1.rotateX(.16*f.raise);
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
        e.skull??=sprite('skull',true);if(e.skull){e.skull.visible=true;e.skull.position.set(e.x,e.y+.9+Math.sin(age*.006)*.09,e.z);e.skull.scale.setScalar(.48*f.fade);}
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
