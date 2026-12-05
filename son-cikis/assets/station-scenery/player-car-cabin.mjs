// Poly Molly paints its glazing into a shared palette texture. Split only
// those triangles without changing the original chassis, roof or trim.
function separateGlass(T,mesh,category,sides){
  const g=mesh.geometry,uv=g?.attributes.uv,p=g?.attributes.position;
  if(!g?.index||!uv||!p)return false;
  const fixed=[],clear=[],roll=[];
  for(let i=0;i<g.index.count;i+=3){
    const f=[g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2)];
    const glazed=f.every(v=>[10,11].includes(Math.floor(uv.getX(v)*32)));
    if(!glazed){fixed.push(...f);continue;}
    if(category==='door'){roll.push(...f);continue;}
    const x=f.reduce((s,v)=>s+p.getX(v),0)/3,z=f.reduce((s,v)=>s+p.getZ(v),0)/3;
    // Mirrors stay fixed on the A pillar; only real side glass lowers.
    if(Math.abs(x)>.72&&z<.55)roll.push(...f);
    else if(Math.abs(x)<.72)clear.push(...f);
    else fixed.push(...f);
  }
  if(!clear.length&&!roll.length)return false;
  const slice=indices=>{const h=g.clone();h.setIndex(indices);h.clearGroups();return h;};
  mesh.geometry=slice(fixed);
  function pane(indices,name,opacity){
    if(!indices.length)return null;
    const m=new T.Mesh(slice(indices),new T.MeshBasicMaterial({
      color:0x97c5c5,transparent:true,opacity,side:T.DoubleSide,depthWrite:false
    }));
    m.name=name;m.position.copy(mesh.position);m.quaternion.copy(mesh.quaternion);m.scale.copy(mesh.scale);
    mesh.parent.add(m);return m;
  }
  pane(clear,'Clear windshield and rear glass',.065);
  const side=pane(roll,'Roll-down red car window',.25);
  if(side)sides.push({mesh:side,y:side.position.y});
  return true;
}

export function buildPlayerCarCabin(T,owner,hasModel){
  const sidePanes=[];
  let usedAuthoredGlass=false;
  if(hasModel){
    // Traverse a snapshot: it avoids splitting the newly added child meshes.
    const toSplit=[];
    owner.traverse(o=>{
      if(o.isMesh&&['cabin','door_driver','door_passenger'].includes(o.name))
        toSplit.push(o);
    });
    for(const o of toSplit)usedAuthoredGlass=separateGlass(T,o,o.name==='cabin'?'cabin':'door',sidePanes)||usedAuthoredGlass;
  }
  const cockpit=new T.Group();cockpit.name='Red car driving cockpit';owner.add(cockpit);
  const tone=color=>new T.MeshStandardMaterial({color,roughness:.87,flatShading:true});
  const dash=tone(0x282e30),seat=tone(0x413236),trim=tone(0x68646a),frame=tone(0x8a332d);
  const dial=new T.MeshBasicMaterial({color:0xe6c28d}),dark=tone(0x202226);
  const box=(root,name,pos,size,material)=>{
    const m=new T.Mesh(new T.BoxGeometry(...size),material);m.name=name;m.position.set(...pos);root.add(m);return m;
  };
  if(!usedAuthoredGlass){
    const roof=owner.getObjectByName('Opaque car cabin fallback');
    if(roof)roof.visible=false;
    box(cockpit,'Roof',[0,1.44,-.22],[1.56,.065,1.68],frame);
    const clear=new T.MeshBasicMaterial({color:0x97c5c5,transparent:true,opacity:.09,side:T.DoubleSide,depthWrite:false});
    const pane=box(cockpit,'Clear windshield',[0,1.18,.76],[1.52,.48,.025],clear);
    pane.rotation.x=.38;
    for(const x of [-.75,.75]){
      for(const z of [-1.02,.63]){
        const pillar=box(cockpit,'Window pillar',[x,1.17,z],[.055,.59,.068],frame);
        pillar.rotation.x=z>0?.35:-.20;
      }
      const side=box(cockpit,'Roll-down red car window',[x,1.17,-.18],[.021,.48,1.55],clear);
      side.material=clear.clone();side.material.opacity=.25;sidePanes.push({mesh:side,y:side.position.y});
    }
  }
  box(cockpit,'Dashboard top',[0,1.014,.74],[1.52,.092,.37],dash);
  box(cockpit,'Lower dashboard',[0,.973,.67],[1.39,.10,.25],dash);
  box(cockpit,'Instrument cluster cowling',[.43,1.077,.63],[.39,.13,.19],dark).rotation.x=-.14;
  for(const x of [.34,.52]){
    const speedMark=new T.Mesh(new T.CircleGeometry(.052,12),dial);
    speedMark.name='Visible gauge backlight';speedMark.rotation.y=Math.PI;
    speedMark.position.set(x,1.094,.529);cockpit.add(speedMark);
    box(cockpit,'Gauge needle',[x+.008,1.103,.527],[.010,.047,.007],dark).rotation.z=-.43;
  }
  box(cockpit,'Center console',[0,.98,.09],[.21,.095,.57],dash);
  for(const [x,z] of [[-.44,-.25],[.44,-.25],[-.44,-1.0],[.44,-1.0]]){
    box(cockpit,'Seat cushion',[x,.95,z+.13],[.40,.09,.35],seat);
    box(cockpit,'Seat back',[x,1.075,z-.105],[.38,.32,.086],seat).rotation.x=-.12;
    box(cockpit,'Headrest',[x,1.277,z-.12],[.23,.11,.087],seat);
  }
  const steering=new T.Group();steering.name='Red car steering column';steering.position.set(.44,1.078,.441);
  steering.rotation.x=-.30;cockpit.add(steering);
  const wheel=new T.Group();wheel.name='Red car turning steering wheel';steering.add(wheel);
  wheel.add(new T.Mesh(new T.TorusGeometry(.155,.023,6,18),dark));
  for(const angle of [0,Math.PI*2/3,Math.PI*4/3]){
    const spoke=box(wheel,'Steering spoke',[-Math.sin(angle)*.081,Math.cos(angle)*.081,0],[.036,.134,.023],trim);
    spoke.rotation.z=angle;
  }
  box(wheel,'Horn pad',[0,0,-.026],[.105,.071,.041],dark);
  const shifterPivot=new T.Group();shifterPivot.name='Moving automatic gear lever';shifterPivot.position.set(.02,1.020,.116);cockpit.add(shifterPivot);
  box(cockpit,'Gear selector gate',[.02,1.029,.11],[.125,.018,.22],trim);
  box(shifterPivot,'Shift lever',[0,.064,0],[.026,.143,.026],dark);
  const shifterGrip=box(shifterPivot,'Gear shift knob',[0,.132,0],[.082,.058,.073],dark);
  const windowButton=box(cockpit,'Power window button',[.765,.991,.178],[.070,.025,.089],trim);
  windowButton.rotation.z=.12;
  const seatCenters=[[.44,.008],[-.44,.008],[.44,-.72],[-.44,-.72]];
  const skin=tone(0xba896e),pants=tone(0x34353c),hair=tone(0x342826);
  function createOccupant(i){
    const [x,z]=seatCenters[i],seatGroup=new T.Group(),body=new T.Group();
    seatGroup.name='Seated red car player '+(i+1);body.name='Seated body '+(i+1);
    seatGroup.position.set(x,0,z);cockpit.add(seatGroup);seatGroup.add(body);
    const shirt=tone(0x935e40);
    box(body,'Seated torso',[0,1.085,-.142],[.31,.305,.217],shirt).rotation.x=-.16;
    box(body,'Seated hips',[0,.986,-.081],[.30,.12,.21],pants);
    for(const sx of [-.087,.087]){
      box(body,'Bent leg',[sx,.957,.08],[.125,.104,.265],pants);
    }
    const head=new T.Mesh(new T.IcosahedronGeometry(.113,1),skin);
    head.scale.set(.84,1.12,.89);head.position.set(0,1.294,-.123);body.add(head);
    const cap=new T.Mesh(new T.IcosahedronGeometry(.113,0),hair);
    cap.scale.set(.95,.48,.90);cap.position.set(0,1.358,-.146);body.add(cap);
    const arms=[];
    for(const side of [-1,1]){
      const upper=box(seatGroup,'Bent sleeve',[0,0,0],[.080,1,.076],shirt);
      const fore=box(seatGroup,'Bent forearm',[0,0,0],[.071,1,.066],shirt);
      const palm=box(seatGroup,'Player hand',[0,0,0],[.063,.045,.077],skin);
      const finger=box(seatGroup,'Finger contacting cabin control',[0,0,0],[.018,.021,.053],skin);
      finger.visible=false;
      arms.push({side,upper,fore,palm,finger});
    }
    seatGroup.visible=false;
    return {seatGroup,body,shirt,arms,id:null};
  }
  const riders=seatCenters.map((_,i)=>createOccupant(i));
  const up=new T.Vector3(0,1,0),line=new T.Vector3(),contact=new T.Vector3(),point=new T.Vector3();
  function orientSegment(mesh,a,b){
    line.copy(b).sub(a);mesh.position.copy(a).lerp(b,.5);
    mesh.scale.y=Math.max(.001,line.length());mesh.quaternion.setFromUnitVectors(up,line.normalize());
  }
  function toSeat(item,target,out){
    item.updateWorldMatrix(true,false);
    return target.worldToLocal(item.getWorldPosition(out));
  }
  function smooth(v){v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);}
  function pulse(t,hold=.40,end=.72){
    return smooth(t/.17)*(1-smooth((t-hold)/(end-hold)));
  }
  const gearStops={R:-.46,N:-.20,D1:.16,D2:.27,D3:.37,D4:.46};
  let glassOpen=0,windowAge=Infinity,shiftAge=Infinity,prevWindow=0,prevShift=0,lever=0;
  let viewer=-1,seatIds=[];
  return {
    setViewer(slot){viewer=slot;},
    update(dt,pose,seats,visualFor){
      if(pose.windowSerial!==prevWindow){prevWindow=pose.windowSerial;windowAge=0;}
      if(pose.shiftSerial!==prevShift){prevShift=pose.shiftSerial;shiftAge=0;}
      const step=Math.max(0,dt);windowAge+=step;shiftAge+=step;
      const windowHand=pulse(windowAge,.30,.57),gearHand=pulse(shiftAge,.36,.63);
      if(windowAge>=.17)glassOpen+=(Number(pose.windowsOpen)-glassOpen)*(1-Math.exp(-step*8));
      for(const {mesh,y} of sidePanes){
        mesh.position.y=y-.57*glassOpen;mesh.visible=glassOpen<.94;
      }
      windowButton.position.y=.991-.011*windowHand;
      wheel.rotation.z=Math.max(-1,Math.min(1,pose.steering||0))*1.18;
      if(shiftAge>=.17)lever+=((gearStops[pose.gear]??-.20)-lever)*(1-Math.exp(-step*15));
      shifterPivot.rotation.x=lever;
      seatIds=seats||[];
      for(const [i,r] of riders.entries()){
        const id=seatIds[i];
        if(!id){r.seatGroup.visible=false;r.id=null;continue;}
        r.seatGroup.visible=true;r.body.visible=i!==viewer;
        const visual=visualFor(id);
        const color=visual?.outfitColor;
        if(typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color))r.shirt.color.set(color);
        else if(r.id!==id)r.shirt.color.setHex(0x935e40);
        r.id=id;
        for(const a of r.arms){
          const side=a.side,driver=i===0;
          const shoulder=new T.Vector3(side*.133,1.185,-.11);
          const elbow=new T.Vector3(side*.172,1.053,.039);
          const wrist=new T.Vector3(side*.123,.991,.117);
          let finger=0;
          if(driver){
            wheel.localToWorld(contact.set(side*.128,.062,-.026));
            wrist.copy(r.seatGroup.worldToLocal(contact));
            elbow.set(side*.173,1.038,.113);
            const bend=side===1?windowHand:gearHand;
            if(bend>.001){
              const target=side===1?windowButton:shifterGrip;
              toSeat(target,r.seatGroup,point);
              point.y+=side===1?.041:.019;point.z-=side===1?.040:.019;
              wrist.lerp(point,bend);
              elbow.lerp(new T.Vector3(side*(side===1?.22:.20),1.035,.051),bend);
              if(side===1)finger=windowHand;
            }
          }
          orientSegment(a.upper,shoulder,elbow);orientSegment(a.fore,elbow,wrist);
          a.palm.position.copy(wrist);
          line.copy(wrist).sub(elbow).normalize();
          a.palm.rotation.set(-.34*line.y,Math.atan2(line.x,Math.max(.04,line.z)),0);
          a.finger.visible=finger>.63;
          if(a.finger.visible){
            toSeat(windowButton,r.seatGroup,point);
            a.finger.position.copy(wrist).lerp(point,.61);
            a.finger.rotation.x=.65;
          }
        }
      }
    }
  };
}
