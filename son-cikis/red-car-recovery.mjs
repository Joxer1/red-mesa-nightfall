import {redCarCollides,redCarExtent} from './player-car.mjs?v=durability1';

export const TOW_TRUCK_URL=new URL('./assets/station-scenery/tow/tevy-tow-truck.glb?v=1',import.meta.url).href;
const finite=n=>typeof n==='number'&&Number.isFinite(n), clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const mix=(a,b,t)=>a+(b-a)*t, length=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const facing=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
const offset=(p,dx,dz)=>({x:p.x+dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw),z:p.z-dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw),yaw:p.yaw});
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const stages=['arrive','hook','carry','release','depart'];
const codes=['fuel','rollover'];
const TOW_GAP=4.38, TOW_DEPOT_SPEED=4.6, RESCUE_ROUTE_LIMIT=23000;

export function validatedTowVisual(raw){
  if(!raw||!Number.isSafeInteger(raw.id)||raw.id<1||!codes.includes(raw.reason)||!stages.includes(raw.stage)||
    ![raw.x,raw.z,raw.yaw,raw.loading].every(finite))return null;
  if(Math.abs(raw.x)>20000||Math.abs(raw.z)>20000||Math.abs(raw.yaw)>10000)return null;
  return {id:raw.id,reason:raw.reason,stage:raw.stage,x:raw.x,z:raw.z,yaw:raw.yaw,loading:clamp(raw.loading,0,1)};
}
const place=(x,z,yaw)=>({x,z,yaw});
function* isRoadBetween(a,b,clear){
  const len=length(a,b),yaw=facing(a,b),samples=Math.max(1,Math.ceil(len/.75));
  for(let i=1;i<=samples;i++){
    const t=i/samples;
    const p=place(mix(a.x,b.x,t),mix(a.z,b.z,t),yaw);
    yield;
    if(!clear(p))return false;
  }
  return true;
}
function* routePath(a,b,clear,bounds){
  if(length(a,b)<.05)return [a,b];
  if(yield* isRoadBetween(a,b,clear))return [a,b];
  // Small bounded search used only at call-out, never on the render loop.
  // Try an exact segment first, then trace nearby drivable cells and simplify.
  const g=2.35, minX=Math.max(bounds?.minX??-Infinity,Math.min(a.x,b.x)-29),maxX=Math.min(bounds?.maxX??Infinity,Math.max(a.x,b.x)+29);
  const minZ=Math.max(bounds?.minZ??-Infinity,Math.min(a.z,b.z)-29),maxZ=Math.min(bounds?.maxZ??Infinity,Math.max(a.z,b.z)+29);
  const heap=[];
  const push=n=>{heap.push(n);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(heap[p].score<=n.score)break;heap[i]=heap[p];i=p;}heap[i]=n;};
  const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1].score<heap[j].score)j++;if(last.score<=heap[j].score)break;heap[i]=heap[j];i=j;}heap[i]=last;}return top;};
  const visited=new Map(), start={...a,cost:0,score:length(a,b),prev:null,i:0,j:0};
  push(start);visited.set('0,0',0);
  for(let count=0;heap.length&&count<1700;count++){
    const cur=pop();
    if(visited.get(cur.i+','+cur.j)!==cur.cost)continue;
    if(length(cur,b)<8&&(yield* isRoadBetween(cur,b,clear))){
      const raw=[b];for(let p=cur;p;p=p.prev)raw.unshift(place(p.x,p.z,p.yaw));
      const out=[a];
      for(let i=0;i+1<raw.length;){
        let j=i+1; while(j+1<raw.length&&(yield* isRoadBetween(raw[i],raw[j+1],clear)))j++;
        out.push(raw[j]);i=j;
      }
      return out;
    }
    for(const [di,dj] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
      const i=cur.i+di,j=cur.j+dj,x=a.x+i*g,z=a.z+j*g;
      if(x<minX||x>maxX||z<minZ||z>maxZ)continue;
      const key=i+','+j,cost=cur.cost+g*Math.hypot(di,dj);
      if(cost>=(visited.get(key)??Infinity))continue;
      const p={x,z};
      if(!(yield* isRoadBetween(cur,p,clear)))continue;
      visited.set(key,cost);push({...p,yaw:facing(cur,p),i,j,cost,prev:cur,score:cost+length(p,b)});
    }
  }
  return null;
}
function path(points){
  const ends=[0];
  for(let i=1;i<points.length;i++)ends.push(ends.at(-1)+length(points[i-1],points[i]));
  return {points,ends,total:ends.at(-1)};
}
function sample(route,d,moveAhead=0){
  const at=clamp(d,0,route.total);
  const get=a=>{
    const i=Math.min(route.points.length-1,Math.max(1,route.ends.findIndex(n=>n>=a)));
    const t=clamp((a-route.ends[i-1])/Math.max(.001,route.ends[i]-route.ends[i-1]),0,1);
    return {x:mix(route.points[i-1].x,route.points[i].x,t),z:mix(route.points[i-1].z,route.points[i].z,t)};
  };
  const p=get(at),left=get(Math.max(0,at-.35)),right=get(Math.min(route.total,at+.6));
  return offset({...p,yaw:length(left,right)>.01?facing(left,right):route.points[0].yaw},0,moveAhead);
}
function orderedTargets(reason,targets,origin,clear){
  return (reason==='fuel'?targets.fuel:targets.parking).filter(t=>t&&clear(t))
    .sort((a,b)=>length(origin,a)-length(origin,b));
}
function* iterateRedCarTow(reason,origin,targets,bounds,blocks,ignored,players=[]){
  const nearby=typeof blocks==='function'?blocks:()=>blocks;
  const carClear=p=>!redCarCollides(p,bounds,nearby(p),ignored);
  const gapClear=p=>carClear(p)&&carClear(offset(p,0,TOW_GAP));
  const unpack=p=>p&&[p.x,p.z,p.yaw].every(finite);
  const accepted=p=>unpack(p)&&carClear(p)&&!players.some(a=>a&&length(p,a)<2.6);
  for(const target of orderedTargets(reason,targets,origin,accepted)){
    if(reason==='fuel'&&length(target,origin)<1.8&&Math.abs(angle(origin.yaw,target.yaw))<.65)return {already:true};
    const finalBefore=offset(target,0,-3.4);
    // Do not drive through a different bay to adjust the final parking yaw.
    const approach=yield* isRoadBetween(finalBefore,target,gapClear);
    const points=yield* routePath(origin,approach?finalBefore:target,gapClear,bounds);
    if(!points)continue;
    if(approach)points.push(target);
    else if(Math.abs(angle(facing(points.at(-2),target),target.yaw))>.76)continue;
    const carry=path(points);
    if(carry.total<.1)continue;
    const pickup=sample(carry,0,TOW_GAP),drop=sample(carry,carry.total,TOW_GAP);
    if(!carClear(pickup)||!carClear(drop))continue;
    let arrive=null,depart=null;
    for(const n of [24,19,14,10,7,4]){
      const enter=offset(pickup,0,n);
      if(!arrive&&carClear(enter)&&(yield* isRoadBetween(enter,pickup,carClear)))arrive=path([enter,pickup]);
      const exit=offset(drop,0,n);
      if(!depart&&carClear(exit)&&(yield* isRoadBetween(drop,exit,carClear)))depart=path([drop,exit]);
    }
    if(!arrive||!depart)continue;
    return {carry,arrive,depart,target,pickup,drop};
  }
  return null;
}

// Gameplay advances only a short slice per frame. A synchronous helper remains
// useful for offline route checks, but neither host nor guests block rendering.
export function planRedCarTow(...args){
  const iterator=iterateRedCarTow(...args);
  for(;;){const result=iterator.next();if(result.done)return result.value;}
}
const MAX_PROBES_PER_FRAME=104,TOW_ROUTE_BUDGET_MS=1.6;
const monotonicNow=()=>globalThis.performance?.now()??Date.now();
function towSearchSlice(iterator,clock){
  const deadline=clock()+TOW_ROUTE_BUDGET_MS;
  for(let i=0;i<MAX_PROBES_PER_FRAME;i++){
    if((i&7)===0&&i&&clock()>=deadline)break;
    const step=iterator.next();
    if(step.done)return step;
  }
  return {done:false};
}
function navigationSnapshot(blocks,ignored){
  const cell=9,grid=new Map(),wide=[],neighbors=[],seen=new Set();
  const key=(x,z)=>(x+32768)*65536+z+32768;
  const ix=x=>Math.floor(x/cell);
  // The planner probes the same few squares many times. Use the exact
  // existing collision predicate on only the boxes touching those squares.
  // Keep very wide boundaries separately to avoid expanding huge rectangles.
  for(const b of blocks){
    if(b===ignored)continue;
    const {x,z,halfX,halfZ}=b, box={x,z,halfX,halfZ};
    if(![x,z,halfX,halfZ].every(finite)||halfX<0||halfZ<0){wide.push(box);continue;}
    const l=ix(x-halfX),r=ix(x+halfX),t=ix(z-halfZ),bottom=ix(z+halfZ);
    if((r-l+1)*(bottom-t+1)>32){wide.push(box);continue;}
    for(let i=l;i<=r;i++)for(let j=t;j<=bottom;j++){
      const id=key(i,j),list=grid.get(id);
      if(list)list.push(box);else grid.set(id,[box]);
    }
  }
  return p=>{
    const {halfX,halfZ}=redCarExtent(p.yaw);
    const l=ix(p.x-halfX),r=ix(p.x+halfX),t=ix(p.z-halfZ),bottom=ix(p.z+halfZ);
    neighbors.length=0;neighbors.push(...wide);seen.clear();
    for(let i=l;i<=r;i++)for(let j=t;j<=bottom;j++){
      const list=grid.get(key(i,j));
      if(list)for(const b of list)if(!seen.has(b)){seen.add(b);neighbors.push(b);}
    }
    return neighbors;
  };
}

export function createRedCarRecovery({redCar,bounds=()=>null,blocks=()=>[],ignored,targets=()=>({fuel:[],parking:[]}),evacuate=()=>{},announce=()=>{},clock=monotonicNow}){
  let id=0,job=null,planning=null,retryAt=0,neededAt=null,failedPlan=false;
  const setStage=stage=>{job.stage=stage;job.elapsed=job.distance=0;};
  const moveCar=(p,roll,lift)=>redCar.recoveryPose(p,roll,lift);
  const setup=(plan,reason,initial)=>{
    job={...plan,id:++id,origin:{...initial},reason,stage:'arrive',elapsed:0,distance:0};
    redCar.beginRecovery();
    announce(reason==='fuel'?'Çekici geliyor. Aracı benzinliğe götürecek.':'Çekici geliyor. Aracı onarıp parka bırakacak.');
  };
  function tick(dt,now,players=[]){
    const p=redCar.pose;let time=clamp(finite(dt)?dt:0,0,.15);
    if(!job){
      if(!redCar.ready||redCar.fueling||Math.abs(p.speed)>.07||(!p.roll&&redCar.fuel>.00001)||p.recoveryHold){neededAt=null;planning=null;failedPlan=false;return false;}
      const reason=p.roll?'rollover':'fuel';
      const spots=planning?.spots??targets();
      if(reason==='fuel'&&spots.fuel.some(t=>length(t,p)<1.8&&Math.abs(angle(p.yaw,t.yaw))<.65)){
        redCar.finishRecovery('fuel');neededAt=null;planning=null;failedPlan=false;return false;
      }
      neededAt??=now;
      if(redCar.occupants().some(Boolean)){
        planning=null;
        if(now-neededAt>=1500&&now>=retryAt){retryAt=now+1000;evacuate();}
        return false;
      }
      if(reason==='fuel'&&failedPlan&&now-neededAt>=RESCUE_ROUTE_LIMIT&&redCar.roadsideReserve?.()){
        neededAt=null;planning=null;failedPlan=false;
        announce('Çekici güvenli bir güzergâh bulamadı. Benzinliğe ulaşabilmen için 3 L acil yakıt eklendi.');
        return false;
      }
      if(now<retryAt)return false;
      if(!planning||planning.reason!==reason||length(planning.origin,p)>.24||Math.abs(angle(planning.origin.yaw,p.yaw))>.20){
        const origin={...p};
        planning={reason,spots,origin,iterator:iterateRedCarTow(reason,origin,spots,bounds(),
          navigationSnapshot(blocks(),ignored),null,players.map(a=>a&&{x:a.x,z:a.z}))};
      }
      const result=towSearchSlice(planning.iterator,clock);
      if(!result.done)return false;
      const plan=result.value;
      planning=null;
      if(!plan||plan.already){failedPlan=true;retryAt=now+2800;return false;}
      // Slots may change while sliced planning runs; do not commit a stale
      // station reservation or move towards a now occupied drop point.
      if(!targets()[reason==='fuel'?'fuel':'parking'].some(t=>t&&length(t,plan.target)<.02&&Math.abs(angle(t.yaw,plan.target.yaw))<.05)||
         players.some(a=>a&&length(a,plan.target)<2.6)||redCarCollides(plan.target,bounds(),blocks(),ignored)){
        failedPlan=true;retryAt=now+2800;return false;
      }
      failedPlan=false;setup(plan,reason,p);
    }
    job.elapsed+=time;
    if(job.stage==='arrive'){
      job.distance=Math.min(job.arrive.total,job.distance+time*6.5);
      const k=sample(job.arrive,job.distance);
      redCar.setRecoveryVisual({...k,yaw:job.pickup.yaw,id:job.id,reason:job.reason,stage:job.stage,loading:0});
      if(job.distance>=job.arrive.total)setStage('hook');
    }else if(job.stage==='hook'){
      const t=smooth(job.elapsed/2.85);
      moveCar({...job.origin,yaw:job.origin.yaw+angle(job.origin.yaw,job.pickup.yaw)*t},
        job.origin.roll*(1-t),.105*t);
      redCar.setRecoveryVisual({...job.pickup,id:job.id,reason:job.reason,stage:job.stage,loading:t});
      if(job.elapsed>=2.85)setStage('carry');
    }else if(job.stage==='carry'){
      const next=Math.min(job.carry.total,job.distance+time*TOW_DEPOT_SPEED);
      const car=sample(job.carry,next),truck=offset(car,0,TOW_GAP);
      // Pause when people cross the recovery path instead of carrying through them.
      if(!players.some(a=>a&&(length(truck,a)<2.4||length(car,a)<1.65)))job.distance=next;
      const reached=sample(job.carry,job.distance);
      moveCar(reached,0,.105);
      redCar.setRecoveryVisual({...offset(reached,0,TOW_GAP),id:job.id,reason:job.reason,stage:job.stage,loading:1});
      if(job.distance>=job.carry.total)setStage('release');
    }else if(job.stage==='release'){
      const t=smooth(job.elapsed/1.35),end=sample(job.carry,job.carry.total);
      moveCar({...job.target,yaw:end.yaw+angle(end.yaw,job.target.yaw)*t},0,.105*(1-t));
      redCar.setRecoveryVisual({...job.drop,id:job.id,reason:job.reason,stage:job.stage,loading:1-t});
      if(job.elapsed>=1.35){
        redCar.finishRecovery(job.reason);
        announce(job.reason==='fuel'?'Araç benzinlikte. Kırmızı araca ayrılan pompada yakıt doldurabilirsin.':'Araç onarıldı ve istasyonun park yerine bırakıldı.');
        setStage('depart');
      }
    }else{
      job.distance=Math.min(job.depart.total,job.distance+time*6.5);
      const k=sample(job.depart,job.distance);
      redCar.setRecoveryVisual({...k,id:job.id,reason:job.reason,stage:job.stage,loading:0});
      if(job.distance>=job.depart.total){job=null;neededAt=null;redCar.setRecoveryVisual(null);}
      return false;
    }
    return true;
  }
  return {tick,get reservedPump(){return job&&job.stage!=='depart'?job.target.pumpId??null:null;},clear(){job=null;planning=null;neededAt=null;failedPlan=false;retryAt=0;redCar.setRecoveryVisual(null);}};
}
