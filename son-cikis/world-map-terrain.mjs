// Offline map tiles use the same cached heightfield as the playable world.
// A single bounded raster is reprojected into each map, with no scene render.
const rasterByHeightfield=new WeakMap(),vegByDataset=new WeakMap();
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const finite=({x,z}={})=>Number.isFinite(x)&&Number.isFinite(z);
const validBounds=b=>b&&[b.minX,b.minZ,b.maxX,b.maxZ].every(Number.isFinite)&&b.maxX>b.minX&&b.maxZ>b.minZ;
const signature=b=>[b.minX,b.minZ,b.maxX,b.maxZ].join(':');
export function terrainRasterPlan(bounds){
  if(!validBounds(bounds))return null;
  const dx=bounds.maxX-bounds.minX,dz=bounds.maxZ-bounds.minZ;
  const cell=Math.max(2,dx/220,dz/120);
  return {nx:Math.max(2,Math.ceil(dx/cell)),nz:Math.max(2,Math.ceil(dz/cell))};
}
export function terrainReliefPixels(heightAt,bounds){
  const n=terrainRasterPlan(bounds);if(!n||typeof heightAt!=='function')return null;
  const {nx,nz}=n,pad=1,stride=nx+pad*2,rows=nz+pad*2;
  const dx=(bounds.maxX-bounds.minX)/nx,dz=(bounds.maxZ-bounds.minZ)/nz;
  const samples=new Float32Array(stride*rows),rgba=new Uint8ClampedArray(nx*nz*4);
  for(let j=0;j<rows;j++)for(let i=0;i<stride;i++){
    const h=heightAt(bounds.minX+(i-pad+.5)*dx,bounds.minZ+(j-pad+.5)*dz);
    samples[j*stride+i]=Number.isFinite(h)?h:-.16;
  }
  const contourStep=.30;
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const index=(j+pad)*stride+i+pad,v=(j*nx+i)*4,h=samples[index];
    // Northwest sun. The terrain is shallow, so vertical exaggeration applies
    // to shade only; actual height is preserved for contours and landmarks.
    const gx=(samples[index+1]-samples[index-1])/(dx*2);
    const gz=(samples[index+stride]-samples[index-stride])/(dz*2);
    const slope=Math.hypot(gx,gz);
    const relief=clamp((gx*.72+gz*.47)*7,-.48,.48);
    const elevation=clamp((h+.18)*.105,-.19,.23);
    const nearest=Math.abs((h+.18)-Math.round((h+.18)/contourStep)*contourStep);
    const level=Math.round((h+.18)/contourStep);
    const contour=level===0?0:Math.max(0,1-nearest/(.019+Math.min(.065,slope*.28)))*Math.min(.24,slope*2.4);
    const shade=relief+elevation-contour;
    const atEdge=clamp(Math.min(i*dx,(nx-1-i)*dx,j*dz,(nz-1-j)*dz)/15,0,1);
    rgba[v]=191+(11+shade*101)*atEdge;rgba[v+1]=162+(11+shade*110)*atEdge;
    rgba[v+2]=119+(10+shade*96)*atEdge;rgba[v+3]=255;
  }
  return {nx,nz,rgba};
}
function raster(terrain,world,ctx){
  let cached=rasterByHeightfield.get(terrain.heightAt);
  const id=signature(world);
  if(cached?.id===id)return cached.canvas;
  const doc=ctx.canvas?.ownerDocument??globalThis.document;
  if(!doc?.createElement)return null;
  const source=terrainReliefPixels(terrain.heightAt,world);
  if(!source)return null;
  const canvas=doc.createElement('canvas');canvas.width=source.nx;canvas.height=source.nz;
  const tile=canvas.getContext('2d');if(!tile)return null;
  const data=tile.createImageData(source.nx,source.nz);data.data.set(source.rgba);tile.putImageData(data,0,0);
  rasterByHeightfield.set(terrain.heightAt,{id,canvas});
  return canvas;
}
function poly(ctx,pts,fill,stroke){
  if(pts.length<3)return;
  ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
  for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i].x,pts[i].y);
  ctx.closePath();ctx.fillStyle=fill;ctx.fill();
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.75;ctx.stroke();}
}
const MESA_COLORS=['#aa7b65','#ae8a6c','#b38b76','#a78162'];
export function mapMesaRing(ridge,scale=1){
  const yaw=ridge.yaw||0,c=Math.cos(yaw),s=Math.sin(yaw),r=ridge.width*scale;
  return Array.from({length:6},(_,i)=>{
    const a=i*Math.PI/3,x=r*Math.sin(a),z=r*Math.cos(a)*(ridge.scaleZ||1);
    return {x:ridge.x+x*c+z*s,z:ridge.z-x*s+z*c};
  });
}
function drawMesas(ctx,ridges,proj,bounds,width,height){
  if(!Array.isArray(ridges))return;
  const visible=[];
  for(const q of ridges){
    if(!q||!finite(q)||!(q.width>0&&q.height>0))continue;
    const extent=(q.width+q.height)*1.2;
    if(q.x+extent<bounds.minX||q.x-extent>bounds.maxX||q.z+extent<bounds.minZ||q.z-extent>bounds.maxZ)continue;
    const v=proj.point(q);
    const margin=proj.scale*extent;
    if(v.x+margin<0||v.x-margin>width||v.y+margin<0||v.y-margin>height)continue;
    visible.push({q,y:v.y});
  }
  visible.sort((a,b)=>a.y-b.y);
  for(const {q} of visible){
    const base=mapMesaRing(q).map(v=>proj.point(v));
    const cap=mapMesaRing(q,.38).map(v=>proj.point(v,q.height));
    const faces=base.map((v,i)=>{
      const j=(i+1)%base.length;
      return {pts:[v,base[j],cap[j],cap[i]],depth:(v.y+base[j].y)/2,i};
    }).sort((a,b)=>a.depth-b.depth);
    for(const f of faces){
      const tone=MESA_COLORS[(f.i+(q.material||0))%MESA_COLORS.length];
      poly(ctx,f.pts,tone,'#79564488');
    }
    poly(ctx,cap,'#d6a28b','#795644aa');
  }
}
export function paintWorldMapTerrain({ctx,p,proj,bounds,width,height}){
  const terrain=p?.terrain;
  if(!terrain||!validBounds(bounds))return false;
  const playable=validBounds(p.bounds)?p.bounds:bounds;
  const world=validBounds(terrain.bounds)?terrain.bounds:{
    minX:playable.minX-27,maxX:playable.maxX+27,minZ:playable.minZ-27,maxZ:playable.maxZ+27,
  };
  let drawn=false;
  if(typeof terrain.heightAt==='function'){
    const tile=raster(terrain,world,ctx);
    if(tile){
      const a=proj.point({x:world.minX,z:world.minZ}),
        b=proj.point({x:world.maxX,z:world.minZ}),c=proj.point({x:world.minX,z:world.maxZ});
      ctx.save();
      ctx.transform((b.x-a.x)/tile.width,(b.y-a.y)/tile.width,
        (c.x-a.x)/tile.height,(c.y-a.y)/tile.height,a.x,a.y);
      ctx.imageSmoothingEnabled=true;ctx.drawImage(tile,0,0);ctx.restore();drawn=true;
    }
  }
  drawMesas(ctx,terrain.ridges,proj,bounds,width,height);
  return drawn;
}
const plantKind=kind=>{
  if(typeof kind!=='string')return null;
  if(/tree|oak/i.test(kind))return 'tree';
  if(/cactus/i.test(kind))return 'cactus';
  if(/grass|bush|shrub|plant|reeds/i.test(kind))return 'grass';
  if(/rock/i.test(kind))return 'rock';
  return null;
};
const VEG_TILE=24;
function vegetationIndex(poses){
  let slots=vegByDataset.get(poses);
  if(slots)return slots;
  slots=new Map();
  for(const p of poses){
    if(!p||!finite(p))continue;
    const type=plantKind(p.kind);if(!type)continue;
    const x=Math.floor(p.x/VEG_TILE),z=Math.floor(p.z/VEG_TILE),id=x+':'+z;
    if(!slots.has(id))slots.set(id,[]);
    slots.get(id).push({p,type});
  }
  vegByDataset.set(poses,slots);return slots;
}
const priorities={tree:5,cactus:3,grass:2,rock:1};
export function worldMapVisiblePlants({poses,bounds,proj,width,height,detail,ratio=1}){
  if(!Array.isArray(poses)||!validBounds(bounds))return [];
  const index=vegetationIndex(poses),accepted=new Map();
  const cell=(detail?7:8)*ratio,pad=cell*2;
  const minX=Math.floor((bounds.minX-VEG_TILE)/VEG_TILE),maxX=Math.floor((bounds.maxX+VEG_TILE)/VEG_TILE);
  const minZ=Math.floor((bounds.minZ-VEG_TILE)/VEG_TILE),maxZ=Math.floor((bounds.maxZ+VEG_TILE)/VEG_TILE);
  for(let z=minZ;z<=maxZ;z++)for(let x=minX;x<=maxX;x++)for(const item of index.get(x+':'+z)||[]){
    const v=proj.point(item.p);
    if(v.x< -pad||v.x>width+pad||v.y< -pad||v.y>height+pad)continue;
    const cellId=Math.floor(v.x/cell)+':'+Math.floor(v.y/cell),old=accepted.get(cellId);
    if(!old||priorities[item.type]>priorities[old.type])accepted.set(cellId,{...item,...v});
  }
  const limit=detail?220:65;
  const list=Array.from(accepted.values());
  if(list.length>limit){
    // Thin spatially, not from one end of the sorted by mile world dataset.
    const stride=list.length/limit;
    return Array.from({length:limit},(_,i)=>list[Math.floor((i+.5)*stride)]);
  }
  return list;
}
export function paintWorldMapVegetation({ctx,p,proj,bounds,width,height,ratio=1,detail=false}){
  const plants=worldMapVisiblePlants({poses:p.terrain?.vegetation,bounds,proj,width,height,detail,ratio});
  if(!plants.length)return 0;
  const r=(detail?1.12:.92)*ratio;
  // Group symbols into four independent paths rather than repainting per tuft.
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();
  for(const v of plants)if(v.type==='tree'){
    ctx.moveTo(v.x+2.5*r,v.y-2*r);ctx.arc(v.x,v.y-2*r,2.5*r,0,Math.PI*2);
  }
  ctx.fillStyle='#567954';ctx.fill();ctx.strokeStyle='#395f4644';ctx.lineWidth=.7*r;ctx.stroke();
  ctx.beginPath();
  for(const v of plants)if(v.type==='tree'){ctx.moveTo(v.x,v.y+r);ctx.lineTo(v.x,v.y+2.3*r);}
  ctx.strokeStyle='#5e483a';ctx.lineWidth=.75*r;ctx.stroke();
  ctx.beginPath();
  for(const v of plants)if(v.type==='cactus'){
    ctx.moveTo(v.x,v.y+r);ctx.lineTo(v.x,v.y-4*r);
    ctx.moveTo(v.x-1.7*r,v.y-2.1*r);ctx.lineTo(v.x-1.7*r,v.y-.8*r);ctx.lineTo(v.x,v.y-.8*r);
    ctx.moveTo(v.x+1.6*r,v.y-3*r);ctx.lineTo(v.x+1.6*r,v.y-1.6*r);ctx.lineTo(v.x,v.y-1.6*r);
  }
  ctx.strokeStyle='#426e51';ctx.lineWidth=1.1*r;ctx.stroke();
  ctx.beginPath();
  for(const v of plants)if(v.type==='grass'){
    ctx.moveTo(v.x,v.y+.5*r);ctx.lineTo(v.x-1.4*r,v.y-1.4*r);
    ctx.moveTo(v.x,v.y+.5*r);ctx.lineTo(v.x,v.y-2*r);
    ctx.moveTo(v.x,v.y+.5*r);ctx.lineTo(v.x+1.4*r,v.y-1.3*r);
  }
  ctx.strokeStyle='#69764a';ctx.lineWidth=.85*r;ctx.stroke();
  ctx.beginPath();
  for(const v of plants)if(v.type==='rock'){
    ctx.moveTo(v.x-1.6*r,v.y+r);ctx.lineTo(v.x-.6*r,v.y-r);ctx.lineTo(v.x+r,v.y-1.2*r);ctx.lineTo(v.x+1.6*r,v.y+r);ctx.closePath();
  }
  ctx.fillStyle='#927360';ctx.fill();ctx.restore();
  return plants.length;
}
