const cap=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const ease=t=>{const x=cap(t);return x*x*(3-2*x);};
const point=(x,y,z)=>({x,y,z});
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const mix=(a,b,t)=>point(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t);
const yaw=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
export const DEALER_TAP_BEAT=3.67;
export const DEALER_ACT_SPAN=7.38;
const BODY_RADIUS=.27;

export function measureDealerCar(THREE,vehicle,side,seatY){
  vehicle.updateWorldMatrix(true,true);
  const inverse=vehicle.matrixWorld.clone().invert();
  const localBounds=new THREE.Box3(),meshes=[];
  let wheel=null;
  vehicle.traverse(node=>{
    if(node.name.toLowerCase().endsWith(side<0?'wheel_fr':'wheel_fl'))wheel=node;
    if(!node.isMesh||!node.visible)return;
    node.geometry.computeBoundingBox();
    localBounds.union(node.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(node.matrixWorld)));
    if(!/wheel|window|glass|lamp|light/i.test(node.name))meshes.push(node);
  });
  if(localBounds.isEmpty())return null;
  const toWorld=(x,y,z)=>vehicle.localToWorld(new THREE.Vector3(x,y,z));
  const toLocal=p=>new THREE.Vector3(p.x,p.y??seatY,p.z).applyMatrix4(inverse);
  const {min,max}=localBounds,edge=side<0?min.x:max.x;
  const wheelCenter=wheel?toLocal(wheel.getWorldPosition(new THREE.Vector3())):null;
  const wheelZ=wheelCenter?.z??max.z-(max.z-min.z)*.20;
  const wheelY=wheelCenter?.y??.32;
  const wheelEdge=new THREE.Box3(),rubber=[];
  if(wheel)wheel.traverse(n=>{
    if(!n.isMesh||!n.geometry.boundingBox)return;
    wheelEdge.union(n.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(n.matrixWorld)));
    const materials=Array.isArray(n.material)?n.material:[n.material];
    if(materials.some(m=>/tire|tyre|rubber/i.test(m?.name)))rubber.push(n);
  });
  const outer=!wheelEdge.isEmpty()?(side<0?wheelEdge.min.x:wheelEdge.max.x):edge;
  const ray=new THREE.Raycaster();
  const tireNormal=toWorld(outer+side,0,0).sub(toWorld(outer,0,0)).normalize();
  let tireSurface=null;
  if(rubber.length&&!wheelEdge.isEmpty()){
    const ry=(wheelEdge.max.y-wheelEdge.min.y)*.5,rz=(wheelEdge.max.z-wheelEdge.min.z)*.5;
    for(const [dy,dz] of [[-.53,.58],[-.57,.50],[-.45,.64],[-.39,.65],[.06,.73]]){
      ray.set(toWorld(outer+side*.30,wheelY+ry*dy,wheelZ+rz*dz),tireNormal.clone().negate());
      const hit=ray.intersectObjects(rubber,false)[0];
      if(hit){tireSurface=hit.point.clone();break;}
    }
  }
  function hoodAt(){
    for(const dx of [.14,.24,.36,.48])for(const dz of [.49,.62,.36,.76]){
      const q=toWorld(edge-side*dx,max.y+1,max.z-dz);
      ray.set(q,new THREE.Vector3(0,-1,0));
      const hit=ray.intersectObjects(meshes,false).find(h=>h.point.y>vehicle.position.y+.51&&h.point.y<vehicle.position.y+max.y*.76);
      if(hit)return hit.point.clone();
    }
    return null;
  }
  const stage=toWorld(edge+side*.345,0,wheelZ+.32);stage.y=seatY;
  const apron=toWorld(edge+side*.65,0,max.z+.61);apron.y=seatY;
  const hood=hoodAt();
  const tire=tireSurface?.clone()??toWorld(outer,Math.max(.12,wheelY-.115),wheelZ+.13);
  const tireToe=new THREE.Vector3(0,1,0).addScaledVector(
    toWorld(0,0,1).sub(toWorld(0,0,0)).normalize(),.44).normalize();
  const camera=(x,h,z)=>toWorld(x,h,z);
  const eye=toWorld(side*.21,Math.min(max.y,.96),max.z*.40);
  const extent={minX:min.x,maxX:max.x,minZ:min.z,maxZ:max.z};
  const corners=[min.x-.36,max.x+.36].flatMap(x=>[min.z-.36,max.z+.36].map(z=>{
    const v=toWorld(x,0,z);v.y=seatY;return v;
  }));
  const blocked=(p,r=BODY_RADIUS)=>{
    const q=toLocal(p);
    return q.x>min.x-r&&q.x<max.x+r&&q.z>min.z-r&&q.z<max.z+r;
  };
  return {side,stage,apron,hood,tire,tireNormal,tireToe,hasRubberContact:Boolean(tireSurface),eye,camera,extent,corners,blocked,
    facing:hood?yaw(stage,hood):yaw(stage,toWorld(0,0,wheelZ)),seatY};
}
export function dealerWalkRoute(from,to,{cars=[],obstacles=[],laneZ,minZ=-Infinity,maxZ=Infinity}={}){
  const start=point(from.x,from.y,from.z),finish=point(to.x,to.y,to.z);
  if(gap(start,finish)<.025)return [start,finish];
  const lobby=[start,finish,point(start.x,start.y,laneZ),point(finish.x,finish.y,laneZ)];
  const blockers=[...cars,...obstacles].filter(Boolean);
  for(const blocker of blockers){
    if(blocker.apron)lobby.push(blocker.apron);
    lobby.push(...blocker.corners.filter(p=>p.z>minZ&&p.z<maxZ));
  }
  const clear=(a,b)=>{
    const steps=Math.max(1,Math.ceil(gap(a,b)/.085));
    for(let i=1;i<=steps;i++){
      const p=mix(a,b,i/steps);
      if(p.z<minZ||p.z>maxZ||blockers.some(box=>box.blocked(p)))return false;
    }
    return true;
  };
  const costs=lobby.map(()=>Infinity),visited=new Set(),parent=[];
  costs[0]=0;
  for(let i=0;i<lobby.length;i++){
    let k=-1;
    for(let j=0;j<lobby.length;j++)if(!visited.has(j)&&costs[j]<(k<0?Infinity:costs[k]))k=j;
    if(k<0)break;
    if(k===1){const out=[];while(k!==undefined){out.unshift(lobby[k]);k=parent[k];}return out;}
    visited.add(k);
    for(let j=0;j<lobby.length;j++){
      if(visited.has(j))continue;
      const proposed=costs[k]+gap(lobby[k],lobby[j]);
      if(proposed<costs[j]&&clear(lobby[k],lobby[j])){costs[j]=proposed;parent[j]=k;}
    }
  }
  return null;
}
export function dealerRouteLength(path){
  return path.slice(1).reduce((sum,p,i)=>sum+gap(path[i],p),0);
}
export function sampleDealerWalk(path,t){
  if(t<=0)return {position:path[0],facing:yaw(path[0],path[1])};
  if(t>=1)return {position:path.at(-1),facing:yaw(path.at(-2),path.at(-1))};
  const total=dealerRouteLength(path);
  let d=cap(t)*total;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],l=gap(a,b);
    if(d<=l||i===path.length-1)return {position:mix(a,b,l>.001?cap(d/l):1),facing:yaw(a,b)};
    d-=l;
  }
  return {position:path[0],facing:0};
}
// Follow the forecourt, never the road or the display cars. Runtime collision
// shapes are included as well as the visible planters used by the actor route.
export function dealerViewerRoute(from,car,plan,{cars=[],planters=[],colliders=[]}={}){
  const minZ=plan.z+4.4,maxZ=plan.z+11.4,minX=plan.minX-1.3,maxX=plan.maxX+1.3;
  const obstacles=[...planters];
  for(const b of colliders){
    const {x,z,halfX,halfZ}=b||{};
    if(![x,z,halfX,halfZ].every(Number.isFinite)||x+halfX<minX||x-halfX>maxX||z+halfZ<minZ||z-halfZ>maxZ)continue;
    const dx=halfX+.39,dz=halfZ+.39;
    obstacles.push({
      corners:[x-dx,x+dx].flatMap(a=>[z-dz,z+dz].map(b=>point(a,car.seatY,b))),
      blocked(p){return Math.abs(p.x-x)<halfX+.32&&Math.abs(p.z-z)<halfZ+.32;}
    });
  }
  for(const [side,distance] of [[1.12,1.82],[.64,1.55],[1.54,1.66],[0,1.74]]){
    const p=car.camera(car.side*side,0,car.extent.maxZ+distance);
    const mark=point(p.x,car.seatY,p.z);
    if(mark.x<minX||mark.x>maxX||mark.z<minZ||mark.z>maxZ||obstacles.some(b=>b.blocked(mark)))continue;
    const path=dealerWalkRoute(from,mark,{cars,obstacles,laneZ:Math.min(maxZ-.10,plan.z+10.72),minZ:Math.min(minZ,from.z),maxZ:Math.max(maxZ,from.z)});
    if(path&&path.every(p=>p.x>=Math.min(minX,from.x)&&p.x<=Math.max(maxX,from.x)))return path;
  }
  return null;
}

// Follow actual solved player position rather than incrementing a cinematic
// stopwatch. A late collision cannot teleport the avatar past an obstacle.
export function advanceDealerViewer(path,cursor,position,delta){
  if(!path||cursor>=path.length||!position||delta<=0)return null;
  let i=cursor;
  while(i<path.length&&gap(position,path[i])<.042)i++;
  if(i>=path.length)return {index:i,moving:false,x:position.x,z:position.z};
  const p=path[i],dx=p.x-position.x,dz=p.z-position.z;
  const distance=Math.hypot(dx,dz),goal=gap(position,path.at(-1));
  const travel=Math.min(distance,Math.min(.065,delta)*Math.min(2.48,.58+goal*2.4));
  return {index:i,moving:travel>0,x:position.x+dx/distance*travel,z:position.z+dz/distance*travel,
    yaw:Math.atan2(-dx,-dz)};
}
export function dealerActingFrame(time){
  const lean=ease((time-.13)/.62)*(1-ease((time-5.52)/.77));
  const brace=ease((time-.22)/.59)*(1-ease((time-4.92)/.77));
  const nod=ease((time-4.75)/.45)*(1-ease((time-5.53)/.66));
  const flourish=ease((time-5.4)/.4)*(1-ease((time-6.92)/.38));
  const arm=ease((time-.66)/.36)*(1-ease((time-4.35)/.55));
  const lift=b=>time<b-.10?.113*ease((time-b+.30)/.20):
    time<b?.113*(1-ease((time-b+.10)/.10)):.071*ease((time-b)/.13);
  const tapHeight=time<DEALER_TAP_BEAT+.22?lift(DEALER_TAP_BEAT):lift(DEALER_TAP_BEAT+.33);
  const press=Math.max(0,1-Math.abs(time-DEALER_TAP_BEAT)/.10,1-Math.abs(time-DEALER_TAP_BEAT-.33)/.10);
  return {lean,brace,arm,tapHeight,press,nod,flourish,tapped:time>=DEALER_TAP_BEAT};
}
export function dealerCameraFrame(THREE,car,seconds,travel,{dealer,waiting=false,aspect=1.65}={}){
  const q=ease((seconds-.18)/1.70),r=ease((travel-.46)/.54);
  const front=car.extent.maxZ;
  const settle=waiting?0:q*r;
  const wide=car.camera(car.side*2.60,2.52,front+5.45);
  const corner=car.camera(car.side*2.24,1.98,front+3.95);
  const detail=waiting?0:ease((seconds-2.0)/1.65)*(1-ease((seconds-5.2)/1.80))*r;
  const close=car.camera(car.side*2.65,1.91,front+3.32);
  const position=wide.lerp(corner,settle).lerp(close,detail);
  const stage=car.stage.clone().add(new THREE.Vector3(0,.98,0));
  const actor=dealer?new THREE.Vector3(dealer.x,car.seatY+.99,dealer.z):stage;
  const target=car.eye.clone().lerp(actor,.49+.05*detail);
  const spread=actor.distanceTo(car.eye),rest=stage.distanceTo(car.eye);
  const extra=Math.max(0,spread-rest-.35);
  // Back up along the sightline as the actor approaches across the lot.
  // A single uninterrupted shot keeps both the real actor and selected GLB
  // in frame, instead of showing an empty car while the actor walks offscreen.
  if(extra>.001){
    const retreat=position.clone().sub(target).setY(0).normalize();
    position.addScaledVector(retreat,extra*.57);
    position.y+=Math.min(1.3,extra*.16);
  }
  const aim=target.clone().sub(position);
  const fov=Math.min(68,54-5*settle-detail+extra*1.3);
  // The controls sit at bottom-right. Put the near-wheel action left of
  // center without cropping the seller on the opposite side during the walk.
  const panelOffset=aim.length()*Math.tan(fov*Math.PI/360)*cap(aspect,1.1,2.2)*(.16+.085*r);
  target.addScaledVector(new THREE.Vector3(-aim.z,0,aim.x).normalize(),panelOffset);
  return {position,target,fov};
}

// The two planters are parts of one combined authored mesh. A single box
// would close the forecourt, so cluster its own vertices into small islands.
export function measureDealershipPlanters(THREE,shell,{minZ,seatY}){
  const cells=new Map(),width=.38;
  shell.updateWorldMatrix(true,true);
  shell.traverse(node=>{
    if(!node.isMesh||!/plants/i.test(node.name))return;
    const p=node.geometry.getAttribute('position'),v=new THREE.Vector3();
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(node.matrixWorld);
      if(v.z<minZ||v.y<seatY+.18)continue;
      const x=Math.floor(v.x/width),z=Math.floor(v.z/width),key=x+':'+z;
      const item=cells.get(key)??{x,z,points:0,b:new THREE.Box3()};
      item.b.expandByPoint(v);item.points++;cells.set(key,item);
    }
  });
  const result=[];
  while(cells.size){
    const [key,start]=cells.entries().next().value;
    const queue=[start],box=new THREE.Box3();cells.delete(key);
    let count=0;
    for(let j=0;j<queue.length;j++){
      const item=queue[j];box.union(item.b);count+=item.points;
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
        const k=(item.x+dx)+':'+(item.z+dz),next=cells.get(k);
        if(next){queue.push(next);cells.delete(k);}
      }
    }
    if(count<18||box.max.x-box.min.x<.16||box.max.z-box.min.z<.16)continue;
    const {min,max}=box;
    result.push({
      corners:[min.x-.35,max.x+.35].flatMap(x=>[min.z-.35,max.z+.35].map(z=>point(x,seatY,z))),
      blocked(p,r=BODY_RADIUS){return p.x>min.x-r&&p.x<max.x+r&&p.z>min.z-r&&p.z<max.z+r;}
    });
  }
  return result;
}
