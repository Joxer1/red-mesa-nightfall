// Cosmetic outer verges, based on the road and market coordinates in the scene manifest.
// Physically separate from interactable pumps, police, courier and player spawn routes.
export const SCENERY_ASSET_BASE='./assets/station-scenery/';
export const SCENERY_MODELS=Object.freeze([
  'tree_oak','tree_thin','cactus_tall','rock_smallA','crops_dirtSingle','grass','wheel-dark','cactus_short','rock_largeA','rock_tallB','plant_bushSmall'
]);
const ground=-.153;
const tau=Math.PI*2;
const palettes={
  tree_oak:[0x59673d,0x667745,0x52623e],
  tree_thin:[0x677346,0x718249,0x586842],
  cactus_tall:[0x5d7347,0x516b46,0x6f8153],
  rock_smallA:[0x8b725f,0x9b7d5d,0x77624f],
  cactus_short:[0x73944e,0x7d9146,0x66864d],
  rock_largeA:[0xa47752,0x8b674f,0xae8762],
  rock_tallB:[0xae7c54,0x916447,0xa36f4f],
  plant_bushSmall:[0x918052,0x9a8e54,0x7e754e],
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
export async function addStationScenery({THREE,root,loader,layout,mobile=false,road=null,bounds=null,home=null}){
  const placements=planStationScenery(layout,{mobile}).concat(planRoadsideDetails(road,bounds,home,{mobile}));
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

// A single low-poly ground patch across the playable rectangle. Leave the
// highway, paved plot, both stops and the house as their original flat routes.
function clamp01(v){return Math.min(1,Math.max(0,v));}
function cubic(v){return v*v*(3-2*v);}
const lerp=(a,b,t)=>a+(b-a)*t;
function field(x,z){
  return .5+.22*Math.sin(x*.071+z*.109)+.17*Math.sin(x*.162-z*.113)
    +.08*Math.cos(z*.34+x*.17);
}
export function desertClearance(x,z,road,home){
  const roadGap=Math.abs(z-road.z)-road.width*.5-1.85;
  const forecourt=Math.max(road.first-10-x,x-(road.last+10),road.z-51-z,z-(road.z+2));
  const stopX=home?.homeStop?.x??road.first-171;
  const stationX=home?.stationStop?.x??road.first-10;
  const homeX=home?.exterior?.x??stopX,homeZ=home?.exterior?.z??road.z-25;
  const homePlot=Math.max(Math.abs(x-homeX)-10,Math.max(homeZ-10-z,z-(road.z+11)));
  const stationStop=Math.max(Math.abs(x-stationX)-8,Math.abs(z-(road.z-7.1))-8);
  return Math.min(roadGap,forecourt,homePlot,stationStop);
}
export function desertHeightAt(x,z,road,home){
  if(!road)return -.16;
  const edge=cubic(clamp01(desertClearance(x,z,road,home)/9));
  return -.16+edge*(.044+Math.pow(clamp01(field(x,z)),1.65)*.24);
}
export function planRoadsideDetails(road,bounds,home,{mobile=false}={}){
  if(!road||!bounds)return [];
  const r=rand(655811),out=[];
  const step=mobile?17:11;
  const minX=Math.max(bounds.minX+7,road.west-12),maxX=Math.min(bounds.maxX-7,road.east+12);
  const rows=mobile?[8.7,-14.3,26,-51,53]:[8.7,-13.6,19,-27,33,-54,56];
  for(const [n,offset] of rows.entries()){
    for(let x0=minX+n%3*4;x0<maxX;x0+=step+(n%3)*2.6){
      const x=x0+(r()-.5)*6.2,z=road.z+offset+(r()-.5)*(n<2?3.2:8);
      if(z<bounds.minZ+5||z>bounds.maxZ-5||desertClearance(x,z,road,home)<2.4)continue;
      const y=desertHeightAt(x,z,road,home)-.06;
      const size=(n<2?1.72:1.36)+r()*2.30;
      const cactus=n===0||r()>.44?'cactus_tall':'cactus_short';
      out.push(modelPose(cactus,x,z,size,r,{y}));
      if((!mobile||n%2===0)&&r()>.28){
        const side=r()>.5?2.5:-2.5,rz=z+(r()-.5)*2.2,detail=r();
        const kind=detail>.83?'rock_tallB':detail>.56?'rock_largeA':detail>.31?'rock_smallA':'plant_bushSmall';
        const tintScale=kind==='plant_bushSmall'?1.35:kind==='rock_tallB'?.81:1;
        if(desertClearance(x+side,rz,road,home)>3.5)
          out.push(modelPose(kind,x+side,rz,(1.00+r()*1.80)*tintScale,r,{y:desertHeightAt(x+side,rz,road,home)-.075}));
      }
      if(n>0&&r()>(mobile?.71:.55)){
        const side=z>road.z?2.1:-2.1;
        const dz=z+side,dx=x-2.6;
        if(desertClearance(dx,dz,road,home)>4.5)
          out.push(modelPose('sand',dx,dz,1.38+r()*2.4,r,{y:desertHeightAt(dx,dz,road,home)-.012}));
      }
    }
  }
  return out;
}

function sandTexture(THREE){
  const n=128,pixels=new Uint8Array(n*n*4),r=rand(70291);
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const a=x/n*tau,b=z/n*tau;
    const wave=Math.sin(a*3+b*4+.65*Math.sin(b*3))*5.5+
      Math.sin(a*2-b*3)*5+Math.sin(a*9+b*7)*3.8;
    const grain=(r()-.5)*20;
    const c=Math.max(174,Math.min(255,232+wave+grain-(r()>.98?18:0)));
    pixels.set([c,c,c,255],(z*n+x)*4);
  }
  const map=new THREE.DataTexture(pixels,n,n,THREE.RGBAFormat);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}
export function sandRoadSurface(x,z,width=8,length=10){
  const cross=x/width;
  const rut=Math.min(...[-.34,-.13,.13,.34].map(c=>Math.abs(cross-c)));
  const tire=1-cubic(clamp01(rut/.095));
  // Tile ends and the center line stay flush; no seams under chassis/wheels.
  const join=Math.sin(Math.PI*clamp01(.5+z/length))**2;
  const middle=cubic(clamp01(Math.abs(x)/.65))*cubic(clamp01((width*.5-Math.abs(x))/.55));
  const relief=join*middle*(.025+.015*Math.sin(z*2.8+x*1.8)-.015*tire);
  return {y:.011+relief,track:tire,tint:.58+.26*(1-tire)+.10*Math.sin(x*1.5+z*.72)};
}
export function createSandyRoadModel(THREE,plan,{mobile=false}={}){
  if(!plan)return null;
  const {width,length}=plan,cols=mobile?16:24,rows=mobile?7:12;
  const geometry=new THREE.BufferGeometry(),p=[],uv=[],indices=[],colors=[];
  const light=new THREE.Color(0xfff3df),dark=new THREE.Color(0xe5d2bb),color=new THREE.Color();
  for(let iz=0;iz<=rows;iz++)for(let ix=0;ix<=cols;ix++){
    const x=(ix/cols-.5)*width,z=(iz/rows-.5)*length;
    const point=sandRoadSurface(x,z,width,length);
    p.push(x,point.y,z);uv.push(ix/cols,iz/rows);
    const tint=lerp(.67-.27*point.track,point.tint,Math.sin(Math.PI*iz/rows)**2);
    color.copy(dark).lerp(light,clamp01(tint));colors.push(color.r,color.g,color.b);
    if(iz<rows&&ix<cols){
      const i=iz*(cols+1)+ix,j=i+cols+1;
      indices.push(i,j,i+1,i+1,j,j+1);
    }
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  // Low-resolution CC0 photogrammetry albedo with the ruts baked into
  // one local tile: one texture lookup, no normal/displacement pass on phones.
  const fallback=sandTexture(THREE);
  const material=new THREE.MeshStandardMaterial({map:fallback,vertexColors:true,roughness:1,flatShading:true});
  if(typeof document!=='undefined')new THREE.TextureLoader().load(SCENERY_ASSET_BASE+'gravelly-sand.jpg?v=1',texture=>{
    texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=mobile?2:4;
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    material.map=texture;material.needsUpdate=true;
    fallback.dispose();
  },undefined,()=>{});
  const scene=new THREE.Group(),mesh=new THREE.Mesh(geometry,material);
  mesh.name='Compacted sand and shallow tire ruts';mesh.receiveShadow=true;
  scene.name='Red Mesa sandy road tile';scene.add(mesh);
  return {scene,animations:[]};
}

function addSandyShoulders(THREE,root,road,map,home,mobile){
  const points=[],uv=[],colors=[],index=[];
  const bands=[0,.56,1.30,2.30],steps=Math.ceil((road.east-road.west)/(mobile?5:3.6));
  const amber=new THREE.Color(0xcc9e70),light=new THREE.Color(0xdfb886),shade=new THREE.Color();
  for(const side of [-1,1]){
    const start=points.length/3;
    for(let i=0;i<=steps;i++){
      const x=lerp(road.west,road.east,i/steps);
      for(const [j,band] of bands.entries()){
        const l=band+(j>0?.19*Math.sin(i*1.65+side):0);
        const z=road.z+side*(road.width*.5+l);
        const y=j===0?road.y+.011:lerp(road.y+.011,desertHeightAt(x,z,road,home)+.008,band/2.30);
        points.push(x,y,z);uv.push(x/6.7,z/6.7);
        shade.copy(amber).lerp(light,clamp01(.20+field(x,z)*.61));
        colors.push(shade.r,shade.g,shade.b);
        if(i<steps&&j<bands.length-1){
          const here=start+i*bands.length+j,next=here+bands.length;
          if(side>0)index.push(here,here+1,next,here+1,next+1,next);
          else index.push(here,next,here+1,here+1,next,next+1);
        }
      }
    }
  }
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  shape.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  shape.setIndex(index);shape.computeVertexNormals();
  const shoulder=new THREE.Mesh(shape,new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:1,flatShading:true}));
  shoulder.name='Graded sandy highway shoulders';shoulder.receiveShadow=true;root.add(shoulder);
}

export function addDesertSurface({THREE,root,center,bounds,road,home,mobile=false}){
  if(!root)return;
  const map=sandTexture(THREE);
  const base=new THREE.PlaneGeometry(1800,1800);
  base.rotateX(-Math.PI/2);
  const repeat=base.attributes.uv;
  for(let n=0;n<repeat.count;n++)repeat.setXY(n,(base.attributes.position.getX(n)+center.x)/6.7,(base.attributes.position.getZ(n)+center.z)/6.7);
  const ground=new THREE.Mesh(base,new THREE.MeshStandardMaterial({map,color:0xc39a6c,roughness:1,flatShading:true}));
  ground.name='Continuous sand horizon';ground.position.set(center.x,-.181,center.z);
  ground.receiveShadow=true;root.add(ground);
  if(!road)return;
  addSandyShoulders(THREE,root,road,map,home,mobile);
  const size=mobile?7.2:4.6,pad=30;
  const x0=bounds.minX-pad,z0=bounds.minZ-pad,xSpan=bounds.maxX-bounds.minX+pad*2,zSpan=bounds.maxZ-bounds.minZ+pad*2;
  const nx=Math.ceil(xSpan/size),nz=Math.ceil(zSpan/size);
  const colors=[],indices=[],positions=[],uv=[];
  const light=new THREE.Color(0xe1b77d),dark=new THREE.Color(0xb4835d),edgeColor=new THREE.Color(0xc39a6c),color=new THREE.Color();
  for(let iz=0;iz<=nz;iz++){
    for(let ix=0;ix<=nx;ix++){
      const n=iz*(nx+1)+ix;
      const x=x0+xSpan*ix/nx+(ix&&ix<nx?Math.sin(n*12.9898)*size*.22:0);
      const z=z0+zSpan*iz/nz+(iz&&iz<nz?Math.sin(n*4.413)*size*.20:0);
      const edge=cubic(clamp01(Math.min(ix,iz,nx-ix,nz-iz)/3));
      const y=lerp(-.178,desertHeightAt(x,z,road,home),edge);
      positions.push(x,y,z);uv.push(x/6.7,z/6.7);
      color.copy(dark).lerp(light,clamp01(.15+field(x,z)*.84)).lerp(edgeColor,1-edge);
      colors.push(color.r,color.g,color.b);
      if(iz<nz&&ix<nx){
        const j=n+nx+1;
        if((ix+iz)%2===0)indices.push(n,j,n+1,n+1,j,j+1);
        else indices.push(n,j,j+1,n,j+1,n+1);
      }
    }
  }
  const surface=new THREE.BufferGeometry();
  surface.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  surface.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  surface.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  surface.setIndex(indices);surface.computeVertexNormals();
  const sand=new THREE.Mesh(surface,new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:1,flatShading:true}));
  sand.receiveShadow=true;sand.name='Low sandy ridges around the station';root.add(sand);
}
