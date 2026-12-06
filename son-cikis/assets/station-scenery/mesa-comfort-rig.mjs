// Adapt the named CC0 pivots. Do not generate exterior panels, tires or
// a second door over the original. Our measured cockpit replaces the
// donor's one-piece cabin and its fixed, low-mounted steering wheel.
const slots=['door-front-right','door-front-left','door-rear-right','door-rear-left'];
const wheels=['wheel-front-right','wheel-front-left','wheel-rear-right','wheel-rear-left'];
export function fitMesaComfort(T,gltf){
  const original=gltf?.scene??gltf;
  if(!original?.isObject3D)return null;
  const car=original.clone(true);
  const doors=slots.map(n=>car.getObjectByName(n)),tires=wheels.map(n=>car.getObjectByName(n));
  const glass=car.getObjectByName('saloon_2');
  if(doors.some(o=>!o)||tires.some(o=>!o)||!glass?.isMesh)return null;
  const root=new T.Group();
  const yScale=1.12,zScale=.942;
  car.scale.set(1,yScale,zScale);root.add(car);
  for(const key of ['saloon_3','steering'])car.getObjectByName(key)?.removeFromParent();
  root.updateMatrixWorld(true);
  const shell=car.getObjectByName('saloon_0');
  if(!shell?.isMesh)return null;
  const shellGeo=shell.geometry.clone(),shellP=shellGeo.attributes.position;
  const shellIndices=[],sample=new T.Vector3();
  for(let i=0,n=shellGeo.index?.count??shellP.count;i<n;i+=3){
    const ids=[0,1,2].map(k=>shellGeo.index?.getX(i+k)??i+k);
    const [a,b,c]=ids.map(id=>sample.fromBufferAttribute(shellP,id).applyMatrix4(shell.matrixWorld).clone());
    const centroid=a.clone().add(b).add(c).multiplyScalar(1/3);
    const slope=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    // The donor places a second opaque cabin cap directly behind its
    // windshield and rear glass. Keep the horizontal roof and pillars,
    // but remove the sloping painted window filler, front and rear.
    const sloped=Math.abs(slope.x)<.23&&Math.abs(slope.y)>.48&&Math.abs(slope.z)>.42;
    const window=sloped&&Math.abs(centroid.x)<.77&&centroid.y>.90&&
      (centroid.z>.26&&centroid.z<.90||centroid.z<-.50&&centroid.z>-1.04);
    if(!window)shellIndices.push(...ids);
  }
  shellGeo.setIndex(shellIndices);shell.geometry=shellGeo;
  for(const [i,d] of doors.entries()){
    d.name=['door_driver','door_passenger','door_rear_driver','door_rear_passenger'][i];
    // The vendor door's entire panel pivots as one rigid leaf. Position
    // the interaction on the external handle ridge, just below the glass.
    d.userData.grip=[(i%2?-1:1)*.038,.23,i<2?-.65:-.58];
  }
  for(const [i,tire] of tires.entries()){
    // Set wheel axes in unscaled chassis space, so yaw and roll stay rigid.
    const p=tire.getWorldPosition(new T.Vector3());p.y=.334;
    const pivot=new T.Group();pivot.position.copy(p);pivot.name='wheel_'+(i+1);
    root.add(pivot);pivot.add(tire);tire.position.set(0,0,0);
  }
  // The vendor glazing is one material primitive. Move only the outboard
  // window panes to their actual leaves; keep windshield and rear fixed.
  const source=glass.geometry,positions=source.attributes.position,faces=Array.from({length:5},()=>[]);
  const glassLocal=new T.Matrix4().multiplyMatrices(root.matrixWorld.clone().invert(),glass.matrixWorld);
  const world=new T.Vector3(),n=source.index?.count??positions.count;
  for(let i=0;i<n;i+=3){
    const points=[0,1,2].map(k=>world.fromBufferAttribute(positions,source.index?.getX(i+k)??i+k).applyMatrix4(glassLocal).clone());
    const side=Math.sign(points[0].x);
    const centerZ=points.reduce((sum,p)=>sum+p.z,0)/3;
    const outboard=side!==0&&points.every(p=>side*p.x>.63&&p.z>-.68&&p.z<.74);
    const slot=outboard?(centerZ>.032?0:2)+(side<0?1:0):-1;
    const leaf=doors[slot];
    for(const p of points)faces[slot+1].push(...(leaf?leaf.worldToLocal(p):p).toArray());
  }
  glass.removeFromParent();
  const paneMaterial=glass.material.clone();
  paneMaterial.transparent=true;paneMaterial.opacity=.15;paneMaterial.depthWrite=false;
  paneMaterial.side=T.DoubleSide;paneMaterial.transmission=0;
  const sidePanes=[];
  for(const [i,verts] of faces.entries()){
    if(!verts.length)continue;
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.computeVertexNormals();
    const pane=new T.Mesh(geo,paneMaterial);
    pane.name=i===0?'Mesa Comfort windshield and fixed glass':'Mesa Comfort roll-down glass';
    (doors[i-1]??root).add(pane);
    if(i)sidePanes.push({mesh:pane,y:0,travel:.47,hinged:true});
  }
  if(sidePanes.length!==4)return null;
  return {root,sidePanes};
}
