import {createZebraGag,readImpact} from './zebra-incident.mjs?v=masteraudio1';
const finitePoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
const norm=p=>({x:p.x,z:p.z});
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const IDLE='idle',WALK='walk',BUS='bus';
const END=new Set(['finished','complete','done']);
const activePose=p=>p&&['board','onboard','alight'].includes(p.stage)&&finitePoint(p);
const modeValid=m=>[IDLE,WALK,BUS].includes(m);
const directionValid=d=>d==='home'||d==='station';
const bound=p=>finitePoint(p)&&Math.abs(p.x)<4096&&Math.abs(p.z)<4096;
const poseCopy=p=>({x:p.x,y:Number.isFinite(p.y)?p.y:0,z:p.z,yaw:Number.isFinite(p.yaw)?p.yaw:0});
const pointsOf=pts=>pts.filter(finitePoint).map(norm);

// Static low-resolution walking itinerary; run once per connection, cache the
// result, then let every NPC use inexpensive distance-driven pose sampling.
export function planFootLink(from,to,{clear=()=>true,allowed=()=>true,step=1.65}={}){
  if(!finitePoint(from)||!finitePoint(to))return null;
  const direct=(a,b)=>{
    if(!clear(a,b))return false;
    const n=Math.max(1,Math.ceil(gap(a,b)/.75));
    for(let i=0;i<=n;i++)if(!allowed({x:a.x+(b.x-a.x)*i/n,z:a.z+(b.z-a.z)*i/n}))return false;
    return true;
  };
  if(direct(from,to))return [norm(to)];
  const margin=12,loX=Math.min(from.x,to.x)-margin,loZ=Math.min(from.z,to.z)-margin,hiX=Math.max(from.x,to.x)+margin,hiZ=Math.max(from.z,to.z)+margin;
  const w=Math.ceil((hiX-loX)/step)+1,h=Math.ceil((hiZ-loZ)/step)+1;
  if(w*h>6200)return null;
  const g=new Float64Array(w*h);g.fill(Infinity);const prev=new Int32Array(w*h);prev.fill(-1);
  const closed=new Uint8Array(w*h),heap=[];
  function push(n){
    let i=heap.push(n)-1;
    while(i>0){const p=(i-1)>>1;if(heap[p].f<=n.f)break;heap[i]=heap[p];i=p;}
    heap[i]=n;
  }
  function pop(){
    const first=heap[0],v=heap.pop();if(!heap.length)return first;
    let i=0;while(i*2+1<heap.length){let n=i*2+1;if(n+1<heap.length&&heap[n+1].f<heap[n].f)n++;if(heap[n].f>=v.f)break;heap[i]=heap[n];i=n;}
    heap[i]=v;return first;
  }
  const cell=(x,z)=>({x:loX+x*step,z:loZ+z*step});
  const gridPoint=id=>cell(id%w,Math.floor(id/w));
  const fx=Math.round((from.x-loX)/step),fz=Math.round((from.z-loZ)/step);
  for(let z=fz-2;z<=fz+2;z++)for(let x=fx-2;x<=fx+2;x++){
    if(x<0||z<0||x>=w||z>=h)continue;
    const p=cell(x,z);if(!direct(from,p))continue;
    const id=z*w+x,gapFrom=gap(from,p);g[id]=gapFrom;push({id,f:gapFrom+gap(p,to)});
  }
  let work=0;
  while(heap.length&&work++<2400){
    const {id}=pop();if(closed[id])continue;closed[id]=1;
    const a=gridPoint(id);
    if(gap(a,to)<step*2.65&&direct(a,to)){
      const path=[norm(to)];let i=id;while(i>=0){path.push(gridPoint(i));i=prev[i];}
      path.reverse();const simple=[];let cur=from,j=0;
      while(j<path.length){
        let n=path.length-1;while(n>j&&!direct(cur,path[n]))n--;
        simple.push(path[n]);cur=path[n];j=n+1;
      }
      return simple;
    }
    const ix=id%w,iz=Math.floor(id/w);
    for(let x=ix-1;x<=ix+1;x++)for(let z=iz-1;z<=iz+1;z++){
      if(x<0||z<0||x>=w||z>=h||(x===ix&&z===iz))continue;
      const k=z*w+x;if(closed[k])continue;
      const b=cell(x,z),next=g[id]+gap(a,b);
      if(next>=g[k]||!direct(a,b))continue;
      g[k]=next;prev[k]=id;push({id:k,f:next+gap(b,to)});
    }
  }
  return null;
}

export function createShopperFootRoutes({road,crossing,market,clear=()=>true}={}){
  const near=crossing?.near,far=crossing?.far;
  if(!finitePoint(near)||!finitePoint(far)||!finitePoint(market)||!road)return null;
  const cache=new Map(),seam=road.z;
  const sideOf=p=>p.z<seam?'near':'far';
  const exterior=(a,b)=>{
    const side=sideOf(a),key=[a.x,a.z,b.x,b.z].map(n=>n.toFixed(2)).join('/');
    if(cache.has(key))return cache.get(key);
    const result=planFootLink(a,b,{clear,allowed:p=>side==='near'?p.z<=near.z+.22:p.z>=far.z-.22});
    cache.set(key,result);return result;
  };
  function link(from,to){
    if(!finitePoint(from)||!finitePoint(to))return null;
    const src=sideOf(from),dst=sideOf(to);
    if(src===dst)return exterior(from,to);
    const sideOffset=src==='near'?-.64:.64;
    const enter=src==='near'?near:far,out=dst==='near'?near:far;
    const entry={x:enter.x+sideOffset,z:enter.z},leave={x:out.x+sideOffset,z:out.z};
    const a=exterior(from,entry),b=exterior(leave,to);
    return a&&b?[...a,{...leave,walkSignal:true,signalLane:src},...b]:null;
  }
  return {link,market:norm(market)};
}

export function readNeighborhoodShoppers(raw,models){
  if(!Array.isArray(raw))return [];
  const ids=new Set(),rows=[];
  for(const value of raw.slice(0,8)){
    if(!Number.isSafeInteger(value?.id)||value.id<1||value.id>1e7||ids.has(value.id)||!models.includes(value.model)||
      !bound(value)||!Number.isFinite(value.y)||Math.abs(value.y)>160||!Number.isFinite(value.yaw)||Math.abs(value.yaw)>14||!modeValid(value.mode))continue;
    ids.add(value.id);
    const current={id:value.id,model:value.model,mode:value.mode,...poseCopy(value)};
    if(current.mode===BUS&&directionValid(value.direction)&&[0,1].includes(value.slot)&&Number.isSafeInteger(value.trip)&&value.trip>=1){
      current.direction=value.direction;current.slot=value.slot;current.trip=value.trip;
    }else if(current.mode===BUS)current.mode=IDLE;
    const impact=readImpact(value.impact);
    if(current.mode===IDLE&&impact&&gap(impact,current)<12)current.impact=impact;
    if(current.mode===WALK&&value.dashing===true)current.dashing=true;
    rows.push(current);
  }
  return rows;
}

// The host owns admission, shelter assignment and street crossing. Shopping
// remains in the existing checkout simulation; the same ID returns to a door
// or boards the opposite bus, with no parallel or duplicate shopper object.
export function createNeighborhoodShoppers({homes=[],routes,models=[],canCross=()=>false,groundAt=()=>0,
  traffic=null,busStop=()=>null,busPassenger=()=>null,reserveSeat=()=>false,mobile=false}={}){
  let rows=[],mirror=[],clock=0,serial=0,residence=0,nextHome=1.2,nextInbound=0,seenBus=new Set(),lastLaunch={near:-Infinity,far:-Infinity};
  const zebra=traffic&&createZebraGag({...traffic,groundAt});
  const homeFor=id=>homes.find(x=>x.id===id);
  const issue=(source,p,home=null)=>{
    const occupied=new Set(rows.map(r=>r.model));
    const model=models.map((_,i)=>models[(serial+i)%models.length]).find(key=>!occupied.has(key));
    if(!model||!bound(p))return null;
    const row={id:++serial,model,source,homeId:home,
      x:p.x,z:p.z,y:groundAt(p.x,p.z),yaw:0,mode:IDLE,phase:'new',route:[],index:0,wait:0,crossing:false};
    rows.push(row);return row;
  };
  function route(row,points,next){
    const out=[];
    for(const point of points??[]){
      if(!finitePoint(point))continue;
      if(out.length&&gap(out.at(-1),point)<.015)continue;
      out.push({...norm(point),walkSignal:point.walkSignal===true,signalLane:point.signalLane});
    }
    row.phase=next;row.route=out;row.index=0;row.crossing=false;row.wait=clock;row.mode=out.length?WALK:IDLE;
  }
  function move(row,dt){
    if(row.impact){zebra.advance(row,dt);return false;}
    if(row.dash){zebra.step(row,row.route[row.index],clock,dt);return false;}
    let travel=1.58*dt;
    row.mode=IDLE;
    for(let guard=0;guard<4&&travel>0;guard++){
      const p=row.route[row.index];if(!p)return true;
      if(p.walkSignal&&!row.crossing){
        if(clock-(lastLaunch[p.signalLane]??-Infinity)<.83)return false;
        if(!canCross()){
          if(zebra&&!rows.some(r=>r.crossing)&&zebra.step(row,p,clock,dt))lastLaunch[p.signalLane]=clock;
          return false;
        }
        row.crossing=true;lastLaunch[p.signalLane]=clock;
      }
      const dx=p.x-row.x,dz=p.z-row.z,d=Math.hypot(dx,dz),n=Math.min(travel,d);
      if(d>.001){row.x+=dx*n/d;row.z+=dz*n/d;row.y=groundAt(row.x,row.z);row.yaw=Math.atan2(dx,dz);row.mode=WALK;}
      if(d<.001||n>=d-.0001){row.x=p.x;row.z=p.z;row.index++;if(p.walkSignal)row.crossing=false;}
      travel-=n;
    }
    return row.index>=row.route.length;
  }
  function homewards(row,p){
    if(gap(p,routes.market)<.36)p=routes.market;
    const home=homeFor(row.homeId),city=busStop('station')?.origin;
    if(row.source==='home'&&home?.back?.length){
      const trunk=routes?.link(p,home.back[0]);if(!trunk)return false;
      route(row,[...trunk,...home.back],'return-house');return true;
    }
    if(row.source==='bus'&&bound(city)){
      const trunk=routes?.link(p,city);if(!trunk)return false;
      route(row,trunk,'return-stop');return true;
    }
    return false;
  }
  function ride(row,direction,slot,trip){
    row.direction=direction;row.slot=slot;row.trip=trip;row.phase='bus-ride';row.wait=clock;
  }
  function board(row,direction){
    const stop=busStop(direction);
    if(!Number.isSafeInteger(stop?.id)||stop.id<1)return false;
    for(const slot of [0,1]){
      if(rows.some(other=>other.direction===direction&&other.trip===stop.id&&other.slot===slot))continue;
      if(reserveSeat(direction,slot)){ride(row,direction,slot,stop.id);return true;}
    }
    return false;
  }
  function refreshRide(row){
    const dir=row.direction,trip=busStop(dir);
    const pose=busPassenger(dir,row.slot);
    if(activePose(pose)&&pose.id===row.trip){Object.assign(row,poseCopy(pose),{mode:BUS});return;}
    if(pose?.stage==='waiting'&&pose.id===row.trip&&bound(pose))Object.assign(row,poseCopy(pose));
    row.mode=IDLE;
    if((pose&&pose.id===row.trip&&END.has(pose.stage))||(trip&&(trip.id!==row.trip||trip.stage==='idle')&&clock-row.wait>4)||clock-row.wait>205){
      if(finitePoint(pose))Object.assign(row,poseCopy(pose));
      else if(bound(trip?.destination)){row.x=trip.destination.x;row.z=trip.destination.z;row.y=groundAt(row.x,row.z);}
      row.direction=null;row.slot=null;row.trip=null;
      if(dir==='home'){
        const link=routes?.link(row,routes.market);
        if(link){route(row,link,'to-market');return;}
      }else if(bound(trip?.destination)){
        // Continue behind the shelter toward the residential side after getting off.
        const outward=Math.sign(trip.destination.x-routes.market.x)||-1;
        route(row,[{x:row.x+outward*3,z:row.z+2},{x:row.x+outward*13,z:row.z+5}], 'leave-stop');
        return;
      }
      row.phase='done';
    }
  }
  function tick(dt,{enabled=false,guest=false,paused=null}={}){
    if(guest){
      for(const r of mirror)if(r.impact)zebra?.advance(r,clamp(dt,0,.12),true);
      return mirror;
    }
    dt=clamp(Number(dt)||0,0,.12);clock+=dt;
    if(!routes)return [];
    const max=mobile?3:4;
    if(enabled&&clock>=nextHome&&rows.length<max&&homes.length){
      nextHome=clock+21; // stagger doorstep departures
      const home=homes[residence++%homes.length],out=home?.out;
      if(out?.length&&!rows.some(r=>r.homeId===home.id)){
        const trunk=routes.link(out.at(-1),routes.market);
        if(trunk){const r=issue('home',out[0],home.id);if(r)route(r,[...out.slice(1),...trunk],'to-market');}
      }
    }
    if(!enabled)nextInbound=clock;
    const inbound=enabled&&clock>=nextInbound?busStop('home'):null;
    if(inbound)nextInbound=clock+.45;
    if(enabled&&rows.length<max&&bound(inbound?.origin)&&Number.isSafeInteger(inbound.id)&&inbound.id>0&&!seenBus.has(inbound.id)){
      const r=issue('bus',inbound.origin);
      if(r){
        if(board(r,'home')){seenBus.add(inbound.id);if(seenBus.size>16)seenBus.delete(seenBus.values().next().value);}
        else rows.pop();
      }
    }
    for(const row of rows){
      if(paused?.(row.id))continue;
      if(row.phase==='bus-ride'){refreshRide(row);continue;}
      if(row.phase==='wait-return'){
        if(!board(row,'station')&&clock-row.wait>225)row.phase='done';
        continue;
      }
      if(row.phase==='waiting-market'){
        if((!enabled||clock-row.wait>30)&&!homewards(row,row))row.phase='done';
        continue;
      }
      if(row.phase==='shop'||row.phase==='done')continue;
      if(!move(row,dt))continue;
      row.mode=IDLE;
      if(row.phase==='to-market'){row.phase='waiting-market';row.wait=clock;}
      else if(row.phase==='return-stop'){row.phase='wait-return';row.wait=clock;}
      else row.phase='done';
    }
    rows=rows.filter(r=>r.phase!=='done');return rows.filter(r=>r.phase!=='shop');
  }
  return {
    tick,
    peek(){return rows.find(r=>r.phase==='waiting-market')??null;},
    retireStink(id){const row=rows.find(r=>r.id===id&&!['shop','bus-ride','done'].includes(r.phase)&&!r.impact);if(!row)return false;rows=rows.filter(r=>r!==row);return true;},
    take(id){const row=rows.find(r=>r.id===id&&r.phase==='waiting-market');if(!row)return false;row.phase='shop';return true;},
    sendHome(id,pose){
      const row=rows.find(r=>r.id===id&&r.phase==='shop');if(!row||!bound(pose))return false;
      Object.assign(row,poseCopy(pose));if(homewards(row,pose))return true;
      row.phase='done';return false;
    },
    crossingOccupied(){return rows.some(r=>r.crossing);},
    serialize(){return rows.filter(r=>r.phase!=='shop'&&r.phase!=='done').map(r=>({id:r.id,model:r.model,mode:r.mode,...poseCopy(r),
      ...(r.impact?{impact:{...r.impact}}:r.dash?{dashing:true}:{}),
      ...(r.mode===BUS?{direction:r.direction,slot:r.slot,trip:r.trip}:{})}));},
    sync(raw){mirror=readNeighborhoodShoppers(raw,models);return mirror;},
    reset(){zebra?.reset();rows=[];mirror=[];clock=0;nextHome=1.2;nextInbound=0;seenBus=new Set();lastLaunch={near:-Infinity,far:-Infinity};}
  };
}
