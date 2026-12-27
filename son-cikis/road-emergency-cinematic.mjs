import {windscreenMaterial} from './auto-glass.mjs?v=1';
import {splitPatrolGlass} from './patrol-seating.mjs?v=1';
import {registerMotor} from './toon-motors.mjs?v=vehicle-rig2';
// Storyboard-only scene. All beats, scenery paths and effects are sampled
// from synchronized scene age; none are collision, input or damage rules.
export const CHASE=Object.freeze({run:2140,follow:3110,swish:5250,burst:5580,gone:8950,
  officerStop:14400,officerExit:15130,officerGone:18100});
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const mix=(a,b,t)=>({x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t),z:lerp(a.z,b.z,t)});
const ease=t=>{const p=clamp(t);return p*p*(3-2*p);};
const u=(t,start,end)=>clamp((t-start)/Math.max(1,end-start));
const pos=(x,y,z)=>({x,y,z});
function roadFrame(p,road){
  const source=p.car??pos(p.driver.x,p.victim.y,p.driver.z);
  const roadZ=Number.isFinite(road?.z)?road.z:source.z+4.8;
  const dir=Math.abs(Math.sin(source.yaw))>=.45?Math.sign(Math.sin(source.yaw)):p.driver.x<=p.victim.x?-1:1;
  const lane=dir===1?(road?.far??roadZ+2.15):(road?.near??roadZ-2.15);
  const y=Number.isFinite(road?.y)?road.y+.03:source.y+.03;
  const edge=dir===1?(road?.east??source.x+118):(road?.west??source.x-118);
  const maxAhead=Math.max(23,(edge-source.x)*dir-6);
  const target=pos(source.x+dir*Math.min(43,maxAhead*.52),y,lane);
  const stop=pos(source.x+dir*Math.min(107,maxAhead),y,lane);
  return {source,dir,lane,y,target,stop};
}
export function emergencyChaseFrame(p,age,road){
  const C=CHASE,{source,dir,lane,y,target,stop}=roadFrame(p,road);
  const motion=u(age,C.run,C.burst),join=ease(u(age,C.run,C.run+1130));
  const carTravel=lerp(.2,1,motion)*motion;
  const pre=pos(lerp(source.x,target.x,carTravel),lerp(source.y,y,join),lerp(source.z,lane,join));
  const impact=u(age,C.burst,C.burst+760),skid=ease(u(age,C.burst,C.burst+1450));
  const fling={x:target.x+dir*4.1*skid,y:y+1.35*Math.sin(impact*Math.PI),z:lane+dir*.9*skid};
  const chaseYaw=dir*Math.PI/2,sourceYaw=Number.isFinite(source.yaw)?source.yaw:chaseYaw;
  const carYaw=sourceYaw+Math.atan2(Math.sin(chaseYaw-sourceYaw),Math.cos(chaseYaw-sourceYaw))*join;
  const car={...(age<C.burst?pre:fling),yaw:carYaw+ease(impact)*dir*.22,
    roll:age<C.burst?0:Math.sin(impact*Math.PI)*dir*.66,pitch:age<C.burst?0:Math.sin(impact*Math.PI)*.38,
    visible:age>=C.run&&age<C.gone};
  const pursuit=u(age,C.follow,C.officerStop);
  const initial=source.x-dir*21;
  const mid=target.x-dir*12;
  const patrolX=age<C.burst?lerp(initial,mid,ease(u(age,C.follow,C.burst))):lerp(mid,stop.x,ease(u(age,C.burst,C.officerStop)));
  const patrol={x:patrolX,y,z:lane-dir*.47,yaw:chaseYaw,visible:age>=C.follow&&age<C.officerGone,moving:pursuit<1,
    door:ease(u(age,C.officerStop,C.officerExit))*ease(1-u(age,C.officerGone-650,C.officerGone))};
  const officerStep=ease(u(age,C.officerExit,C.officerGone));
  const officer={x:stop.x+dir*(.24+officerStep*2.8),z:patrol.z+dir*(.86+officerStep*2.5),
    yaw:dir*.86,visible:age>=C.officerExit&&age<C.officerGone};
  const flee=u(age,C.burst+315,C.gone);
  const driver={x:target.x+dir*(1.4+5.6*flee),z:lane-dir*(.91+6.4*flee),yaw:dir===1?2.38:-.76,
    visible:age>=C.burst+315&&age<C.gone};
  // A fixed drawn streak, with an arched trail like a cartoon storyboard.
  // This effect has no hitscan, target entity, physics or damage information.
  const streakT=u(age,C.swish,C.burst),a=pos(mid-dir*14,y+1.55,lane-dir*.62),b=pos(target.x,y+.93,lane);
  const dots=Array.from({length:9},(_,i)=>{
    const t=clamp(streakT-i*.075),v=mix(a,b,t);
    return {...v,y:v.y+Math.sin(t*Math.PI)*4.1,alpha:(1-i*.095)*ease(streakT*15)};
  });
  return {car,patrol,officer,driver,dots,burst:pos(target.x,y+.61,lane),dir,
    streak:age>=C.swish&&age<C.burst,blast:age>=C.burst&&age<C.burst+800,
    flashAge:Math.max(0,age-C.burst),smoke:age>=C.burst+65&&age<C.gone};
}

export function createRoadEmergencyCinematic({THREE,root,mount,groundAt,createDriver=()=>null,createOfficer=()=>null,setAnimation=()=>{},warmVisual=()=>{}}){
  const fx=new THREE.Group();fx.name='Animated roadside comic effects';root.add(fx);
  let sedan=null,patrol=null,officer=null;
  const drivers=new Map();
  const colors={gold:0xf7c464,cream:0xffefb8,grey:0x4d4350,hot:0xff983b};
  const geometry=new THREE.IcosahedronGeometry(1,0);
  function particle(color){
    const material=new THREE.MeshBasicMaterial({color,transparent:true,depthWrite:false});
    const mesh=new THREE.Mesh(geometry,material);mesh.visible=false;fx.add(mesh);return mesh;
  }
  const ribbon=Array.from({length:9},(_,i)=>particle(i===0?colors.cream:colors.gold));
  const blast=Array.from({length:8},(_,i)=>particle(i%3?colors.hot:colors.cream));
  const smoke=Array.from({length:11},(_,i)=>particle(i%4?colors.grey:colors.hot));
  const flashes=Array.from({length:4},(_,i)=>particle(i%2?colors.gold:colors.cream));
  const wheelNodes=root=>{const wheels=[];root.traverse(node=>{if(/^wheel[-_]/i.test(node.name))wheels.push(node);});return wheels;};
  function prepare(node,patrol=false){
    node.name=patrol?'Story patrol · CC0 Kenney':'Story escape sedan · CC0 Kenney';
    node.scale.set(patrol?1.55:1.38,patrol?1.47:1.24,patrol?1.65:1.66);
    node.traverse(m=>{if(m.isMesh){m.castShadow=false;m.receiveShadow=false;}});
    node.updateWorldMatrix(true,true);
    const bounds=new THREE.Box3().setFromObject(node);
    node.userData.cinematicLift=bounds.isEmpty()?0:node.getWorldPosition(new THREE.Vector3()).y-bounds.min.y;
    const screen=windscreenMaterial(THREE);
    if(patrol)splitPatrolGlass(THREE,node.getObjectByName('body'),screen);
    else node.traverse(n=>{if(n.isMesh&&n.material?.name==='Transparent glass'&&n.name!=='DriverPane')n.material=screen;});
    registerMotor(node,patrol?'storyPatrol':'story');
    node.userData.wheels=wheelNodes(node);
    if(patrol){
      node.userData.cinemaDoor=node.getObjectByName('PoliceDriverDoor');
      node.userData.cinemaBeacons=['PoliceBeaconRed','PoliceBeaconBlue'].flatMap((name,i)=>{
        const lens=node.getObjectByName(name);
        if(!lens)return [];
        lens.material=new THREE.MeshBasicMaterial({color:i?0x315aff:0xf23d43,toneMapped:false});
        return [lens];
      });
    }
    warmVisual(node);
    return node;
  }
  function registerActor(actor,clip){
    if(!actor)return null;
    actor.visible=false;
    if(!actor.parent)root.add(actor);
    actor.userData.cinemaClip=clip;setAnimation(actor,clip);
    warmVisual(actor);
    return actor;
  }
  function warm(){
    warmVisual(fx);
    for(const voice of ['f','m'])drivers.set(voice,registerActor(createDriver({voice}),'run'));
    officer=registerActor(createOfficer(),'walk');
    mount('../fuel-visitors/kenney-sedan-window.glb',n=>{sedan=prepare(n);});
    mount('../police/patrol-kenney.glb',n=>{patrol=prepare(n,true);});
  }
  const ground=(p,fallback=p.y)=>{const y=groundAt(p.x,p.z);return Number.isFinite(y)?y:fallback;};
  function showModel(model,p,age,drive){
    if(!model)return;
    model.visible=p.visible;
    if(!p.visible)return;
    const height=p.y+(model.userData.cinematicLift||0);
    model.position.set(p.x,height,p.z);
    model.rotation.set(p.pitch||0,p.yaw,p.roll||0,'YXZ');
    for(const wheel of model.userData.wheels)if(drive)wheel.rotation.x=-p.x*2.5;
    if(model.userData.cinemaDoor)model.userData.cinemaDoor.rotation.y=-1.03*p.door;
    for(const [i,beacon] of (model.userData.cinemaBeacons||[]).entries()){
      const lit=age%230<115?i===0:i===1;
      beacon.material.color.setHex(i===0?(lit?0xff5255:0x661926):(lit?0x5b8aff:0x243560));
    }
  }
  function agent(actor,state,clip){
    if(!actor)return;
    actor.visible=state.visible;
    if(!state.visible)return;
    const offset=Number(actor.userData?.characterGroundOffsetY)||0;
    actor.position.set(state.x,ground(state,0)+offset,state.z);actor.rotation.y=state.yaw;
    if(actor.userData.cinemaClip!==clip){actor.userData.cinemaClip=clip;setAnimation(actor,clip);}
  }
  function setParticle(mesh,p,scale,opacity){
    mesh.position.set(p.x,p.y,p.z);mesh.scale.setScalar(scale);mesh.material.opacity=opacity;
  }
  function flash(p,scale){
    flashes.forEach((m,i)=>{
      m.visible=Boolean(p&&scale>.025);
      if(m.visible)setParticle(m,pos(p.x+(.09+.035*i)*Math.sin(i*2.1),p.y+.075*Math.cos(i*2.3),p.z+.11*Math.cos(i*1.8)),
        (.073+i*.021)*scale,Math.min(1,(1-i*.12)*scale));
    });
  }
  function update(p,age,road){
    const f=emergencyChaseFrame(p,age,road);
    showModel(sedan,f.car,age,age<CHASE.burst);
    showModel(patrol,f.patrol,age,f.patrol.moving);
    if(f.driver.visible&&!drivers.get(p.voice))drivers.set(p.voice,registerActor(createDriver(p),'run'));
    if(f.officer.visible&&!officer)officer=registerActor(createOfficer(p),'walk');
    for(const [voice,driver] of drivers)agent(driver,{...f.driver,visible:f.driver.visible&&p.voice===voice},'run');
    agent(officer,f.officer,'walk');
    for(const [i,m] of ribbon.entries()){
      m.visible=f.streak;
      if(m.visible)setParticle(m,f.dots[i],.18+.035*(i%3),f.dots[i].alpha);
    }
    const t=f.flashAge/800;
    for(const [i,m] of blast.entries()){
      m.visible=f.blast;
      if(!m.visible)continue;
      const r=(1.4+.72*(i%3))*t,a=i*2.39;
      setParticle(m,pos(f.burst.x+r*Math.cos(a),f.burst.y+(1.33+i%3*.34)*t,f.burst.z+r*Math.sin(a)),
        (.16+.69*Math.sin(Math.PI*t))*(.88+(i%4)*.14),Math.max(0,1-t*t));
    }
    const until=(CHASE.gone-age)/650;
    for(const [i,m] of smoke.entries()){
      m.visible=f.smoke;
      if(!m.visible)continue;
      const s=((f.flashAge+i*257)%1900)/1900,a=i*2.45;
      setParticle(m,pos(f.burst.x+.94*Math.cos(a)+s*.96*f.dir,f.burst.y+s*3.5,f.burst.z+.75*Math.sin(a)),
        .17+.65*s,clamp(until)*Math.sin(Math.PI*s)*(.52+i%4*.09));
    }
  }
  function hide(){
    if(sedan)sedan.visible=false;if(patrol)patrol.visible=false;
    for(const driver of drivers.values())if(driver)driver.visible=false;
    if(officer)officer.visible=false;
    for(const m of [...ribbon,...blast,...smoke,...flashes])m.visible=false;
  }
  return {warm,update,flash,hide};
}
