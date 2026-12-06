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
  return mode==='low'?1:mobile||mode==='medium'?2:4;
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
export function createMobileLightBudget(T,scene,{isPriority=()=>false,maxPoints=4,maxSpots=3}={}){
  const points=Array.from({length:maxPoints},()=>new T.PointLight(0xffffff,0,1,2));
  const spots=Array.from({length:maxSpots},()=>new T.SpotLight(0xffffff,0,1,.45,.3,2));
  const pooled=new Set([...points,...spots]);scene.add(...points,...spots,...spots.map(s=>s.target));
  let pointLimit=0,spotLimit=0,nextCleanup=-Infinity;
  const originalMasks=new Map(),eye=new T.Vector3(),samplePosition=new T.Vector3();
  const chosenPoints=[],chosenSpots=[],pointScores=[],spotScores=[];
  const selectedPoints=[],selectedSpots=[];
  for(const light of pooled)light.visible=false;
  function setPointLimit(value){
    if(pointLimit===value)return;
    pointLimit=Math.min(points.length,value);spotLimit=pointLimit>2?spots.length:Math.min(1,spots.length);
    nextCleanup=-Infinity;selectedPoints.length=selectedSpots.length=0;
    for(const [i,light] of points.entries())light.visible=i<pointLimit;
    for(const [i,light] of spots.entries())light.visible=pointLimit>0&&i<spotLimit;
    if(!pointLimit){
      for(const [light,mask] of originalMasks)light.layers.mask=mask;
      originalMasks.clear();
    }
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
  function offer(light,v,limit,list,scores){
    let j=0;
    while(j<list.length&&scores[j]>=v)j++;
    if(j>=limit)return;
    for(let k=Math.min(list.length,limit-1);k>j;k--){list[k]=list[k-1];scores[k]=scores[k-1];}
    list[j]=light;scores[j]=v;
  }
  function collect(node){
    if(!node.visible)return;
    if((node.isPointLight||node.isSpotLight)&&!pooled.has(node)&&(node.layers.mask&(1|LAMP_MASK))){
      // Catch a newly mounted vehicle/room before its first render, not
      // several frames later. Toggling lights cannot change the shader key.
      if(!originalMasks.has(node)){
        originalMasks.set(node,node.layers.mask);
        node.layers.mask=(node.layers.mask&~1)|LAMP_MASK;
      }
      if(node.intensity>=.03){
        node.getWorldPosition(samplePosition);
        const d=samplePosition.distanceTo(eye),reach=node.distance>0?node.distance:28;
        const selected=node.isSpotLight?selectedSpots:selectedPoints;
        const v=isPriority(node)?100:d>reach+6?0:
          (selected.includes(node)?1.14:1)*Math.min(node.intensity,60)*(1-Math.min(1,d/(reach+6)))**2/(1+d*.21);
        if(v>0){
          if(node.isSpotLight)offer(node,v,spotLimit,chosenSpots,spotScores);
          else offer(node,v,pointLimit,chosenPoints,pointScores);
        }
      }
    }
    const children=node.children;
    for(let i=0;i<children.length;i++)collect(children[i]);
  }
  function remember(target,source){
    target.length=source.length;
    for(let i=0;i<source.length;i++)target[i]=source[i];
  }
  return {
    setPointLimit,
    update(camera,now){
      if(!pointLimit)return;
      if(now>=nextCleanup){
        nextCleanup=now+1000;
        for(const [light,mask] of originalMasks){
          let n=light;
          while(n&&n!==scene)n=n.parent;
          if(!n){light.layers.mask=mask;originalMasks.delete(light);}
        }
      }
      camera.getWorldPosition(eye);
      chosenPoints.length=chosenSpots.length=0;
      collect(scene);
      for(let i=0;i<pointLimit;i++)assign(points[i],chosenPoints[i]);
      for(let i=0;i<spotLimit;i++)assign(spots[i],chosenSpots[i]);
      remember(selectedPoints,chosenPoints);remember(selectedSpots,chosenSpots);
    },
  };
}
