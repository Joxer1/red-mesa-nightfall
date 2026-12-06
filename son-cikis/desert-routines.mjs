import {campDouseFrame} from './camp-douse.mjs?v=1';
import {campDialogueLines} from './camp-dialogue.mjs?v=2';
import {campRabbitPoints, rabbitMotion, tripMotion, groundTrack, easeTravel, ease} from './camp-motion.mjs?v=1';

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
function baseLinks(map){
  return [[map.camp,map.junction],[map.junction,map.east],[map.east,map.finds[0]],
    [map.junction,map.west],[map.west,map.finds[1]],[map.west,map.trail],
    [map.trail,map.brush],[map.brush,map.hide],[map.hide,map.finish]];
}
const pathLinks=path=>path.slice(1).map((p,i)=>[path[i],p]);
const distanceToLink=(q,a,b)=>{
  const dx=b.x-a.x,dz=b.z-a.z;
  const t=unit(((q.x-a.x)*dx+(q.z-a.z)*dz)/Math.max(.01,dx*dx+dz*dz));
  return near(mix(a,b,t),q);
};
export function planCampMap(road,blocked=()=>false,grade=()=>0,{bounds,reserve=()=>false}={}){
  if(!Number.isFinite(road?.z)||!Number.isFinite(road?.width)||road.width<=0)return null;
  const seedX=Number.isFinite(road.approach)?road.approach:0;
  const safe=(a,b,far=false)=>{
    const count=Math.max(1,Math.ceil(near(a,b)/.65));
    let last=null;
    for(let i=0;i<=count;i++){
      const p=mix(a,b,i/count),h=grade(p.x,p.z);
      if(!Number.isFinite(h)||last!=null&&Math.abs(h-last)>(far?.29:.35))return false;
      last=h;
      if(bounds&&(p.x<bounds.minX+2||p.x>bounds.maxX-2||p.z<bounds.minZ+2||p.z>bounds.maxZ-2))return false;
      for(const d of [-1.07,0,1.07])if(blocked(p.x+d,p.z)||blocked(p.x,p.z+d))return false;
      if(far&&reserve(p.x,p.z))return false;
    }
    return true;
  };
  for(const dx of [-13,8,-33,25,-55,47,-80,65]){
    const camp={x:seedX+dx,z:road.z+road.width/2+11};
    const site={camp,junction:at(camp,-2,-5), east:at(camp,8,-5),west:at(camp,-12,-4),
      trail:at(camp,-13,1),brush:at(camp,-18,2),hide:at(camp,-23,4),finish:at(camp,-23,8),
      finds:[at(camp,11,-1),at(camp,-10,1)]};
    site.tripFrom=mix(site.west,site.trail,.24);site.tripTo=mix(site.west,site.trail,.79);
    site.obstacle=at(mix(site.tripFrom,site.tripTo,.54),-.68,0);
    const lines=baseLinks(site);
    if(!lines.every(([a,b])=>safe(a,b)))continue;
    // The original staging for discoveries, falls, and rabbit interaction is
    // untouched. These surveyed detours leave each branch at its trailhead,
    // choose the furthest safe ridge each side, and come back on foot.
    site.expeditions=[1,-1].map(sign=>{
      const head=sign===1?site.east:site.west,paths=[];
      for(const [bend,rise,span] of [[17,13,84],[24,27,72],[20,38,60],[12,18,51],[16,5,47],[12,25,39]]){
        if(paths.length>=2)break;
        const p=at(camp,sign*bend,rise*.42);
        const q=at(camp,sign*(span*.53),rise*.81);
        const r=at(camp,sign*(span*.76),rise+3);
        const end=at(camp,sign*span,rise+5);
        const outward=[head,p,q,r,end];
        if(pathLinks(outward).every(([a,b])=>safe(a,b,true))&&!paths.some(path=>near(path.at(-1),end)<9))
          paths.push(outward);
      }
      return paths;
    });
    site.footprint=[...lines,...site.expeditions.flat(1).flatMap(pathLinks)];
    return site;
  }
  return null;
}
// Reserve the campsite and all surveyed lanes without claiming the surrounding scenery.
export function campSceneryClear(map,x,z){
  if(!map)return true;
  const q={x,z};
  if(near(q,map.camp)<4.25||map.finds.some(p=>near(q,p)<2.05))return false;
  return (map.footprint||baseLinks(map)).every(([a,b])=>distanceToLink(q,a,b)>1.42);
}
export const CAMP_ACTIVE_RANGE=62;
export function campObserverNear(map,observer,range=CAMP_ACTIVE_RANGE){
  if(!map||!valid(observer)||!Number.isFinite(range)||range<=0)return false;
  return near(observer,map.camp)<range||(map.footprint||baseLinks(map)).some(([a,b])=>distanceToLink(observer,a,b)<range);
}
export function campPhaseNear(phase,time,observer,range){
  if(!phase?.point||!valid(observer))return false;
  const u=unit(time/phase.duration);
  const t=phase.activity==='trip'?tripMotion(time,phase.duration).curve:easeTravel(u);
  const location=phase.from?mix(phase.from,phase.point,t):phase.point;
  return near(location,observer)<range+1.5;
}
const random=(seed,turn,salt)=>{let n=(seed+Math.imul(turn+1,0x9e3779b9)+salt)>>>0;n=Math.imul(n^(n>>>16),0x21f0aaad);n=Math.imul(n^(n>>>15),0x735a2d97);return ((n^(n>>>15))>>>0)/4294967296;};
function phaseBuilder(dialogueFor){
  let cursor=0;const phases=[];
  function add(activity,point,length,extra={}){
    const lines=extra.dialogue?dialogueFor(extra.dialogue,extra.lead):[];
    const last=lines.at(-1);
    const span=extra.fixed?length:Math.max(length,last?last.at+last.duration+.7:0);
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
function traits(seed,day){
  const branch=random(seed,day,5)<.52?0:1,found=random(seed,day,83)<.76;
  const hunt=random(seed,day,940)<.75,caught=hunt&&random(seed,day,243)<.61;
  return {branch,found,hunt,caught,trip:hunt&&random(seed,day,326)<.63,torch:random(seed,day,248)<.72};
}
const CONTEXTS=['plan_a','plan_b','walk_out','walk_back','notice_a','notice_b','find_a','find_b','empty','tracks','caught','escaped',
  'light','rest_catch','rest_find','rest_empty','pack','dark_torch','dark_no_torch','trip','dusk_gather','night_stars','day_map','night_listen'];
const contextIndex=new Map(CONTEXTS.map((key,i)=>[key,i]));
const blankUses=()=>CONTEXTS.map(()=>0);
const normalizedUses=val=>Array.isArray(val)&&val.length===CONTEXTS.length&&val.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=127)?[...val]:null;
export const campProfile=hour=>!Number.isFinite(hour)||hour>=6&&hour<17.25?1:hour>=17.25&&hour<20?2:3;
const CAMP_EPISODES={
  1:[
    {key:'map-mark',items:['map','compass'],motions:['read','point'],time:9,notice:'Selin ve Mert haritada yeni bir rota işaretliyor.'},
    {key:'trail-repair',items:[null,'tool'],motions:['wait','repair'],time:8,notice:'Mert, Selin’in gevşeyen çanta tokasını onarıyor.'},
    {key:'water-stop',items:['cup','cup'],motions:['drink','drink'],time:8,notice:'Selin ve Mert patikada su molası veriyor.'}
  ],
  2:[
    {key:'tent-check',items:['tool','rope'],motions:['repair','pull'],time:8,notice:'Rüzgâr çıkınca Selin ve Mert çadırın ipini geriyor.'},
    {key:'supply-share',items:['cup','flask'],motions:['drink','pour'],time:9,notice:'Mert termosunu açıp Selin’le sıcak içecek paylaşıyor.'},
    {key:'lamp-check',items:['lamp','tool'],motions:['inspect','repair'],time:9,notice:'Karanlık basmadan kamp fenerinin temasını düzeltiyorlar.'}
  ],
  3:[
    {key:'night-signal',items:['lamp',null],motions:['signal','look'],time:9,notice:'Selin uzaktaki ışığa karşılık vermek için feneri kaldırıyor.'},
    {key:'star-map',items:['map','compass'],motions:['read','sky'],time:10,notice:'Mert pusulayla yönü bulurken Selin yıldızları haritaya işaretliyor.'},
    {key:'night-watch',items:[null,'lamp'],motions:['look','signal'],time:9,notice:'Kamptan gelen sese bu kez Mert fenerle bakıyor.'}
  ]
};
function episodePose(episode,index,t){
  if(!episode)return null;
  const motion=episode.motions[index],item=episode.items[index];
  const lag=motion==='drink'&&index===1?1.05:index*.36;
  const beat=ease((t-.42-lag)/.92)*ease((episode.time-t)/1.15);
  const wave=Math.sin(t*4.3+index*.7);
  const poses={
    read:[.22,.95,.42],point:[-.28,1.18,.54],repair:[.27,.67,.49],
    wait:[-.18,.96,.38],drink:[.09,1.40,.28],pull:[-.25,.79,.58],
    pour:[-.22,1.12,.44],inspect:[.23,1.17,.45],
    signal:[.38,1.45+wave*.10,.39],look:[-.22,1.47,.13],sky:[-.23,1.57,.30]
  };
  return {item,motion,target:poses[motion],weight:beat};
}
export function createCampDay(map,seed,day,{surveyMode=0,profile=1,used=blankUses()}={}){
  const b=phaseBuilder((context,lead)=>campDialogueLines(context,{seed,lead,occurrence:used[contextIndex.get(context)]??0})),{add,walk}=b;
  const {branch,found,hunt,caught,trip,torch}=traits(seed,day),site=map.finds[branch];
  const packStow=found&&hunt;
  const waypoint=branch===0?map.east:map.west;
  const pool=CAMP_EPISODES[profile]??CAMP_EPISODES[1];
  const select=(day+Math.floor(random(seed,0,777)*pool.length))%pool.length;
  function episode(point,offset,extra={}){
    const story=pool[(select+offset)%pool.length];
    add(story.key,point,story.time,{...extra,episode:story});
  }
  const survey=(point,here=waypoint)=>add('survey',here,17,{target:point,fixed:true,dialogue:surveyMode===2?'dark_torch':surveyMode===1?'dark_no_torch':null,lead:1.02});
  function expedition(branch,extra={},short=false){
    const paths=map.expeditions?.[branch];
    if(!paths?.length)return;
    const route=paths[(day+Math.floor(random(seed,day,129)*paths.length))%paths.length];
    const points=short?route.slice(0,3):route;
    for(let i=1;i<points.length;i++)walk(points[i-1],points[i],short?1.14:1.36,'walk',{...extra,expedition:true});
    episode(points.at(-1),2,{...extra,target:points.at(-2),expedition:true});
    for(let i=points.length-1;i>0;i--)walk(points[i],points[i-1],short?1.14:1.32,'walk',{...extra,expedition:true});
  }
  const finish=()=>{
    const detach=b.phases.findIndex(p=>p.activity==='tracks');
    return b.phases.map((p,index)=>({...p,index,torch,backgroundHare:detach>=0&&index<detach}));
  };
  if(profile===2){
    // At dusk they work: gather a stick away from the shop, bring it home,
    // set it down and tend the fire. No rabbit chase, no reused daytime scene.
    const homeward=branch===0?map.east:map.west;
    add('dusk-prep',map.camp,4,{target:map.junction});
    episode(map.camp,0);
    walk(map.camp,map.junction,1.11);walk(map.junction,homeward,1.11);
    survey(site);
    if(random(seed,day,772)>.42)expedition(branch,{},true);
    walk(homeward,site,1.04);
    add('gather',site,7,{target:site,found:true,branch,wood:true,dialogue:'dusk_gather',lead:1.5});
    const bundled={found:true,branch,wood:true};
    walk(site,homeward,1.11,'walk',bundled);walk(homeward,map.junction,1.12,'walk',bundled);
    walk(map.junction,map.camp,1.0,'walk',bundled);
    episode(map.camp,1,bundled);
    add('light',map.camp,7,{...bundled});
    add('rest',map.camp,40+random(seed,day,602)*29,{...bundled,dialogue:'rest_find'});
    add('bank-fire',map.camp,5,bundled);
    return finish();
  }
  if(profile===3){
    // After dark they stay near camp and listen, or choose the open ridge.
    // The station's ambient moon/fire, not a magic extra beam, guides the
    // route on supplies that didn't include a torch.
    add('night-pause',map.camp,4,{target:map.junction});
    walk(map.camp,map.junction,.87);
    if(random(seed,day,708)>.44)walk(map.junction,waypoint,.93);
    const point=b.phases.at(-1).point;
    survey(point===map.junction?map.camp:site,point);
    add('night-listen',point,12,{target:point===map.junction?map.camp:site,dialogue:'night_listen',lead:1.7});
    episode(point,0);
    if(point!==map.junction)walk(point,map.junction,.95);
    walk(map.junction,map.camp,.95);
    episode(map.camp,1);
    add('light',map.camp,7);
    add('stargaze',map.camp,48+random(seed,day,604)*27,{dialogue:'night_stars',lead:3.25});
    add('bank-fire',map.camp,5);
    return finish();
  }
  add('pack',map.camp,5,{target:map.junction,dialogue:day%2?'plan_b':'plan_a'});
  walk(map.camp,map.junction);
  episode(map.junction,0);
  if(random(seed,day,565)>.35)add('chart',map.junction,5,{target:branch===0?map.east:map.west,dialogue:'day_map',lead:.95});
  walk(map.junction,waypoint,1.35,'walk',{dialogue:'walk_out'});
  add('notice',waypoint,4,{target:site,dialogue:branch===0?'notice_a':'notice_b'});
  survey(site);
  walk(waypoint,site,1.13);
  add('search',site,5,{dialogue:found?(branch===0?'find_a':'find_b'):'empty',found,branch,lead:1.00});
  walk(site,waypoint,1.28,'walk',{found,branch});
  episode(waypoint,1,{found,branch});
  expedition(branch,{found,branch});
  if(hunt){
    if(waypoint!==map.west){
      walk(waypoint,map.junction,1.35,'walk',{found,branch});walk(map.junction,map.west,1.35,'walk',{found,branch});
    }
    if(trip){
      walk(map.west,map.tripFrom,.95,'walk',{found,branch});
      add('trip',map.tripTo,2.12,{from:map.tripFrom,found,branch});
      add('recover',map.tripTo,2.3,{target:map.obstacle,dialogue:'trip',found,branch,lead:.12});
      walk(map.tripTo,map.trail,1.13,'walk',{found,branch});
    }else walk(map.west,map.trail,1.13,'walk',{found,branch});
    if(packStow)add('stow',map.trail,1.8,{target:map.brush,found,branch});
    add('tracks',map.trail,5.3,{target:map.brush,dialogue:'tracks',rabbit:true,found,branch,packStow});
    walk(map.trail,map.brush,.88,'sneak',{target:map.hide,rabbit:true,found,branch,packStow});
    add('chase',map.hide,3.20,{from:map.brush,target:map.finish,rabbit:true,found,branch,caught,packStow});
    add('hunt-end',map.hide,6,{target:map.finish,dialogue:caught?'caught':'escaped',lead:caught?2.65:1.6,caught,found,branch,packStow});
    walk(map.hide,map.brush,1.2,'walk',{caught,found,branch,packStow});
    walk(map.brush,map.trail,1.3,'walk',{caught,found,branch,packStow});
    walk(map.trail,map.west,1.3,'walk',{caught,found,branch,packStow});
    walk(map.west,map.junction,1.3,'walk',{caught,found,branch,packStow});
  }else walk(waypoint,map.junction,1.3,'walk',{found,branch});
  walk(map.junction,map.camp,1.24,'walk',{caught,found,branch,packStow,dialogue:'walk_back'});
  add('light',map.camp,7,{dialogue:'light',caught,found,branch});
  add('rest',map.camp,34+random(seed,day,503)*23,{dialogue:caught?'rest_catch':found?'rest_find':'rest_empty',caught,found,branch});
  add('bank-fire',map.camp,5,{dialogue:'pack',caught,found,branch});
  return finish();
}
const campSeats=[[-.94,1.06],[.97,1.04]], wideFeet=[[-.61,0],[.61,.05]];
export function campDiscoveryPoint(point){return at(point,-.45,.35);}
export function campStashPoint(map){return at(map.camp,-1.25,.34);}
export function campRabbitStash(map){return at(map.camp,1.63,.43);}
export function campFrame(map,phase,t,{dark=false,sampleActors=true}={}){
  const u=unit(t/phase.duration),p=phase.point,gait=phase.from!=null,action=phase.activity;
  const trip=action==='trip'?tripMotion(t,phase.duration):null;
  const d=trip?trip.curve:easeTravel(u),a=gait?mix(phase.from,p,d):p;
  const moving=gait&&u<1;
  const douse=action==='bank-fire'?campDouseFrame(t):null;
  const camp=['rest','stargaze','bank-fire','light'].includes(action), searching=action==='search'||action==='gather';
  let rabbit=rabbitMotion(map,action,t,phase.duration,phase.caught);
  if(!rabbit&&phase.backgroundHare)rabbit=rabbitMotion(map,'tracks',0,3,false);
  if(action==='bank-fire'&&phase.caught)rabbit=rabbitMotion(map,'release',t,phase.duration,true);
  const hunt=action==='hunt-end'&&phase.caught,catchIn=hunt?ease((t-.26)/.61)*ease((2.40-t)/1.35):0;
  const catchLift=hunt?ease((t-1.02)/1.35):1;
  const grab=searching?ease((t-1.30)/1.45):1;
  const deposit=action==='light'?ease((t-1.80)/1.01):camp?1:0;
  const line=phase.lines.find(l=>t>=l.at&&t<l.at+l.duration)??null;
  const heading=gait?bearing(phase.from,p):bearing(p,phase.target??map.junction);
  const pitchSpot=at(map.camp,-.14,.65);
  const actors=sampleActors?CAMPERS.map((_,i)=>{
    const campFactor=gait?lerp(phase.from===map.camp?1:0,p===map.camp?1:0,d):p===map.camp?1:0;
    const startOff=phase.from===map.camp?campSeats[i]:wideFeet[i],endOff=p===map.camp?campSeats[i]:wideFeet[i];
    // Root and planted feet use the same per-actor lane, including the
    // flare out from the trail to the two logs.
    const from=gait?at(phase.from,...startOff):null,to=at(p,...endOff);
    const pos=gait?mix(from,to,d):to;
    const travelYaw=gait?bearing(from,to):heading;
    const scene=episodePose(phase.episode,i,t);
    const other=at(a,lerp(wideFeet[1-i][0],campSeats[1-i][0],campFactor),lerp(wideFeet[1-i][1],campSeats[1-i][1],campFactor));
    const speaking=line?.who===i;
    let resting=0;
    if(action==='light')resting=ease((t-(i===0?4.1:3.45))/1.12);
    if(action==='rest'||action==='stargaze')resting=1;
    if(action==='bank-fire')resting=1-ease((t-(i===0?.42:.75))/1.1);
    const armReach=i===0&&searching&&phase.found?ease((t-.35)/.75)*ease((3.02-t)/1.21):
      i===0&&action==='light'?ease((t-.46)/.66)*ease((4.2-t)/.94):
      i===0&&hunt?catchIn:0;
    const stance=action==='light'?ease((t-.49)/.69)*ease((4.2-t)/.85):
      i===0&&douse?douse.grab*(1-douse.lift)*.60:0;
    const lit=dark&&phase.torch&&!camp&&!['pack','tracks','sneak','chase','hunt-end','trip'].includes(action)&&i===0;
    const darkSearch=dark&&!phase.torch&&['notice','survey','search','gather','night-listen','recover'].includes(action);
    let look=gait?at(pos,Math.sin(travelYaw)*2.3,Math.cos(travelYaw)*2.3):other, lookHeight=1.43;
    if(scene){lookHeight=['sky','signal','look'].includes(scene.motion)?2.35:1.05;}
    if(!gait&&phase.target&&!['pack'].includes(action)){look=phase.target;lookHeight=1.04;}
    if(searching){look=campDiscoveryPoint(p);lookHeight=.11;}
    if(rabbit&&['tracks','sneak','chase','hunt-end'].includes(action)){look=rabbit.pos;lookHeight=.20;}
    if(camp&&!speaking){look=action==='light'?pitchSpot:map.camp;lookHeight=.27;}
    if(action==='night-listen'&&!speaking){look=at(p,i===0?-2.2:1.6,1.8);lookHeight=.72;}
    if(action==='stargaze'&&(!speaking||Math.sin(t*.65)>.25)){
      look=at(map.camp,-2.4+3.8*i,-5.1);lookHeight=5.8;
    }
    if((action==='recover'||(!gait&&action!=='notice'&&action!=='survey'&&action!=='search'&&action!=='gather'&&action!=='chart'&&action!=='stargaze'&&speaking&&armReach<.1))&&t>.55){
      look=other;lookHeight=camp?1.12:1.47;
    }
    if(darkSearch&&action==='survey'&&i===1){look=phase.target;lookHeight=1.8;}
    if(trip?.hit&&i===0){look=map.obstacle;lookHeight=.12;}
    const face=gait?travelYaw:bearing(pos,armReach>.1?look:camp?map.camp:look);
    const feet=gait?[-1,1].map(side=>groundTrack(from,to,d,side,{run:action==='chase',slow:action==='sneak'})):null;
    return {pos,look,lookHeight,yaw:face,moving,run:action==='chase',sneak:action==='sneak'||action==='tracks',resting,
      reach:armReach,crouch:Math.max(armReach*.89,i===0?stance:0),stance,trip:i===0?trip:null,companionTrip:i===1?trip:null,
      feet,gaitProgress:gait?d:0,walkMeters:gait?near(from,to)*d:0,
      plantWeight:gait?ease(t/.28)*ease((phase.duration-t)/.26):0,speaking,scene,
      gesture:trip?'startle':lit?'listen':speaking?(['notice','tracks','chart','stargaze'].includes(action)?'point':'talk'):armReach?'reach':searching?'inspect':'listen',
      lamp:lit&&!scene?1:0,darkSearch,catchLift,
      carrying:i===0&&phase.found&&!scene&&(!searching||t>=1.30)&&deposit<1?(phase.wood?'wood':phase.branch===0?'find-east':'find-west'):null,
      carryProgress:searching?grab:1-deposit,stowed:action==='stow'?ease((t-.18)/1.46):phase.packStow?(action==='light'?1-ease(t/1.43):1):0,
      gameBag:i===0&&phase.caught&&action!=='chase'&&(hunt?t>=1.02:!camp||action==='light'&&t<3.55),
      gameCarry:action==='light'?1-ease((t-2.35)/1.2):catchLift};
  }):[];
  const fire=action==='light'?ease((t-2.86)/.94):(action==='rest'||action==='stargaze')?1:douse?.fire||0;
  return {actors,fire,douse,rabbit,episode:phase.episode?.notice??null,deposit:camp&&phase.found&&deposit>=1?phase.wood?'wood':phase.branch:null,line,activity:action,
    gameAtCamp:camp&&phase.caught&&action!=='bank-fire'&&(action!=='light'||t>=3.55),
    discovery:searching&&phase.found&&grab<1?{branch:phase.branch,wood:phase.wood,point:p,mix:grab}:null};
}
export const campDark=hour=>Number.isFinite(hour)&&(hour>=19.5||hour<6.25);
export function readCampPacket(raw){
  if(!Number.isInteger(raw?.seed)||raw.seed<0||raw.seed>0xffffffff||
    !Number.isSafeInteger(raw?.ageMs)||raw.ageMs<0||raw.ageMs>DAY_LIMIT*1000||
    !Number.isSafeInteger(raw?.day)||raw.day<0||raw.day>50000)return null;
  const mode=raw.mode??0;
  const profile=raw.profile??1,used=raw.used==null?blankUses():normalizedUses(raw.used);
  if(!Number.isInteger(mode)||mode<0||mode>3||!Number.isInteger(profile)||profile<1||profile>3||!used)return null;
  if(raw.active!=null&&typeof raw.active!=='boolean')return null;
  return {seed:raw.seed,day:raw.day,ageMs:raw.ageMs,mode,profile,used,dark:raw.dark===true,active:raw.active!==false};
}
export function createCampRoutine({map,makeSeed=()=>Math.floor(Math.random()*4294967296)}={}){
  let seed=0,day=0,age=0,seen=false,phases=null,dark=false,mode=0,profile=0,active=false,used=blankUses();
  const create=()=>createCampDay(map,seed,day,{surveyMode:mode,profile,used});
  const reset=()=>{seed=makeSeed()>>>0;day=0;age=0;seen=false;phases=null;dark=false;mode=0;profile=0;active=false;used=blankUses();};
  reset();
  return {
    reset,
    tick(dt,{guest=false,enabled=true,observed=true,sample=true,hour}={}){
      if(!map||guest&&!seen)return null;
      if(!guest)active=Boolean(enabled&&observed);
      if(!enabled||!active)return null;
      if(!guest){dark=campDark(hour);profile||=campProfile(hour);}
      phases??=create();
      age+=Math.min(1,Math.max(0,v(dt)));
      for(let guard=0;age>=phases.at(-1).end&&guard<5;guard++){
        if(guest){age=phases.at(-1).end-.001;break;}
        age-=phases.at(-1).end;
        for(const p of phases){
          const i=contextIndex.get(p.dialogue);
          if(i!==undefined&&p.lines.length)used[i]=Math.min(127,used[i]+1);
        }
        day++;mode=0;profile=campProfile(hour);phases=create();
      }
      let phase=phases.find(p=>age>=p.start&&age<p.end);
      if(!phase)return null;
      if(!guest&&!mode&&phase.activity==='survey'){
        mode=dark?(phase.torch?2:1):3;
        phases=create();phase=phases[phase.index];
      }
      const t=age-phase.start;
      const shouldSample=typeof sample==='function'?sample(phase,t):sample;
      return {frame:shouldSample?campFrame(map,phase,t,{dark:phase.activity==='survey'&&mode?mode!==3:dark,sampleActors:shouldSample!=='props'}):null,
        phase,next:phases[phase.index+1]??null,t,age,id:'camp-'+seed+'-'+day+'-'+phase.index+'-'+phase.activity};
    },
    snapshot(){return map&&profile?{seed,day,ageMs:Math.round(age*1000),mode,profile,used:[...used],dark,active}:null;},
    sync(raw){
      if(!map)return false;
      const p=readCampPacket(raw);
      if(!p)return false;
      if(!seen||seed!==p.seed||p.day>day){
        seed=p.seed;day=p.day;age=p.ageMs/1000;seen=true;phases=null;mode=p.mode;profile=p.profile;used=p.used;dark=p.dark;
      }else if(p.day===day){
        if(profile!==p.profile||(mode===0&&p.mode!==0)){profile=p.profile;mode=p.mode;used=p.used;phases=null;}
        dark=p.dark;
        // Soft phase prediction remains local only within a few lost packets.
        const delta=p.ageMs/1000-age;
        if(Math.abs(delta)>.44)age=p.ageMs/1000;
        else age+=Math.max(-.065,Math.min(.065,delta*.26));
        if(!p.active||!active)age=p.ageMs/1000;
      }else return false;
      active=p.active;
      return true;
    }
  };
}
