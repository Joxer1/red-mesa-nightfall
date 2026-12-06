// Existing City Kit (Suburban) Type G by Kenney, CC0, credited in
// assets/station-home/CREDITS.txt. Reuse one geometry and texture for all houses.
const URL_HOUSE=new URL('./assets/station-home/kenney-ranch-house.glb',import.meta.url).href;
const POS=(x,z)=>({x,z});
const PALETTES=[0xffead7,0xc5edd8,0xe7d9ff,0xffe8ab];
const cl=(x,a,b)=>Math.min(b,Math.max(a,x)),gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const sample=(a,b,step,fn)=>{
  const n=Math.max(1,Math.ceil(gap(a,b)/step));
  for(let i=0;i<=n;i++)if(!fn(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n))return false;
  return true;
};
const laneGap=(p,a,b)=>{
  const dx=b.x-a.x,dz=b.z-a.z,k=cl(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
  return Math.hypot(p.x-a.x-dx*k,p.z-a.z-dz*k);
};
export function planNeighborhoodHomes(road,{far,blocked=()=>false,groundAt=()=>0}={}){
  if(!road||![road.z,road.width,road.approach].every(Number.isFinite)||road.width<=0)return null;
  const curb=Number.isFinite(far?.x)&&Number.isFinite(far?.z)?POS(far.x,far.z):POS(road.approach-66,road.z+road.width*.5+1.3);
  if(curb.z<=road.z+road.width*.5)return null;
  const stepOut=POS(curb.x,curb.z+2.15);
  const homes=[];
  function routeSafe(points){
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],d=gap(a,b),nx=(b.z-a.z)/Math.max(.01,d),nz=(a.x-b.x)/Math.max(.01,d);
      let lastY=null;
      if(!sample(a,b,.65,(x,z)=>{
        const y=groundAt(x,z);
        if(!Number.isFinite(y)||lastY!==null&&Math.abs(y-lastY)>.39)return false;
        lastY=y;
        return [-.44,0,.44].every(offset=>!blocked(x+nx*offset,z+nz*offset));
      }))return false;
    }return true;
  }
  for(const [i,offset] of [13.5,28,43,58].entries()){
    const x=curb.x-offset;
    if(Number.isFinite(road.west)&&x<road.west+12)continue;
    const width=[9.2,10.4,8.6,9.5][i],k=width/1.45;
    for(const depth of [9.2+(i%2)*2.45,7.8,13.3]){
      const z=curb.z+depth, y=groundAt(x,z);
      const inside=POS(x,z+.92),threshold=POS(x,z),porch=POS(x,z-2.65),branch=POS(x,stepOut.z);
      const out=[inside,threshold,porch,branch,stepOut,curb];
      const corners=[POS(x-width*.53,z-2.2),POS(x+width*.54,z-2.2),
        POS(x-width*.53,z+k*.86),POS(x+width*.54,z+k*.86)];
      if(!Number.isFinite(y)||corners.some(p=>blocked(p.x,p.z)||Math.abs(groundAt(p.x,p.z)-y)>1.35)||
        homes.some(p=>Math.abs(p.x-x)<(p.width+width)*.58)||!routeSafe(out))continue;
      homes.push({id:'mahalle-'+(i+1),x,z,y,yaw:Math.PI,width,inside,threshold,porch,branch,out,back:[...out].reverse(),palette:PALETTES[i]});
      break;
    }
  }
  const reserve=(x,z)=>homes.some(h=>Math.abs(x-h.x)<h.width*.66&&z>h.z-2.8&&z<h.z+h.width*.64+1||
    h.out.slice(1).some((end,i)=>laneGap({x,z},h.out[i],end)<1.18));
  return {far:curb,homes,reserve};
}
function split(poly,plane){
  const stay=[],emit=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],sa=plane(a),sb=plane(b);
    (sa>=0?stay:emit).push(a);
    if((sa>=0)!==(sb>=0)){
      const f=sa/(sa-sb),next=a.map((x,k)=>x+(b[k]-x)*f);
      stay.push(next);emit.push(next);
    }
  }
  return [stay,emit];
}
function trimEntrance(T,mesh,w,h,depth){
  // Clip a real opening from the existing flat painted-door triangles; UVs
  // are carried through every split, leaving the original house texture intact.
  const g=mesh.geometry,{position:p,normal:n,uv:u}=g.attributes,idx=g.index;
  const mat=mesh.matrixWorld.clone();
  const q=new T.Vector3();
  const check=[
    v=>v[8]+w/2,v=>w/2-v[8],v=>v[9]+.05,v=>h-v[9],
    v=>v[10]+depth,v=>depth-v[10]
  ];
  const xyz=[],normal=[],uv=[];
  function vert(i){
    q.fromBufferAttribute(p,i).applyMatrix4(mat);
    return [p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),u.getX(i),u.getY(i),q.x,q.y,q.z];
  }
  function append(poly){
    for(let i=1;i+1<poly.length;i++)for(const a of [poly[0],poly[i],poly[i+1]]){
      xyz.push(...a.slice(0,3));normal.push(...a.slice(3,6));uv.push(...a.slice(6,8));
    }
  }
  for(let i=0;i<(idx?.count??p.count);i+=3){
    let poly=[0,1,2].map(k=>vert(idx?idx.getX(i+k):i+k));
    for(const plane of check){if(poly.length<3)break;const [inside,outside]=split(poly,plane);append(outside);poly=inside;}
  }
  const next=new T.BufferGeometry();
  next.setAttribute('position',new T.Float32BufferAttribute(xyz,3));next.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  next.setAttribute('uv',new T.Float32BufferAttribute(uv,2));next.computeBoundingSphere();mesh.geometry=next;
}
function registerBounds(boxes,h,halfDoor){
  const add=(x,z,halfX,halfZ)=>boxes.push({x:h.x+x,z:h.z+z,halfX,halfZ,y1:h.y+2.8,part:'neighborhood-house'});
  const r=h.width/1.45;
  // Leave the front opening free and keep public sidewalks unobstructed.
  add(-.62*r,.32*r,.065*r,.59*r);add(.55*r,.32*r,.065*r,.59*r);add(0,.83*r,.59*r,.065*r);
  const left=-.60*r,right=.53*r;
  add((left-halfDoor)/2,0,(-halfDoor-left)/2,.14);
  add((right+halfDoor)/2,0,(right-halfDoor)/2,.14);
}
export function createNeighborhoodHomes({THREE:T,root,loader,plan,groundAt=()=>0,collisionBoxes=[],warmVisual=()=>{},mobile=false}={}){
  if(!T||!root||!plan?.homes.length)return {get ready(){return false;},tick(){}};
  const group=new T.Group();group.name='Mahalle · evler ve kaldırımlar';root.add(group);
  const pave=[];
  function strip(a,b,width){
    const d=gap(a,b);if(d<.02)return;
    const rx=(b.z-a.z)*width/(2*d),rz=(a.x-b.x)*width/(2*d),steps=Math.max(1,Math.ceil(d/1.5));
    function point(t,side){
      const x=a.x+(b.x-a.x)*t+rx*side,z=a.z+(b.z-a.z)*t+rz*side;
      return [x,groundAt(x,z)+.042,z];
    }
    for(let i=0;i<steps;i++){
      const l0=point(i/steps,-1),r0=point(i/steps,1),l1=point((i+1)/steps,-1),r1=point((i+1)/steps,1);
      pave.push(...l0,...r0,...l1,...r0,...r1,...l1);
    }
  }
  const seen=new Set();
  for(const h of plan.homes)for(let i=2;i<h.out.length;i++){
    const a=h.out[i-1],b=h.out[i],key=[a.x,a.z,b.x,b.z].join(',');
    // Connect the single common sidewalk only once (avoid z-fighting).
    if(i===4)continue;
    if(!seen.has(key)){seen.add(key);strip(a,b,i===5?2.35:1.80);}
  }
  const sorted=[...plan.homes.map(h=>h.branch),POS(plan.far.x,plan.far.z+2.15)].sort((a,b)=>a.x-b.x);
  for(let i=1;i<sorted.length;i++)strip(sorted[i-1],sorted[i],2.30);
  const pavement=new T.BufferGeometry();
  pavement.setAttribute('position',new T.Float32BufferAttribute(pave,3));pavement.computeVertexNormals();
  const sidewalk=new T.Mesh(pavement,new T.MeshStandardMaterial({color:0xb8a190,roughness:1,side:T.DoubleSide}));
  sidewalk.name='Mahalle kaldırımı';sidewalk.receiveShadow=!mobile;group.add(sidewalk);
  const rotations=[];let ready=false;
  loader?.load(URL_HOUSE,gltf=>{
    const source=gltf.scene.clone(true);
    const template=new T.Group();template.add(source);
    source.position.set(-.075,0,-.269);template.updateMatrixWorld(true);
    source.traverse(o=>{if(o.isMesh)trimEntrance(T,o,.184,.302,.064);});
    const darkMat=new T.MeshStandardMaterial({color:0x49372f,roughness:1});
    const wood=new T.MeshStandardMaterial({color:0x52746b,roughness:.88});
    const brass=new T.MeshStandardMaterial({color:0xeaad62,roughness:.7});
    const doorGeo=new T.BoxGeometry(.182,.30,.019),handleGeo=new T.BoxGeometry(.026,.017,.030);
    for(const h of plan.homes){
      const k=h.width/1.45,house=new T.Group();
      house.name='Mahalle Evi · '+h.id;house.position.set(h.x,h.y,h.z);house.rotation.y=h.yaw;
      house.scale.setScalar(k);
      const fitted=source.clone(true);house.add(fitted);
      fitted.traverse(o=>{
        if(!o.isMesh)return;
        o.material=o.material.clone();o.material.color.multiply(new T.Color(h.palette));o.material.roughness=.98;
        o.receiveShadow=!mobile;o.castShadow=!mobile;
      });
      const vestibule=new T.Mesh(new T.BoxGeometry(.22,.35,.028),darkMat);vestibule.position.set(0,.15,-.18);house.add(vestibule);
      const hinge=new T.Group();hinge.name='Mahalle kapısı';hinge.position.set(-.091,0,.002);house.add(hinge);
      const panel=new T.Mesh(doorGeo,wood);panel.position.set(.091,.15,0);hinge.add(panel);
      const handle=new T.Mesh(handleGeo,brass);handle.position.set(.154,.15,.012);hinge.add(handle);
      group.add(house);rotations.push({h,hinge,open:0});
      registerBounds(collisionBoxes,h,k*.091);
    }
    ready=true;warmVisual(group);
  },undefined,()=>{});
  return {get ready(){return ready;},tick(delta,people=[]){
    const f=1-Math.exp(-Math.max(0,Math.min(delta,.1))*11);
    for(const item of rotations){
      const {h,hinge}=item;
      const nearby=people.some(p=>Math.abs((p?.x??Infinity)-h.x)<1.33&&Math.abs((p?.z??Infinity)-h.z)<2.2);
      item.open+=(Number(nearby)-item.open)*f;hinge.rotation.y=-1.68*item.open;
    }
  }};
}
