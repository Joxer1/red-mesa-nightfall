import {ROUTINE_CLIPS} from './desert-routines-clips.mjs?v=1';

export const CAMPERS=Object.freeze([
  Object.freeze({name:'Selin',voice:'f',model:'camper-f',role:'Eski haritaları toplar, merakına yenilir.'}),
  Object.freeze({name:'Mert',voice:'m',model:'camper',role:'Eski kamyon şoförü, kampı ve yön bulmayı üstlenir.'})
]);
const near=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const lerp=(a,b,t)=>a+(b-a)*t;
const unit=t=>Math.max(0,Math.min(1,t));
const blend=t=>{t=unit(t);return t*t*(3-2*t);};
const bearing=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
const at=(p,x,z)=>({x:p.x+x,z:p.z+z});
const mix=(a,b,t)=>({x:lerp(a.x,b.x,t),z:lerp(a.z,b.z,t)});
const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z);
const v=n=>Number.isFinite(n)?n:0;
const DAY_LIMIT=86400;
export function planCampMap(road,blocked=()=>false,grade=()=>0){
  if(!Number.isFinite(road?.z)||!Number.isFinite(road?.width)||road.width<=0)return null;
  const seedX=Number.isFinite(road.approach)?road.approach:0;
  for(const dx of [-13,8,-33,25,-55,47,-80,65]){
    const camp={x:seedX+dx,z:road.z+road.width/2+11};
    const site={camp,junction:at(camp,-2,-5), east:at(camp,8,-5),west:at(camp,-12,-4),
      trail:at(camp,-13,1),brush:at(camp,-18,2),hide:at(camp,-23,4),finish:at(camp,-23,8),
      finds:[at(camp,11,-1),at(camp,-10,1)]};
    const links=[[camp,site.junction],[site.junction,site.east],[site.east,site.finds[0]],
      [site.junction,site.west],[site.west,site.finds[1]],[site.west,site.trail],[site.trail,site.brush],
      [site.brush,site.hide],[site.hide,site.finish]];
    if(links.every(([a,b])=>{
      const count=Math.ceil(near(a,b)/.65);
      for(let i=0;i<=count;i++){
        const p=mix(a,b,i/count),h=grade(p.x,p.z);
        for(const d of [-1,.0,1])if(blocked(p.x+d,p.z)||blocked(p.x,p.z+d)||!Number.isFinite(h))return false;
        if(i&&Math.abs(h-grade(mix(a,b,(i-1)/count).x,mix(a,b,(i-1)/count).z))>.35)return false;
      }
      return true;
    }))return site;
  }
  return null;
}
// Reserve the campsite and thin walking lanes from decorative scenery only;
export function campSceneryClear(map,x,z){
  if(!map)return true;
  const q={x,z};
  if(near(q,map.camp)<4.25||map.finds.some(p=>near(q,p)<2.05))return false;
  const links=[[map.camp,map.junction],[map.junction,map.east],[map.east,map.finds[0]],
    [map.junction,map.west],[map.west,map.finds[1]],[map.west,map.trail],[map.trail,map.brush],[map.brush,map.hide],[map.hide,map.finish]];
  return links.every(([a,b])=>{
    const dx=b.x-a.x,dz=b.z-a.z;
    const t=unit(((x-a.x)*dx+(z-a.z)*dz)/Math.max(.01,dx*dx+dz*dz));
    return near(mix(a,b,t),q)>1.40;
  });
}
const random=(seed,turn,salt)=>{let n=(seed+Math.imul(turn+1,0x9e3779b9)+salt)>>>0;n=Math.imul(n^(n>>>16),0x21f0aaad);n=Math.imul(n^(n>>>15),0x735a2d97);return ((n^(n>>>15))>>>0)/4294967296;};
function talk(name,lead=.42){
  let cursor=lead;
  return Array.from({length:8},(_,i)=>{
    const key='routine_'+name+'_'+i,who=i%2,voice=CAMPERS[who].voice;
    const clip=ROUTINE_CLIPS[key]?.[voice]?.[0];
    if(!clip)return null;
    const line={key,who,voice,name:CAMPERS[who].name,at:cursor,duration:clip.duration};
    cursor+=clip.duration+.46;return line;
  }).filter(Boolean);
}
function phaseBuilder(){
  let cursor=0;const phases=[];
  function add(activity,point,length,extra={}){
    const lines=extra.dialogue?talk(extra.dialogue,extra.lead):[];
    const last=lines.at(-1);
    const span=Math.max(length,last?last.at+last.duration+.7:0);
    phases.push({activity,point,start:cursor,end:cursor+span,duration:span,lines,...extra});
    cursor+=span;
  }
  function walk(from,to,speed=1.35,activity='walk',extra={}){
    add(activity,to,Math.max(1,near(from,to)/speed),{from,...extra});
  }
  return {phases,add,walk};
}
// A room's seed selects discoveries and hunt outcomes. The schedule is independent
// of player distance; viewers only affect local visibility and audibility.
export function createCampDay(map,seed,day){
  const b=phaseBuilder(),{add,walk}=b;
  const branch=random(seed,day,5)<.52?0:1, site=map.finds[branch];
  const waypoint=branch===0?map.east:map.west, found=random(seed,day,83)<.76;
  const hunt=random(seed,day,940)<.75, caught=hunt&&random(seed,day,243)<.61;
  add('pack',map.camp,5,{target:map.junction,dialogue:day%2?'plan_b':'plan_a'});
  walk(map.camp,map.junction);walk(map.junction,waypoint,1.35,'walk',{dialogue:'walk_out'});
  add('notice',waypoint,3,{target:site,dialogue:branch===0?'notice_a':'notice_b'});
  walk(waypoint,site,1.13);
  add('search',site,4,{dialogue:found?(branch===0?'find_a':'find_b'):'empty',found,branch});
  walk(site,waypoint,1.28,'walk',{found,branch});
  if(hunt){
    if(waypoint!==map.west){walk(waypoint,map.junction,1.35,'walk',{found,branch});walk(map.junction,map.west,1.35,'walk',{found,branch});}
    walk(map.west,map.trail,1.13,'walk',{found,branch});
    add('tracks',map.trail,4,{target:map.brush,dialogue:'tracks',rabbit:true,found,branch});
    walk(map.trail,map.brush,.88,'sneak',{target:map.hide,rabbit:true,found,branch});
    walk(map.brush,map.hide,2.65,'chase',{target:map.finish,rabbit:true,found,branch,caught});
    add('hunt-end',map.hide,5,{target:map.finish,dialogue:caught?'caught':'escaped',lead:1.52,caught,found,branch});
    walk(map.hide,map.brush,1.2,'walk',{caught,found,branch});
    walk(map.brush,map.trail,1.3,'walk',{caught,found,branch});
    walk(map.trail,map.west,1.3,'walk',{caught,found,branch});
    walk(map.west,map.junction,1.3,'walk',{caught,found,branch});
  }else walk(waypoint,map.junction,1.3,'walk',{found,branch});
  walk(map.junction,map.camp,1.24,'walk',{caught,found,branch,dialogue:'walk_back'});
  add('light',map.camp,6,{dialogue:'light',caught,found,branch});
  add('rest',map.camp,32+random(seed,day,503)*22,{dialogue:caught?'rest_catch':found?'rest_find':'rest_empty',caught,found,branch});
  add('bank-fire',map.camp,4,{dialogue:'pack',caught,found,branch});
  return b.phases;
}
export function campFrame(map,phase,t){
  const d=unit(t/phase.duration),p=phase.point,gait=phase.from!=null;
  const a=gait?mix(phase.from,p,d):p;
  const moving=gait&&d<1;
  const camp=phase.activity==='rest'||phase.activity==='bank-fire'||phase.activity==='light';
  const target=phase.target??(camp?map.camp:phase.activity==='search'?p:null);
  const heading=gait?bearing(phase.from,p):bearing(p,phase.target??map.junction);
  const sideX=Math.cos(heading),sideZ=-Math.sin(heading);
  const local=phase.lines.find(l=>t>=l.at&&t<l.at+l.duration);
  const grab=phase.activity==='search'&&phase.found&&t>=2.7;
  const loot=phase.found&&(grab||(!camp&&phase.activity!=='search')||phase.activity==='light'&&t<2.1);
  const firstWood=phase.activity==='light'&&t<1.6;
  const actors=CAMPERS.map((_,i)=>{
    // Stable waypoint offsets mean changing activity cannot move the actors.
    const campFactor=gait?lerp(phase.from===map.camp?1:0,p===map.camp?1:0,d):p===map.camp?1:0;
    const isCamp=campFactor>.99;
    const fixed=[lerp([-.61,.61][i],[-.94,.97][i],campFactor),lerp([0,.05][i],[1.06,1.04][i],campFactor)];
    const separation=moving?Math.sin(d*Math.PI)*(i===0?.20:-.19):0;
    const pos=at(a,fixed[0]+sideX*separation,fixed[1]+sideZ*separation);
    const other=at(a,(isCamp?[.97,-.94]:[.61,-.61])[i],isCamp?1.05:0);
    const speaking=local?.who===i;
    const action=phase.activity;
    const resting=camp?
      (action==='rest'?lerp(i===0?.92:0,1,blend(t/.85)):action==='bank-fire'?blend((phase.duration-t)/1.1):i===0?blend(t/.75)*.92:0):0;
    const reach=i===0&&action==='search'&&t>.9&&t<3.30?blend((t-.9)/.55)*blend((3.30-t)/.50):
      i===0&&action==='light'&&t<3.6?blend(t/.45)*blend((3.6-t)/.68):
      i===0&&action==='hunt-end'&&phase.caught&&t<2.25?blend(t/.27)*blend((2.25-t)/.55):0;
    const look=target??(moving?at(pos,Math.sin(heading),Math.cos(heading)):other);
    const face=moving?heading:bearing(pos,look);
    return {pos,look,yaw:face,moving,run:action==='chase',sneak:action==='sneak'||action==='tracks',resting,reach,
      speaking,gesture:speaking?(action==='notice'||action==='tracks'?'point':'talk'):reach?'reach':action==='search'?'inspect':'listen',
      carrying:i===0&&loot?(phase.branch===0?'find-east':'find-west'):i===0&&firstWood?'wood':null,
      gameBag:i===1&&phase.caught&&!(action==='chase'||action==='hunt-end'&&t<1.35||camp&&(phase.activity!=='light'||t>2.1))};
  });
  let rabbit=null;
  if(phase.rabbit){
    const mode=phase.activity==='tracks'?'graze':phase.activity==='sneak'?'alert':'flee';
    let from=at(map.brush,-1.3,.4),to=at(map.hide,-.7,0);
    if(!phase.caught)to=map.finish;
    if(mode==='alert')from=at(from,-.67,.27);
    const pos=mode==='flee'?mix(at(map.brush,-1.97,.67),to,d):mode==='alert'?mix(at(map.brush,-1.3,.4),from,d):at(from,.23*Math.sin(t*.8),.17*Math.sin(t*.5));
    rabbit={pos,mode,yaw:bearing(pos,mode==='flee'||mode==='alert'?to:map.hide)};
  }else if(phase.activity==='hunt-end'&&phase.caught&&t<1.35){
    const pos=at(map.hide,-.7,0);rabbit={pos,mode:'still',yaw:bearing(pos,map.finish)};
  }
  const fire=phase.activity==='light'?blend((t-2.35)/.85):phase.activity==='rest'?1:
    phase.activity==='bank-fire'?blend((phase.duration-t-.8)/1.4):0;
  return {actors,fire,rabbit,deposit:camp&&phase.found&&(phase.activity!=='light'||t>=2.1)?phase.branch:null,line:local??null,discovery:phase.activity==='search'&&phase.found&&!grab?
    {branch:phase.branch,point:phase.point}:null,activity:phase.activity};
}
export function readCampPacket(raw){
  if(!Number.isInteger(raw?.seed)||raw.seed<0||raw.seed>0xffffffff||
    !Number.isSafeInteger(raw?.ageMs)||raw.ageMs<0||raw.ageMs>DAY_LIMIT*1000||
    !Number.isSafeInteger(raw?.day)||raw.day<0||raw.day>50000)return null;
  return {seed:raw.seed,day:raw.day,ageMs:raw.ageMs};
}
export function createCampRoutine({map,makeSeed=()=>Math.floor(Math.random()*4294967296)}={}){
  let seed=0,day=0,age=0,seen=false,phases=null;
  const create=()=>createCampDay(map,seed,day);
  const reset=()=>{seed=makeSeed()>>>0;day=0;age=0;seen=false;phases=null;};
  reset();
  return {
    reset,
    tick(dt,{guest=false,enabled=true}={}){
      if(!map||!enabled||guest&&!seen)return null;
      phases??=create();
      age+=Math.min(1,Math.max(0,v(dt)));
      for(let guard=0;age>=phases.at(-1).end&&guard<5;guard++){
        if(guest){age=phases.at(-1).end-.001;break;}
        age-=phases.at(-1).end;day++;phases=create();
      }
      const phase=phases.find(p=>age>=p.start&&age<p.end);
      if(!phase)return null;
      const t=age-phase.start;
      return {frame:campFrame(map,phase,t),phase,t,id:'camp-'+seed+'-'+day+'-'+phase.activity};
    },
    snapshot(){return map?{seed,day,ageMs:Math.round(age*1000)}:null;},
    sync(raw){
      if(!map)return false;
      const p=readCampPacket(raw);
      if(!p)return false;
      if(!seen||seed!==p.seed){seed=p.seed;day=p.day;age=p.ageMs/1000;seen=true;phases=null;}
      else if(p.day>day){day=p.day;age=p.ageMs/1000;phases=null;}
      else if(p.day===day&&Math.abs(p.ageMs/1000-age)>1.25)age=p.ageMs/1000;
      return true;
    }
  };
}
