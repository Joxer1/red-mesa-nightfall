import {handAnatomy,anatomicalPalm,solveNativeArm} from '../../native-arm-contact.mjs?v=1';
import {buildRedCarBoardingDoors} from './red-car-boarding.mjs?v=portal-performance1';
import {RED_CAR_CABIN_SEATS,redCarShiftFrame,normalizeRedCarHeadLook} from '../../player-car.mjs?v=native-fitted1';

export function isCabinBeltCap(vertices){
  return vertices.length===3&&vertices.every(({x,y,z,swatch})=>
    Math.abs(x)<.865&&Math.abs(y-.96)<.0008&&z>=-1.451&&z<=.921&&swatch===4
  );
}

// The stock GLB has a second, body-colored filler behind each real
// front-door pane. Its five triangles are not marked as glass in the
// texture. Remove the filler, never the roof rail, pillar or sill.
export function isCabinFrontWindowFiller(vertices){
  if(vertices.length!==3)return false;
  const side=Math.sign(vertices[0].x);
  const on=(x,y,z,v)=>Math.abs(side*v.x-x)<.0008&&Math.abs(v.y-y)<.0008&&Math.abs(v.z-z)<.0008;
  const aperture=[[.86,.96,-.08],[.86,.96,.92],[.83,1.0675,.72],[.74,1.39,.12],[.74,1.39,-.08]];
  return side!==0&&vertices.every(v=>v.swatch===4&&aperture.some(([x,y,z])=>on(x,y,z,v)));
}

export function isCabinBodyCap(vertices){
  // Poly Molly's solid body also has painted cross-sections front and rear
  // of the door seam. Do not remove any triangle on the exterior side skin.
  if(vertices.length!==3||!vertices.some(v=>v.x<-.80)||!vertices.some(v=>v.x>.80))return false;
  const near=(value,target)=>Math.abs(value-target)<.0008;
  const has=(axis,value)=>vertices.some(v=>near(v[axis],value));
  // Below the rear belt cap are more full-width bulkheads at knee height.
  // These never form the side skin, wheels, apron, hood or trunk lid.
  if(vertices.every(v=>(v.swatch===4||v.swatch===8)&&Math.abs(v.x)>.90&&v.z>=-1.536&&v.z<=-.919&&v.y<=.771))return true;
  if(!vertices.every(v=>v.swatch===3))return false;
  if(vertices.every(v=>near(v.y,.768))&&has('z',-.96)&&has('z',-.095))return true;
  if(vertices.every(v=>near(v.y,.76))&&has('z',-1.453)&&has('z',-.093))return true;
  if((vertices.every(v=>near(v.z,-.96))||vertices.every(v=>near(v.z,-.095)))&&vertices.some(v=>near(v.y,.768)))return true;
  if(vertices.every(v=>near(v.y,.968))&&has('z',.90)&&has('z',-.095))return true;
  if(vertices.every(v=>near(v.y,.970))&&has('z',-1.453)&&has('z',-.093))return true;
  return vertices.every(v=>near(v.z,-.095)||near(v.z,-.093))&&vertices.some(v=>v.y>=.968-.0008);
}

// The source GLB is built as a closed showroom mesh: large opaque side
// sheets are baked into the stationary body, behind the real hinged
// meshes. Those sheets are a second door when a hinge opens. Match the
// actual authored planes, not arbitrary paint or outer pillar vertices.
export function cabinDoorBacking(vertices){
  const side=Math.sign(vertices[0]?.x),near=(a,b)=>Math.abs(a-b)<.0013;
  if(!side||vertices.length!==3||!vertices.every(v=>Math.sign(v.x)===side))return null;
  const all=fn=>vertices.every(v=>fn(Math.abs(v.x),v.y,v.z,v.swatch));
  const three=(x,values)=>values.some(v=>near(x,v));
  if(all((x,y,z,slot)=>slot===4&&three(x,[.82,.83])&&three(y,[.29,.968])&&three(z,[-.095,.90])))
    return 'duplicate';
  if(all((x,y,z,slot)=>slot===7&&near(x,.917)&&three(y,[.29,.945])&&three(z,[-.097,-.92])))
    return 'duplicate';
  if(all((x,y,z,slot)=>slot===3&&near(x,.91)&&three(y,[.212,.237,.768])&&three(z,[-.095,-.96])))
    return 'rear-sill';
  if(all((x,y,z,slot)=>slot===3&&three(x,[.908,.912,.878,.882])&&three(y,[.76,.79,.94,.97])&&three(z,[-1.423,-1.453,-.123,-.093])))
    return 'rear-quarter';
  return null;
}
function clipBacking(face,axis,limit){
  const clipped=[];
  for(let i=0;i<face.length;i++){
    const a=face[i],b=face[(i+1)%face.length];
    const da=a.position[axis]-limit,db=b.position[axis]-limit;
    if(da<=0)clipped.push(a);
    if((da<=0)!==(db<=0)){
      const t=da/(da-db),v={};
      for(const [key,row] of Object.entries(a))v[key]=row.map((value,k)=>value+(b[key][k]-value)*t);
      clipped.push(v);
    }
  }
  return clipped;
}
function openPlayerBody(T,mesh){
  const g=mesh.geometry,uv=g?.attributes.uv,p=g?.attributes.position;
  if(!g?.index||!uv||!p)return;
  const attrs=Object.entries(g.attributes),arrays=Object.fromEntries(attrs.map(([name,attr])=>[name,Array.from(attr.array)]));
  const keep=[];
  let next=p.count,touched=false;
  const attrRow=(att,i)=>Array.from({length:att.itemSize},(_,k)=>att.array[i*att.itemSize+k]);
  function addClipped(ids,axis,limit){
    const raw=ids.map(i=>Object.fromEntries(attrs.map(([name,att])=>[name,attrRow(att,i)])));
    const clean=clipBacking(raw,axis,limit);
    const base=next;
    for(const v of clean){for(const [key,row] of Object.entries(v))arrays[key].push(...row);next++;}
    for(let i=1;i+1<clean.length;i++)keep.push(base,base+i,base+i+1);
  }
  for(let i=0;i<g.index.count;i+=3){
    const f=[g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2)];
    const triangle=f.map(v=>({x:p.getX(v),y:p.getY(v),z:p.getZ(v),swatch:Math.floor(uv.getX(v)*32)}));
    if(isCabinBodyCap(triangle)){touched=true;continue;}
    const blocker=cabinDoorBacking(triangle);
    if(blocker){
      touched=true;
      if(blocker==='rear-sill')addClipped(f,1,.306);
      if(blocker==='rear-quarter')addClipped(f,2,-.914);
      continue;
    }
    keep.push(...f);
  }
  if(!touched)return;
  const opened=g.clone();opened.setIndex(keep);opened.clearGroups();
  for(const [name,att] of attrs)if(arrays[name].length!==att.array.length)
    opened.setAttribute(name,new T.BufferAttribute(new att.array.constructor(arrays[name]),att.itemSize,att.normalized));
  mesh.geometry=opened;
}

// Poly Molly paints its glazing into a shared palette texture. Split only
// those triangles without changing the original chassis, roof or trim.
function separateGlass(T,mesh,category,sides){
  const g=mesh.geometry,uv=g?.attributes.uv,p=g?.attributes.position;
  if(!g?.index||!uv||!p)return false;
  const fixed=[],clear=[],roll=[];
  for(let i=0;i<g.index.count;i+=3){
    const f=[g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2)];
    const glazed=f.every(v=>[10,11].includes(Math.floor(uv.getX(v)*32)));
    if(!glazed){
      // The authored exterior-only sedan caps the entire cabin at belt height
      // with four triangles. Remove just that cap to open the real footwells.
      if(category==='cabin'){
        const polygon=f.map(v=>({x:p.getX(v),y:p.getY(v),z:p.getZ(v),swatch:Math.floor(uv.getX(v)*32)}));
        if(isCabinBeltCap(polygon)||isCabinFrontWindowFiller(polygon))continue;
      }
      fixed.push(...f);continue;
    }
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

// Interior trim is mostly small low-poly fittings. Batch identical
// materials and primitive shapes so it does not become dozens of mobile draws.
function batchCabinTrim(T,cockpit,controls){
  const sets=new Map(), transform=new T.Matrix4(), scale=new T.Vector3();
  for(const mesh of [...cockpit.children]){
    if(!mesh.isMesh||mesh.material.transparent||mesh.children.length||controls.includes(mesh))continue;
    const type=mesh.geometry.type;
    if(type!=='BoxGeometry'&&type!=='CylinderGeometry')continue;
    const key=type+mesh.material.uuid;
    if(!sets.has(key))sets.set(key,[]);
    sets.get(key).push(mesh);
  }
  for(const meshes of sets.values()){
    if(meshes.length<3)continue;
    const isBox=meshes[0].geometry.type==='BoxGeometry';
    const unit=isBox?new T.BoxGeometry(1,1,1):new T.CylinderGeometry(1,1,1,10);
    const batch=new T.InstancedMesh(unit,meshes[0].material,meshes.length);
    batch.name='Batched cabin trim';
    batch.userData.fittings=meshes.map(mesh=>mesh.name);
    for(const [i,mesh] of meshes.entries()){
      const p=mesh.geometry.parameters;
      if(isBox)scale.set(p.width,p.height,p.depth);else scale.set(p.radiusTop,p.height,p.radiusTop);
      transform.compose(mesh.position,mesh.quaternion,scale);
      batch.setMatrixAt(i,transform);
      cockpit.remove(mesh);mesh.geometry.dispose();
    }
    cockpit.add(batch);
  }
}

const carBoneKey=name=>String(name||'').toLowerCase().replace(/^mixamorig:?/,'').replace(/[^a-z0-9]/g,'');

function aimCabinSegment(T,bone,child,target){
  const pivot=bone.getWorldPosition(new T.Vector3());
  const from=child.getWorldPosition(new T.Vector3()).sub(pivot);
  const toward=target.clone().sub(pivot);
  if(from.lengthSq()<1e-8||toward.lengthSq()<1e-8)return;
  const world=new T.Quaternion().setFromUnitVectors(from.normalize(),toward.normalize())
    .multiply(bone.getWorldQuaternion(new T.Quaternion()));
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(world));
  bone.updateWorldMatrix(true,true);
}

function solveCabinChain(T,upper,lower,tip,target,bend){
  if(!upper||!lower||!tip)return;
  const a=upper.getWorldPosition(new T.Vector3());
  const b=lower.getWorldPosition(new T.Vector3());
  const c=tip.getWorldPosition(new T.Vector3());
  const u=a.distanceTo(b),l=b.distanceTo(c),direction=target.clone().sub(a);
  if(direction.lengthSq()<1e-8||Math.min(u,l)<.01)return;
  const d=T.MathUtils.clamp(direction.length(),Math.abs(u-l)+.006,u+l-.003);
  direction.normalize();
  const pole=bend.clone().addScaledVector(direction,-bend.dot(direction)).normalize();
  const reach=(u*u+d*d-l*l)/(2*d);
  const joint=a.clone().addScaledVector(direction,reach)
    .addScaledVector(pole,Math.sqrt(Math.max(0,u*u-reach*reach)));
  aimCabinSegment(T,upper,lower,joint);
  aimCabinSegment(T,lower,tip,a.clone().addScaledVector(direction,d));
}

function carHandCenter(T,avatar,hand,side){
  const mesh=avatar.getObjectByName(side===1?'hand_L':'hand_R'), geometry=mesh?.geometry;
  if(!mesh?.isSkinnedMesh||!geometry?.attributes.position)return new T.Vector3();
  const v=new T.Vector3(),box=new T.Box3(),vertices=geometry.attributes.position;
  mesh.updateMatrixWorld(true);
  for(let i=0;i<vertices.count;i++){
    mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
    box.expandByPoint(hand.worldToLocal(v));
  }
  return box.isEmpty()?new T.Vector3():box.getCenter(v);
}

export function fitCarAvatar(T,asset,cloneResult,anchor,driver,{driverHipZ=.062}={}){
  const avatar=cloneResult?.object;
  const clip=asset?.animations?.find(a=>a.name.toLowerCase()==='sit');
  if(!avatar||!clip)return null;
  const bones={},heads=[],skinMeshes=[];
  avatar.traverse(node=>{
    if(node.isBone)bones[carBoneKey(node.name)]=node;
    if(node.isMesh&&/^(head|neck|hair|cap|hat|face|eye)/i.test(node.name||''))heads.push(node);
    if(node.isSkinnedMesh)skinMeshes.push(node);
  });
  const {head,neck,leftupleg,rightupleg}=bones;
  if(!head||!leftupleg||!rightupleg)return null;
  avatar.rotation.set(0,0,0);avatar.position.set(0,0,0);avatar.scale.setScalar(1);
  const mixer=new T.AnimationMixer(avatar);
  mixer.clipAction(clip).play();mixer.setTime(clip.duration*.54);
  avatar.updateMatrixWorld(true);
  const thighs=leftupleg.getWorldPosition(new T.Vector3()).lerp(rightupleg.getWorldPosition(new T.Vector3()),.5);
  const headCenter=head.getWorldPosition(new T.Vector3());
  const headBounds=new T.Box3();
  for(const mesh of heads)if(!/^neck/i.test(mesh.name))headBounds.union(new T.Box3().setFromObject(mesh,true));
  const headTop=Number.isFinite(headBounds.max.y)?headBounds.max.y:headCenter.y+.17;
  const baseY=anchor.cushionY+.049;
  const scale=T.MathUtils.clamp(Math.min(
    (anchor.eyeY+.015-baseY)/Math.max(.28,headCenter.y-thighs.y),
    (1.353-baseY)/Math.max(.35,headTop-thighs.y)
  ),.43,.94);
  avatar.scale.setScalar(scale);
  // Give the driver room for the elbows to travel between the rim and
  // the console rather than folding the arms behind the shifter.
  const hipZ=driver?driverHipZ:.010;
  avatar.position.set(-thighs.x*scale,baseY-thighs.y*scale,hipZ-thighs.z*scale);
  avatar.updateMatrixWorld(true);
  const arms=new Map();
  for(const side of [-1,1]){
    const prefix=side===1?'left':'right';
    const upper=bones[prefix+'upleg'],lower=bones[prefix+'leg'],foot=bones[prefix+'foot'];
    if(upper&&lower&&foot){
      const soleOrientation=foot.getWorldQuaternion(new T.Quaternion());
      const footTag=side===1?'L':'R';
      const sole=new T.Box3();
      for(const name of ['foot_'+footTag,'toe_'+footTag]){
        const mesh=avatar.getObjectByName(name);
        if(mesh)sole.union(new T.Box3().setFromObject(mesh,true));
      }
      const restingAnkle=foot.getWorldPosition(new T.Vector3());
      const soleDepth=Number.isFinite(sole.min.y)?Math.max(.025,restingAnkle.y-sole.min.y):.056;
      const ankle=new T.Vector3(side*.094,(anchor.z>-.5?.534:.522)+soleDepth,driver?.303:.258);
      solveCabinChain(T,upper,lower,foot,ankle,new T.Vector3(0,.14,1));
      foot.quaternion.copy(foot.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(soleOrientation));
      foot.updateWorldMatrix(true,true);
    }
    const arm=bones[prefix+'arm'],fore=bones[prefix+'forearm'],hand=bones[prefix+'hand'];
    if(arm&&fore&&hand)arms.set(side,{arm,fore,hand,palmCenter:carHandCenter(T,avatar,hand,side),anatomy:handAnatomy(T,hand,bones,prefix),
      baseArm:arm.quaternion.clone(),baseFore:fore.quaternion.clone(),baseHand:hand.quaternion.clone()});
  }
  for(const mesh of skinMeshes){
    mesh.computeBoundingSphere();
    // Seat animation sweeps a hand from rim to console; let that remain
    // visible at the camera edge without disabling normal frustum culling.
    if(/arm|hand/i.test(mesh.name)&&mesh.boundingSphere)mesh.boundingSphere.radius+=.26;
    if(/^(head|neck|hair|cap|hat|face|eye)/i.test(mesh.name)&&mesh.boundingSphere)mesh.boundingSphere.radius+=.075;
  }
  const torso=bones.spine??bones.spine1;
  // Bind the native neck and head separately; leave shoulders/seat/arms in
  // their measured rig. The seat frame, not a bone's artist-specific local
  // axes, defines left/right and up/down for every shipped avatar.
  const lookBones={head,neck,headRest:head.quaternion.clone(),neckRest:neck?.quaternion.clone()};
  return {avatar,heads,arms,torso,lookBones,baseTorso:torso?.quaternion.clone(),dispose(){
    mixer.stopAllAction();mixer.uncacheRoot(avatar);avatar.removeFromParent();
    for(const skeleton of new Set(skinMeshes.map(mesh=>mesh.skeleton)))skeleton.dispose();
    cloneResult.dispose?.();
  }};
}

// The car points along local +Z, so occupants see the wheel from its
// negative-Z face. Left-positive steering needs the opposite model rotation.
export function redCarSteeringWheelAngle(steering){
  return -Math.max(-1,Math.min(1,Number.isFinite(steering)?steering:0))*1.18;
}

// At full lock a palm slides along the rim rather than asking a short avatar
// arm to follow the original material point out past its natural reach.
export function redCarRimGrip(side,steering,radius=.159){
  const rotation=redCarSteeringWheelAngle(steering);
  const excess=Math.sign(rotation)*Math.max(0,Math.abs(rotation)-.58);
  const angle=Math.atan2(.051,side*.151)-excess;
  return {x:radius*Math.cos(angle),y:radius*Math.sin(angle),z:-.016};
}

export function buildPlayerCarCabin(T,owner,hasModel,clonePlayerCarOccupant,{externalShell=false,sidePanes=[],automatic=false,comfort=false}={}){
  let usedAuthoredGlass=externalShell;
  if(hasModel&&!externalShell){
    const body=owner.getObjectByName('body');if(body?.isMesh)openPlayerBody(T,body);
    // Traverse a snapshot: it avoids splitting the newly added child meshes.
    const toSplit=[];
    owner.traverse(o=>{
      if(o.isMesh&&['cabin','door_driver','door_passenger'].includes(o.name))
        toSplit.push(o);
    });
    for(const o of toSplit)usedAuthoredGlass=separateGlass(T,o,o.name==='cabin'?'cabin':'door',sidePanes)||usedAuthoredGlass;
  }
  const boarding=buildRedCarBoardingDoors(T,owner,sidePanes);
  const cockpit=new T.Group();cockpit.name='Red car driving cockpit';owner.add(cockpit);
  const tone=color=>new T.MeshStandardMaterial({color,roughness:.87,flatShading:true});
  const dash=tone(0x2e393d),charcoal=tone(0x232629),seat=tone(0x4b3e37),seatInset=tone(0x67564b);
  const trim=tone(0x53565a),frame=tone(0x8a332d),rubber=tone(0x252424),metal=tone(0x9a9c98);
  const ink=new T.MeshBasicMaterial({color:0xdaad75}),red=new T.MeshBasicMaterial({color:0xe06750});
  const box=(root,name,pos,size,material)=>{
    const m=new T.Mesh(new T.BoxGeometry(...size),material);m.name=name;m.position.set(...pos);root.add(m);return m;
  };
  const cylinder=(root,name,pos,radius,length,material,rotate=true)=>{
    const m=new T.Mesh(new T.CylinderGeometry(radius,radius,length,10),material);
    m.name=name;m.position.set(...pos);if(rotate)m.rotation.x=Math.PI/2;root.add(m);return m;
  };
  if(!usedAuthoredGlass){
    const roof=owner.getObjectByName('Opaque car cabin fallback');
    const solid=owner.getObjectByName('Solid car body fallback');
    if(roof)roof.visible=false;
    if(solid)solid.visible=false;
    box(cockpit,'Chassis floor shell',[0,.44,0],[1.83,.27,4.39],frame);
    box(cockpit,'Bonnet shell',[0,.76,1.53],[1.83,.44,1.34],frame);
    box(cockpit,'Trunk shell',[0,.76,-1.81],[1.83,.42,.78],frame);
    box(cockpit,'Roof',[0,1.44,-.22],[1.56,.065,1.68],frame);
    const clear=new T.MeshBasicMaterial({color:0x97c5c5,transparent:true,opacity:.09,side:T.DoubleSide,depthWrite:false});
    const pane=box(cockpit,'Clear windshield',[0,1.197,.64],[1.52,.52,.018],clear);
    pane.rotation.x=-.60;
    box(cockpit,'Rear windshield',[0,1.186,-1.18],[1.49,.55,.018],clear).rotation.x=.33;
    for(const x of [-.755,.755]){
      box(cockpit,'Metal outer sill',[x,.75,-.23],[.20,.40,2.01],frame);
      for(const z of [-1.02,-.12,.63]){
        const pillar=box(cockpit,'Window pillar',[x,1.17,z],[.055,.59,.068],frame);
        pillar.rotation.x=z>.3?-.49:z<-.3?.32:0;
      }
      const side=box(cockpit,'Roll-down red car window',[x,1.17,-.18],[.021,.48,1.55],clear);
      side.material=clear.clone();side.material.opacity=.25;sidePanes.push({mesh:side,y:side.position.y});
    }
  }
  const floorY=.515, dashZ=.762;
  box(cockpit,'Recessed carpet floor',[0,floorY-.028,-.22],[1.68,.056,2.12],charcoal);
  box(cockpit,'Footwell firewall',[0,.708,.825],[1.68,.391,.15],dash);
  box(cockpit,'Rear parcel shelf',[0,.942,-1.354],[1.54,.068,.30],dash);
  for(const x of [-.445,.445])
    box(cockpit,'Front footwell rubber mat',[x,floorY+.006,.33],[.45,.013,.47],rubber);
  for(const x of [.40,.54]){
    box(cockpit,'Driver pedal',[x,.646,.646],[.084,.107,.023],rubber).rotation.x=.38;
  }
  box(cockpit,'Windshield base cowl',[0,.983,.903],[1.64,.039,.160],dash);
  box(cockpit,'Dashboard upper pad',[0,1.018,dashZ],[1.70,.08,.282],dash).rotation.x=-.046;
  box(cockpit,'Instrument fascia',[0,.963,.718],[1.62,.117,.232],charcoal);
  box(cockpit,'Dash trim strip',[0,.989,.593],[1.55,.017,.016],trim);
  box(cockpit,'Glove compartment',[-.437,.926,.606],[.43,.087,.018],dash);
  box(cockpit,'Glove compartment latch',[-.437,.942,.593],[.065,.013,.008],metal);
  box(cockpit,'Instrument binnacle',[.445,1.062,.664],[.354,.119,.203],charcoal).rotation.x=-.082;
  const gaugeNeedles=[];
  for(const x of [.359,.53]){
    cylinder(cockpit,'Gauge bezel',[x,1.067,.556],.058,.014,trim);
    cylinder(cockpit,'Gauge inset',[x,1.067,.546],.051,.010,charcoal);
    const pivot=new T.Group();pivot.name='Instrument needle pivot';pivot.position.set(x,1.067,.536);cockpit.add(pivot);
    box(pivot,'Instrument needle',[0,.019,0],[.005,.039,.004],red);gaugeNeedles.push(pivot);
    for(const t of [-1.9,-1.35,-.7,0,.7,1.35,1.9]){
      const mark=box(cockpit,'Gauge tick',[x+Math.sin(t)*.043,1.067+Math.cos(t)*.043,.538],[.003,.007,.002],ink);
      mark.rotation.z=-t;
    }
  }
  box(cockpit,'Center stack',[0,.888,.627],[.269,.25,.23],dash).rotation.x=-.17;
  box(cockpit,'HVAC vents',[0,.987,.499],[.211,.037,.018],charcoal);
  box(cockpit,'Vent divider',[0,.987,.487],[.015,.037,.010],trim);
  box(cockpit,'Stereo face',[0,.931,.512],[.207,.035,.031],charcoal);
  box(cockpit,'Stereo LCD',[-.023,.932,.494],[.098,.016,.005],ink);
  for(const x of [-.072,0,.072])cylinder(cockpit,'Climate knob',[x,.869,.511],.018,.018,trim);
  box(cockpit,'Center tunnel',[0,.658,-.125],[.245,.275,1.09],dash);
  box(cockpit,'Console armrest',[0,.816,-.366],[.205,.058,.371],seat);
  const gate=box(cockpit,'Console shift gate',[.125,.821,.085],[.144,.024,.206],charcoal);
  box(gate,'Selector slot',[0,.015,0],[.036,.006,.158],trim);
  box(gate,'Gear indicator backlight',[-.049,.014,0],[.008,.004,.122],ink);
  const shifterPivot=new T.Group();shifterPivot.name='Moving automatic gear lever';shifterPivot.position.set(.125,.849,.085);cockpit.add(shifterPivot);
  cylinder(shifterPivot,'Shift lever',[0,.034,0],.011,.068,metal,false);
  const shifterGrip=box(shifterPivot,'Gear shift knob',[0,.073,0],[.050,.033,.038],charcoal);
  if(automatic){gate.visible=false;shifterPivot.visible=false;}
  const windowButton=box(cockpit,'Power window button',[.756,.937,.049],[.046,.017,.056],charcoal);
  windowButton.rotation.z=.095;
  boarding.addTrim(0,windowButton);
  for(const side of [-1,1]){
    const front=side>0?0:1,rear=front+2;
    boarding.addTrim(front,box(cockpit,'Front interior door card',[side*(externalShell?.73:.831),.795,.38],[.089,.332,externalShell?.65:.92],dash));
    boarding.addTrim(rear,box(cockpit,'Rear interior door card',[side*(externalShell?.73:.831),.795,-.53],[.089,.332,externalShell?.64:.83],dash));
    boarding.addTrim(front,box(cockpit,'Padded door armrest',[side*.782,.907,.29],[.121,.067,.425],trim));
    boarding.addTrim(front,box(cockpit,'Interior door release',[side*.778,.969,.342],[.048,.036,.105],metal));
    boarding.addTrim(rear,box(cockpit,'Interior rear door release',[side*.778,.959,-.688],[.048,.035,.105],metal));
  }
  const mirror=new T.Group();mirror.position.set(0,1.305,.407);mirror.name='Interior rear-view mirror';cockpit.add(mirror);
  box(mirror,'Mirror stem',[0,.023,.039],[.021,.078,.022],trim).rotation.x=-.4;
  box(mirror,'Mirror frame',[0,0,0],[.205,.057,.026],charcoal);
  box(mirror,'Mirror glass',[0,0,-.015],[.184,.041,.004],metal);
  for(const {x,z,cushionY} of RED_CAR_CABIN_SEATS){
    box(cockpit,'Seat rails',[x,.574,z+.015],[.316,.105,.37],charcoal);
    box(cockpit,'Seat cushion',[x,cushionY-.042,z+.038],[.422,.084,.43],seat);
    box(cockpit,'Seat cushion insert',[x,cushionY-.003,z+.046],[.259,.014,.353],seatInset);
    for(const sx of [-.168,.168])
      box(cockpit,'Seat bolster',[x+sx,cushionY+.017,z+.038],[.085,.044,.365],seat).rotation.z=-Math.sign(sx)*.15;
    box(cockpit,'Seat back',[x,.948,z-.168],[.412,.465,.092],seat).rotation.x=-.23;
    box(cockpit,'Seat back insert',[x,.955,z-.118],[.269,.382,.022],seatInset).rotation.x=-.23;
    box(cockpit,'Seat headrest',[x,1.207,z-.225],[.238,.132,.103],seat);
  }
  const steering=new T.Group();steering.name='Red car steering column';steering.position.set(.445,comfort?1.077:1.034,comfort?.167:.169);
  steering.rotation.x=-.36;cockpit.add(steering);
  cylinder(steering,'Steering column housing',[0,0,.101],.048,.20,charcoal);
  const wheel=new T.Group();wheel.name='Red car turning steering wheel';steering.add(wheel);
  const rimRadius=comfort?.152:.159;
  wheel.add(new T.Mesh(new T.TorusGeometry(rimRadius,comfort?.020:.018,8,28),rubber));
  for(const angle of [Math.PI/2,-Math.PI/2,Math.PI]){
    const spoke=box(wheel,'Steering spoke',[-Math.sin(angle)*.095,Math.cos(angle)*.095,0],[.034,.139,.023],trim);
    spoke.rotation.z=angle;
  }
  box(wheel,'Horn pad',[0,0,-.017],[.115,.083,.042],charcoal);
  batchCabinTrim(T,cockpit,[windowButton]);
  const skin=tone(0xba896e),pants=tone(0x34353c),hair=tone(0x342826);
  function createOccupant(i,anchor){
    const {x,z,cushionY,eyeY}=anchor;
    const seatGroup=new T.Group(),body=new T.Group(),face=new T.Group();
    seatGroup.name='Seated red car player '+(i+1);body.name='Seated body '+(i+1);
    seatGroup.position.set(x,0,z);cockpit.add(seatGroup);seatGroup.add(body,face);
    const shirt=tone(0x935e40);
    box(face,'Seated torso',[0,.932,-.027],[.324,.287,.172],shirt).rotation.x=-.15;
    box(body,'Seated hips',[0,cushionY+.053,-.043],[.292,.093,.189],pants);
    for(const sx of [-.083,.083]){
      box(body,'Seated thigh',[sx,cushionY+.050,.113],[.134,.096,.291],pants).rotation.x=.094;
      box(body,'Seated lower leg',[sx,.653,.248],[.112,.262,.099],pants).rotation.x=-.12;
      box(body,'Seated shoe',[sx,.550,.306],[.116,.060,.192],charcoal);
    }
    const headTurn=new T.Group();headTurn.name='Fallback red car head pivot';
    headTurn.position.set(0,eyeY-.104,-.017);face.add(headTurn);
    const head=new T.Mesh(new T.IcosahedronGeometry(.107,1),skin);
    head.name='Seated head';head.scale.set(.88,1.18,.91);head.position.set(0,.072,.003);headTurn.add(head);
    box(face,'Seated neck',[0,eyeY-.135,-.017],[.098,.089,.093],skin);
    const cap=new T.Mesh(new T.IcosahedronGeometry(.109,0),hair);
    cap.name='Seated hair';cap.scale.set(.94,.48,.91);cap.position.set(0,.146,-.022);headTurn.add(cap);
    for(const sx of [-.034,.034])box(headTurn,'Seated eye',[sx,.089,.091],[.014,.018,.009],charcoal);
    box(headTurn,'Seated nose',[0,.067,.096],[.021,.025,.023],skin);
    const arms=[];
    for(const side of [-1,1]){
      const upper=box(seatGroup,'Bent sleeve',[0,0,0],[.080,1,.076],shirt);
      const fore=box(seatGroup,'Bent forearm',[0,0,0],[.067,1,.060],shirt);
      const palm=box(seatGroup,'Player hand',[0,0,0],[.061,.042,.074],skin);
      const finger=box(seatGroup,'Finger contacting cabin control',[0,0,0],[.017,.018,.049],skin);
      finger.visible=false;
      arms.push({side,upper,fore,palm,finger});
    }
    seatGroup.visible=false;
    return {seatGroup,body,face,headTurn,lookYaw:0,lookPitch:0,shirt,arms,id:null,model:null,color:null,rig:null};
  }
  const riders=RED_CAR_CABIN_SEATS.map((anchor,i)=>createOccupant(i,anchor));
  const up=new T.Vector3(0,1,0),line=new T.Vector3(),contact=new T.Vector3(),point=new T.Vector3();
  const faceEuler=new T.Euler(0,0,0,'YXZ');
  const seatWorldLook=new T.Quaternion(),worldAim=new T.Quaternion();
  const seatFrameInverse=new T.Quaternion(),parentLook=new T.Quaternion(),localFace=new T.Quaternion();
  const requestedLook={yaw:0,pitch:0};
  function aimSeatHead(r,look,weight){
    normalizeRedCarHeadLook(look,requestedLook);
    r.lookYaw+=(requestedLook.yaw-r.lookYaw)*weight;
    r.lookPitch+=(requestedLook.pitch-r.lookPitch)*weight;
    const rig=r.rig?.lookBones;
    if(!rig){r.headTurn.rotation.set(-r.lookPitch,r.lookYaw,0,'YXZ');return;}
    r.seatGroup.getWorldQuaternion(seatWorldLook);
    seatFrameInverse.copy(seatWorldLook).invert();
    function rotate(bone,rest,share){
      if(!bone||!rest||!bone.parent)return;
      bone.parent.getWorldQuaternion(parentLook);
      faceEuler.set(-r.lookPitch*share,r.lookYaw*share,0,'YXZ');
      worldAim.copy(seatWorldLook).multiply(localFace.setFromEuler(faceEuler)).multiply(seatFrameInverse);
      bone.quaternion.copy(parentLook).invert().multiply(worldAim).multiply(parentLook).multiply(rest);
      bone.updateWorldMatrix(false,true);
    }
    rotate(rig.neck,rig.neckRest,.22);
    rotate(rig.head,rig.headRest,rig.neck?.parent ? .78 : 1);
  }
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
  let glassOpen=0,windowAge=Infinity,prevWindow=0;
  let viewer=-1,seatIds=[];
  return {
    setViewer(slot){viewer=slot;},
    boarding,
    fittedBoardActor:slot=>riders[slot]?.rig?.avatar??null,
    update(dt,pose,seats,visualFor,boardingFrames=[]){
      boarding.apply(boardingFrames);
      if(pose.windowSerial!==prevWindow){prevWindow=pose.windowSerial;windowAge=0;}
      const step=Math.max(0,dt);windowAge+=step;
      const gazeWeight=1-Math.exp(-Math.min(.25,step)*16);
      const shift=automatic?{angle:0,grip:0,shifting:false}:redCarShiftFrame(pose.gear,pose.shift,pose.turnGrip);
      const windowHand=shift.shifting||shift.grip>.04?0:pulse(windowAge,.30,.57);
      const gearHand=shift.grip;
      if(windowAge>=.17)glassOpen+=(Number(pose.windowsOpen)-glassOpen)*(1-Math.exp(-step*8));
      for(const {mesh,y,travel=.57} of sidePanes){
        mesh.position.y=y-travel*glassOpen;mesh.visible=glassOpen<.94;
      }
      windowButton.position.y=.937-.006*windowHand;
      wheel.rotation.z=redCarSteeringWheelAngle(pose.steering);
      gaugeNeedles[0].rotation.z=1.88-3.76*Math.min(Math.abs(pose.speed||0)/19,1);
      gaugeNeedles[1].rotation.z=1.56-3.10*Math.min(Math.abs(pose.speed||0)/17+.10,1);
      shifterPivot.rotation.x=shift.angle;
      seatIds=seats||[];
      for(const [i,r] of riders.entries()){
        const id=seatIds[i];
        if(!id){
          r.seatGroup.visible=false;r.id=null;r.model=null;r.lookYaw=r.lookPitch=0;
          if(r.rig){r.clearFingers?.(r.rig.avatar);r.rig.dispose();}
          r.rig=null;continue;
        }
        r.seatGroup.visible=!boardingFrames[i]?.shown;
        if(id!==r.id)r.lookYaw=r.lookPitch=0;
        const visual=visualFor(id), color=visual?.outfitColor;
        const model=visual?.model??null;
        if(id!==r.id||model!==r.model||color!==r.color){
          if(r.rig){r.clearFingers?.(r.rig.avatar);r.rig.dispose();}
          r.rig=null;r.model=model;r.color=color;
          if(model&&clonePlayerCarOccupant){
            const cloned=clonePlayerCarOccupant(model,color);
            r.rig=fitCarAvatar(T,model,cloned,RED_CAR_CABIN_SEATS[i],i===0,{driverHipZ:automatic?.062:.026});
            if(r.rig)r.seatGroup.add(r.rig.avatar);
            else cloned?.dispose?.();
          }
        }
        r.face.visible=!r.rig&&i!==viewer;r.body.visible=!r.rig;
        if(r.rig)for(const node of r.rig.heads)node.visible=i!==viewer;
        if(!r.rig&&typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color))r.shirt.color.set(color);
        else if(r.id!==id)r.shirt.color.setHex(0x935e40);
        r.id=id;r.clearFingers=visual?.clearFingers;
        if(i===0&&r.rig?.torso){
          const t=r.rig.torso;
          t.quaternion.copy(r.rig.baseTorso);
          const steerTurn=T.MathUtils.clamp(Number(pose.steering)||0,-1,1);
          if(gearHand>.001||Math.abs(steerTurn)>.025){
            const inSeat=r.seatGroup.getWorldQuaternion(new T.Quaternion());
            const axis=new T.Vector3(0,0,1).applyQuaternion(inSeat);
            const lean=new T.Quaternion().setFromAxisAngle(axis,.21*gearHand-.031*steerTurn*(1-gearHand));
            const body=t.getWorldQuaternion(new T.Quaternion()).premultiply(lean);
            t.quaternion.copy(t.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(body));
          }
          t.updateWorldMatrix(true,true);
        }
        aimSeatHead(r,visual?.look,gazeWeight);
        if(r.rig&&i!==viewer&&r.seatGroup.visible)visual?.poseVoiceFace?.(r.rig.avatar);
        for(const a of r.arms){
          const side=a.side,driver=i===0;
          const outfitArm=r.rig?.arms.get(side);
          a.upper.visible=a.fore.visible=a.palm.visible=!r.rig;
          a.finger.visible=false;
          if(r.rig&&!driver)continue;
          const shoulder=new T.Vector3(side*.137,1.019,-.035);
          const elbow=new T.Vector3(side*.187,.843,.054);
          const wrist=new T.Vector3(side*.125,.811,.192);
          let finger=0;
          if(driver){
            const pointOnRim=redCarRimGrip(side,pose.steering,rimRadius);
            wheel.localToWorld(contact.set(pointOnRim.x,pointOnRim.y,pointOnRim.z));
            wrist.copy(r.seatGroup.worldToLocal(contact));
            elbow.set(side*.211,.866,.183);
            const bend=side===1?windowHand:gearHand;
            if(bend>.001){
              const target=side===1?windowButton:shifterGrip;
              toSeat(target,r.seatGroup,point);
              // The target is the actual control surface. The solver below
              // backs off the wrist by the original avatar's own palm offset.
              point.y+=side===1?.011:.020;point.z-=side===1?.029:0;
              const transfer=Math.sin(Math.PI*bend);
              wrist.lerp(point,bend);
              // Lift clear of the spokes on the reach and take a lower,
              // less pronounced return. Remain exact at the moving control.
              const returning=Number(pose.shift?.age)>.57;
              wrist.y+=transfer*(side===1?.037:returning?.021:.046);
              wrist.z-=transfer*(returning?.035:.019);
              elbow.lerp(new T.Vector3(side*(side===1?.233:.182),.860,.172),bend);
              if(side===1)finger=windowHand;
            }
          }
          if(r.rig){
            if(outfitArm){
              const {arm,fore,hand,palmCenter,anatomy,baseArm,baseFore,baseHand}=outfitArm;
              arm.quaternion.copy(baseArm);fore.quaternion.copy(baseFore);hand.quaternion.copy(baseHand);
              arm.updateWorldMatrix(true,true);
              const seatWorld=r.seatGroup.getWorldQuaternion(new T.Quaternion());
              const palmWorld=r.seatGroup.localToWorld(wrist.clone());
              const reach=side===1?windowHand:gearHand;
              const handWorld=hand.getWorldQuaternion(new T.Quaternion());
              let offset=hand.localToWorld(palmCenter.clone()).sub(hand.getWorldPosition(new T.Vector3()));
              let aimDigits,aimPalm;
              if(anatomy){
                // Use the rim's actual moving radial/tangent frame. On
                // both sides the palm faces the rubber, the thumb lands
                // inside the circle, and the fingers curl over the far edge.
                const rim=redCarRimGrip(side,pose.steering,rimRadius);
                const wheelQ=wheel.getWorldQuaternion(new T.Quaternion());
                const inward=new T.Vector3(-rim.x,-rim.y,0).normalize().applyQuaternion(wheelQ);
                const face=new T.Vector3(0,0,1).applyQuaternion(wheelQ);
                const up=new T.Vector3(0,1,0).applyQuaternion(seatWorld);
                const fingerDir=face.clone().addScaledVector(inward,.59).addScaledVector(up,.16);
                const palmToward=inward.clone().addScaledVector(face,.30);
                const shiftDir=new T.Vector3(side===1?.72:-.46,-.33,.78).applyQuaternion(seatWorld);
                const shiftPalm=new T.Vector3(0,-1,0).applyQuaternion(seatWorld);
                aimDigits=fingerDir.lerp(shiftDir,reach).normalize();
                aimPalm=palmToward.lerp(shiftPalm,reach).normalize();
                handWorld.copy(anatomicalPalm(T,aimDigits,aimPalm)).multiply(anatomy.fromNative);
                offset=anatomy.grip.clone().multiply(hand.getWorldScale(new T.Vector3())).applyQuaternion(handWorld);
              }else if(offset.lengthSq()>1e-5){
                const gripDir=new T.Vector3(side*.12,-.14,1).lerp(
                  new T.Vector3(side===1?.55:-.73,side===1?-.19:-.31,.62),reach).normalize().applyQuaternion(seatWorld);
                const rotate=new T.Quaternion().setFromUnitVectors(offset.clone().normalize(),gripDir);
                handWorld.premultiply(rotate);offset.applyQuaternion(rotate);
              }
              const bendWorld=new T.Vector3(side,-.85,.38).lerp(
                new T.Vector3(side===1?.46:.35,-.94,-.62),reach).applyQuaternion(seatWorld);
              const target=palmWorld.clone().sub(offset);
              if(anatomy){
                solveNativeArm(T,arm,fore,hand,target,bendWorld);
                if(side===-1){
                  // A world-space palm target alone can bend the wrist
                  // backwards when the forearm reaches sideways. Limit the
                  // digit axis to the forearm's own reachable cone, then
                  // replant the anatomical palm on the original control.
                  const wanted=aimDigits;
                  // Reuse the current solution so reach stays continuous
                  // even when last frame selected a different point on rim.
                  for(let pass=0;pass<2;pass++){
                    const lower=hand.getWorldPosition(new T.Vector3()).sub(fore.getWorldPosition(new T.Vector3())).normalize();
                    const angle=lower.angleTo(wanted),limit=.57;
                    const turn=new T.Quaternion().setFromUnitVectors(lower,wanted);
                    const axis=lower.clone().applyQuaternion(new T.Quaternion().slerp(turn,Math.min(1,limit/Math.max(.001,angle))));
                    handWorld.copy(anatomicalPalm(T,axis,aimPalm)).multiply(anatomy.fromNative);
                    const grip=anatomy.grip.clone().multiply(hand.getWorldScale(new T.Vector3())).applyQuaternion(handWorld);
                    solveNativeArm(T,arm,fore,hand,palmWorld.clone().sub(grip),bendWorld);
                  }
                }
              }else solveCabinChain(T,arm,fore,hand,target,bendWorld);
              hand.quaternion.copy(hand.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(handWorld));
              hand.updateWorldMatrix(true,true);
              const handSide=side===1?'left':'right';
              if(anatomy){
                const blend=T.MathUtils.smoothstep(reach,.18,.92);
                visual?.poseFingers?.(r.rig.avatar,handSide,'wheel',1,
                  {mode:side===1?'point':'grip',weight:blend});
              }else visual?.poseFingers?.(r.rig.avatar,handSide,finger>.58?'point':'grip',1);
            }
            continue;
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
