const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z);
const point=(x,z)=>({x,z});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(v,min,max)=>Math.min(Math.max(v,min),max);
const difference=(a,b)=>({x:b.x-a.x,z:b.z-a.z});
const roundDistance=n=>n>=1000?(n/1000).toFixed(1).replace('.',',')+' km':Math.round(n/5)*5+' m';

function accessFor(p,road,mode,away){
  // Each access is ordered from plot toward asphalt. At the station either
  // driveway can be used; the most direct connection wins.
  const candidates=(p.access||[]).filter(a=>Array.isArray(a)&&a.length&&a.every(valid));
  if(candidates.length){
    const best=candidates.reduce((a,b)=>dist(p,a[0])+Math.abs(away.x-a.at(-1).x)<=dist(p,b[0])+Math.abs(away.x-b.at(-1).x)?a:b);
    return best.map(q=>point(q.x,q.z));
  }
  const side=p.z>=road.z?1:-1,half=(road.width||8)*.5;
  const x=clamp(p.x,road.west+2,road.east-2);
  const edge=mode==='vehicle'?half+.6:half+1.8;
  return [point(x,road.z+side*edge)];
}
export function planWorldMapRoute(origin,destination,road,{mode='walk',originAccess}={}){
  if(!valid(origin)||!valid(destination))return null;
  const target=mode==='vehicle'&&valid(destination.vehicle)?{...destination,...destination.vehicle}:destination;
  const start={...origin,access:originAccess},highway=[road?.west,road?.east,road?.z].every(Number.isFinite)&&road.east-road.west>4;
  const path=[],segments=[];
  function add(x,roadSegment=false){
    const p=point(x.x,x.z),before=path.at(-1);
    if(before&&dist(before,p)<.3)return;
    path.push(p);
    if(before)segments.push({a:before,b:p,length:dist(before,p),road:roadSegment});
  }
  add(start);
  if(highway&&(Math.abs(target.x-start.x)>(mode==='vehicle'?22:33)||Math.abs(target.z-start.z)>36)){
    const source=accessFor(start,road,mode,target),end=accessFor(target,road,mode,start);
    const a=source.at(-1),b=end.at(-1),dir=Math.sign(b.x-a.x)||1,half=(road.width||8)*.5;
    const fromSide=start.z>=road.z?1:-1,toSide=target.z>=road.z?1:-1;
    const onRoad=mode==='vehicle'&&start.x>=road.west&&start.x<=road.east&&Math.abs(start.z-road.z)<half;
    const lane=mode==='vehicle'?road.z+dir*half*.48:road.z+fromSide*(half+1.8);
    if(mode==='vehicle'){
      if(!onRoad){
        for(const p of source)add(p);
        add(point(a.x,lane));
      }
      add(point(b.x,lane),true);
      for(let i=end.length-1;i>=0;i--)add(end[i]);
    }else{
      for(const p of source)add(p);
      add(point(a.x,lane));
      // Route crossings use the authored zebra when it is reasonably nearby.
      const zebra=road.crossing?.x,cross=Number.isFinite(zebra)&&Math.abs(zebra-a.x)+Math.abs(zebra-b.x)<Math.abs(a.x-b.x)+34?zebra:b.x;
      if(fromSide!==toSide){
        add(point(cross,lane),true);add(point(cross,road.z+toSide*(half+1.8)));
        add(point(b.x,road.z+toSide*(half+1.8)),true);
      }else add(point(b.x,lane),true);
      for(let i=end.length-1;i>=0;i--)add(end[i]);
    }
  }
  add(target);
  let total=0;
  for(const s of segments){s.start=total;total+=s.length;}
  return {path,segments,total,target,mode};
}

export function worldMapRouteProgress(route,p,previous=0){
  if(!route||!valid(p)||!route.segments.length)return {remaining:0,progress:0,offset:0,index:0};
  let best=null;
  for(let i=0;i<route.segments.length;i++){
    const s=route.segments[i],u=difference(s.a,s.b);
    if(s.start+s.length<previous-16)continue;
    const f=clamp(((p.x-s.a.x)*u.x+(p.z-s.a.z)*u.z)/(s.length*s.length),0,1);
    const d=dist(p,point(s.a.x+f*u.x,s.a.z+f*u.z));
    const progress=s.start+f*s.length;
    // A self-near turnaround must not jump the route forward while still on
    // the earlier lane or the other side of a turn.
    const score=d+Math.max(0,progress-previous-18)*.064;
    if(!best||score<best.score)best={score,progress,index:i,offset:d};
  }
  if(!best)best={index:route.segments.length-1,offset:dist(p,route.target),progress:previous};
  const progress=Math.max(previous,best.progress);
  const index=route.segments.findIndex(s=>s.start+s.length>=progress-.01);
  return {progress,remaining:Math.max(0,route.total-progress),offset:best.offset,index:index<0?best.index:index};
}
export function worldMapDirections(route,tracker,p){
  if(!route?.segments.length)return {cue:'arrive',text:'Hedefine vardın.',leg:0};
  const {index,progress}=tracker,seg=route.segments[index];
  if(!seg)return {cue:'forward',text:'Düz devam et.',leg:index};
  const direction=difference(seg.a,seg.b),ahead=route.segments[index+1];
  const gap=Math.max(0,seg.start+seg.length-progress);
  if(route.mode==='vehicle'&&gap>28&&Number.isFinite(p?.heading)&&p.speed>.8){
    const vx=-Math.sin(p.heading),vz=-Math.cos(p.heading);
    if((vx*direction.x+vz*direction.z)/seg.length<-.83&&tracker.offset<9)
      return {cue:'u-turn',text:'Müsait bir yerde geri dön.',leg:index};
  }
  if(ahead){
    const after=difference(ahead.a,ahead.b);
    const turn=Math.atan2(direction.x*after.z-direction.z*after.x,direction.x*after.x+direction.z*after.z);
    const abs=Math.abs(turn),max=route.mode==='vehicle'?54:24;
    if(abs>2.64&&gap<max)return {cue:'u-turn',text:'Müsait bir yerde geri dön.',leg:index};
    if(abs>.48&&gap<max){
      const now=gap<(route.mode==='vehicle'?13:6),side=turn>0?'right':'left',word=turn>0?'sağa':'sola';
      return {cue:now?side:side+'-ahead',text:now?(turn>0?'Sağa dön.':'Sola dön.'):roundDistance(gap)+' sonra '+word+' dön.',leg:index};
    }
  }
  return {cue:'forward',text:'Düz devam et.',leg:index};
}
export const worldMapDistanceText=roundDistance;
