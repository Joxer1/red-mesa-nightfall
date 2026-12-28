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
export function vacuumDriverFrame(v,age){const t=clamp(age/VACUUM_CAPTURE_TIME),f=t*t;return {visible:t<1,x:v.x+(v.tx-v.x)*f,z:v.z+(v.tz-v.z)*f,yaw:v.yaw,pose:'idle',lift:f*.8+.4*Math.sin(t*Math.PI),scale:Math.max(.035,1-t*t)};}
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
export function createVacuumView(T,root){
 const group=new T.Group();root.add(group);const mat=new T.MeshStandardMaterial({color:0x8b451c,roughness:.77}),light=new T.MeshBasicMaterial({color:0xffce57}),ballGeo=new T.SphereGeometry(.22,12,8),dotGeo=new T.SphereGeometry(.10,8,5),pool=[];
 function draw(s){let n=0;function item(x,y,z,scale,g,m){let o=pool[n++];if(!o){o=new T.Mesh(g,m);group.add(o);pool.push(o);}o.geometry=g;o.material=m;o.visible=true;o.position.set(x,y,z);o.scale.setScalar(scale);return o;}
 for(const b of s.shots)item(b.x,b.y,b.z,1.2,ballGeo,mat);
 for(const e of s.events.slice(-10)){if(e.kind==='capture'){
   for(let i=0;i<12;i++){const t=clamp((e.age-i*.025)/.65);if(t<=0||t>=1)continue;const a=t*15+i,rad=.65*(1-t);item(e.x+(e.tx-e.x)*t+Math.cos(a)*rad,e.y+1+(e.ty-e.y-1)*t+Math.sin(a)*rad,e.z+(e.tz-e.z)*t,.7*(1-t)+.25,dotGeo,light);}
   // An unmistakable brown ball briefly forms at the nozzle before being
   // swallowed into the cartoon tank; no second NPC or physical projectile.
   if(e.age>.45&&e.age<1.12){const t=clamp((e.age-.45)/.47),f=1-(1-t)**2,scale=Math.max(.06,Math.sin(Math.PI*clamp((e.age-.45)/.67)));
    const o=item(e.x+(e.tx-e.x)*f,e.y+.85+(e.ty-e.y-.85)*f,e.z+(e.tz-e.z)*f,scale,ballGeo,mat);o.scale.set(1.15*scale,.90*scale,1.1*scale);}
  }else if(e.kind==='splat'){for(let i=0;i<14;i++){const a=i*2.399,t=e.age;item(e.x+Math.cos(a)*t*2,e.y+.35+Math.sin(Math.PI*clamp(t/1.2))*1.5,e.z+Math.sin(a)*t*2,Math.max(.01,1-t/2.5),dotGeo,i%4?mat:light);}}}
 for(;n<pool.length;n++)pool[n].visible=false;
 }
 return {draw};
}
