const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=(x,z)=>({x,z});
const phases=new Set(['arriving','alighting','walking','ready','shopping','returning','loading','boarding','homebound','home']);
export function parkingPlan(store,road,homes=[]){
  // The empty western apron, between the west boundary and the shop. Keep
  // the tree belt at z=-26.5 and the shop's front entrance unobstructed.
  const x=store.x-19,z=store.z-1;
  const bays=[-4,0,4].map(dx=>({x:x+dx,z,yaw:Math.PI}));
  const entry=point(x-8,road.near-4),aisle=point(x-8,z+9);
  return {x,z,bays,entry,aisle,exit:point(x+8,road.near-4),road,homes,
    contains:(px,pz,pad=0)=>px>x-8-pad&&px<x+7+pad&&pz>z-4-pad&&pz<road.near+pad};
}
export function createParkingShoppers({plan,models,market,walkRoute=(a,b)=>[b],blocked=()=>false}){
  let rows=[],clock=0,serial=0,nextAt=3;
  function route(row,points,phase){row.route=points.map(p=>({...p}));row.index=0;row.phase=phase;row.age=0;}
  function move(row,dt,speed,car){
    const pose=car?row.car:row.person;
    let travel=dt*speed;
    while(travel>0&&row.index<row.route.length){
      const goal=row.route[row.index],d=gap(pose,goal),step=Math.min(travel,d);
      if(car&&blocked(pose,goal,row.id))return false;
      if(d>.001){const target=Math.atan2(goal.x-pose.x,goal.z-pose.z)+(car&&row.phase==='homebound'&&row.index===0?Math.PI:0);pose.x+=(goal.x-pose.x)*step/d;pose.z+=(goal.z-pose.z)*step/d;
        pose.yaw+=Math.atan2(Math.sin(target-pose.yaw),Math.cos(target-pose.yaw))*Math.min(1,dt*(car?3:12));}
      if(d<=step+.001){pose.x=goal.x;pose.z=goal.z;row.index++;}
      travel-=Math.max(step,.001);
    }
    return row.index>=row.route.length;
  }
  function launch(){
    const slot=[0,1,2].map(i=>(serial+i)%3).find(i=>!rows.some(r=>r.slot===i))??-1;
    const model=models[serial%models.length];if(slot<0||!model||!plan.homes.length)return;
    const home=plan.homes[serial%plan.homes.length],bay=plan.bays[slot];
    const car={x:home.x+home.width*.65,z:home.z-3,yaw:Math.PI};
    const row={id:++serial,slot,model,home:home.id,car,person:{...car},phase:'arriving',age:0,paid:false};
    // Travel along the far lane before joining the near lane at the eastern
    // turnaround; enter the apron from the western driveway.
    route(row,[point(car.x,plan.road.far),point(plan.road.approach+38,plan.road.far),
      point(plan.road.approach+43,plan.road.near),point(plan.entry.x+7,plan.road.near),plan.entry,plan.aisle,
      point(bay.x,bay.z+9),bay],'arriving');
    rows.push(row);
  }
  function returnToCar(id,position,paid=false){
    const row=rows.find(r=>r.id===id&&r.phase==='shopping');if(!row)return false;
    const bay=plan.bays[row.slot],trunk=point(bay.x,bay.z+2.85);
    const path=walkRoute(position,trunk);if(!path)return false;
    row.person={...position};row.paid=paid;route(row,path,'returning');return true;
  }
  return {
    tick(delta,{enabled=false,admit=false,guest=false,paused=null}={}){
      if(guest)return rows;
      const dt=Math.min(.1,Math.max(0,delta));clock+=dt;
      if(enabled&&admit&&rows.length<2&&clock>=nextAt){launch();nextAt=clock+38;}
      for(const row of rows){
        if(paused?.(row.id))continue;
        row.age+=dt;const bay=plan.bays[row.slot];
        if(row.phase==='arriving'&&move(row,dt,6,true)){
          row.car.yaw=bay.yaw;row.person={x:bay.x+1.3,z:bay.z+.5,yaw:Math.PI/2};row.phase='alighting';row.age=0;
        }else if(row.phase==='alighting'&&row.age>=1.5){
          const path=walkRoute(row.person,market);
          if(path)route(row,path,'walking');
        }else if(row.phase==='walking'&&move(row,dt,1.5,false)){row.phase='ready';row.age=0;}
        else if(row.phase==='ready'&&(!admit||row.age>120)){
          row.phase='shopping';returnToCar(row.id,row.person,false);
        }else if(row.phase==='returning'&&move(row,dt,1.45,false)){
          row.person.yaw=Math.PI;row.phase='loading';row.age=0;
        }else if(row.phase==='loading'&&row.age>=3.5){
          route(row,[point(bay.x+1.45,bay.z+2.7),point(bay.x+1.3,bay.z+.5)],'boarding');
        }else if(row.phase==='boarding'&&move(row,dt,1.3,false)&&row.age>=3){
          const home=plan.homes.find(h=>h.id===row.home)||plan.homes[0];
          route(row,[point(bay.x,bay.z+8),point(plan.exit.x,bay.z+9),plan.exit,point(plan.exit.x-6,plan.road.near),
            point(home.x+home.width*.65-12,plan.road.near),point(home.x+home.width*.65-16,plan.road.far),
            point(home.x+home.width*.65,plan.road.far),point(home.x+home.width*.65,home.z-3)],'homebound');
        }else if(row.phase==='homebound'&&move(row,dt,6,true)){
          const home=plan.homes.find(h=>h.id===row.home)||plan.homes[0];
          row.person={x:row.car.x-1.3,z:row.car.z,yaw:0};
          route(row,[home.porch,home.threshold,home.inside],'home');
        }else if(row.phase==='home'&&move(row,dt,1.4,false))row.done=true;
      }
      rows=rows.filter(r=>!r.done);return rows;
    },
    peek:()=>rows.find(r=>r.phase==='ready'),
    retireStink(id){const r=rows.find(r=>r.id===id&&['walking','returning','ready','home'].includes(r.phase));if(!r)return false;rows=rows.filter(row=>row!==r);return true;},
    take(id){const r=rows.find(r=>r.id===id&&r.phase==='ready');if(!r)return false;r.phase='shopping';r.age=0;return true;},
    returnToCar,
    snapshot:()=>rows.map(({route,index,...r})=>({...r,car:{...r.car},person:{...r.person}})),
    sync(raw){
      if(!Array.isArray(raw))return;
      const ids=new Set();rows=raw.slice(0,2).filter(r=>{
        const ok=Number.isSafeInteger(r?.id)&&r.id>0&&!ids.has(r.id)&&[0,1,2].includes(r.slot)&&models.includes(r.model)&&
          phases.has(r.phase)&&Number.isFinite(r.age)&&r.age>=0&&[r.car,r.person].every(p=>p&&['x','z','yaw'].every(k=>Number.isFinite(p[k])&&Math.abs(p[k])<5000));
        if(ok)ids.add(r.id);return ok;
      }).map(r=>({...r,car:{...r.car},person:{...r.person},paid:r.paid===true}));
    },
    reset(){rows=[];clock=0;nextAt=3;}
  };
}
