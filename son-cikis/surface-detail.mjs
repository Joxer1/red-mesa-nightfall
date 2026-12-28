// Small, seamless procedural normal textures. Keep authored palette UV and
// silhouette intact; no displacement, extra meshes, downloads or render passes.
const details=new WeakMap();
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
function hash(x,y,seed){let n=Math.imul(x+seed,374761393)^Math.imul(y+seed,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
export function periodicNoise(u,v,cells,seed=19){
 const x=u*cells,y=v*cells,ix=Math.floor(x),iy=Math.floor(y),a=smooth(x-ix),b=smooth(y-iy);
 const wrap=i=>((i%cells)+cells)%cells;
 const h=(x,y)=>hash(wrap(x),wrap(y),seed);
 return mix(mix(h(ix,iy),h(ix+1,iy),a),mix(h(ix,iy+1),h(ix+1,iy+1),a),b);
}
export function surfaceHeight(kind,u,v){
 const n=(cells,seed)=>periodicNoise(u,v,cells,seed)-.5;
 if(kind==='sand'){
   const warp=n(5,11)*.11+n(9,31)*.028;
   const ripples=Math.sin(Math.PI*2*(u*3+v*2+warp));
   return ripples*.026+n(8,41)*.035+n(24,20)*.013+n(49,18)*.004;
 }
 if(kind==='asphalt')return n(6,19)*.018+n(19,43)*.023+n(39,71)*.013+n(63,7)*.004;
 return n(4,84)*.021+n(13,26)*.015+n(34,35)*.007+n(61,11)*.0015;
}
export function normalPixels(kind,size=128){
 const height=new Float32Array(size*size),out=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)height[y*size+x]=surfaceHeight(kind,x/size,y/size);
 const h=(x,y)=>height[((y+size)%size)*size+((x+size)%size)];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const a=-(h(x+1,y)-h(x-1,y))*size*.42,b=-(h(x,y+1)-h(x,y-1))*size*.42,l=Math.hypot(a,b,1),i=4*(y*size+x);
   out[i]=Math.round((a/l*.5+.5)*255);out[i+1]=Math.round((b/l*.5+.5)*255);out[i+2]=Math.round((1/l*.5+.5)*255);
   const u=x/size,v=y/size;
   const patina=.5+(periodicNoise(u,v,5,114)-.5)*.52+(periodicNoise(u,v,18,78)-.5)*.36+(periodicNoise(u,v,44,91)-.5)*.24;
   out[i+3]=Math.max(0,Math.min(255,Math.round(patina*255)));
 }
 return out;
}
export function surfaceNormalTexture(T,kind,channel=0){
 let cache=details.get(T);if(!cache){cache=new Map();details.set(T,cache);}
 const key=kind+':'+channel;if(cache.has(key))return cache.get(key);
 const size=128,tex=new T.DataTexture(normalPixels(kind,size),size,size,T.RGBAFormat);
 tex.name='Procedural '+kind+' normal';tex.channel=channel;
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.generateMipmaps=true;tex.colorSpace=T.NoColorSpace;tex.needsUpdate=true;cache.set(key,tex);return tex;
}
// Dominant-axis projection on existing flat architectural faces. Base
// palette UVs stay untouched, and each face gets independent metric detail.
export function detailUV(T,g,scale=1){
 const p=g.getAttribute('position'),n=g.getAttribute('normal');if(!p||!n||p.count!==n.count||g.getAttribute('uv1'))return false;
 const values=new Float32Array(p.count*2);
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i));
  if(ny>=nx&&ny>=nz){values[i*2]=x*scale;values[i*2+1]=-z*scale;}
  else if(nx>=nz){values[i*2]=z*scale;values[i*2+1]=y*scale;}
  else {values[i*2]=x*scale;values[i*2+1]=y*scale;}
 }
 g.setAttribute('uv1',new T.BufferAttribute(values,2));return true;
}
export function modelDetailKind(part,name){
 if(part==='road-tile'&&/^base(?:_\d+)?$/.test(name))return 'asphalt';
 if(['ground-tile','kerb'].includes(part)&&/^(base|blocks)(?:_\d+)?$/.test(name))return 'plaster';
 if(part==='convenience-store'&&/^(wall_(back|left|right)|front|fascia|roof|porch)(?:_\d+)?$/.test(name))return 'plaster';
 if(part==='village-house'&&/^building-type-[a-z](?:_\d+)?$/i.test(name))return 'plaster';
 if(part==='fuel-canopy'&&/^(columns|deck)(?:_\d+)?$/.test(name))return 'plaster';
 return '';
}
// Use the otherwise-unused alpha of the existing normal sample for a
// small material patina. One fetch does both jobs, keeping the palette
// texture, cel lighting and number of GPU draw calls unchanged.
export function addSurfacePatina(T,mat,kind){
 const source=T.ShaderChunk.normal_fragment_maps,needle='vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;';
 if(!source?.includes(needle))return mat; // fail open on unfamiliar Three versions
 const contrast=kind==='asphalt'?'.115':'.18';
 const chunk=source.replace(needle,`vec4 packedDetail=texture2D(normalMap,vNormalMapUv);
   vec3 mapN=packedDetail.xyz*2.0-1.0;
   diffuseColor.rgb*=1.0+(packedDetail.a-.5)*${contrast};`);
 const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey.call(mat);
 mat.onBeforeCompile=function(shader,renderer){compile.call(this,shader,renderer);shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',chunk);};
 mat.customProgramCacheKey=()=>key+'/surface-patina-v1/'+kind;return mat;
}
export function applyModelSurfaceDetails(T,root,part,{mobile=false}={}){
 const cache=new WeakMap();let count=0;
 root?.traverse(mesh=>{
   if(!mesh.isMesh||mesh.isSkinnedMesh||!mesh.geometry)return;
   const kind=modelDetailKind(part,mesh.name)||modelDetailKind(part,mesh.parent?.name||'');if(!kind)return;
   // Never displace a glass/palette image, change authored normal maps, or
   // overwrite a different existing UV channel used by the original asset.
   const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];
   if(!mats.some(m=>m?.isMeshStandardMaterial&&!m.transparent&&!m.normalMap))return;
   const g=mesh.geometry;
   if(g.getAttribute('uv1'))return;
   // Imported Kenney tangents were calculated for its palette UV. A clone
   // lets Three derive the normal basis from our independent detail UV.
   if(g.getAttribute('tangent')){mesh.geometry=g.clone();mesh.geometry.deleteAttribute('tangent');}
   if(!detailUV(T,mesh.geometry,part==='village-house'?6.8:kind==='asphalt'?.85:1.05)){mesh.geometry=g;return;}
   const mapped=mats.map(m=>{
     if(!m?.isMeshStandardMaterial||m.transparent||m.normalMap)return m;
     if(cache.has(m))return cache.get(m);
     const copy=m.clone();copy.normalMap=surfaceNormalTexture(T,kind,1);
     copy.normalScale.setScalar(kind==='asphalt'?(mobile?.38:.47):part==='village-house'?(mobile?.22:.30):(mobile?.33:.43));
     addSurfacePatina(T,copy,kind);copy.needsUpdate=true;cache.set(m,copy);return copy;
   });
   mesh.material=Array.isArray(mesh.material)?mapped:mapped[0];count++;
 });return count;
}
