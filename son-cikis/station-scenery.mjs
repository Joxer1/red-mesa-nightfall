import {surfaceNormalTexture,periodicNoise} from './surface-detail.mjs';
import {spatialBatches,terrainGridBatches,freezeStaticWorldBranch} from './frame-optimization.mjs?v=mobile-static1';
import {planVehicleDealership,dealershipContains} from './vehicle-dealership.mjs?v=vehicle-rig2';
const dealershipPlans=new WeakMap();
function showroomPlot(road){
  if(!road||typeof road!=='object')return null;
  if(!dealershipPlans.has(road))dealershipPlans.set(road,planVehicleDealership(road));
  return dealershipPlans.get(road);
}
// Cosmetic outer verges, based on the road and market coordinates in the scene manifest.
// Physically separate from interactable pumps, police, courier and player spawn routes.
export const SCENERY_ASSET_BASE='./assets/station-scenery/';
export const SCENERY_MODELS=Object.freeze([
  'tree_oak','tree_thin','cactus_tall','rock_smallA','crops_dirtSingle','grass','wheel-dark','cactus_short','rock_largeA','rock_tallB','plant_bushSmall'
]);
const ground=-.153;
const tau=Math.PI*2;
const palettes={
  tree_oak:[0x568854,0x668a50,0x477b54],
  tree_thin:[0x488167,0x5d9464,0x548367],
  cactus_tall:[0x4b986c,0x367e61,0x629f70],
  rock_smallA:[0xad7966,0xc38d69,0xa97361],
  cactus_short:[0x6ba364,0x839f58,0x579464],
  rock_largeA:[0xa47752,0x8b674f,0xae8762],
  rock_tallB:[0xae7c54,0x916447,0xa36f4f],
  plant_bushSmall:[0x918052,0x9a8e54,0x7e754e],
  crops_dirtSingle:[0x9a7351,0x926a4b,0x7c6046],
  grass:[0x867448,0x9a8b55,0x6d7041],
  sand:[0xd9a471,0xe7b986,0xc88969,0xdfaa7c]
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
    const paired=poses.map((p,index)=>({...p,index}));
    const transform=new THREE.Matrix4(),color=new THREE.Color();
    for(const rows of spatialBatches(paired,44)){
      const mesh=new THREE.InstancedMesh(part.geometry,material,rows.length);
      for(const [i,p] of rows.entries()){
        mesh.setMatrixAt(i,transform.multiplyMatrices(partPoses[p.index],part.matrixWorld));
        if(kind!=='wheel-dark'){
          color.set(bark?0x674b3d:p.color);if(dirt)color.multiplyScalar(.69);
          mesh.setColorAt(i,color);
        }
      }
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
      mesh.name='Kenney scenery '+kind;
      parent.add(mesh);
    }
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
export async function addStationScenery({THREE,root,loader,layout,mobile=false,road=null,bounds=null,home=null,terrain=null,reserve=null,onPlacements=null}){
  const old=planStationScenery(layout,{mobile});
  if(terrain)for(const p of old)p.y+=terrain.heightAt(p.x,p.z)-ground;
  const showroom=showroomPlot(road);
  const placements=old.concat(planRoadsideDetails(road,bounds,home,{mobile,terrain}))
    .filter(p=>!dealershipContains(showroom,p.x,p.z,Math.max(.75,p.s||0))&&(!reserve||reserve(p.x,p.z,p)));
  onPlacements?.(placements);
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
  if(mobile)freezeStaticWorldBranch(group);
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
  // Keep the lane and sandy turnaround level even past the last tile.
  const roadGap=Math.abs(z-road.z)-road.width*.5-1.85;
  const forecourt=Math.max(road.first-10-x,x-(road.last+10),road.z-59-z,z-(road.z+2));
  const stopX=home?.homeStop?.x??road.first-171;
  const stationX=home?.stationStop?.x??road.first-10;
  const homeX=home?.exterior?.x??stopX,homeZ=home?.exterior?.z??road.z-25;
  const homePlot=Math.max(Math.abs(x-homeX)-10,Math.max(homeZ-10-z,z-(road.z+11)));
  const stationStop=Math.max(Math.abs(x-stationX)-8,Math.abs(z-(road.z-7.1))-8);
  return Math.min(roadGap,forecourt,homePlot,stationStop);
}
export function desertHeightAt(x,z,road,home){
  if(!road)return -.16;
  const edge=cubic(clamp01((desertClearance(x,z,road,home)-4.2)/13));
  const grain=field(x,z)*2-1;
  // Warped ridges have gentler windward slopes and irregular shallow basins.
  const roll=Math.sin((z+Math.sin(x*.049)*9)*.158+x*.025)+.48*Math.cos((x+z*.38)*.102);
  const crest=Math.max(0,roll*.77-.14);
  const basin=Math.max(0,-roll*.76-.13);
  const outer=cubic(clamp01((desertClearance(x,z,road,home)-11)/20));
  const natural=-.16+edge*(grain*.22+crest**1.55*(.86+outer*1.59)-basin**1.17*(.42+outer*.37));
  const showroom=showroomPlot(road);
  if(!showroom)return natural;
  // Reserve the loaded licensed showroom and a clear pickup verge. Sample
  // padding at the mesh's coarse mobile grid spacing so sand cannot poke
  // through underneath the authored asphalt.
  const gap=Math.max(0,showroom.minX-x,x-showroom.maxX,showroom.minZ-z,z-showroom.maxZ);
  const shoulderGap=Math.max(0,Math.abs(x-showroom.pickup.x)-4.05,Math.abs(z-showroom.pickup.z)-2.4);
  const ramp=cubic(clamp01((Math.min(gap,shoulderGap)-6.7)/5.5));
  return lerp(-.16,natural,ramp);

}
export function planRoadsideDetails(road,bounds,home,{mobile=false,terrain=null}={}){
  if(!road||!bounds)return [];
  const r=rand(655811),out=[];
  const height=(x,z)=>terrain?terrain.heightAt(x,z):desertHeightAt(x,z,road,home);
  const step=mobile?17:11;
  const minX=Math.max(bounds.minX+7,road.west-12),maxX=Math.min(bounds.maxX-7,road.east+12);
  const rows=mobile?[8.7,-14.3,26,-51,53]:[8.7,-13.6,19,-27,33,-54,56];
  for(const [n,offset] of rows.entries()){
    for(let x0=minX+n%3*4;x0<maxX;x0+=step+(n%3)*2.6){
      const x=x0+(r()-.5)*6.2,z=road.z+offset+(r()-.5)*(n<2?3.2:8);
      if(z<bounds.minZ+5||z>bounds.maxZ-5||desertClearance(x,z,road,home)<2.4)continue;
      const y=height(x,z)-.025;
      const size=(n<2?1.72:1.36)+r()*2.30;
      const cactus=n===0||r()>.44?'cactus_tall':'cactus_short';
      out.push(modelPose(cactus,x,z,size,r,{y}));
      if((!mobile||n%2===0)&&r()>.28){
        const side=r()>.5?2.5:-2.5,rz=z+(r()-.5)*2.2,detail=r();
        const kind=detail>.83?'rock_tallB':detail>.56?'rock_largeA':detail>.31?'rock_smallA':'plant_bushSmall';
        const tintScale=kind==='plant_bushSmall'?1.35:kind==='rock_tallB'?.81:1;
        if(desertClearance(x+side,rz,road,home)>3.5)
          out.push(modelPose(kind,x+side,rz,(1.00+r()*1.80)*tintScale,r,{y:height(x+side,rz)-.032}));
      }
      if(n>0&&r()>(mobile?.71:.55)){
        const side=z>road.z?2.1:-2.1;
        const dz=z+side,dx=x-2.6;
        if(desertClearance(dx,dz,road,home)>4.5)
          out.push(modelPose('sand',dx,dz,1.38+r()*2.4,r,{y:height(dx,dz)-.025}));
      }
    }
  }
  // Small oaks and thin trees read as sheltered groves, not a planted grid.
  // Keep big silhouettes far beyond the roadside plant and road clearances.
  for(let i=0;i<(mobile?9:14);i++){
    const cx=lerp(minX,maxX,(i+.35)/(mobile?9:14));
    const side=i%2?1:-1,cz=road.z+side*(30+10*r());
    for(let j=0;j<(mobile?2:3);j++){
      const x=cx+(r()-.5)*9,z=cz+(r()-.5)*7;
      if(desertClearance(x,z,road,home)<9)continue;
      const tree=r()>.52?'tree_thin':'tree_oak';
      out.push(modelPose(tree,x,z,1.45+r()*1.5,r,{y:height(x,z)-.10}));
    }
  }
  return out;
}

function sandTexture(THREE){
  const n=64,pixels=new Uint8Array(n*n*4);
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const a=x/n*tau,b=z/n*tau;
    // Wide softly-painted ripples, not photographic pebbles or noisy grain.
    const wave=Math.sin(a*2+b*3+.55*Math.sin(b*2))*4.5+Math.sin(a-b*2)*3.2;
    const grain=(periodicNoise(x/n,z/n,19,41)-.5)*6;
    const c=Math.max(0,Math.min(255,Math.round(245+wave+grain)));
    pixels.set([c,c,c,255],(z*n+x)*4);
  }
  const map=new THREE.DataTexture(pixels,n,n,THREE.RGBAFormat);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}
export function createDesertHeightfield(bounds,road,home,{mobile=false}={}){
  const size=mobile?6.6:4.4,pad=30;
  const minX=bounds.minX-pad,minZ=bounds.minZ-pad,maxX=bounds.maxX+pad,maxZ=bounds.maxZ+pad;
  const nx=Math.ceil((maxX-minX)/size),nz=Math.ceil((maxZ-minZ)/size),stride=nx+1;
  const dx=(maxX-minX)/nx,dz=(maxZ-minZ)/nz,heights=new Float32Array(stride*(nz+1));
  const edgeHeight=-.180;
  for(let iz=0;iz<=nz;iz++)for(let ix=0;ix<=nx;ix++){
    const near=cubic(clamp01(Math.min(ix,iz,nx-ix,nz-iz)/3));
    heights[iz*stride+ix]=lerp(edgeHeight,desertHeightAt(minX+dx*ix,minZ+dz*iz,road,home),near);
  }
  function heightAt(x,z){
    if(x<minX||x>maxX||z<minZ||z>maxZ)return edgeHeight;
    const rx=(x-minX)/dx,rz=(z-minZ)/dz;
    const ix=Math.min(Math.floor(rx),nx-1),iz=Math.min(Math.floor(rz),nz-1);
    const u=rx-ix,v=rz-iz,i=iz*stride+ix;
    const a=heights[i],b=heights[i+1],c=heights[i+stride],d=heights[i+stride+1];
    if((ix+iz)%2===0)return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
    return u<=v?a+(c-a)*v+(d-c)*u:a+(b-a)*u+(d-b)*v;
  }
  const showroom=showroomPlot(road);
  return {minX,minZ,maxX,maxZ,nx,nz,dx,dz,heights,edgeHeight,heightAt,
    walkHeightAt:(x,z)=>{
      if(showroom&&x>=showroom.minX+.10&&x<=showroom.maxX-.10&&
        z>=showroom.minZ+.10&&z<=showroom.maxZ-.10)return showroom.dealer.y;
      return heightAt(x,z)*cubic(clamp01((desertClearance(x,z,road,home)-1.4)/4.8));
    }};
}

function addSandyShoulders(THREE,root,road,map,home,mobile){
  const bands=[0,.56,1.30,2.30],steps=Math.ceil((road.east-road.west)/(mobile?5:3.6));
  const amber=new THREE.Color(0xd2a17b),light=new THREE.Color(0xe5b587),shade=new THREE.Color();
  const material=new THREE.MeshStandardMaterial({map,normalMap:surfaceNormalTexture(THREE,"sand"),normalScale:new THREE.Vector2(mobile?.35:.48,mobile?.35:.48),vertexColors:true,roughness:1,flatShading:true});
  // A long highway should not keep both full-length shoulders submitted
  // when only the segment near this camera can contribute.
  const span=mobile?12:16;
  for(const side of [-1,1])for(let from=0;from<steps;from+=span){
    const points=[],uv=[],colors=[],index=[],to=Math.min(steps,from+span);
    for(let i=from;i<=to;i++){
      const x=lerp(road.west,road.east,i/steps);
      for(const [j,band] of bands.entries()){
        const l=band+(j>0?.19*Math.sin(i*1.65+side):0);
        const z=road.z+side*(road.width*.5+l);
        const y=j===0?road.y+.011:lerp(road.y+.011,desertHeightAt(x,z,road,home)+.008,band/2.30);
        points.push(x,y,z);uv.push(x/6.7,z/6.7);
        shade.copy(amber).lerp(light,clamp01(.20+field(x,z)*.61));
        colors.push(shade.r,shade.g,shade.b);
        if(i<to&&j<bands.length-1){
          const here=(i-from)*bands.length+j,next=here+bands.length;
          if(side>0)index.push(here,here+1,next,here+1,next+1,next);
          else index.push(here,next,here+1,here+1,next,next+1);
        }
      }
    }
    const shape=new THREE.BufferGeometry();
    shape.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    shape.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    shape.setIndex(index);shape.computeVertexNormals();shape.computeBoundingSphere();
    const shoulder=new THREE.Mesh(shape,material);
    shoulder.name='Graded sandy highway shoulders';shoulder.receiveShadow=true;shoulder.matrixAutoUpdate=false;
    root.add(shoulder);
  }
}

export function addDesertSurface({THREE,root,center,bounds,road,home,mobile=false}){
  if(!root||!road)return null;
  const fieldMesh=createDesertHeightfield(bounds,road,home,{mobile});
  const {minX,minZ,maxX,maxZ,nx,nz,dx,dz,heights,edgeHeight}=fieldMesh;
  const fallback=sandTexture(THREE);
  const surfaceMat=new THREE.MeshStandardMaterial({map:fallback,normalMap:surfaceNormalTexture(THREE,"sand"),normalScale:new THREE.Vector2(mobile?.40:.54,mobile?.40:.54),vertexColors:true,roughness:1,flatShading:true});
  const horizonMat=new THREE.MeshStandardMaterial({map:fallback,color:0xdba67d,roughness:1,flatShading:true});
  const horizon=new THREE.Group();horizon.name='Continuous sand horizon';
  const edge=900,x0=center.x-edge,z0=center.z-edge,x1=center.x+edge,z1=center.z+edge;
  for(const [ax,az,bx,bz] of [[x0,z0,x1,minZ],[x0,maxZ,x1,z1],[x0,minZ,minX,maxZ],[maxX,minZ,x1,maxZ]]){
    const g=new THREE.PlaneGeometry(bx-ax,bz-az);g.rotateX(-Math.PI/2);g.translate((ax+bx)*.5,edgeHeight,(az+bz)*.5);
    for(let n=0;n<g.attributes.uv.count;n++)g.attributes.uv.setXY(n,g.attributes.position.getX(n)/6.7,g.attributes.position.getZ(n)/6.7);
    const mesh=new THREE.Mesh(g,horizonMat);mesh.receiveShadow=true;horizon.add(mesh);
  }
  root.add(horizon);
  addSandyShoulders(THREE,root,road,fallback,home,mobile);
  const colors=[],indices=[],positions=[],uv=[];
  const light=new THREE.Color(0xf0c08c),dark=new THREE.Color(0xb88266),edgeColor=new THREE.Color(0xdba67d),color=new THREE.Color();
  for(let iz=0;iz<=nz;iz++){
    for(let ix=0;ix<=nx;ix++){
      const n=iz*(nx+1)+ix,x=minX+dx*ix,z=minZ+dz*iz,y=heights[n];
      const edge=cubic(clamp01(Math.min(ix,iz,nx-ix,nz-iz)/3));
      positions.push(x,y,z);uv.push(x/6.7,z/6.7);
      color.copy(dark).lerp(light,clamp01(.27+field(x,z)*.46+y*.22)).lerp(edgeColor,1-edge);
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
  // Copy identical indexed cells and their shared-source normals. Chunk
  // borders keep the same vertices, UVs and diagonal as the gameplay field.
  const sand=new THREE.Group();sand.name='Low sandy ridges around the station';
  for(const {x,z,width,depth} of terrainGridBatches(nx,nz,Math.max(1,Math.round(45/dx)),Math.max(1,Math.round(45/dz)))){
    const g=new THREE.BufferGeometry(),stride=width+1,faces=[];
    for(const [name,attribute] of Object.entries(surface.attributes)){
      const values=new Float32Array(stride*(depth+1)*attribute.itemSize);
      for(let iz=0;iz<=depth;iz++){
        const i=((z+iz)*(nx+1)+x)*attribute.itemSize;
        values.set(attribute.array.subarray(i,i+stride*attribute.itemSize),iz*stride*attribute.itemSize);
      }
      g.setAttribute(name,new THREE.BufferAttribute(values,attribute.itemSize,attribute.normalized));
    }
    for(let vz=0;vz<depth;vz++)for(let vx=0;vx<width;vx++){
      const i=vz*stride+vx,j=i+stride;
      if((x+vx+z+vz)%2===0)faces.push(i,j,i+1,i+1,j,j+1);
      else faces.push(i,j,j+1,i,j+1,i+1);
    }
    g.setIndex(faces);g.computeBoundingSphere();
    const tile=new THREE.Mesh(g,surfaceMat);tile.receiveShadow=true;tile.matrixAutoUpdate=false;sand.add(tile);
  }
  surface.dispose();root.add(sand);
  if(mobile){freezeStaticWorldBranch(horizon);freezeStaticWorldBranch(sand);}
  return fieldMesh;
}
