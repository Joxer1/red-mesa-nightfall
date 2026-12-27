import {windscreenMaterial,fitWindshield} from '../../auto-glass.mjs?v=1';
// Retarget the original Grab3D exterior (see dealership/GRAB3D-CC0.txt).
// Registration points are measured on each source model, not generic overlays.
const fits={
  'rally-hatch': {
    srcZ:[-2.197,-1.10,-.277,.78,2.197], dstZ:[-2.20,-1.08,-.12,.83,2.20],
    srcY:[0,.34,.985,1.37,1.69], dstY:[0,.34,1.02,1.50,1.71],
    cuts:[[-.277,.765],[-1.13,-.277]], belt:1.005,sill:.53,skin:.735,
    handles:[[.847,.882,.467],[.847,.880,-.482]], panes:[[0,113],[258,371],[114,257],[372,515]], xScale:1.04
  },
  'utility-pickup':{
    srcZ:[-2.638,-.32,.431,1.125,2.638], dstZ:[-2.58,-1.02,-.12,.90,2.42],
    srcY:[0,.40,1.375,1.81,1.97], dstY:[0,.36,1.06,1.55,1.67],
    cuts:[[.431,1.015],[-.30,.431]], belt:1.372,sill:.57,skin:.825,
    handles:[[.928,1.209,.675],[.928,1.208,.055]],panes:[[0,265],[560,825],[266,559],[826,1119]],xScale:.97
  },
  'desert-suv':{
    srcZ:[-2.324,-.87,.038,.865,2.324], dstZ:[-2.32,-1.06,-.11,.86,2.32],
    srcY:[0,.385,1.10,1.55,1.819], dstY:[0,.37,1.03,1.52,1.74],
    cuts:[[.038,.86],[-.87,.038]], belt:1.115,sill:.605,skin:.815,
    handles:[[.893,.99,.089],[.893,.99,-.712]],panes:[[0,286],[945,1224],[287,622],[1225,1560]],xScale:1.0
  }
};
const doors=['door_driver','door_passenger','door_rear_driver','door_rear_passenger'];
// Opaque authored canopy ranges for the two models with a painted surface
// directly underneath their separate, original glass meshes.
const canopyFaces={
  'utility-pickup':{range:[3760,6139],winds:[1120,1644],rear:[1645,2036]},
  'desert-suv':{range:[5920,8299],winds:[1883,2365],rear:[2366,2764],quarters:[[623,944],[1561,1882]]}
};
function hull(points){
  const sorted=points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const sweep=(rows)=>{
    const out=[];
    for(const p of rows){
      while(out.length>1){
        const a=out.at(-2),b=out.at(-1);
        if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>1e-10)break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0,-1);
  };
  return [...sweep(sorted),...sweep(sorted.reverse())];
}
const axleNames={fl:1,fr:2,rl:3,rr:4};
function remap(n,src,dst) {
  let i=0;while(i<src.length-2&&n>src[i+1])i++;
  return dst[i]+(dst[i+1]-dst[i])*(n-src[i])/(src[i+1]-src[i]);
}
// Partition polygons with attribute-preserving interpolation at each cut.
function bisect(face,value){
  const inside=[],outside=[];
  for(let i=0;i<face.length;i++){
    const a=face[i],b=face[(i+1)%face.length],da=value(a.position),db=value(b.position);
    (da>=0?inside:outside).push(a);
    if((da>=0)!==(db>=0)){
      const v={},t=da/(da-db);
      for(const [key,attrs] of Object.entries(a))v[key]=attrs.map((n,j)=>n+(b[key][j]-n)*t);
      inside.push(v);outside.push(v);
    }
  }
  return [inside,outside];
}
function partition(face,planes){
  const leftover=[];
  for(const plane of planes){
    if(face.length<3)break;
    const [inside,outside]=bisect(face,plane);
    if(outside.length>2)leftover.push(outside);
    face=inside;
  }
  return [face,leftover];
}
const sideFor=i=>i%2===0?1:-1;

/** Prepare an unparented, existing-game-compatible exterior. Does not change the source glTF. */
function* retarget(T,gltf,id){
  const fit=fits[id],src=gltf?.scene??gltf;
  if(!fit||!src?.isObject3D)throw new Error('Unknown dealership car: '+id);
  src.updateWorldMatrix(true,true);
  const root=new T.Group();root.name=id+' · Grab3D rig';
  const sidePanes=[];let hasFront=false;
  const matrixRoot=new T.Matrix4().copy(src.matrixWorld).invert();
  const pos=(x,y,z)=>new T.Vector3(x*fit.xScale,remap(y,fit.srcY,fit.dstY),remap(z,fit.srcZ,fit.dstZ));
  const bodyDoors=doors.map((name,i)=>{
    const side=sideFor(i),row=i>>1,leaf=new T.Group();
    leaf.name=name;
    leaf.position.copy(pos(side*fit.skin,0,fit.cuts[row][1]));
    leaf.userData.grip=pos(side*fit.handles[row][0],...fit.handles[row].slice(1)).sub(leaf.position).toArray();
    root.add(leaf);return leaf;
  });
  const bodyPlanes=i=>[
    ([x])=>sideFor(i)*x-fit.skin,
    ([,y])=>y-fit.sill,
    ([,y])=>fit.belt-y,
    ([,,z])=>z-fit.cuts[i>>1][0],
    ([,,z])=>fit.cuts[i>>1][1]-z
  ];
  const definition=canopyFaces[id], openCanopy=[];
  if(definition)src.traverse(o=>{
    if(!o.isMesh||!o.name.endsWith('_windows'))return;
    const g=o.geometry, p=g.attributes.position, point=new T.Vector3();
    const tr=new T.Matrix4().multiplyMatrices(matrixRoot,o.matrixWorld);
    const addOpening=([start,end], normalAxis, sign)=>{
      const axis=normalAxis===0?2:0,dots=[];
      for(let j=start*3; j<(end+1)*3;j++){
        point.fromBufferAttribute(p,g.index?.getX(j)??j).applyMatrix4(tr);
        dots.push([point.getComponent(axis),point.y]);
      }
      const ring=hull(dots),center=ring.reduce(([x,y],p)=>[x+p[0]/ring.length,y+p[1]/ring.length],[0,0]);
      // Keep a sliver of the authored painted trim around the aperture.
      const inset=ring.map(p=>p.map((n,i)=>.985*n+.015*center[i]));
      const planes=inset.map(([a,b],i)=>{
        const [c,d]=inset[(i+1)%inset.length];
        return v=>(c-a)*(v[1]-b)-(d-b)*(v[axis]-a);
      });
      openCanopy.push({normalAxis,sign,planes});
    };
    for(const [i,range] of fit.panes.entries())addOpening(range,0,sideFor(i));
    definition.quarters?.forEach((range,i)=>addOpening(range,0,sideFor(i)));
    addOpening(definition.winds,2,1);addOpening(definition.rear,2,-1);
  });
  const wheelGroups=new Map();
  src.traverse(o=>{
    const wheel=o.name?.match(/_wheel_(fl|fr|rl|rr)$/);
    if(!wheel)return;
    const p=new T.Vector3().setFromMatrixPosition(new T.Matrix4().multiplyMatrices(matrixRoot,o.matrixWorld));
    const anchor=new T.Group();anchor.name='wheel_'+axleNames[wheel[1]];anchor.position.copy(pos(p.x,p.y,p.z));
    const radius=fit.dstY[1]/fit.srcY[1];
    const shape=new T.Group();shape.scale.set(fit.xScale,radius,radius);anchor.add(shape);root.add(anchor);
    wheelGroups.set(o,{shape,p});
  });
  const meshes=[];src.traverse(o=>{if(o.isMesh)meshes.push(o);});
  let budgetStart=performance.now();
  for(const o of meshes){
    const transform=new T.Matrix4().multiplyMatrices(matrixRoot,o.matrixWorld);
    let ancestor=o;
    while(ancestor&&ancestor!==src&&!wheelGroups.has(ancestor))ancestor=ancestor.parent;
    if(wheelGroups.has(ancestor)){
      const {shape,p}=wheelGroups.get(ancestor),mesh=new T.Mesh(o.geometry,o.material);
      mesh.applyMatrix4(transform.premultiply(new T.Matrix4().makeTranslation(-p.x,-p.y,-p.z)));
      mesh.castShadow=true;mesh.receiveShadow=true;shape.add(mesh);continue;
    }
    const glass=o.name.endsWith('_windows'),body=o.name.endsWith('_body');
    const geo=o.geometry, attrs=Object.entries(geo.attributes).filter(([k])=>['position','normal','uv','uv1','color','tangent'].includes(k));
    const values=[0,1,2,3,4].map(()=>Object.fromEntries(attrs.map(([k])=>[k,[]])));
    const pt=new T.Vector3(),nrm=new T.Vector3(),normalMatrix=new T.Matrix3().getNormalMatrix(transform);
    const push=(face,slot)=>{
      if(face.length<3)return;
      const data=values[slot+1], offset=slot<0?null:bodyDoors[slot].position;
      // Reject zero-area polygons produced by an exact source edge on a plane.
      for(let j=1;j<face.length-1;j++){
        const tri=[face[0],face[j],face[j+1]], p=tri.map(v=>pos(...v.position));
        if(new T.Vector3().subVectors(p[1],p[0]).cross(new T.Vector3().subVectors(p[2],p[0])).lengthSq()<1e-17)continue;
        for(let k=0;k<3;k++)for(const [key] of attrs){
          if(key==='position')data[key].push(...(offset?p[k].sub(offset):p[k]).toArray());
          else if(key==='normal')data[key].push(...nrm.fromArray(tri[k][key]).normalize().toArray());
          else data[key].push(...tri[k][key]);
        }
      }
    };
    for(let j=0;j<(geo.index?.count??geo.attributes.position.count);j+=3){
      if(j%192===0&&performance.now()-budgetStart>=6){yield;budgetStart=performance.now();}
      const face=[];
      for(let k=0;k<3;k++){
        const i=geo.index?.getX(j+k)??j+k, v={};
        for(const [key,attr] of attrs){
          if(key==='position')v[key]=pt.fromBufferAttribute(attr,i).applyMatrix4(transform).toArray();
          else if(key==='normal')v[key]=nrm.fromBufferAttribute(attr,i).applyNormalMatrix(normalMatrix).toArray();
          else v[key]=[attr.getX(i),attr.getY(i),attr.getZ(i),attr.getW(i)].slice(0,attr.itemSize);
        }
        face.push(v);
      }
      if(glass){
        const faceIndex=j/3,slot=fit.panes.findIndex(([lo,hi])=>faceIndex>=lo&&faceIndex<=hi);
        if(id==='rally-hatch'&&slot>=2){
          // This native glazing sheet spans both the hinged window and the
          // stationary rear-quarter pane on each side of the hatch.
          const [rolling,fixed]=bisect(face,([,,z])=>z-fit.cuts[1][0]);
          push(rolling,slot);push(fixed,-1);
        }else push(face,slot);
        continue;
      }
      let left=[face];
      if(body)for(let k=0;k<4;k++){
        const next=[],planes=bodyPlanes(k);
        for(const part of left){
          if(planes.some(fn=>part.every(v=>fn(v.position)<0))){next.push(part);continue;}
          const [leaf,remains]=partition(part,planes);push(leaf,k);next.push(...remains);
        }
        left=next;
      }
      // Project the glass silhouette onto its original exterior, letting
      // the original roof, pillars, contours and paint survive the cut.
      if(body&&definition&&j/3>=definition.range[0]&&j/3<=definition.range[1]){
        const [a,b,c]=face.map(v=>new T.Vector3(...v.position));
        const n=b.sub(a).cross(c.sub(a));
        const axis=Math.abs(n.x)>Math.abs(n.z)?0:2;
        if(Math.abs(n.getComponent(axis))>Math.abs(n.y)*.42)
          for(const cut of openCanopy){
            if(cut.normalAxis!==axis||n.getComponent(axis)*cut.sign<=0)continue;
            left=left.flatMap(part=>cut.planes.some(fn=>part.every(v=>fn(v.position)<0))?[part]:partition(part,cut.planes)[1]);
          }
      }
      // These source exteriors have fixed molded pieces across the cabin
      // opening (including a second wheel on the hatch). Remove only the
      // central volume already occupied by the shared animated interior.
      if(body){
        const clear=[([x])=> .74-x,([x])=> .74+x,([,y])=>y-fit.belt+.20,
          ([,y])=>fit.srcY[3]-.017-y,([,,z])=>z-fit.cuts[1][0]+.025,
          ([,,z])=>fit.cuts[0][1]-.15-z];
        left=left.flatMap(part=>clear.some(fn=>part.every(v=>fn(v.position)<0))?[part]:partition(part,clear)[1]);
      }
      for(const part of left)push(part,-1);
    }
    let mat=o.material;
    if(body){mat=o.material.clone();mat.side=T.DoubleSide;}
    if(glass){
      mat=o.material.clone();mat.transparent=true;mat.opacity=.23;
      mat.transmission=0;mat.thickness=0;mat.side=T.DoubleSide;mat.depthWrite=false;
    }
    for(const [i,data] of values.entries()){
      if(!data.position.length)continue;
      const g=new T.BufferGeometry();
      for(const [key,attr] of attrs)g.setAttribute(key,new T.Float32BufferAttribute(data[key],attr.itemSize));
      g.computeBoundingSphere();
      const fixed=glass&&i===0;
      if(fixed){
        const p=g.attributes.position;
        for(let k=0;k<p.count;k++)if(Math.abs(p.getX(k))<.45&&p.getZ(k)>.02){hasFront=true;break;}
      }
      const m=new T.Mesh(g,fixed?windscreenMaterial(T):mat);m.name=i===0?o.name:'Authored '+(glass?'rolling side glass':'hinged skin');
      m.castShadow=!glass;m.receiveShadow=!glass;
      (i===0?root:bodyDoors[i-1]).add(m);
      if(glass&&i>0)sidePanes.push({mesh:m,y:0,travel:.52,hinged:true});
    }
  }
  if(!hasFront)fitWindshield(T,root,id);
  return {root,sidePanes};
}
export function adaptDealershipCar(T,gltf,id){
  const work=retarget(T,gltf,id);let step;
  do {step=work.next();} while(!step.done);
  return step.value;
}
export async function adaptDealershipCarAsync(T,gltf,id){
  const work=retarget(T,gltf,id);
  for(let step=work.next();;step=work.next()){
    if(step.done)return step.value;
    // Return control to rendering/input rather than cutting tens of thousands
    // of polygons in the same frame as the dealer conversation or a room sync.
    if(globalThis.scheduler?.yield)await globalThis.scheduler.yield();
    else await new Promise(resolve=>setTimeout(resolve,0));
  }
}
