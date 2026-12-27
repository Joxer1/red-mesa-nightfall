// Host-authoritative fictional cartoon road rage. No independent guest AI.
export const ANGER=Object.freeze({warning:.28,red:.72,limit:4,groupLimit:6,run:5.4,returnRun:6.2,exit:1.15,impact:.50,cycle:1.20,shockDown:2.1,punchDown:2.8});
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
    if(lead.angerTarget&&(!lead.punch?.dynamic||['exit','cheer','chase','strike'].includes(lead.punch.stage))){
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
    yaw:Math.atan2(target.x-doorX,target.z-doorZ),stage:'exit',time:0,avoidSign:Math.abs(car.id)%2?1:-1,weapon:group?['fist','spiked','blaster','bat'][Math.abs(car.id)%4]:Math.abs(car.id)%3===1?'fist':'bat',group,hit:false};
}
export function disableAngryDriver(car,kind){
  const p=car?.punch;
  if(!p?.dynamic||!['cheer','chase','strike'].includes(p.stage))return false;
  p.stage='down';p.time=0;p.hit=false;p.downKind=kind==='shock'?'shock':'punch';
  car.angerTarget=null;car.angerTime=0;return true;
}
// Small swept steps and deterministic side choices prevent bodies from
// tunnelling through one another, even on a slow host frame.
function toward(p,x,z,dt,speed,blocked,neighbors){
  let travel=Math.max(0,speed*dt),remaining=32;
  const side=p.avoidSign||1;
  while(travel>.001&&remaining-->0){
    const dx=x-p.atX,dz=z-p.atZ,d=Math.hypot(dx,dz);
    if(d<.14)return true;
    const desired=Math.atan2(dx,dz),step=Math.min(d,travel,.20);
    let moved=false;
    for(const turn of [0,side*.50,-side*.50,side*1.0,-side*1.0,side*1.52,-side*1.52]){
      const heading=desired+turn,nx=p.atX+Math.sin(heading)*step,nz=p.atZ+Math.cos(heading)*step;
      if(blocked(nx,nz)||neighbors.some(other=>{
        const old=Math.hypot(p.atX-other.x,p.atZ-other.z),next=Math.hypot(nx-other.x,nz-other.z);
        return next<(other.radius||.80)&&next<=old+.001;
      }))continue;
      p.atX=nx;p.atZ=nz;p.yaw=heading;moved=true;break;
    }
    if(!moved)break;
    travel-=step;
  }
  return Math.hypot(x-p.atX,z-p.atZ)<.16;
}
export function stepAngryDriver(car,dt,actors,blocked=()=>false,neighbors=[],arena=null){
  const p=car.punch;if(!p?.dynamic)return null;
  p.time+=dt;car.age+=dt;
  const a=actors.find(x=>x.id===p.target),here={x:p.atX,z:p.atZ};
  if(p.stage==='exit'){
    if(p.time>=.55&&neighbors.some(other=>Math.hypot(p.atX-other.x,p.atZ-other.z)<(other.radius||.80))){
      p.time=.54;return null; // wait at the open door rather than spawning through a person
    }
    if(p.time>=ANGER.exit){p.stage=p.group&&arena?.leaderActive?'cheer':'chase';p.time=0;}return null;
  }
  if(p.stage==='down'){
    if(p.time>=(p.downKind==='shock'?ANGER.shockDown:ANGER.punchDown)){p.stage='return';p.time=0;}return null;
  }
  if(p.stage==='return'){
    if(toward(p,p.doorX,p.doorZ,dt,ANGER.returnRun,blocked,neighbors)){p.stage='enter';p.time=0;}return null;
  }
  if(p.stage==='enter')return p.time>=.85?{done:true,escaped:!!p.downKind}:null;
  if(!a){p.stage='return';p.time=0;return null;}
  if(p.stage==='cheer'){
    if(!arena?.leaderActive){p.stage='chase';p.time=0;p.cheerMoving=false;return null;}
    const spot=arena.spot;
    if(spot){
      const before=Math.hypot(p.atX-spot.x,p.atZ-spot.z);
      p.cheerMoving=before>.26;
      if(p.cheerMoving)toward(p,spot.x,spot.z,dt,ANGER.run*.75,blocked,neighbors);
      if(!p.cheerMoving||Math.hypot(p.atX-spot.x,p.atZ-spot.z)<.26){
        p.cheerMoving=false;p.yaw=Math.atan2(a.x-p.atX,a.z-p.atZ);
      }
    }
    return null;
  }
  if(p.stage==='chase'){
    if(dist(here,a)<(p.weapon==='blaster'?2.9:1.48)){p.stage='strike';p.time=0;p.hit=false;}
    else toward(p,a.x,a.z,dt,ANGER.run,blocked,neighbors);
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
  return {x:p.atX,z:p.atZ,yaw:p.yaw,pose:['chase','return'].includes(stage)||stage==='cheer'&&p.cheerMoving?'run':stage==='strike'?'punch':'idle',
    visible:stage!=='exit'||t>=.55,door:stage==='exit'?Math.sin(Math.PI*clamp(t/ANGER.exit)):
      stage==='enter'?Math.sin(Math.PI*clamp(t/.85)):0,fall,shock:down&&shock,
    pulse:stage==='strike'?clamp((t-.28)/.18)*(1-clamp((t-.56)/.28)):0,strike,stage,weapon:p.weapon,cheer:stage==='cheer'&&!p.cheerMoving?t:null};
}
// Continuous, deterministic expression state for the actual skin and emoji.
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
export function driverAngerFace(level,stage,time=0,voice=null){
  const t=Math.max(0,Number.isFinite(time)?time:0);
  const strength=stage==='down'||stage==='return'||stage==='enter'?0:
    stage==='strike'?1:stage==='chase'?.94:stage==='exit'?.86:smooth(clamp(level));
  const breath=.5+.5*Math.sin(t*(stage==='strike'?12:6.7));
  const anger=clamp(strength*(.86+.14*breath));
  // Recorded line cues, when supplied, control the mouth. Otherwise tense
  // jaw/breath cycles give the angry face movement without a fake new line.
  const audible=voice&&voice.speaking;
  const jaw=strength>.38?strength*(.07+.19*breath*breath):0;
  return {time:t,action:stage==='chase'?'chase':'',...(audible?voice:
    {liveSpeech:true,speaking:jaw>.01,speechLevel:jaw}),anger};
}
export function angerEmojiFrame(level,stage,time=0){
  const t=Number.isFinite(time)?time:0,progress=clamp(Number(level)||0);
  const anger=stage==='attack'?1:smooth(progress);
  const breath=.5+.5*Math.sin(t*(4+anger*8));
  const cycle=((t+.75)%2.85+2.85)%2.85;
  const blink=1-smooth(Math.abs(cycle-1.18)/.12);
  const heat=clamp(anger*(.92+.08*breath));
  return {progress,anger,heat,breath,blink,shake:Math.sin(t*21)*anger*anger*2.6,
    eyeHeight:Math.max(.7,(7-anger*3.3+anger*breath*.8)*(1-blink*.96)),
    browTilt:anger*(8+3.5*breath),mouthOpen:anger*(2.5+9*breath*breath),
    smile:1-2*anger};
}
function blendColor(a,b,t){
  const c=a.map((x,i)=>Math.round(x+(b[i]-x)*t));return 'rgb('+c.join(',')+')';
}
export function paintAngerMeter(ctx,level,stage,time=0){
  const f=angerEmojiFrame(level,stage,time),{progress:n,anger,heat,breath}=f;
  ctx.clearRect(0,0,128,128);
  ctx.save();ctx.translate(64,64);
  ctx.shadowColor='rgba(0,0,0,.5)';ctx.shadowBlur=8;
  ctx.beginPath();ctx.arc(0,0,56,0,Math.PI*2);ctx.fillStyle='#17212b';ctx.fill();ctx.shadowBlur=0;
  ctx.lineWidth=8;ctx.strokeStyle='#58636a';ctx.stroke();
  ctx.beginPath();ctx.arc(0,0,56,-Math.PI/2,-Math.PI/2+Math.PI*2*n);
  ctx.strokeStyle=n<.5?blendColor([127,228,172],[255,199,71],n*2):blendColor([255,199,71],[255,87,76],n*2-1);
  ctx.lineCap='round';ctx.stroke();
  ctx.save();ctx.translate(f.shake,anger*Math.sin(time*12)*.9);
  const g=ctx.createRadialGradient(-13,-18,2,0,0,45);
  g.addColorStop(0,blendColor([255,244,155],[255,160,101],heat));
  g.addColorStop(1,blendColor([237,170,44],[228,50,43],heat));
  ctx.beginPath();ctx.arc(0,0,43,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();
  ctx.lineWidth=5;ctx.strokeStyle='#39251e';ctx.fillStyle='#39251e';
  for(const side of [-1,1]){
    ctx.beginPath();ctx.ellipse(side*15,-6,4+anger*.65,f.eyeHeight,side*anger*.16,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.moveTo(side*7,-16+f.browTilt*.45);
    ctx.lineTo(side*24,-17-f.browTilt*.85+anger*breath*.75);ctx.stroke();
    if(anger>.45){
      ctx.globalAlpha=anger*.36;ctx.fillStyle='#a82920';ctx.beginPath();ctx.ellipse(side*27,9,6,3,side*.15,0,Math.PI*2);ctx.fill();
      ctx.globalAlpha=1;ctx.fillStyle='#39251e';
    }
  }
  const y=15+anger*3;
  ctx.beginPath();ctx.moveTo(-14,y);ctx.quadraticCurveTo(0,y+f.smile*15-f.mouthOpen*.55,14,y);
  if(f.mouthOpen>1.7){
    ctx.quadraticCurveTo(0,y+f.smile*15+f.mouthOpen, -14,y);ctx.closePath();ctx.fill();
    if(anger>.65&&breath>.35){
      ctx.strokeStyle='#fff7db';ctx.lineWidth=2;ctx.beginPath();
      ctx.moveTo(-8,y+f.smile*8);ctx.lineTo(8,y+f.smile*8);ctx.stroke();
    }
  }else ctx.stroke();
  ctx.restore();ctx.restore();
}
