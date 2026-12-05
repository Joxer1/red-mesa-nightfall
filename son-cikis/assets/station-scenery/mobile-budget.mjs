// Son Çıkış's browser renderer: independent quality and frame pacing for phones.
const PROFILES=Object.freeze({
  auto:{fps:60,scale:1.10,min:.82,max:1.30},
  low:{fps:30,scale:.85,min:.72,max:.93},
  medium:{fps:30,scale:1.00,min:.84,max:1.13},
  high:{fps:30,scale:1.24,min:1.00,max:1.53},
});
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function mobilePerformanceMode(value){
  if(value==='smooth')return 'low';
  if(value==='quality')return 'high';
  return Object.hasOwn(PROFILES,value)?value:'auto';
}
export function desktopGraphicsRatio(mode,deviceRatio){
  const base=Math.min(deviceRatio||1,1.5);
  return base*(mode==='low'?.72:mode==='medium'?.87:1);
}
export function graphicsPointBudget(mode,mobile){
  return mode==='low'?1:mobile||mode==='medium'?2:0;
}
export function mobileFrameBudget(mode){
  const key=mobilePerformanceMode(mode),preset=PROFILES[key];
  return {mode:key,fps:preset.fps,ratio:preset.scale,bad:0,good:0};
}
export function mobileBudgetRatio(state,ceiling){
  const p=PROFILES[state.mode];
  return clamp(state.ratio,p.min,Math.max(p.min,Math.min(p.max,ceiling)));
}
export function stepMobileBudget(state,{mean,p90,ceiling}){
  if(!Number.isFinite(mean)||!Number.isFinite(p90)||mean<=0||p90<=0)return state;
  const isFast=state.fps===60, ratio=mobileBudgetRatio(state,ceiling);
  const stressed=mean>(isFast?.023:.039)||p90>(isFast?.035:.055);
  const comfortable=mean<(isFast?.0187:.0349)&&p90<(isFast?.025:.042);
  const bad=stressed?state.bad+1:0,good=comfortable?state.good+1:0;
  let fps=state.fps,next=ratio;
  if(stressed){
    next-=mean>(isFast?.033:.052)?.14:.07;
    if(state.mode==='auto'&&isFast&&bad>=2){fps=30;}
  }else if(good>=3){
    // A 30 FPS frame interval alone doesn't prove headroom for 60.
    // Let a strong 30 FPS device sharpen gradually, not toggle incessantly.
    next+=.04;
  }
  return {...state,fps,ratio:mobileBudgetRatio({...state,ratio:next},ceiling),
    bad:fps!==state.fps?0:bad,good:good>=3?0:good};
}

// Batch only caller-approved, immutable cosmetic meshes. Keep source
// objects available to the scene's collision logic; skip animated,
// transparent and multi-material meshes. Spatial buckets preserve culling.
export function batchMobileScenery(T,parent,roots,cellSize=28){
  const groups=new Map(),relative=new T.Matrix4(),inverse=new T.Matrix4(),pos=new T.Vector3();
  parent.updateWorldMatrix(true,true);inverse.copy(parent.matrixWorld).invert();
  for(const root of roots){
    const add=(node)=>{
      if(!node.visible)return;
      if(node.isMesh&&!node.isSkinnedMesh&&!node.isInstancedMesh&&node.geometry&&node.material&&
          !Array.isArray(node.material)&&!node.material.transparent&&!node.geometry.morphAttributes.position?.length&&
          node.layers.mask===1&&node.matrixWorld.determinant()>0){
        pos.setFromMatrixPosition(node.matrixWorld);
        const key=[Math.floor(pos.x/cellSize),Math.floor(pos.z/cellSize),node.geometry.id,node.material.id,node.layers.mask].join('/');
        const bucket=groups.get(key)||[];
        bucket.push(node);groups.set(key,bucket);
      }
      for(const child of node.children)add(child);
    };
    add(root);
  }
  let saved=0;
  for(const bucket of groups.values()){
    if(bucket.length<2)continue;
    const sample=bucket[0],batch=new T.InstancedMesh(sample.geometry,sample.material,bucket.length);
    batch.name='Mobile static scenery '+(sample.name||'batch');
    batch.layers.mask=sample.layers.mask;batch.receiveShadow=sample.receiveShadow;
    for(const [i,node] of bucket.entries()){
      relative.multiplyMatrices(inverse,node.matrixWorld);
      batch.setMatrixAt(i,relative);
      // Scene traversal still reaches children: flags on a parent mesh
      // must not hide a different child that wasn't part of the same batch.
      node.layers.disable(0);
    }
    batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();parent.add(batch);
    saved+=bucket.length-1;
  }
  return saved;
}

const LAMP_MASK=1<<30;
export function createMobileLightBudget(T,scene,{isPriority=()=>false}={}){
  const points=[new T.PointLight(0xffffff,0,1,2),new T.PointLight(0xffffff,0,1,2)];
  const spot=new T.SpotLight(0xffffff,0,1,.45,.3,2);
  const pooled=new Set([...points,spot]);scene.add(...points,spot,spot.target);
  let originals=[],nextScan=-Infinity,selectedPoints=[],selectedSpot=null;
  let pointLimit=0;
  const originalMasks=new Map();
  for(const light of pooled)light.visible=false;
  function setPointLimit(value){
    if(pointLimit===value)return;
    pointLimit=value;nextScan=-Infinity;selectedPoints=[];selectedSpot=null;
    for(const [i,light] of points.entries())light.visible=i<pointLimit;
    spot.visible=pointLimit>0;
    if(!pointLimit){
      for(const [light,mask] of originalMasks)light.layers.mask=mask;
      originals=[];originalMasks.clear();
    }
  }
  const eye=new T.Vector3(),samplePosition=new T.Vector3();
  function active(light){
    for(let n=light;n;n=n.parent){if(!n.visible)return false;if(n===scene)return true;}
    return false;
  }
  function score(light){
    if(!active(light)||light.intensity<.03)return -Infinity;
    light.getWorldPosition(samplePosition);
    const d=samplePosition.distanceTo(eye);
    if(isPriority(light))return 100;
    const reach=light.distance>0?light.distance:28;
    if(d>reach+6)return -Infinity;
    const continuity=selectedPoints.includes(light)||selectedSpot===light?1.14:1;
    return continuity*Math.min(light.intensity,60)*(1-Math.min(1,d/(reach+6)))**2/(1+d*.21);
  }
  function assign(proxy,light){
    proxy.intensity=light?.intensity||0;
    if(!light)return;
    proxy.color.copy(light.color);
    proxy.distance=light.distance;proxy.decay=light.decay;
    light.getWorldPosition(proxy.position);
    if(proxy.isSpotLight){
      proxy.angle=light.angle;proxy.penumbra=light.penumbra;
      light.target.getWorldPosition(proxy.target.position);
    }
  }
  return {
    setPointLimit,
    update(camera,now){
      if(!pointLimit)return;
      if(now>=nextScan){
        nextScan=now+180;originals=[];
        scene.traverse(light=>{
          if((light.isPointLight||light.isSpotLight)&&!pooled.has(light)&&
              (light.layers.mask&1||light.layers.mask&LAMP_MASK)){
            originals.push(light);
            if(!originalMasks.has(light))originalMasks.set(light,light.layers.mask);
            light.layers.mask=(light.layers.mask&~1)|LAMP_MASK;
          }
        });
        const live=new Set(originals);
        for(const [light,mask] of originalMasks)if(!live.has(light)){
          light.layers.mask=mask;originalMasks.delete(light);
        }
      }
      camera.getWorldPosition(eye);
      let a=null,b=null,s=null,as=-Infinity,bs=-Infinity,ss=-Infinity;
      for(const light of originals){
        const v=score(light);
        if(light.isPointLight){
          if(v>as){b=a;bs=as;a=light;as=v;}
          else if(v>bs){b=light;bs=v;}
        }else if(v>ss){s=light;ss=v;}
      }
      selectedPoints=[a,b];selectedSpot=s;
      assign(points[0],a);assign(points[1],b);assign(spot,s);
    },
  };
}
