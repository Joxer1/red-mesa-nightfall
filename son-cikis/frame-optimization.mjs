// Preserve the full ordered world packet; only omit it between regular pose
// packets while everyone is idle. Explicit actions and moving objects retain
// their original authoritative cadence. No change to the wire format.
export const ROOM_POSE_MS=65, ROOM_IDLE_WORLD_MS=125;
export function roomFrameDecision({now,lastPose=-Infinity,lastWorld=-Infinity,force=false,changed=false,host=false,live=false}){
  const pose=force||changed||now-lastPose>=ROOM_POSE_MS;
  return {pose,world:host&&pose&&(force||changed||live||now-lastWorld>=ROOM_IDLE_WORLD_MS)};
}

// Avoid locally reconciling the same stable ground crate from world space
// repeatedly. A detached/carried or reparented crate must still reconcile.
export function unchangedCratePose(root,parent,position,yaw){
  const p=root?.position;
  const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-5;
  return !!p&&root.parent===parent&&close(p.x,position?.x)&&close(p.y,position?.y)&&
    close(p.z,position?.z)&&close(root.rotation?.y,yaw);
}
export function sameShelfPlacements(a,b){
  if(a.available!==b.available||(a.drinkAvailable||0)!==(b.drinkAvailable||0)||a.installed.length!==b.installed.length)return false;
  return a.installed.every((id,i)=>{
    if(id!==b.installed[i])return false;
    const p=a.poses[id],q=b.poses[id];
    return !!p&&!!q&&p.x===q.x&&p.z===q.z&&p.turn===q.turn;
  });
}

function signature(g){
  return Object.keys(g.attributes).sort().map(key=>{
    const a=g.attributes[key];
    if(a.isInterleavedBufferAttribute||a.isInstancedBufferAttribute)return '';
    return [key,a.array.constructor.name,a.itemSize,+a.normalized].join(':');
  });
}
// Batch only immutable, explicitly allowed opaque meshes. Keep model nodes
// for collision/raycast use. Render-state/material grouping and small regions
// preserve appearance, shadows and frustum culling; don't touch used props.
export function mergeOpaqueScenery(T,merge,parent,roots,{cellSize=14,vertexLimit=32000}={}){
  const tmp=new T.Vector3(),inverse=new T.Matrix4(),matrix=new T.Matrix4(),buckets=new Map();
  const valid=(mesh,g,m)=>mesh.isMesh&&!mesh.isSkinnedMesh&&!mesh.isInstancedMesh&&g&&!g.isInstancedBufferGeometry&&
    m&&!Array.isArray(m)&&!m.transparent&&m.opacity===1&&m.depthWrite&&mesh.layers.mask===1&&
    !(g.morphAttributes.position?.length||g.morphAttributes.normal?.length)&&g.drawRange.start===0&&
    g.drawRange.count===Infinity&&!(Object.hasOwn(mesh,'onBeforeRender')||Object.hasOwn(mesh,'onAfterRender'))&&
    g.attributes.position?.count>=3&&g.attributes.position.count<vertexLimit;
  parent.updateWorldMatrix(true,true);
  inverse.copy(parent.matrixWorld).invert();
  for(const root of roots)root?.traverseVisible(mesh=>{
    const g=mesh.geometry,m=mesh.material;
    if(!valid(mesh,g,m)||mesh.matrixWorld.determinant()<=0)return;
    const schema=signature(g);
    if(schema.includes(''))return;
    tmp.setFromMatrixPosition(mesh.matrixWorld);
    const cell=[Math.floor(tmp.x/cellSize),Math.floor(tmp.z/cellSize),m.id,mesh.renderOrder,
      +mesh.castShadow,+mesh.receiveShadow,+Boolean(g.index),schema.join(',')].join('|');
    let bucket=buckets.get(cell);
    if(!bucket){bucket=[];buckets.set(cell,bucket);}
    bucket.push(mesh);
  });
  let saved=0;
  function bake(list){
    if(list.length<2)return;
    const geometries=list.map(mesh=>{
      matrix.multiplyMatrices(inverse,mesh.matrixWorld);
      return mesh.geometry.clone().applyMatrix4(matrix);
    });
    const combined=merge(geometries,false);
    for(const g of geometries)g.dispose();
    if(!combined)return;
    const first=list[0],mesh=new T.Mesh(combined,first.material);
    combined.computeBoundingSphere();
    mesh.name='Static opaque scene batch';mesh.castShadow=first.castShadow;
    mesh.receiveShadow=first.receiveShadow;mesh.renderOrder=first.renderOrder;mesh.matrixAutoUpdate=false;
    parent.add(mesh);
    for(const src of list)src.layers.disable(0);
    saved+=list.length-1;
  }
  for(const bucket of buckets.values()){
    let count=0,list=[];
    for(const mesh of bucket){
      const n=mesh.geometry.attributes.position.count;
      if(count+n>vertexLimit){bake(list);count=0;list=[];}
      list.push(mesh);count+=n;
    }
    bake(list);
  }
  return saved;
}

export function spatialBatches(poses,meters=40){
  if(!Number.isFinite(meters)||meters<=0)return [];
  const buckets=new Map();
  for(const p of poses){
    if(!Number.isFinite(p?.x)||!Number.isFinite(p?.z))continue;
    const key=Math.floor(p.x/meters)+':'+Math.floor(p.z/meters);
    let b=buckets.get(key);if(!b){b=[];buckets.set(key,b);}
    b.push(p);
  }
  return [...buckets.values()];
}
export function terrainGridBatches(nx,nz,spanX,spanZ){
  if(![nx,nz,spanX,spanZ].every(v=>Number.isInteger(v)&&v>0))return [];
  const batches=[];
  for(let z=0;z<nz;z+=spanZ)for(let x=0;x<nx;x+=spanX){
    batches.push({x,z,width:Math.min(spanX,nx-x),depth:Math.min(spanZ,nz-z)});
  }
  return batches;
}

// Only use for immutable landscape/architecture under fixed world parents.
// Bake the current transforms before skipping renderer world-matrix traversal.
export function freezeStaticWorldBranch(root){
  if(!root)return;
  root.updateWorldMatrix(true,true);
  root.traverse(node=>{
    node.matrixAutoUpdate=false;
    node.matrixWorldAutoUpdate=false;
  });
}
