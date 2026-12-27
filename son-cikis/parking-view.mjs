import {buildRouteWheelRig,createRouteWheelMotion} from './route-wheel-visual.mjs';
import {windscreenMaterial} from './auto-glass.mjs?v=1';
import {registerMotor} from './toon-motors.mjs?v=vehicle-rig2';
import {parkingPlan,createParkingShoppers} from './parking-shoppers.mjs?v=stink1';
export function createParkingView({THREE:T,root,store,road,homes,models,market,walkRoute,groundAt,
  createActor,poseActor,disposeActor,collisionBoxes,obstacles=()=>[],guest=()=>false}){
  const plan=parkingPlan(store,road,homes),visuals=new Map();
  const site=new T.Group();site.name='Müşteri otoparkı';root.add(site);site.visible=false;
  const material=color=>new T.MeshStandardMaterial({color,roughness:.87,flatShading:true});
  const bodyPaints=[0x547c7a,0xa48245,0x6b7696].map(material),tailLight=material(0xad463e);
  const asphalt=material(0x555959),paint=material(0xede4b8),curb=material(0x9b9b8e),rubber=material(0x22252a),glass=new T.MeshBasicMaterial({color:0x9edbe7,opacity:.21,transparent:true,depthWrite:false}),metal=material(0xa7aca9),bagMat=material(0xb68b56);
  function box(parent,x,y,z,w,h,d,mat){const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;}
  const floor=groundAt(plan.x,plan.z)+.035;
  box(site,plan.x,floor,plan.z+2,15,.035,15,asphalt);
  for(let i=0;i<4;i++)box(site,plan.x-6+i*4,floor+.025,plan.z,.10,.025,6.4,paint);
  for(const bay of plan.bays){
    box(site,bay.x,floor+.12,bay.z-2.7,2.7,.20,.22,curb);
    box(site,bay.x,floor+.025,bay.z-3.2,3.9,.025,.10,paint);
  }
  const sign=new T.Group();sign.position.set(plan.x-7,floor,plan.z-3);site.add(sign);
  box(sign,0,1.1,0,.09,2.2,.09,metal);box(sign,0,2.15,0,1,.85,.10,material(0x245982));
  // A geometric P keeps the parking sign crisp without a texture download.
  box(sign,-.22,2.15,.065,.09,.58,.03,paint);box(sign,0,2.39,.065,.45,.09,.03,paint);
  box(sign,0,2.15,.065,.45,.09,.03,paint);box(sign,.19,2.27,.065,.09,.25,.03,paint);
  const sim=createParkingShoppers({plan,models,market,walkRoute,blocked:(from,to,id)=>{
    const d=Math.hypot(to.x-from.x,to.z-from.z),nx=(to.x-from.x)/Math.max(.001,d),nz=(to.z-from.z)/Math.max(.001,d);
    return obstacles().some(p=>{const dx=p.x-from.x,dz=p.z-from.z;return Math.hypot(dx,dz)<3&&dx*nx+dz*nz>.2;})||
      [...visuals].some(([other,v])=>other!==id&&Math.hypot(v.car.position.x-from.x,v.car.position.z-from.z)<5&&
        (v.car.position.x-from.x)*nx+(v.car.position.z-from.z)*nz>1&&
        Math.abs((v.car.position.x-from.x)*nz-(v.car.position.z-from.z)*nx)<2.3);
  }});
  function makeCar(row){
    const car=new T.Group();car.name='Otopark müşterisi aracı '+row.id;root.add(car);
    const body=bodyPaints[row.slot];
    box(car,0,.58,0,1.85,.45,4.25,body);box(car,0,.86,1.45,1.78,.18,1.3,body);
    box(car,0,1.5,-.1,1.65,.1,1.9,body);
    box(car,0,1.19,.84,1.55,.55,.04,windscreenMaterial(T,true));box(car,0,1.19,-1.03,1.55,.55,.04,glass);
    box(car,.86,.925,-.1,.08,.28,1.8,body);
    box(car,.86,1.265,-.1,.035,.4,1.8,glass);
    box(car,-.86,1.265,-.75,.035,.4,.47,glass);
    box(car,0,1.0,.62,1.53,.135,.29,rubber);
    // Seated parking driver is posed outside the car hierarchy.
    let visual;registerMotor(car,'parking',{followers:()=>visual?.seated&&visual.actor?[visual.actor]:[]});
    for(const x of [-.8,.8])for(const z of [-1,.84])box(car,x,1.16,z,.08,.65,.08,body);
    box(car,0,.82,-1.65,1.68,.09,1.05,rubber);
    for(const x of [-.4,.4])box(car,x,.99,-.3,.45,.45,.16,rubber);
    const door=new T.Group();door.position.set(-.93,.76,.8);car.add(door);
    box(door,0,.08,-.6,.09,.4,1.3,body);box(door,0,.42,-.6,.04,.35,1.25,glass);
    const trunk=new T.Group();trunk.position.set(0,.92,-1.05);car.add(trunk);
    box(trunk,0,0,-.56,1.78,.10,1.12,body);
    const wheels=[];
    for(const x of [-.94,.94])for(const z of [-1.4,1.4]){
      const wheel=new T.Mesh(new T.CylinderGeometry(.32,.32,.20,10),rubber);wheel.rotation.z=Math.PI/2;wheel.position.set(x,.33,z);wheel.name='wheel-'+(z>0?'front':'back')+'-'+(x>0?'left':'right');car.add(wheel);wheels.push(wheel);
    }
    for(const x of [-.62,.62]){box(car,x,.71,2.14,.33,.15,.03,paint);box(car,x,.71,-2.14,.33,.15,.03,tailLight);}
    const collider={x:row.car.x,z:row.car.z,halfX:1.1,halfZ:2.3,y1:1.65,part:'parking-customer-car'};collisionBoxes.push(collider);
    visual={car,door,trunk,wheels,collider,actor:null,owned:true,bag:null,wheelRig:buildRouteWheelRig(T,car,.32),wheelMotion:createRouteWheelMotion(),seated:false};return visual;
  }
  function remove(v){disposeActor(v.actor);v.car.removeFromParent();const i=collisionBoxes.indexOf(v.collider);if(i>=0)collisionBoxes.splice(i,1);
    v.car.traverse(n=>{if(n.isMesh)n.geometry.dispose();});}
  function render(row,dt){
    let v=visuals.get(row.id);if(!v){v=makeCar(row);visuals.set(row.id,v);}
    v.onFoot=['walking','returning','ready','home'].includes(row.phase);
    v.model=row.model;
    v.car.position.set(row.car.x,groundAt(row.car.x,row.car.z)+.03,row.car.z);v.car.rotation.y=row.car.yaw;v.seated=false;
    const turn=Math.abs(Math.sin(row.car.yaw)),straight=Math.abs(Math.cos(row.car.yaw));
    Object.assign(v.collider,{x:row.car.x,z:row.car.z,halfX:straight*1.03+turn*2.2,halfZ:straight*2.2+turn*1.03});
    v.wheelRig.apply(v.wheelMotion.sample(v.car.position.x,v.car.position.z,v.car.rotation.y,dt));
    const alight=row.phase==='alighting',board=row.phase==='boarding',load=row.phase==='loading';
    v.door.rotation.y=(alight||board)?-1.1:0;
    v.trunk.rotation.x=load?-Math.sin(Math.min(1,row.age/.65)*Math.PI/2)*1.15:0;
    if(row.phase==='shopping'){
      if(v.owned&&v.actor){disposeActor(v.actor);v.actor=null;}
      return;
    }
    if(!v.actor){v.actor=createActor([row.model]);v.owned=true;}
    if(!v.actor)return;
    v.actor.visible=true;
    if(v.actor.userData?.shockUntil>performance.now()){
      if(v.bag)v.bag.visible=false;
      return;
    }
    const driving=['arriving','homebound'].includes(row.phase);
    let p={...row.person},sit=0;
    if(driving||alight||board&&row.age>2){
      const seated=v.car.localToWorld(new T.Vector3(-.40,.42,.05));
      const blend=alight?Math.min(1,row.age/1.3):board?Math.max(0,1-(row.age-2)/1):0;
      p={x:seated.x+(row.person.x-seated.x)*blend,z:seated.z+(row.person.z-seated.z)*blend,y:seated.y*(1-blend)+groundAt(row.person.x,row.person.z)*blend,yaw:row.car.yaw};sit=1-blend;
    }
    v.seated=sit>.99;
    const cushion=v.car.localToWorld(new T.Vector3(-.40,.78,-.05));
    let grips=sit>.8?[-.60,-.20].map(x=>v.car.localToWorld(new T.Vector3(x,1.06,.57))):null;
    if(load&&row.paid){
      const reach=Math.min(1,Math.max(0,(row.age-.6)/1.8));
      grips=[-.16,.16].map(x=>v.actor.localToWorld(new T.Vector3(x,1.0,.25)).lerp(
        v.car.localToWorld(new T.Vector3(x,1.25,-1.65)),reach));
    }
    poseActor(v.actor,{...p,cushion,grips,y:p.y??groundAt(p.x,p.z),walk:['walking','returning','home','boarding'].includes(row.phase)&&sit<.1,sit,duck:load ? .18 : 0},dt);
    if(row.paid&&!v.bag){
      v.bag=new T.Group();box(v.bag,0,.17,0,.36,.34,.23,bagMat);
      box(v.bag,-.12,.4,0,.035,.16,.035,bagMat);box(v.bag,.12,.4,0,.035,.16,.035,bagMat);box(v.bag,0,.48,0,.27,.035,.035,bagMat);root.add(v.bag);
    }
    if(v.bag){
      if(v.bag.parent!==root)root.attach(v.bag);
      const hand=v.actor.localToWorld(new T.Vector3(-.32,.55,.10));
      const cargo=v.car.localToWorld(new T.Vector3(0,.89,-1.65));
      const inTrunk=['boarding','homebound','home'].includes(row.phase);
      const blend=load?Math.min(1,Math.max(0,(row.age-.6)/1.8)):inTrunk?1:0;
      v.bag.position.copy(hand).lerp(cargo,blend);v.bag.rotation.set(0,row.car.yaw,0);
      // The lid conceals the loaded bag until the driver reaches home.
      v.bag.visible=!inTrunk;
    }
  }
  return {
    plan,sim,
    tick(dt,enabled,admit){site.visible=enabled;const rows=sim.tick(dt,{enabled,admit,guest:guest(),paused:id=>visuals.get(id)?.actor?.userData?.shockUntil>performance.now()});const present=new Set(rows.map(r=>r.id));
      for(const [id,v] of visuals)if(!present.has(id)){v.bag?.removeFromParent();remove(v);visuals.delete(id);}
      for(const row of rows)render(row,dt);
    },
    pedestrians(){
      const entries=[];
      for(const [id,v] of visuals)if(v.onFoot&&v.actor)entries.push({key:'parking:'+id,rig:v.actor,model:v.model});
      return entries;
    },
    retireStink:id=>sim.retireStink(id),
    peek:()=>sim.peek(),
    actor:id=>visuals.get(id)?.actor,
    take(id){const v=visuals.get(id);if(!v?.actor||!sim.take(id))return false;v.actor=null;v.owned=false;return true;},
    returnCustomer(customer){const v=visuals.get(customer.parkingId);if(!v)return false;
      const actor=customer.instance;
      if(!sim.returnToCar(customer.parkingId,{x:actor.position.x,z:actor.position.z,yaw:actor.rotation.y},customer.parkingPaid===true))return false;
      v.actor=actor;v.owned=true;
      const bag=actor.children.find(n=>n.userData.carriedByCustomer);if(bag){root.attach(bag);v.bag=bag;}
      return true;
    },
    reset(){sim.reset();for(const v of visuals.values()){v.bag?.removeFromParent();remove(v);}visuals.clear();}
  };
}
