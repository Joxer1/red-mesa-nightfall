import {DESERT_STORIES_CLIPS} from './desert-stories-clips.mjs?v=1';
// Authored micro-stories. These are fixed fictional events, never player-derived dialogue.
const RANGE=17.5, START_RANGE=11, WARM_RANGE=21, MAX_WITNESSES=12;
const PI=Math.PI, clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const finite=n=>Number.isFinite(n);
const goodPoint=p=>p&&finite(p.x)&&finite(p.z)&&Math.abs(p.x)<50000&&Math.abs(p.z)<50000;
const pt=(x,y,z)=>({x,y,z});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const defs=[
  {id:'last-bus',title:'Son Sefer',landmark:'stationStop',offset:[-6.8,-5.2],interest:[2.8,2.8],
    cast:[['Elif','f',['receptionist','camper-f','gas-attendant-f']],['Mert','m',['trucker','camper','yard-worker']]],
    actions:['read','nod','read','point','smile','shrug'],
    marks:[[-.78,-.14],[.80,.26]],from:[[-5.25,-.76],[4.50,-.64]],to:[[3.6,-1.7],[4.1,-1.95]]},
  {id:'wall-knock',title:'Duvarın Arkasındaki Tıkırtı',landmark:'storePosition',offset:[9.6,-4.0],interest:[-2.55,1.6],relative:true,
    cast:[['Efe','m',['yard-worker','trucker','camper']],['Nehir','f',['mechanic-f','gas-attendant-f','receptionist']]],
    actions:['listen','point','shrug','point','knock','smile'],
    marks:[[-.24,.82],[.54,-.70]],from:[[2.20,-4.2],[4.6,.20]],to:[[2.2,3.4],[2.6,3.8]]},
  {id:'door-wind',title:'Rüzgârın Üçüncü Vuruşu',landmark:'entry',offset:[7.2,5.3],interest:[-4.1,-3.0],
    cast:[['Aslı','f',['office-worker','receptionist','gas-attendant-f']],['Ali','m',['camper','trucker','yard-worker']]],
    actions:['listen','point','nod','shrug','knock','smile'],
    marks:[[-.75,.23],[.75,-.26]],from:[[-4.4,-1.25],[4.6,1.48]],to:[[-3.8,-1.5],[-3.1,-1.08]]},
];
const ids=new Set(defs.map(d=>d.id));
export const DESERT_STORY_IDS=Object.freeze([...ids]);
const getClip=(key,voice)=>DESERT_STORIES_CLIPS[key]?.[voice]?.[0];
function timelineFor(d){
  let at=5.70;
  return d.actions.map((gesture,i)=>{
    const who=i%2, [name,voice]=d.cast[who],key='desert_'+d.id+'_'+i;
    const duration=getClip(key,voice)?.duration??5;
    const line={who,key,name,voice,at,duration,gesture};
    at+=duration+(i===1?.83:i===3?.80:.43);
    return line;
  });
}
function rotatePoint(origin, angle, x,z,dy=0){
  const co=Math.cos(angle), si=Math.sin(angle);
  return pt(origin.x+x*co+z*si,(origin.y||0)+dy,origin.z-x*si+z*co);
}
export function planDesertStories(landmarks={}){
  return defs.flatMap(d=>{
    const origin=goodPoint(landmarks[d.landmark])?landmarks[d.landmark]:
      (d.landmark==='entry'&&goodPoint(landmarks.exterior)?rotatePoint(landmarks.exterior,0,0,6):null);
    if(!origin)return [];
    const yaw=d.relative&&finite(landmarks.storeRotation)?landmarks.storeRotation:0;
    const center=rotatePoint(origin,yaw,...d.offset), lines=timelineFor(d);
    const depart=lines.at(-1).at+lines.at(-1).duration+1.40;
    return [{...d,center,yaw,lines,depart,duration:depart+4.90,
      pointOfInterest:rotatePoint(center,yaw,...d.interest,d.id==='last-bus'?.73:d.id==='wall-knock'?1.12:1.90)}];
  });
}
const chooseHeading=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
function easeTravel(t){
  // Middle of walk is nearly linear, softened at the start and arrival.
  t=clamp(t,0,1);
  return t<.13?t*t/(2*.13*.87):t>.87?1-(1-t)**2/(2*.13*.87):(t-.065)/.87;
}
function getPosition(scene,index,elapsed){
  const begin=index*.26;
  const arrive=index===0?4.65:4.98;
  const exit=scene.depart+index*.29;
  let v,a,b,moving=false;
  if(elapsed<arrive){
    a=scene.from[index];b=scene.marks[index];v=easeTravel((elapsed-begin)/(arrive-begin));moving=elapsed>=begin;
  }else if(elapsed>=exit){
    a=scene.marks[index];b=scene.to[index];v=easeTravel((elapsed-exit)/4.20);moving=elapsed<exit+4.20;
  }else{
    a=b=scene.marks[index];v=0;
  }
  const p=rotatePoint(scene.center,scene.yaw,lerp(a[0],b[0],v),lerp(a[1],b[1],v));
  p.moving=moving;
  if(moving)p.yaw=chooseHeading(rotatePoint(scene.center,scene.yaw,...a),rotatePoint(scene.center,scene.yaw,...b));
  return p;
}
function getCurrentLine(scene,elapsed){
  return scene.lines.find(l=>elapsed>=l.at&&elapsed<l.at+l.duration)??null;
}
export function desertStoryFrame(scene,elapsed,index){
  if(!scene||!finite(elapsed)||elapsed<0||elapsed>=scene.duration||!(index===0||index===1))return null;
  const pos=getPosition(scene,index,elapsed), other=getPosition(scene,1-index,elapsed);
  const line=getCurrentLine(scene,elapsed);
  const speaking=line?.who===index, local=line?elapsed-line.at:0;
  const inspecting=line&&['read','listen','knock','point'].includes(line.gesture);
  const fixating=Boolean(inspecting&&(speaking||local>1.0));
  const target=fixating?scene.pointOfInterest:pt(other.x,other.y+1.56,other.z);
  const bodyYaw=pos.yaw??chooseHeading(pos,other);
  const headYaw=pos.moving?0:clamp(angleDelta(bodyYaw,chooseHeading(pos,target)),-.57,.57);
  const headPitch=pos.moving?0:clamp(-Math.atan2(target.y-pos.y-1.55,Math.max(.17,distance(pos,target))),-.33,.52);
  const envelope=line?smooth(local/.44)*smooth((line.duration-local)/.45):0;
  const gesture=pos.moving?'none':speaking?line.gesture:line?'nod':'none';
  const sway=Math.sin(elapsed*1.65+index*.87)*.025;
  return {...pos,yaw:bodyYaw,look:target,gesture,speaking,
    weight:pos.moving?0:envelope*(speaking?1:.32),
    headYaw:headYaw+sway,headPitch:headPitch+(gesture==='nod'?.11*envelope*Math.sin(local*3.1):0),
    headRoll:pos.moving?0:(speaking?.06:-.04)*envelope+sway,
    jaw:speaking?envelope*(.16+.52*Math.abs(Math.sin(local*12.2)+.24*Math.sin(local*5.6))):0};
}
export function readDesertStoryPacket(packet){
  const serial=packet?.serial;
  if(!Number.isSafeInteger(serial)||serial<0||serial>100000)return null;
  const seen=Array.isArray(packet?.seen)?[...new Set(packet.seen.filter(x=>ids.has(x)))].slice(0,ids.size):[];
  const a=packet?.active;
  if(a==null)return {serial,seen,active:null};
  if(!ids.has(a.id)||!finite(a.ageMs)||a.ageMs<0||a.ageMs>95000)return null;
  return {serial,seen,active:{id:a.id,ageMs:a.ageMs}};
}
export function createDesertStories({
  landmarks,createActor=()=>null,disposeActor,setAnimation=()=>{},groundAt,pose=()=>{},placeProp,onScene=()=>{}
}={}){
  const scenes=planDesertStories(landmarks), byId=new Map(scenes.map(s=>[s.id,s]));
  let serial=0,mirrorSerial=-1,active=null,stage=null,clock=0,scanAt=0,lastShown=null;
  let seen=new Set(),finished=new Set();
  function release(){
    if(stage)for(const slot of stage.slots){
      if(!slot?.actor)continue;
      slot.actor.visible=false;
      if(disposeActor)disposeActor(slot.actor);
    }
    stage?.prop?.dispose?.();
    stage=null;
  }
  function hide(){
    if(stage)for(const slot of stage.slots)if(slot?.actor)slot.actor.visible=false;
  }
  function prep(scene){
    if(stage?.scene.id!==scene.id){
      release();
      stage={scene,slots:[null,null],prop:placeProp?.(scene.id,scene.pointOfInterest)??null};
    }
    for(let i=0;i<2;i++)if(!stage.slots[i]){
      const actor=createActor(scene.cast[i][2],i,scene.id);
      if(actor){actor.visible=false;stage.slots[i]={actor,lastClip:null,yaw:null,frame:null};}
    }
    return stage.slots.every(Boolean);
  }
  function present(dt){
    const a=active;
    if(!a||!stage)return;
    const {scene,elapsed}=a;
    for(let i=0;i<2;i++){
      const slot=stage.slots[i];if(!slot)continue;
      const frame=desertStoryFrame(scene,elapsed,i);
      if(!frame){slot.actor.visible=false;slot.frame=null;continue;}
      const y=groundAt?.(frame.x,frame.z);
      const actualY=finite(y)?y:frame.y;
      frame.look={...frame.look,y:frame.look.y+actualY-frame.y};
      const actor=slot.actor;
      actor.visible=true;
      actor.position.set(frame.x,actualY+(actor.userData?.characterGroundOffsetY||0),frame.z);
      if(slot.yaw==null)slot.yaw=frame.yaw;
      else slot.yaw+=angleDelta(slot.yaw,frame.yaw)*(1-Math.exp(-dt*9));
      actor.rotation.y=slot.yaw;slot.frame=frame;
      const clip=frame.moving?'walk':'idle';
      if(clip!==slot.lastClip){slot.lastClip=clip;setAnimation(actor,clip);}
    }
  }
  function close(){
    if(active){
      seen.add(active.scene.id);finished.add(active.scene.id);active=null;serial++;
      onScene(null);
    }
    release();lastShown=null;
  }
  function activate(scene,elapsed=0){
    active={scene,elapsed};seen.add(scene.id);
    if(lastShown!==scene.id){lastShown=scene.id;onScene(scene.id);}
  }
  function readState(){
    if(!active)return null;
    const {scene,elapsed}=active;
    const line=getCurrentLine(scene,elapsed);
    const speakers=[0,1].map(i=>stage?.slots[i]?.actor??null);
    const anchor=i=>{
      const a=speakers[i],p=a?.visible?a.position:null;
      if(!p)return null;
      return pt(p.x,p.y+1.68,p.z);
    };
    const subject=line?anchor(line.who):null;
    const eye=scene.center.y+1.35;
    const focus=subject||pt(scene.center.x,eye,scene.center.z);
    return {id:'desert-story-'+scene.id,sceneId:scene.id,title:scene.title,elapsed,duration:scene.duration,
      x:scene.center.x,z:scene.center.z,center:{...scene.center},focus,pointOfInterest:{...scene.pointOfInterest},
      actors:speakers,range:RANGE,lines:scene.lines.map(l=>({key:l.key,voice:l.voice,name:l.name,at:l.at,anchor:()=>anchor(l.who)}))};
  }
  return {
    tick(dt,witnesses,listener,{guest=false,enabled=true}={}){
      dt=finite(dt)?clamp(dt,0,.25):0;clock+=dt;
      if(!enabled){hide();return;}
      if(active){
        active.elapsed+=dt;
        if(active.elapsed>=active.scene.duration){close();return;}
        if(clock>=scanAt){scanAt=clock+.35;prep(active.scene);}
        present(dt);
        return;
      }
      if(guest||clock<scanAt)return;
      scanAt=clock+.22;
      const people=(Array.isArray(witnesses)?witnesses.slice(0,MAX_WITNESSES):[listener]).filter(goodPoint);
      const possible=scenes.filter(s=>!seen.has(s.id)).map(s=>({
        scene:s,d:people.reduce((min,p)=>Math.min(min,distance(s.center,p)),Infinity)
      })).sort((a,b)=>a.d-b.d)[0];
      if(!possible||possible.d>WARM_RANGE){if(stage)release();return;}
      if(prep(possible.scene)&&possible.d<=START_RANGE){serial++;activate(possible.scene);present(dt);}
    },
    applyPoses(){
      if(stage&&active)for(const slot of stage.slots)
        if(slot?.actor.visible&&slot.frame)pose(slot.actor,slot.frame);
    },
    timeline(listener){
      const current=readState();
      if(!current||!goodPoint(listener))return null;
      const {id,elapsed,x,z,range,lines}=current;
      return {id,elapsed,x,z,range,lines,listener};
    },
    state:readState,
    snapshot(){return {serial,seen:[...seen],active:active?{id:active.scene.id,ageMs:Math.round(active.elapsed*1000)}:null};},
    sync(raw){
      const incoming=readDesertStoryPacket(raw);
      if(!incoming||incoming.serial<mirrorSerial)return false;
      mirrorSerial=incoming.serial;
      seen=new Set(incoming.seen);
      const a=incoming.active, scene=a&&byId.get(a.id);
      if(a&&finished.has(a.id))return true;
      if(!scene||a.ageMs>=scene.duration*1000){
        if(active)close();
        return true;
      }
      const time=a.ageMs/1000;
      if(active?.scene.id===scene.id){
        if(Math.abs(active.elapsed-time)>1.1)active.elapsed=time;
        else if(time>active.elapsed)active.elapsed=time;
      }else{
        if(active)close();
        prep(scene);activate(scene,time);
      }
      return true;
    },
    reset(){if(active)onScene(null);release();clock=0;scanAt=0;serial=0;mirrorSerial=-1;active=null;lastShown=null;seen.clear();finished.clear();},
  };
}
