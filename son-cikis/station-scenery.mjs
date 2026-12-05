// Cosmetic outer verges, based on the road and market coordinates in the scene manifest.
// Physically separate from interactable pumps, police, courier and player spawn routes.
export const SCENERY_ASSET_BASE='./assets/station-scenery/';
export const SCENERY_MODELS=Object.freeze([
  'tree_oak','tree_thin','cactus_tall','rock_smallA','crops_dirtSingle','grass','wheel-dark'
]);
const ground=-.153;
const tau=Math.PI*2;
const palettes={
  tree_oak:[0x59673d,0x667745,0x52623e],
  tree_thin:[0x677346,0x718249,0x586842],
  cactus_tall:[0x5d7347,0x516b46,0x6f8153],
  rock_smallA:[0x8b725f,0x9b7d5d,0x77624f],
  crops_dirtSingle:[0x9a7351,0x926a4b,0x7c6046],
  grass:[0x867448,0x9a8b55,0x6d7041],
  sand:[0x8a7153,0xa28560,0x86664f,0xa58b6b]
};
// Treat the ridges as a backdrop, not terrain. The base of each mesh has
// a radius of 'width', so its center must clear the playing rectangle by
// at least width + padding before the geometry is placed.
export function planDesertRidges(center,bounds,{mobile=false}={}){
  const ridgeCount=mobile?12:28,padding=12;
  return Array.from({length:ridgeCount},(_,i)=>{
    const angle=i/ridgeCount*tau+Math.sin(i*2.31)*.045;
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const width=15+(i%4)*5,height=12+(i%6)*3.1;
    const sideX=dx>=0?bounds.maxX-center.x:center.x-bounds.minX;
    const sideZ=dz>=0?bounds.maxZ-center.z:center.z-bounds.minZ;
    const toX=Math.abs(dx)>1e-6?(sideX+width+padding)/Math.abs(dx):Infinity;
    const toZ=Math.abs(dz)>1e-6?(sideZ+width+padding)/Math.abs(dz):Infinity;
    const radius=Math.max(145+(i%5)*13,Math.min(toX,toZ));
    return {x:center.x+dx*radius,z:center.z+dz*radius,width,height,
      yaw:angle*.23,scaleZ:.70+(i%3)*.12,material:i%4};
  });
}

function rand(seed){
  return ()=>{
    seed+=0x6D2B79F5;
    let x=Math.imul(seed^(seed>>>15),1|seed);
    x^=x+Math.imul(x^(x>>>7),x|61);
    return ((x^(x>>>14))>>>0)/4294967296;
  };
}
function modelPose(kind,x,z,s,r,extra={}){
  return {kind,x,z,y:ground,s,yaw:r()*tau,color:palettes[kind]?.[Math.floor(r()*palettes[kind].length)],...extra};
}

export function planStationScenery(layout,{mobile=false}={}){
  const items=layout?.items;
  const road=items?.find(x=>x.id==='road-3')?.position;
  const west=items?.find(x=>x.id==='road-0')?.position;
  const last=items?.find(x=>x.id==='road-6')?.position;
  if(![road?.[2],west?.[0],last?.[0]].every(Number.isFinite))return [];
  const z=road[2],w=west[0],e=last[0],out=[];
  const random=rand(12837);
  // Far (opposite) shoulder, west of the paved plot, and distant east shoulder.
  // No pieces (including the sand radius and canopy width) cross the lane boundary.
  const clumps=[
    [w+4,z+12],[w+18,z+17],[w+33,z+11],[w+49,z+16],[e+4,z+13],[e+22,z+18],
    [w-15,z+13],[w-17,z-10],[w-23,z-25],[w-25,z-43],[e+30,z+11],[e+52,z+13],
    [e+61,z+21],[w-21,z+30],[w+11,z+27],[e-4,z+28]
  ];
  for(let i=0;i<clumps.length;i++){
    const [cx,cz]=clumps[i];
    const canPlant=i!==2&&i!==4&&i!==10&&i!==11;
    if(canPlant&&(!mobile||i%3!==2)){
      const kind=i%4===1?'tree_thin':'tree_oak';
      out.push(modelPose(kind,cx,cz,2.34+random()*1.26,random));
    }
    const count=mobile?(i%3===0?3:2):4;
    for(let j=0;j<count;j++){
      const x=cx+(random()-.5)*6.2,tz=cz+(random()-.5)*6.2;
      const kind=j===0?'cactus_tall':j===1?'rock_smallA':j===2&&(!mobile||i%2===0)?'grass':'crops_dirtSingle';
      const size=j===0?1.17+random()*1.03:j===1?1.20+random()*2.5:.73+random()*1.2;
      out.push(modelPose(kind,x,tz,size,random));
    }
    if(!mobile||i%2===0)out.push(modelPose('sand',cx+2.2,cz+1.2,1.55+random()*1.15,random));
  }
  // Old tires lie in small groups well off the asphalt. Keep one prominent group
  // directly across from the store and another beside the remote approach.
  for(const [i,[cx,cz]] of [[w+28,z+7.25],[e+11,z+8.15],[w-13,z+10.2],[e+48,z+7.4]].entries()){
    const count=mobile?2:3;
    for(let j=0;j<count;j++){
      const s=(i===2?1.03:.94)+random()*.40;
      out.push(modelPose('wheel-dark',cx+j*.94,cz+(random()-.5)*1+s*.10,s,random,
        {y:ground+(j===2?.29:.2)*s,roll:j===2?.47:Math.PI/2+(random()-.5)*.16}));
    }
  }
  return out;
}

function meshForModel({THREE,parent,source,poses,kind}){
  source.updateWorldMatrix(true,true);
  const box=new THREE.Box3().setFromObject(source);
  const floorOffset=kind==='wheel-dark'?0:-box.min.y;
  const partPoses=poses.map(p=>{
    const rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,p.yaw,p.roll||0,'YXZ'));
    const scaler=new THREE.Vector3(p.s,p.s,p.s);
    return new THREE.Matrix4().compose(new THREE.Vector3(p.x,p.y,p.z),rotation,scaler)
      .multiply(new THREE.Matrix4().makeTranslation(0,floorOffset,0));
  });
  source.traverse(part=>{
    if(!part.isMesh||!part.geometry||Array.isArray(part.material))return;
    const material=part.material.clone();
    material.roughness=1;material.metalness=0;
    const name=String(material.name).toLowerCase();
    const bark=name.includes('bark');
    const dirt=name.includes('dirtdark');
    if(kind!=='wheel-dark')material.color.set(0xffffff);
    const mesh=new THREE.InstancedMesh(part.geometry,material,poses.length);
    for(const [i,p] of poses.entries()){
      mesh.setMatrixAt(i,new THREE.Matrix4().multiplyMatrices(partPoses[i],part.matrixWorld));
      if(kind!=='wheel-dark'){
        const color=new THREE.Color(bark?0x674b3d:p.color);
        if(dirt)color.multiplyScalar(.69);
        mesh.setColorAt(i,color);
      }
    }
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingSphere();
    mesh.name='Kenney scenery '+kind;
    parent.add(mesh);
  });
}

function addSand({THREE,parent,poses}){
  if(!poses.length)return;
  // Triangulated, irregular low drifts: only 27 triangles per clump.
  const geometry=new THREE.BufferGeometry();
  const vertices=[],indices=[];
  for(let ring=0;ring<3;ring++){
    const radius=[.08,.53,1][ring];
    for(let n=0;n<9;n++){
      const a=n/9*tau,ragged=1+Math.sin(n*2.66)*.128;
      vertices.push(radius*ragged*Math.cos(a)*(ring===2?1.30:1.1),
        [.108,.060,.0008][ring]+(ring!==2?Math.sin(n*1.35)*.024:0),
        radius*ragged*Math.sin(a)*.70);
      if(ring){
        const i=ring*9+n,next=ring*9+(n+1)%9;
        indices.push(i-9,next,i,next-9,next,i-9);
      }else if(n>=2)indices.push(0,n,n-1);
    }
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({color:0xffffff,
    flatShading:true,metalness:0,roughness:1}),poses.length);
  for(const [i,p] of poses.entries()){
    const mat=new THREE.Matrix4().makeRotationY(p.yaw).scale(new THREE.Vector3(p.s,p.s,p.s));
    mat.setPosition(p.x,p.y,p.z);
    mesh.setMatrixAt(i,mat);mesh.setColorAt(i,new THREE.Color(p.color));
  }
  mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  mesh.name='Dirt and sand drifts';
  parent.add(mesh);
}
export async function addStationScenery({THREE,root,loader,layout,mobile=false}){
  const placements=planStationScenery(layout,{mobile});
  if(!placements.length||!root||!loader)return null;
  const group=new THREE.Group();
  group.name='Red Mesa open-license landscape';
  root.add(group);
  addSand({THREE,parent:group,poses:placements.filter(p=>p.kind==='sand')});
  await Promise.allSettled(SCENERY_MODELS.map(async kind=>{
    const poses=placements.filter(p=>p.kind===kind);
    if(!poses.length)return;
    const url=SCENERY_ASSET_BASE+kind+'.glb';
    const {scene}=await loader.loadAsync(url);
    if(scene)meshForModel({THREE,parent:group,source:scene,poses,kind});
  }));
  return group;
}
