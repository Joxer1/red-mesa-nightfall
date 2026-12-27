import {crossingVehicleNose,CROSSING_TIMING} from './station-crossing.mjs?v=1';
import {shockVoice,foley,flightFrame,poseShock,shockBeat} from './comic-impact.mjs?v=masteraudio1';

const runSpeed=3.65, riseAt=5.62, end=riseAt+1.52;
const gap=(p,c)=>(p.x-c.x)*c.direction-crossingVehicleNose(c);
const green=s=>s?.phase==='green'&&s.pedestrian==='stop';
const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const tripDistance=5.3;

export function readImpact(a){
  if(!a||![1,-1].includes(a.dir)||![a.age,a.x,a.z,a.curb].every(Number.isFinite)||
    a.age<0||a.age>=end||Math.abs(a.x)>4096||Math.abs(a.z)>4096||Math.abs(a.curb-a.z)>9)return null;
  return {age:a.age,dir:a.dir,x:a.x,z:a.z,curb:a.curb};
}
function place(row,groundAt){
  const a=row.impact,u=clamp(a.age/1.36);
  row.x=a.x+a.dir*tripDistance*u*(2-u);
  row.z=a.z+(a.curb-a.z)*smooth(a.age/1.06);
  row.y=groundAt(row.x,row.z);
  row.yaw=-a.dir*Math.PI/2;
}

// One lottery per approach, never per frame. An arrival estimate only starts
// the dash. A real, moving bumper must cross the runner in the same lane.
export function createZebraGag({signal,cars,groundAt,random=Math.random,clear=()=>true}){
  let next=0;
  function step(row,p,clock,dt){
    if(!dt)return false;
    const light=signal();
    if(!row.dash){
      if(!green(light)||light.age>CROSSING_TIMING.green-3||clock<next||!shockVoice(row.model))return false;
      if(p.risk===undefined)p.risk=random()<.38;
      if(!p.risk)return false;
      const dir=p.signalLane==='far'?1:-1;
      const car=cars().find(c=>{
        const speed=c.roadSpeed??c.speed,dz=(row.z-c.z)*dir;
        return c.phase==='cruise'&&c.direction===dir&&speed>6&&dz>1.3&&dz<6&&
          Math.abs(gap(row,c)/speed-dz/runSpeed)<.105;
      });
      if(!car)return false;
      p.risk=false;
      if(!clear(row,{x:row.x+dir*(tripDistance+1.95),z:row.z}))return false;
      row.dash={dir,car:car.id,curb:row.z,gap:gap(row,car),lane:car.z};
      row.mode='walk';row.yaw=dir>0?Math.PI:0;
      row.crossing=true;next=clock+48;
      return true;
    }
    const d=row.dash,car=cars().find(c=>c.id===d.car);
    const g=car?gap(row,car):Infinity;
    if(!green(light)||car?.phase!=='cruise'||car.direction!==d.dir||g>=d.gap||Math.abs(car.z-d.lane)>.4)d.abort=true;
    row.mode='walk';row.yaw=d.dir>0?Math.PI:0;
    if(!d.abort){
      const before=row.z;
      row.z-=d.dir*dt*runSpeed;
      if(g<=0&&d.gap>0){
        const fraction=d.gap/(d.gap-g),contact=before+(row.z-before)*fraction;
        if(Math.abs(contact-car.z)<=.98){
          row.impact={age:dt*(1-fraction),dir:d.dir,x:row.x,z:contact,curb:d.curb};
          row.mode='idle';row.dash=null;place(row,groundAt);
          return true;
        }
        d.abort=true;
      }
      if((d.lane-row.z)*d.dir>1)d.abort=true;
      d.gap=g;
    }else{
      row.yaw+=Math.PI;
      row.z+=d.dir*Math.min(Math.abs(d.curb-row.z),dt*runSpeed);
      if(Math.abs(d.curb-row.z)<.001){row.dash=null;row.crossing=false;row.mode='idle';}
    }
    row.y=groundAt(row.x,row.z);
    return true;
  }
  function advance(row,dt,guest=false){
    const a=row.impact;
    a.age=Math.min(end,a.age+dt);place(row,groundAt);
    if(guest)return;
    if(a.age>=1.06)row.crossing=false;
    if(a.age>=end){
      // Rejoin the original waiting point from the pavement. The old
      // signal waypoint retains risk=false, even after the cooldown expires.
      row.route.splice(row.index,0,{x:a.x,z:a.curb});
      row.impact=null;
    }
  }
  return {step,advance,reset(){next=0;}};
}

function makeStars(T,scene){
  const group=new T.Group(),shape=new T.Shape();
  for(let i=0;i<10;i++){
    const r=i%2?.046:.106,t=i*Math.PI/5;
    shape[i?'lineTo':'moveTo'](Math.sin(t)*r,Math.cos(t)*r);
  }
  const geo=new T.ShapeGeometry(shape),gold=new T.MeshBasicMaterial({color:0xffdc3c,side:T.DoubleSide,toneMapped:false});
  for(let i=0;i<4;i++)group.add(new T.Mesh(geo,gold));
  scene.add(group);return group;
}
export function createZebraView(T,{scene,hold,bonesOf,solve,context,listener}){
  let active=null,stars=null;
  function clear(){active=null;if(stars)stars.visible=false;}
  function sync(row,rig){
    if(!row?.impact||!rig?.parent)return clear();
    const {age}=row.impact;
    if(active?.rig!==rig){
      const head=new T.Vector3();
      active={rig,b:bonesOf(rig),head,last:age<.22?-.01:age,
        lines:[{key:'crossing_cry',voice:shockVoice(row.model),at:1.57,name:'Yaya',mood:'tense',
          anchor:()=>head,speaker:()=>rig}]};
    }
    const a=active,p=listener(),v=clamp(1-Math.hypot(row.x-p.x,row.z-p.z)/19);
    if(v>0){
      if(a.last<0){foley(context(),'hit',v);foley(context(),'launch',v);}
      if(a.last<1.06&&age>=1.06)foley(context(),'hit',v*1.28);
      if(a.last<1.52&&age>=1.52)foley(context(),'hit',v*.32);
    }
    a.last=Math.max(a.last,age);
  }
  function draw(camera){
    if(stars)stars.visible=false;
    if(!active?.rig.visible)return;
    const {rig,b,head,last:t}=active;
    hold(rig,b);
    const beat=shockBeat(4.46+Math.max(0,t-riseAt));
    beat.fall*=smooth(t/.94);
    poseShock(T,rig,b,beat,t,false,null,solve);
    if(t<1.52){
      // Spin about the body, not its feet. Release into the same supine
      // pose used for the bounce, sit-up, planted feet and recovery.
      const f=flightFrame(t),pivot=new T.Vector3(0,.83-.65*beat.fall,-.82*beat.fall);
      const center=pivot.clone().applyQuaternion(rig.quaternion);
      rig.rotateX(-f.spin);rig.rotateZ(.24*f.height);
      rig.position.add(center).sub(pivot.applyQuaternion(rig.quaternion));
      rig.position.y+=f.height;
      for(const side of ['left','right']){
        const s=side==='left'?-1:1;
        b[side+'arm']?.rotateZ(s*f.height*.38);
        b[side+'upleg']?.rotateX(s*f.height*.31);
        b[side+'leg']?.rotateX(-f.height*.25);
      }
    }
    // Call for help with a limp double wave, then drop the arm before rising.
    const wave=smooth((t-1.54)/.32)*smooth((riseAt-.23-t)/.48);
    if(wave>0&&b.rightarm){
      const phase=t-1.88,reach=.49+.10*Math.cos(phase*5);
      const target=rig.localToWorld(new T.Vector3(-.24+.20*Math.sin(phase*6),.22+reach,-1.21));
      solve(rig,b.rightarm,b.rightforearm,b.righthand,target,wave,-1,new T.Vector3(-1,0,.35));
      b.neck?.rotateX(wave*(.19+.09*Math.cos(phase*6)));
    }
    (b.head||rig).getWorldPosition(head);head.y+=.5;
    if(t<1.06||t>riseAt)return;
    stars??=makeStars(T,scene);stars.visible=true;
    stars.position.copy(head);stars.position.y-=.15;
    stars.scale.setScalar(smooth((t-1.06)/.19)*smooth((riseAt-t)/.36));
    const facing=camera.getWorldQuaternion(new T.Quaternion());
    stars.children.forEach((m,i)=>{
      const p=t*4.6+i*Math.PI/2;
      m.position.set(.37*Math.sin(p),.069*Math.sin(p*2),.37*Math.cos(p));
      m.quaternion.copy(facing);m.rotateZ(-p);
    });
  }
  return {draw,sync,clear,timeline(p){
    if(!active)return null;
    const {rig,last,lines}=active,{x,z}=rig.position;
    if(Math.hypot(x-p.x,z-p.z)>=19||last>riseAt)return null;
    return {id:'zebra-'+rig.uuid,elapsed:last,x,z,range:19,listener:p,lines};
  }};
}
