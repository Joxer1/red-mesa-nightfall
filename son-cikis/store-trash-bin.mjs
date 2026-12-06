// Reuse the scene's authored Poly Molly Waste Bin. Its circular side has
// twelve facets rotated 15°, with outer sides at x=±.1187 (y=.080) and
// x=±.132 (y=.365). The thin label follows the same taper and facets.
export const STORE_TRASH_BIN_SCALE={x:2.45,y:2.25,z:2.45};
export const STORE_TRASH_LABEL='ÇÖP';
export const STORE_TRASH_MOUTH_Y=.40;
const labelBottom=.242,labelTop=.354,segments=12;
const sideAt=y=>.1187+(.132-.1187)*(y-.08)/(.365-.08);
export function storeTrashCollider(raw){
  if(!raw?.center||!raw.size)return raw;
  const scaled=v=>Object.fromEntries(Object.entries(STORE_TRASH_BIN_SCALE).map(([axis,n])=>[axis,v[axis]*n]));
  return {...raw,center:scaled(raw.center),size:scaled(raw.size)};
}
export function storeTrashWrap(){
  const positions=[],uv=[],indices=[];
  for(let i=0;i<=segments;i++){
    const angle=(i+.5)*2*Math.PI/segments;
    for(const [axis,y] of [labelBottom,labelTop].entries()){
      const radius=(sideAt(y)+.00165)/Math.cos(Math.PI/segments);
      positions.push(radius*Math.sin(angle),y,radius*Math.cos(angle));
      uv.push(i/segments,axis);
    }
  }
  for(let i=0;i<segments;i++){
    const n=i*2;indices.push(n,n+2,n+1,n+2,n+3,n+1);
  }
  return {positions,uv,indices};
}
export function improveStoreTrashBin(THREE,instance,{makeCanvas=()=>document.createElement('canvas')}={}){
  const existing=instance.getObjectByName('Store trash · circular ÇÖP label');
  if(existing)return existing;
  const canvas=makeCanvas();canvas.width=1024;canvas.height=160;
  const c=canvas.getContext('2d');if(!c)return null;
  c.fillStyle='#223734';c.fillRect(0,0,1024,160);
  c.fillStyle='#efc478';c.fillRect(0,3,1024,7);c.fillRect(0,150,1024,7);
  c.font='900 105px system-ui, sans-serif';c.textBaseline='alphabetic';c.textAlign='center';
  c.fillStyle='#fff0ca';
  // Center the repeated words on the four compass faces. Draw the end
  // word across both texture edges so the 15° seam does not split it.
  for(let i=-1;i<4;i++)c.fillText(STORE_TRASH_LABEL,1024*(5/24+i/4),112,211);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const wrap=storeTrashWrap(),geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(wrap.positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(wrap.uv,2));
  geometry.setIndex(wrap.indices);geometry.computeVertexNormals();
  const mat=new THREE.MeshBasicMaterial({map,toneMapped:false});
  const label=new THREE.Mesh(geometry,mat);label.name='Store trash · circular ÇÖP label';
  instance.scale.set(STORE_TRASH_BIN_SCALE.x,STORE_TRASH_BIN_SCALE.y,STORE_TRASH_BIN_SCALE.z);
  instance.add(label);instance.updateWorldMatrix(true,true);
  return label;
}
