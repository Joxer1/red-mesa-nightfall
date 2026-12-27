// Host-authoritative fictional cartoon road rage. No independent guest AI.
export const ANGER=Object.freeze({warning:.28,red:.72,limit:4,groupLimit:4,run:5.4,returnRun:6.2,exit:1.15,impact:.50,cycle:1.20,shockDown:2.1,punchDown:2.8});
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function angerLimit(car){return car.punchCandidate?2.6:6.8+(Math.abs(car.id||0)%3)*.55;}
export function angerMeter(car){return Math.round(100*clamp((car.angerTime||0)/(car.angerLimit||angerLimit(car))))/100;}
export function queueAngerTarget(car,cars,actors){
  // Only a genuine player-caused block propagates, never ordinary signal/queue stops.
  let current=car;const seen=new Set([car.id]);
  for(let i=0;i<ANGER.groupLimit;i++){
    const lead=cars.filter(c=>!seen.has(c.id)&&c.direction===car.direction&&Math.abs(c.z-current.z)<1.8&&
      car.direction*(c.x-current.x)>0&&car.direction*(c.x-current.x)<10&&
      (c.roadSpeed??c.speed)<1).sort((a,b)=>car.direction*(a.x-b.x))[0];
    if(!lead)return null;
    if(lead.angerTarget&&(!lead.punch?.dynamic||['exit','chase','strike'].includes(lead.punch.stage))){
      const actor=actors.find(a=>a.id===lead.angerTarget);
      if(actor&&dist(lead,actor)<20)return actor;
    }
    seen.add(lead.id);current=lead;
  }
  return null;
}
export function tickAnger(car,dt,target,now){
  if(now<(car.opponentCooldown||0))return false;
  if(target){
    if(car.angerTarget!==target.id){car.angerTime=0;car.angerLimit=angerLimit(car);}
    car.angerTarget=target.id;car.angerTime=Math.min(car.angerLimit||angerLimit(car),(car.angerTime||0)+dt);
  }else{
    car.angerTime=Math.max(0,(car.angerTime||0)-dt*2.5);
    if(!car.angerTime)car.angerTarget=null;
  }
  return Boolean(target&&angerMeter(car)>=1);
}
export function beginAnger(car,target,road,group=false){
  const side=car.z>=road.z?1:-1,dir=car.direction;
  const doorX=car.x+dir*.35,doorZ=car.z+dir*1.28;
  car.phase='road-punch';car.age=0;car.roadSpeed=0;car.skid=0;car.join=false;car.reaction=null;car.punchCandidate=false;
  car.punch={dynamic:true,target:target.id,x:car.x,z:car.z,dir,sign:side,doorX,doorZ,atX:doorX,atZ:doorZ,
    yaw:Math.atan2(target.x-doorX,target.z-doorZ),stage:'exit',time:0,weapon:group?['fist','spiked','blaster','bat'][Math.abs(car.id)%4]:Math.abs(car.id)%3===1?'fist':'bat',group,hit:false};
}
export function disableAngryDriver(car,kind){
  const p=car?.punch;
  if(!p?.dynamic||!['chase','strike'].includes(p.stage))return false;
  p.stage='down';p.time=0;p.hit=false;p.downKind=kind==='shock'?'shock':'punch';
  car.angerTarget=null;car.angerTime=0;return true;
}
function toward(p,x,z,dt,speed,blocked){
  const dx=x-p.atX,dz=z-p.atZ,d=Math.hypot(dx,dz);
  if(d<.05)return true;
  p.yaw=Math.atan2(dx,dz);
  const step=Math.min(d,speed*dt),nx=p.atX+dx/d*step,nz=p.atZ+dz/d*step;
  if(!blocked(nx,nz)){p.atX=nx;p.atZ=nz;}
  else if(!blocked(nx,p.atZ))p.atX=nx;
  else if(!blocked(p.atX,nz))p.atZ=nz;
  return Math.hypot(x-p.atX,z-p.atZ)<.16;
}
export function stepAngryDriver(car,dt,actors,blocked=()=>false){
  const p=car.punch;if(!p?.dynamic)return null;
  p.time+=dt;car.age+=dt;
  const a=actors.find(x=>x.id===p.target),here={x:p.atX,z:p.atZ};
  if(p.stage==='exit'){
    if(p.time>=ANGER.exit){p.stage='chase';p.time=0;}return null;
  }
  if(p.stage==='down'){
    if(p.time>=(p.downKind==='shock'?ANGER.shockDown:ANGER.punchDown)){p.stage='return';p.time=0;}return null;
  }
  if(p.stage==='return'){
    if(toward(p,p.doorX,p.doorZ,dt,ANGER.returnRun,blocked)){p.stage='enter';p.time=0;}return null;
  }
  if(p.stage==='enter')return p.time>=.85?{done:true,escaped:!!p.downKind}:null;
  if(!a){p.stage='return';p.time=0;return null;}
  if(p.stage==='chase'){
    if(dist(here,a)<(p.weapon==='blaster'?2.9:1.48)){p.stage='strike';p.time=0;p.hit=false;}
    else toward(p,a.x,a.z,dt,ANGER.run,blocked);
    return null;
  }
  if(p.stage==='strike'){
    const dx=a.x-p.atX,dz=a.z-p.atZ;if(Math.hypot(dx,dz)>.05)p.yaw=Math.atan2(dx,dz);
    let event=null;
    if(!p.hit&&p.time>=ANGER.impact){p.hit=true;if(dist(here,a)<(p.weapon==='blaster'?3.2:1.85)&&!blocked((a.x+p.atX)/2,(a.z+p.atZ)/2))event={target:a.id,yaw:p.yaw};}
    if(p.time>=ANGER.cycle){p.stage='chase';p.time=0;}
    return event;
  }
  return null;
}
export function angryDriverFrame(p){
  if(!p?.dynamic||![p.atX,p.atZ,p.yaw,p.time].every(Number.isFinite))return null;
  const t=p.time,stage=p.stage,down=stage==='down',shock=p.downKind==='shock';
  const fall=down?clamp(t/.23)*(1-clamp((t-((shock?ANGER.shockDown:ANGER.punchDown)-.42))/.42)):0;
  const strike=stage==='strike'?t:0;
  return {x:p.atX,z:p.atZ,yaw:p.yaw,pose:['chase','return'].includes(stage)?'run':stage==='strike'?'punch':'idle',
    visible:stage!=='exit'||t>=.55,door:stage==='exit'?Math.sin(Math.PI*clamp(t/ANGER.exit)):
      stage==='enter'?Math.sin(Math.PI*clamp(t/.85)):0,fall,shock:down&&shock,
    pulse:stage==='strike'?clamp((t-.28)/.18)*(1-clamp((t-.56)/.28)):0,strike,stage,weapon:p.weapon};
}
export function paintAngerMeter(ctx,level,stage,phase=0){
  const n=clamp(level),red=n>=.72||stage==='attack';
  ctx.clearRect(0,0,128,128);
  ctx.save();ctx.translate(64,64);
  ctx.shadowColor='rgba(0,0,0,.5)';ctx.shadowBlur=8;
  ctx.beginPath();ctx.arc(0,0,56,0,Math.PI*2);ctx.fillStyle='#17212b';ctx.fill();ctx.shadowBlur=0;
  ctx.lineWidth=8;ctx.strokeStyle='#58636a';ctx.stroke();
  ctx.beginPath();ctx.arc(0,0,56,-Math.PI/2,-Math.PI/2+Math.PI*2*n);ctx.strokeStyle=red?'#ff574c':n>.28?'#ffc747':'#7fe4ac';ctx.lineCap='round';ctx.stroke();
  const g=ctx.createRadialGradient(-13,-18,2,0,0,45);g.addColorStop(0,red?'#ffad70':'#fff49b');g.addColorStop(1,red?'#e84332':'#edaa2c');
  ctx.beginPath();ctx.arc(0,0,43,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();
  ctx.lineWidth=5;ctx.strokeStyle='#39251e';ctx.fillStyle='#39251e';
  for(const s of [-1,1]){
    ctx.beginPath();ctx.ellipse(s*15,-6,4,7,0,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.moveTo(s*7,-16+(red?4:0));ctx.lineTo(s*24,-17-(red?7:0));ctx.stroke();
  }
  ctx.beginPath();
  if(red){ctx.moveTo(-15,20);ctx.quadraticCurveTo(0,5+phase*4,15,20);}
  else if(n>.28){ctx.moveTo(-12,19);ctx.lineTo(12,19);}
  else {ctx.moveTo(-13,13);ctx.quadraticCurveTo(0,26,13,13);}
  ctx.stroke();ctx.restore();
}
