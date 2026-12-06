import {createHingedDoorLevers,hingedDoorCoordinates} from './hinged-door-pose.mjs?v=lever2';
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
  const reserve=(x,z,padding=0)=>homes.some(h=>
    (Math.abs(x-h.x)<h.width*.53+padding&&z>h.z-2.8-padding&&z<h.z+h.width*.60+padding)||
    h.out.slice(1).some((end,i)=>laneGap({x,z},h.out[i],end)<1.18+padding*.5));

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
export function neighborhoodFloor(home,groundAt){
  const k=home.width/1.45;
  const top=Math.max(home.y,...[-.50,-.25,0,.25,.50].flatMap(x=>
    [0,.19,.38,.57,.75].map(z=>groundAt(home.x+x*k,home.z+z*k))))+.055;
  return {top,halfWidth:.50*k,depth:.75*k};
}
function furnishHouse(T,parent,home,floor,collisionBoxes,mobile){
  const {halfWidth,depth,top}=floor,y=top-home.y;
  const houseColor=[0xb38562,0x6a847b,0x84738e,0x91845f][(Number(home.id.split('-').at(-1))-1)%4];
  const wood=0x74513d,linen=0xdad0b5,tile=0x989a86,clay=0xc39877,dark=0x3a3b36;
  const materials=new Map(),dimensions=new T.BoxGeometry(1,1,1);
  function block(name,x,z,w,d,h,color,bottom=0,solid=false){
    if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.92}));
    const mesh=new T.Mesh(dimensions,materials.get(color));
    mesh.name=name;mesh.position.set(x,y+bottom+h*.5,z);mesh.scale.set(w,h,d);mesh.receiveShadow=!mobile;parent.add(mesh);
    if(solid)collisionBoxes.push({x:home.x+x,z:home.z+z,halfX:w*.5,halfZ:d*.5,y1:top+bottom+h,part:'neighborhood-furniture'});
    return mesh;
  }
  block('Ahşap döşeme',0,depth*.5,halfWidth*2,depth,.20,wood,-.20);
  for(let i=0;i<13;i++){
    const plank=halfWidth*2/13;
    block('Döşeme tahtası',-halfWidth+plank*(i+.5),depth*.5,plank-.009,depth-.025,.009,
      [0x8d6d54,0x96775c,0x81634e,0x886953][i%4]);
  }
  // One clear route from front door to the back of the room.
  block('Kilim',0,depth*.46,1.55,depth*.39,.012,houseColor);
  for(const x of [-.68,.68])block('Kilim şeridi',x,depth*.46,.048,depth*.36,.013,linen);
  block('Arka iç duvar',0,depth-.05,halfWidth*2,.12,2.25,0xd2b491,0,true);
  for(const x of [-halfWidth+.06,halfWidth-.06])
    block('Yan iç duvar',x,depth*.50,.12,depth,2.25,0xd2b491,0,true);
  block('Yatak çerçevesi',-halfWidth+.84,depth-.94,1.36,1.73,.36,wood,0,true);
  block('Yatak',-halfWidth+.84,depth-.94,1.31,1.69,.17,linen,.36);
  block('Yorgan',-halfWidth+.84,depth-1.12,1.32,1.26,.065,houseColor,.53);
  block('Yastık',-halfWidth+.84,depth-.35,.84,.34,.11,0xede6d7,.53);
  block('Komodin',-halfWidth+1.76,depth-.35,.43,.43,.45,wood,0,true);
  block('Yatak lambası',-halfWidth+1.76,depth-.35,.26,.23,.24,clay,.45);
  block('Mutfak dolabı',halfWidth-.42,depth-.96,.71,1.72,.87,wood,0,true);
  block('Mutfak tezgâhı',halfWidth-.42,depth-.96,.76,1.76,.075,linen,.87);
  block('Lavabo',halfWidth-.42,depth-.66,.50,.48,.025,tile,.945);
  block('Musluk',halfWidth-.20,depth-.66,.037,.04,.16,dark,.945);
  for(const z of [depth-1.45,depth-1.17])block('Ocak gözü',halfWidth-.40,z,.28,.20,.019,dark,.945);
  block('Kanepe kaidesi',-halfWidth+.46,1.04,.76,1.45,.34,houseColor,0,true);
  block('Kanepe minderi',-halfWidth+.45,1.04,.70,1.31,.14,houseColor,.34);
  block('Kanepe sırtı',-halfWidth+.10,1.04,.16,1.43,.49,houseColor,.36);
  const tableX=halfWidth-.78;
  block('Yemek masası',tableX,1.12,.83,.84,.082,wood,.74,true);
  for(const x of [-.30,.30])for(const z of [-.29,.29])block('Masa ayağı',tableX+x,1.12+z,.072,.072,.75,wood);
  block('Tabak',tableX+.07,1.15,.25,.23,.026,linen,.822);
  block('Bardak',tableX-.21,1.12,.09,.09,.13,houseColor,.822);
  block('Aile fotoğrafı çerçevesi',0,depth-.129,.66,.033,.43,wood,1.61);
  block('Aile fotoğrafı',0,depth-.153,.53,.021,.31,linen,1.67);
  for(const [x,h,color] of [[-.14,.19,0x765148],[.06,.23,houseColor],[.18,.14,0x8b7058]])
    block('Fotoğraftaki siluet',x,depth-.169,.085,.010,h,color,1.69);
  block('Duvar rafı',0,depth-.17,1.29,.24,.05,wood,1.23);
  for(let i=0;i<3;i++)block('Kitap',-.29+.13*i,depth-.18,.095,.14,.21,[clay,houseColor,tile][i],1.28);
  const shade=new T.Mesh(new T.CylinderGeometry(.16,.29,.22,8),new T.MeshBasicMaterial({color:0xf6d49a}));
  shade.name='Tavan lambası';shade.position.set(0,y+2.13,depth*.48);parent.add(shade);
  const light=new T.PointLight(0xffd4a2,8,6,2);
  light.position.set(0,y+1.99,depth*.48);parent.add(light);light.visible=false;
  return light;
}
export function createNeighborhoodHomes({THREE:T,root,loader,plan,groundAt=()=>0,surfaceAt=groundAt,collisionBoxes=[],warmVisual=()=>{},mobile=false}={}){
  if(!T||!root||!plan?.homes.length)return {get ready(){return false;},tick(){},floorAt(){},setDeliveryDoor(){}};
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
  const rotations=[],deliveryDoors=new Map();let ready=false;
  loader?.load(URL_HOUSE,gltf=>{
    const source=gltf.scene.clone(true);
    const template=new T.Group();template.add(source);
    source.position.set(-.075,0,-.269);template.updateMatrixWorld(true);
    source.traverse(o=>{if(o.isMesh)trimEntrance(T,o,.184,.302,.064);});
    const darkFoundation=new T.MeshStandardMaterial({color:0x665449,roughness:1});
    const wood=new T.MeshStandardMaterial({color:0x52746b,roughness:.88});
    const doorGeo=new T.BoxGeometry(.182,.30,.019);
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
      const floor=neighborhoodFloor(h,(x,z)=>Math.max(groundAt(x,z),surfaceAt(x,z))),interior=new T.Group();
      interior.name='İç mekân · '+h.id;interior.position.set(h.x,h.y,h.z);group.add(interior);
      const light=furnishHouse(T,interior,h,floor,collisionBoxes,mobile);
      // The original mesh is hollow. Lift the facade and door with the floor
      // so a sloped desert lot never cuts the doorway or pokes through boards.
      house.position.y=floor.top-.025;
      const foundationDepth=Math.max(.36,floor.top-Math.min(h.y,groundAt(h.x-floor.halfWidth,h.z),groundAt(h.x+floor.halfWidth,h.z),
        groundAt(h.x-floor.halfWidth,h.z+floor.depth),groundAt(h.x+floor.halfWidth,h.z+floor.depth))+.18);
      const apron=new T.Mesh(new T.BoxGeometry(floor.halfWidth*2,foundationDepth,floor.depth),darkFoundation);
      apron.position.set(0,floor.top-h.y-foundationDepth*.5-.022,floor.depth*.50);interior.add(apron);
      const ramp=new T.BufferGeometry(),rampWidth=k*.108;
      const lowLeft=groundAt(h.x-rampWidth,h.z-.72)-h.y+.043,lowRight=groundAt(h.x+rampWidth,h.z-.72)-h.y+.043;
      const landing=floor.top-h.y+.005;
      ramp.setAttribute('position',new T.Float32BufferAttribute([
        -rampWidth,lowLeft,-.72, -rampWidth,landing,0, rampWidth,lowRight,-.72,
        rampWidth,lowRight,-.72, -rampWidth,landing,0, rampWidth,landing,0
      ],3));ramp.computeVertexNormals();
      const entryStep=new T.Mesh(ramp,darkFoundation);entryStep.name='Kapı eşiği rampası';interior.add(entryStep);
      const hinge=new T.Group();hinge.name='Mahalle kapısı';hinge.position.set(-.091,0,.002);house.add(hinge);
      const panel=new T.Mesh(doorGeo,wood);panel.position.set(.091,.15,0);hinge.add(panel);
      const geometry={angle:-1.68,span:.182,grab:[.141,.15,.022],leverScale:.18};
      const levers=createHingedDoorLevers(T,hinge,geometry.grab,geometry.leverScale);
      group.add(house);rotations.push({h,hinge,geometry,levers,open:0,floor,light});
      registerBounds(collisionBoxes,h,k*.091);
    }
    ready=true;warmVisual(group);
  },undefined,()=>{});
  return {get ready(){return ready;},
    setDeliveryDoor(id,open,visit){
      if(open===null){deliveryDoors.delete(id);return null;}
      deliveryDoors.set(id,visit??{swing:Number(open),lever:0});
      const item=rotations.find(entry=>entry.h.id===id);
      if(!item)return null;
      if(visit){
        item.open=visit.swing;
        item.hinge.rotation.y=item.geometry.angle*item.open;
        item.levers.setPress(visit.lever);
      }
      return hingedDoorCoordinates(T,item.hinge,item.geometry,1,item.open,visit?.lever);
    },
    floorAt(x,z){
      for(const {h,floor} of rotations){
        const depth=z-h.z;
        if(Math.abs(x-h.x)>floor.halfWidth||depth>=floor.depth||depth<-.72)continue;
        if(depth>=0)return floor.top;
        if(Math.abs(x-h.x)<.72){
          const t=cl((depth+.72)/.72,0,1);
          return groundAt(x,z)+(floor.top-groundAt(x,z))*t;
        }
      }
    },
    tick(delta,people=[]){

    const f=1-Math.exp(-Math.max(0,Math.min(delta,.1))*11);
    for(const item of rotations){
      const {h,hinge,light}=item;
      light.visible=people.some(p=>p&&gap(p,h)<10);
      const nearby=people.some(p=>Math.abs((p?.x??Infinity)-h.x)<1.33&&Math.abs((p?.z??Infinity)-h.z)<2.2);
      if(deliveryDoors.has(h.id))continue;
      item.open+=(Number(nearby)-item.open)*f;
      hinge.rotation.y=item.geometry.angle*item.open;
      item.levers.setPress(0);
    }
  }};
}
