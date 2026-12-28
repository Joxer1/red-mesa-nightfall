// Fictional slapstick toy state. Simulation uses authenticated room actors only.
export const VACUUM_FUEL_SECONDS=12,VACUUM_CAPACITY=5,VACUUM_CAPTURE_TIME=.8,VACUUM_WRECK_TIME=15;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const point=(p)=>({x:Number(p.x)||0,y:Number(p.y)||0,z:Number(p.z)||0});
export function createCartoonVacuum(){
 const actors=new Map(), shots=[],events=[];let seq=0;
 function player(id){if(!actors.has(id))actors.set(id,{fuel:0,ready:false,equipped:false,captured:0,fired:0,cooldown:0});return actors.get(id);}
 function event(kind,p,extra={}){events.push({id:++seq,kind,...point(p),age:0,...extra});if(events.length>32)events.shift();}
 function charge(id,dt,airborne){const a=player(id);if(!a.ready&&airborne){a.fuel=clamp(a.fuel+clamp(dt,0,.25)/VACUUM_FUEL_SECONDS);if(a.fuel>=1-1e-8){a.fuel=1;a.ready=a.equipped=true;return true;}}return false;}
 function toggle(id){const a=player(id);if(!a.ready)return false;a.equipped=!a.equipped;return true;}
 function use(id,p,targets,capture,blocked=()=>false){const a=player(id);if(!a.ready||!a.equipped||a.cooldown>0||![p.x,p.y,p.z,p.yaw].every(Number.isFinite))return null;
 const yaw=p.yaw+(p.headYaw||0),dx=-Math.sin(yaw),dz=-Math.cos(yaw);
 const target=a.captured<VACUUM_CAPACITY&&targets.map(t=>({...t,d:Math.hypot(t.x-p.x,t.z-p.z)})).filter(t=>t.d>.25&&t.d<=8&&(dx*(t.x-p.x)+dz*(t.z-p.z))/t.d>=.86&&!blocked(p,t)).sort((a,b)=>a.d-b.d)[0];
 if(target&&capture(target,{x:p.x+dx*.55,y:p.y+1.15,z:p.z+dz*.55})){a.captured++;a.cooldown=.95;event('capture',target,{tx:p.x+dx*.55,ty:p.y+1.15,tz:p.z+dz*.55,voice:target.voice==='f'?'f':'m'});return 'capture';}
 if(a.fired>=a.captured)return null;
 if(shots.length>=24)return null;
 shots.push({id:++seq,x:p.x+dx*.65,y:p.y+1.1,z:p.z+dz*.65,dx,dz,age:0});event('launch',p);a.fired++;a.cooldown=.45;
 if(a.fired>=VACUUM_CAPACITY)Object.assign(a,{fuel:0,ready:false,equipped:false,captured:0,fired:0});return 'launch';
 }
 function tick(dt,vehicles,hit,blocked=()=>false){dt=clamp(dt,0,.25);for(const a of actors.values())a.cooldown=Math.max(0,a.cooldown-dt);
 for(let i=shots.length-1;i>=0;i--){const s=shots[i],old={...s};s.age+=dt;s.x+=s.dx*15*dt;s.z+=s.dz*15*dt;s.y-=dt*(.25+s.age*.8);
 const len=Math.hypot(s.x-old.x,s.z-old.z)||1;
 const v=vehicles.map(v=>{const u=clamp(((v.x-old.x)*(s.x-old.x)+(v.z-old.z)*(s.z-old.z))/(len*len));return {...v,d:Math.hypot(v.x-old.x-u*(s.x-old.x),v.z-old.z-u*(s.z-old.z)),u};}).filter(v=>v.d<2.15).sort((a,b)=>a.u-b.u)[0];
 if(v&&!blocked(old,v)&&hit(v,s)){event('splat',v);shots.splice(i,1);}else if(s.age>=1.75||s.y<=.14||blocked(old,s)){event('splat',s);shots.splice(i,1);}
 }
 for(let i=events.length-1;i>=0;i--){events[i].age+=dt;if(events[i].age>2.5)events.splice(i,1);}
 }
 const snapshot=()=>({actors:[...actors].map(([id,a])=>({id,...a})),shots:shots.map(s=>({...s})),events:events.map(e=>({...e}))});
 function sync(s){if(!s)return;actors.clear();for(const a of (s.actors||[]).slice(0,16))actors.set(a.id,{...a});shots.splice(0,shots.length,...(s.shots||[]).slice(0,24));events.splice(0,events.length,...(s.events||[]).slice(0,32));}
 return {player,charge,toggle,use,tick,snapshot,sync,active:()=>Boolean(shots.length||events.length),clear(){actors.clear();shots.length=events.length=0;},drop(id){actors.delete(id);}};
}
export function captureVacuumDriver(car,dest){if(!car?.punch?.dynamic||!['cheer','chase','strike'].includes(car.punch.stage))return false;
 const p=car.punch;car.vacuum={kind:'capture',x:Number.isFinite(p.atX)?p.atX:p.x,z:Number.isFinite(p.atZ)?p.atZ:p.z,yaw:p.yaw||0,tx:dest.x,tz:dest.z,ty:dest.y};car.phase='vacuum-capture';car.age=0;car.punch=null;car.skid=0;car.angerTime=0;car.reaction=null;return true;}
export function wreckVacuumCar(car,shot){if(!car||car.phase==='vacuum-wreck'||car.phase==='crash')return false;
 car.phase='vacuum-wreck';car.age=0;car.punch=null;car.reaction=null;car.skid=0;car.angerTime=0;car.vacuum={kind:'wreck',x:car.x,z:car.z,yaw:car.yaw||0,dx:shot.dx,dz:shot.dz};return true;}
// Anticipation, lifted spiral, stretch, then a squash into the little ball.
// Pure rendering frame: the authoritative capture duration remains .8s.
function capturePath(v,t){
 const f=t*t*(2-t),dx=v.tx-v.x,dz=v.tz-v.z,len=Math.hypot(dx,dz)||1;
 const envelope=Math.sin(Math.PI*t)*Math.min(.42,len*.09),spin=t*2*Math.PI;
 return {x:v.x+dx*f+dz/len*Math.sin(spin)*envelope,
  z:v.z+dz*f-dx/len*Math.sin(spin)*envelope,
  lift:.92*f+.44*Math.sin(Math.PI*t)+.17*Math.sin(spin)*envelope};
}
export function vacuumDriverFrame(v,age){
 const t=clamp(age/VACUUM_CAPTURE_TIME),path=capturePath(v,t);
 const scale=Math.max(.035,1-t*t*t*(2-t)),stretch=Math.sin(Math.PI*t);
 const squeeze=Math.sin(Math.PI*clamp((t-.56)/.44));
 return {visible:t<1,x:path.x,z:path.z,yaw:v.yaw+Math.sin(Math.PI*t)*Math.PI*.72,
  pose:'idle',lift:path.lift,scale,scaleX:1-.36*stretch,scaleY:1+.66*stretch-.22*squeeze,scaleZ:1-.27*stretch,
  pitch:-.64*stretch,roll:Math.sin(t*Math.PI*2)*.45*stretch};
}
export function vacuumVehicleFrame(v,age){const t=clamp(age/1.5),f=1-(1-t)**2;return{x:v.x+v.dx*5*f,z:v.z+v.dz*5*f,yaw:v.yaw+Math.PI*2*f,lift:4.2*Math.sin(Math.PI*t),roll:Math.PI*2*t+.32*t*t,pitch:.35*Math.sin(2*Math.PI*t)};}
export function stepVacuumCar(car,dt){if(!car.phase.startsWith('vacuum-'))return false;car.age+=dt;
 if(car.phase==='vacuum-capture'&&car.age>=VACUUM_CAPTURE_TIME){car.phase='vacuum-empty';car.age=0;}
 if(car.phase==='vacuum-wreck'){const f=vacuumVehicleFrame(car.vacuum,car.age);car.x=f.x;car.z=f.z;car.yaw=f.yaw;}
 return true;}
export function vacuumCarExpired(car){return car.phase==='vacuum-empty'&&car.age>=VACUUM_WRECK_TIME||car.phase==='vacuum-wreck'&&car.age>=VACUUM_WRECK_TIME;}
export function makeVacuumStains(T,vehicle){
 const group=new T.Group();group.name='Cartoon toffee coating';
 const dark=new T.MeshStandardMaterial({color:0x704019,roughness:.87}),light=new T.MeshStandardMaterial({color:0x9a5827,roughness:.78}),geo=new T.SphereGeometry(1,9,6);
 const bbox=new T.Box3(),tmp=new T.Box3(),matrix=new T.Matrix4();
 vehicle?.updateWorldMatrix(true,true);const inverse=vehicle?.matrixWorld.clone().invert();
 vehicle?.traverse(m=>{if(!m.isMesh||m.isSkinnedMesh||!m.geometry)return;m.geometry.computeBoundingBox();if(!m.geometry.boundingBox)return;tmp.copy(m.geometry.boundingBox).applyMatrix4(matrix.multiplyMatrices(inverse,m.matrixWorld));bbox.union(tmp);});
 if(bbox.isEmpty()){bbox.min.set(-1,0,-2);bbox.max.set(1,1.6,2);}
 const size=bbox.getSize(new T.Vector3()),center=bbox.getCenter(new T.Vector3()),longZ=size.z>=size.x;
 const side=Math.max(.3,(longZ?size.x:size.z)*.46),length=Math.max(.5,(longZ?size.z:size.x)*.47),height=Math.max(.55,size.y);
 function blob(l,w,y,sl,sw,sh,i){
  const o=new T.Mesh(geo,i%3===0?light:dark);o.position.set(center.x+(longZ?w:l),y,center.z+(longZ?l:w));
  o.scale.set(longZ?sw:sl,sh,longZ?sl:sw);group.add(o);
 }
 // Broad soft patches overlap roof, bonnet, boot and side panels. Keep it
 // lightweight and fake: no texture changes, no collision or actor attachment.
 for(let i=0;i<9;i++){const l=((i%3)-1)*length*.63,w=(Math.floor(i/3)-1)*side*.60;const y=bbox.min.y+height*(.52+.34*(1-Math.abs(l)/length));blob(l,w,y,length*.39,side*.58,height*.18,i);}
 for(const sign of [-1,1])for(let i=0;i<5;i++){const l=(i/4*2-1)*length*.82;blob(l,side*sign,bbox.min.y+height*(.45+.05*Math.sin(i*2)),length*.25,side*.22,height*.27,i);}
 group.visible=false;return group;
}
// Shared batches bound draw calls even if several guests capture at once.
// Vortex and transformation paint use only instanced low-poly geometry.
export function createVacuumView(T,root){
 const group=new T.Group();group.name='Cartoon vacuum VFX';root.add(group);
 const meshGeometry=new T.SphereGeometry(1,10,7),arcGeometry=new T.TorusGeometry(1,.075,5,22,Math.PI*1.43);
 const solidMat=new T.MeshStandardMaterial({roughness:.79,flatShading:true});
 const inkMat=new T.MeshBasicMaterial();
 const balls=new T.InstancedMesh(meshGeometry,solidMat,48),dots=new T.InstancedMesh(meshGeometry,inkMat,160),arcs=new T.InstancedMesh(arcGeometry,inkMat,36);
 for(const b of [balls,dots,arcs]){b.count=0;b.frustumCulled=false;b.instanceMatrix.setUsage(T.DynamicDrawUsage);b.raycast=()=>{};group.add(b);}
 balls.name='Toffee ball transformation';dots.name='Suction streaks and sparks';arcs.name='Animated suction vortex rings';
 const p=new T.Vector3(),dir=new T.Vector3(),normal=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3(),
  q=new T.Quaternion(),rollQ=new T.Quaternion(),zAxis=new T.Vector3(0,0,1),yAxis=new T.Vector3(0,1,0),sz=new T.Vector3(),matrix=new T.Matrix4(),tint=new T.Color();
 function item(batch,x,y,z,sx,sy,szv,color,rotation=null){
  if(batch.count>=batch.instanceMatrix.count)return;
  p.set(x,y,z);sz.set(sx,sy,szv);
  matrix.compose(p,rotation||identity,sz);batch.setMatrixAt(batch.count,matrix);batch.setColorAt(batch.count++,tint.setHex(color));
 }
 const identity=new T.Quaternion();
 function draw(s){
  for(const b of [balls,dots,arcs])b.count=0;
  for(const b of (s?.shots||[]).slice(0,24))item(balls,b.x,b.y,b.z,.264,.264,.264,0x8b451c);
  const events=(s?.events||[]).slice(-10);
  for(const e of events){
   if(e.kind==='capture'&&e.age<1.12){
    const startY=e.y+.89,dx=e.tx-e.x,dy=e.ty-startY,dz=e.tz-e.z;
    dir.set(dx,dy,dz);if(dir.lengthSq()<.0001)continue;dir.normalize();
    // Keep a stable orthonormal basis even if the capture axis is vertical.
    normal.copy(Math.abs(dir.y)<.92?yAxis:zAxis);
    u.crossVectors(dir,normal).normalize();v.crossVectors(dir,u).normalize();
    const age=e.age;
    // Animated concentric rings that contract as they race into the intake.
    for(let i=0;i<5;i++){
     const t=clamp((age-i*.088)/.60);if(t<=0||t>=1)continue;
     const radius=(.10+.78*(1-t))*(.55+.45*Math.sin(Math.PI*t));
     q.setFromUnitVectors(zAxis,dir);rollQ.setFromAxisAngle(zAxis,age*8+i*1.5);q.multiply(rollQ);
     item(arcs,e.x+dx*t,startY+dy*t,e.z+dz*t,radius,radius,.85*radius,i%2?0xfff1a1:0x80e5cb,q);
    }
    // Two helical strings of streaks, tapered toward the nozzle. Bright,
    // outlined-style mint/cream shapes read over bright terrain and at night.
    for(let i=0;i<20;i++){
     const t=clamp((age-i*.027)/.68);if(t<=0||t>=1)continue;
     const a=t*17+i*Math.PI*.91,rad=(.16+.75*(1-t))*Math.sin(Math.PI*t)**.55;
     const x=e.x+dx*t+(u.x*Math.cos(a)+v.x*Math.sin(a))*rad,
      y=startY+dy*t+(u.y*Math.cos(a)+v.y*Math.sin(a))*rad,
      z=e.z+dz*t+(u.z*Math.cos(a)+v.z*Math.sin(a))*rad;
     const r=.044+.023*Math.sin(Math.PI*t),l=.17+.12*(1-t);q.setFromUnitVectors(yAxis,dir);
     item(dots,x,y,z,r,l,r,i%3===0?0x48bb9d:i%3===1?0xfff0b3:0xe9fff7,q);
    }
    // Initial surprise pop / expanding shock collar (short, not flashing).
    if(age<.19){
     const a=clamp(age/.19),r=.12+.87*a;
     q.setFromUnitVectors(zAxis,dir);
     item(arcs,e.x,startY,e.z,r,r,.8*r,0xffcf6d,q);
     for(let i=0;i<6;i++){const k=i*Math.PI/3;item(dots,e.x+(u.x*Math.cos(k)+v.x*Math.sin(k))*r,startY+(u.y*Math.cos(k)+v.y*Math.sin(k))*r,e.z+(u.z*Math.cos(k)+v.z*Math.sin(k))*r,.07*(1-a)+.02,.07*(1-a)+.02,.07*(1-a)+.02,0xfff7c0);}
    }
    // Ball forms where the shrinking body already is, then follows the same
    // path into the intake. A three-lobed silhouette and caramel highlights
    // read clearly through the spiral, without spawning duplicate actors.
    if(age>.40&&age<.92){
     const t=clamp(age/VACUUM_CAPTURE_TIME),path=capturePath(e,t);
     const k=Math.sin(Math.PI*clamp((age-.40)/.52))**.75;
     const bx=path.x,by=(e.y+path.lift+.68*vacuumDriverFrame(e,age).scale)*(1-t**5)+e.ty*t**5,bz=path.z;
     const r=.30*k;
     item(balls,bx,by,bz,r*1.2,r*.82,r,0x7f431d);
     item(balls,bx,by+r*.67,bz,r*.84,r*.66,r*.79,0xaa6630);
     item(balls,bx,by+r*1.13,bz,r*.44,r*.49,r*.40,0xbe7b40);
    }
    // The nozzle swallows it with a contracting swirl and six tiny flecks.
    if(age>.68&&age<1.12){
     const t=clamp((age-.68)/.44),r=.1+.48*Math.sin(Math.PI*t);
     q.setFromUnitVectors(zAxis,dir);rollQ.setFromAxisAngle(zAxis,t*7);q.multiply(rollQ);
     item(arcs,e.tx,e.ty,e.tz,r,r,r,0xffcf64,q);
     for(let i=0;i<6;i++){
      const a=i*Math.PI/3+t*4,k=.08*(1-t),x=e.tx+(u.x*Math.cos(a)+v.x*Math.sin(a))*r,
      y=e.ty+(u.y*Math.cos(a)+v.y*Math.sin(a))*r,z=e.tz+(u.z*Math.cos(a)+v.z*Math.sin(a))*r;
      item(dots,x,y,z,k,k,k,0xffedb6);
     }
    }
   }else if(e.kind==='splat'){
    for(let i=0;i<14;i++){const a=i*2.399,t=e.age,k=.10*Math.max(.01,1-t/2.5);
     item(dots,e.x+Math.cos(a)*t*2,e.y+.35+Math.sin(Math.PI*clamp(t/1.2))*1.5,e.z+Math.sin(a)*t*2,k,k,k,i%4?0x8b451c:0xffce57);}
   }
  }
  for(const b of [balls,dots,arcs])if(b.count){b.instanceMatrix.needsUpdate=true;b.instanceColor.needsUpdate=true;}
 }
 return {draw};
}
