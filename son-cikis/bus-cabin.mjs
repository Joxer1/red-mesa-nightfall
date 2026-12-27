// Rework the licensed Grab3D minibus itself rather than covering it with
// another body. Coordinates and primitive ranges measured on the shipped GLB.
export const BUS_CABIN_FLOOR=1.005;
export const BUS_PASSENGER_X=.54;
export const BUS_DOOR=Object.freeze({x:-1.01,z:1.19,lo:.43,hi:2.22,z0:.84,z1:1.62});
const WHEEL_FIRST=5391,WHEEL_END=5759;
export const BUS_WHEEL=Object.freeze({x:.5,y:1.66,z:1.48375,axisY:-.55919,axisZ:.82904});
export const BUS_STEER_LIMIT=1.38;
export function busSteeringAngle(before,after,weight=1){
  const d=after-before;
  return Math.max(-BUS_STEER_LIMIT,Math.min(BUS_STEER_LIMIT,-11*Math.atan2(Math.sin(d),Math.cos(d))))*
    Math.min(1,Math.max(0,weight));
}
const planes=[v=>-.810-v[0],v=>v[1]-BUS_DOOR.lo,v=>BUS_DOOR.hi-v[1],v=>v[2]-BUS_DOOR.z0,v=>BUS_DOOR.z1-v[2]];
function split(poly,measure){
  const outside=[],inside=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],pa=measure(a.data.position),pb=measure(b.data.position);
    (pa>=0?inside:outside).push(a);
    if((pa>=0)===(pb>=0))continue;
    const t=pa/(pa-pb);
    const data=Object.fromEntries(Object.entries(a.data).map(([key,array])=>[key,array.map((n,k)=>n+(b.data[key][k]-n)*t)]));
    const v={data,i:-1};outside.push(v);inside.push(v);
  }
  return {outside,inside};
}
function cabinGeometry(T,mesh,isBody){
  const original=mesh.geometry;
  const pos=original.getAttribute('position'),idx=original.index;
  if(!idx||!pos||(isBody&&idx.count!==9582*3))return null;
  const keys=Object.keys(original.attributes),data={},sizes={};
  for(const k of keys){
    const source=original.attributes[k];data[k]=Array.from(source.array);sizes[k]=source.itemSize;
  }
  if(isBody){
    const floorVertices=new Set(),seatVertices=new Set();
    for(let tri=2771;tri<5391;tri++)for(let k=0;k<3;k++)seatVertices.add(idx.getX(tri*3+k));
    // Retain every original bench/texture, but make the measured 11 cm
    // center slot an actual 52 cm aisle so a walking person fits.
    for(const i of seatVertices)data.position[i*3]+=Math.sign(data.position[i*3])*(BUS_PASSENGER_X-.33);
    // The two upper layers both need to come down. Lower the dedicated
    // floor shell, then the hidden roof of the underlying chassis to clear it.
    for(let tri=2571;tri<2667;tri++)for(let k=0;k<3;k++)floorVertices.add(idx.getX(tri*3+k));
    for(const i of floorVertices)data.position[i*3+1]-=.265;

  }
  // Record which side of each clipping plane every original vertex lies on.
  // The OR of three masks is identical to checking all three vertices against
  // every plane, without allocating up to 15 coordinate arrays per triangle.
  const mask=new Uint8Array(pos.count);
  for(let i=0;i<pos.count;i++){
    const x=data.position[i*3],y=data.position[i*3+1],z=data.position[i*3+2];
    mask[i]=(x<=-.810?1:0)|(y>=BUS_DOOR.lo?2:0)|(y<=BUS_DOOR.hi?4:0)|(z>=BUS_DOOR.z0?8:0)|(z<=BUS_DOOR.z1?16:0);
  }
  const all=[],door=[],wheel=[];
  const vertex=i=>({i,data:Object.fromEntries(keys.map(k=>[k,data[k].slice(i*sizes[k],(i+1)*sizes[k])]))});
  function emit(out,poly){
    for(let i=1;i<poly.length-1;i++)for(const v of [poly[0],poly[i],poly[i+1]]){
      if(v.i<0){
        v.i=data.position.length/3;
        for(const k of keys)data[k].push(...v.data[k]);
      }
      out.push(v.i);
    }
  }
  const footprints=[v=>v[0]+.855,v=>.855-v[0],v=>v[2]+2.87,v=>1.86-v[2]];
  function cutDoor(poly){
    for(const p of planes){
      if(poly.length<3)break;
      const r=split(poly,p);emit(all,r.outside);poly=r.inside;
    }
    emit(door,poly);
  }
  for(let t=0;t<idx.count/3;t++){
    const a=idx.getX(t*3),b=idx.getX(t*3+1),c=idx.getX(t*3+2),vs=[a,b,c];
    if(isBody&&t>=WHEEL_FIRST&&t<WHEEL_END){wheel.push(a,b,c);continue;}
    if(isBody&&t<884&&vs.every(i=>data.normal[i*3+1]>.57&&data.position[i*3+1]>1.12)){
      // The chassis cap spans the whole width as large triangles. Split it
      // at the inside of the body before lowering its hidden central patch;
      // moving only existing interior vertices leaves a solid cap overhead.
      let inner=vs.map(vertex);
      for(const measure of footprints){
        if(inner.length<3)break;
        const r=split(inner,measure);cutDoor(r.outside);inner=r.inside;
      }
      if(inner.length>=3)emit(all,inner.map(({data:v})=>({i:-1,data:{...v,position:[v.position[0],.936,v.position[2]]}})));
      continue;
    }
    if((mask[a]|mask[b]|mask[c])!==31){all.push(a,b,c);continue;}
    cutDoor(vs.map(vertex));
  }
  const attrs=Object.fromEntries(keys.map(k=>[k,new T.BufferAttribute(new original.attributes[k].array.constructor(data[k]),sizes[k],original.attributes[k].normalized)]));
  const build=list=>{
    const g=new T.BufferGeometry();
    for(const k of keys)g.setAttribute(k,attrs[k]);
    g.setIndex(list);
    // Box3 on a shared vertex array would include the whole bus for the door
    // and wheel. Set their exact indexed bounds so they cull as real parts.
    const bounds=new T.Box3(),v=new T.Vector3(),p=attrs.position;
    for(const i of list)bounds.expandByPoint(v.set(p.getX(i),p.getY(i),p.getZ(i)));
    g.boundingBox=bounds;g.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
    return g;
  };
  mesh.geometry=build(all);
  return {door:door.length?build(door):null,wheel:wheel.length?build(wheel):null};
}
// The bus can cross several scene-light combinations in one trip. Use
// its own light-independent materials so a new view never creates a large
// per-pixel lighting shader just for the vehicle. Preserve the authored
// texture/palette and bake a little normal-based shading into the vertices.
export function makeBusRenderMaterials(T,source){
  const simple=new Map(),shaded=new WeakSet();
  source.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.material||Array.isArray(mesh.material))return;
    const original=mesh.material,geometry=mesh.geometry,n=geometry.getAttribute('normal');
    const lighting=!original.transparent&&!!n;
    if(lighting&&!geometry.getAttribute('color')&&!shaded.has(geometry)){
      const colors=new Float32Array(n.count*3);
      for(let i=0;i<n.count;i++){
        const light=Math.max(-1,Math.min(1,.31*n.getX(i)+.86*n.getY(i)+.39*n.getZ(i)));
        const shade=.78+light*.16;
        colors.fill(shade,i*3,i*3+3);
      }
      geometry.setAttribute('color',new T.BufferAttribute(colors,3));
      shaded.add(geometry);
    }
    let material=simple.get(original);
    if(!material){
      material=new T.MeshBasicMaterial({name:original.name,color:original.color,map:original.map,side:original.side,
        transparent:original.transparent,opacity:original.opacity,depthWrite:original.depthWrite,
        vertexColors:!!geometry.getAttribute('color')});
      if(original.transparent)material.forceSinglePass=true;
      simple.set(original,material);
    }
    mesh.material=material;
    mesh.castShadow=mesh.receiveShadow=false;
  });
}
export function installBusCabin(T,source){
  const mesh=source.getObjectByName('minibus_body'),glass=source.getObjectByName('minibus_windows');
  if(!mesh||!glass)return null;
  const edited=cabinGeometry(T,mesh,true);
  if(!edited?.door||!edited?.wheel)return null;
  const windows=cabinGeometry(T,glass,false);
  glass.material=glass.material.clone();
  glass.material.opacity=.265;
  glass.material.depthWrite=false;
  const wheel=new T.Group();wheel.name='Original animated bus steering wheel';
  wheel.position.set(BUS_WHEEL.x,BUS_WHEEL.y,BUS_WHEEL.z);
  const movingWheel=new T.Mesh(edited.wheel,mesh.material);movingWheel.position.copy(wheel.position).negate();
  wheel.add(movingWheel);mesh.add(wheel);
  const door=new T.Group();door.name='Original minibus passenger door';
  door.position.set(BUS_DOOR.x,1.03,BUS_DOOR.z0);mesh.add(door);
  for(const [geom,material] of [[edited.door,mesh.material],[windows?.door,glass.material]]){
    if(!geom)continue;
    const panel=new T.Mesh(geom,material);panel.position.copy(door.position).negate();
    panel.receiveShadow=true;door.add(panel);
  }
  // The lower deck makes the old seat bases float. Twelve small steel
  // supports share one draw call, leave the aisle clear and hide no floor.
  const mount=new T.InstancedMesh(new T.BoxGeometry(.194,.263,.22),
    new T.MeshStandardMaterial({color:0x2c3338,roughness:.82,metalness:.18}),11);
  const mountPose=new T.Matrix4();let n=0;
  for(const z of [.42,-.30,-1.02,-1.74,-2.46])for(const x of [-BUS_PASSENGER_X,BUS_PASSENGER_X]){
    mount.setMatrixAt(n++,mountPose.makeTranslation(x,1.135,z));
  }
  mount.setMatrixAt(n,mountPose.makeTranslation(.5,1.135,1.12));
  mount.instanceMatrix.needsUpdate=true;mount.computeBoundingSphere();mount.name='Minibus seat support rails';mesh.add(mount);
  return bindBusCabin(T,source);
}
// The opposite service clones the already-fitted geometry once, but its
// animated handles and wheel rotations are independent, with no second cut.
export function bindBusCabin(T,source){
  const door=source.getObjectByName('Original minibus passenger door');
  const wheel=source.getObjectByName('Original animated bus steering wheel');
  if(!wheel||!door)return null;
  const movingWheel=wheel.children[0];
  const wheelAxis=new T.Vector3(0,BUS_WHEEL.axisY,BUS_WHEEL.axisZ).normalize();
  const tyreHubs=[],temp=new T.Vector3(),axisX=new T.Vector3(),axisY=new T.Vector3(),axisZ=new T.Vector3();
  const fingerDirection=new T.Vector3(),orientation=new T.Matrix4(),worldWheel=new T.Quaternion();
  source.traverse(node=>{if(/^minibus_wheel_(fl|fr|rl|rr)$/.test(node.name))tyreHubs.push(node);});
  return {
    door,wheel,movingWheel,tyreHubs,
    update(angle,open,roll){
      wheel.quaternion.setFromAxisAngle(wheelAxis,angle);
      door.rotation.y=-1.42*open;
      // Cabin steering wheel rotates in the opposite sense to route yaw.
      // The front hubs turn toward the travel tangent, while rear hubs only roll.
      for(const hub of tyreHubs)hub.rotation.set(roll,/_f/.test(hub.name)?-angle*.31:0,0,'YXZ');
    },
    grip(side,out){
      return wheel.localToWorld(out.copy(temp.set(side*.16,.099,.067)));
    },
    gripPose(side,position=new T.Vector3(),quaternion=new T.Quaternion()){
      // The authored closed hand mesh extends ~6 cm from its wrist along
      // signed local X. Align the *palm*, not just the wrist bone, to the rim.
      // Fingers curl towards the wheel centre and its front, thumbs upwards.
      temp.set(side*.16,.099,.067);
      fingerDirection.copy(temp).normalize().multiplyScalar(-.72).addScaledVector(wheelAxis,.69).normalize();
      axisX.copy(fingerDirection).multiplyScalar(side);
      axisY.copy(wheelAxis).cross(axisX).multiplyScalar(side).normalize();
      axisZ.copy(axisX).cross(axisY).normalize();
      orientation.makeBasis(axisX,axisY,axisZ);
      wheel.getWorldQuaternion(worldWheel);
      quaternion.setFromRotationMatrix(orientation).premultiply(worldWheel);
      position.copy(temp).addScaledVector(fingerDirection,-.062);
      wheel.localToWorld(position);
      return {position,quaternion};
    }
  };
}
