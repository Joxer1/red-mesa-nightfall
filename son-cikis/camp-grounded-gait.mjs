// Meter-driven boot plant targets and native skinned-sole contact calibration.
const clamp=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
const strideFor=mode=>mode==='run'?1.30:mode==='sneak'?.75:1.02;
// This clip starts mid-transfer. Its left heel reaches forward at 1/3,
// so shift the native torso/arm swing onto our left stance start.
export const campMocapPhase=(meters,mode='walk')=>(Math.max(0,meters)/strideFor(mode)+1/3)%1;
export function campBootTrack(from,to,progress,side,mode='walk'){
  const dx=to.x-from.x,dz=to.z-from.z,dist=Math.hypot(dx,dz);
  if(dist<.12)return null;
  const fx=dx/dist,fz=dz/dist;
  const run=mode==='run',slow=mode==='sneak';
  const stride=strideFor(mode),hold=run?.53:slow?.67:.64;
  const distance=clamp(progress)*dist,offset=side==='left'?0:.5;
  const cycle=distance/stride+offset,step=Math.floor(cycle),phase=cycle-step;
  const strike=n=>clamp((n-offset+hold*.50)*stride,-.055,dist+.085);
  const swing=phase<hold?0:(phase-hold)/(1-hold);
  const deck=strike(step),next=strike(step+1);
  const z=deck+(next-deck)*smooth(swing);
  // Mixamo left hip is bind +X, right hip is bind -X (face looks +Z).
  const sideOffset=(side==='left'?1:-1)*(run?.112:.122);
  return {x:from.x+fx*z+fz*sideOffset,z:from.z+fz*z-fx*sideOffset,
    height:(run?.125:slow?.071:.096)*Math.sin(Math.PI*swing),plant:swing===0};
}

export function createCampBootGrounding(THREE,groundAt){
  const cached=new WeakMap(),p3=new THREE.Vector3();
  function getBootSamples(actor){
    if(cached.has(actor))return cached.get(actor);
    const samples={left:[],right:[]};
    // These meshes are the original separate skinned boots of the two
    // campers. Use existing printed sole geometry; no proxy foot is drawn.
    actor.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const name=mesh.name.toLowerCase(),side=/^(foot|toe)_l(?:_\d+)?$/.test(name)?'left':/^(foot|toe)_r(?:_\d+)?$/.test(name)?'right':null;
      if(!side)return;
      const attr=mesh.geometry.getAttribute('position');
      let low=Infinity, minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
      for(let i=0;i<attr.count;i++){
        const x=attr.getX(i),y=attr.getY(i),z=attr.getZ(i);
        low=Math.min(low,y);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
      }
      const grid=new Map();
      for(let i=0;i<attr.count;i++){
        const x=attr.getX(i),y=attr.getY(i),z=attr.getZ(i);
        if(y>low+.065)continue;
        const cell=Math.min(3,Math.floor((x-minX)/Math.max(.0001,maxX-minX)*4))+
          4*Math.min(3,Math.floor((z-minZ)/Math.max(.0001,maxZ-minZ)*4));
        const prior=grid.get(cell);
        if(prior===undefined||y<attr.getY(prior))grid.set(cell,i);
      }
      if(grid.size)samples[side].push({mesh,indices:[...grid.values()]});
    });
    cached.set(actor,samples);return samples;
  }
  function soleDistance(actor,side){
    let distance=Infinity;
    for(const {mesh,indices} of getBootSamples(actor)[side]){
      for(const i of indices){
        mesh.getVertexPosition(i,p3).applyMatrix4(mesh.matrixWorld);
        const ground=groundAt(p3.x,p3.z);
        if(Number.isFinite(ground))distance=Math.min(distance,p3.y-ground);
      }
    }
    return distance;
  }
  const get=(bones,name)=>bones[name]?.getWorldPosition(new THREE.Vector3());
  function ankleHeight(actor){
    // Heights from the two actual boot meshes with the toe tangent to the
    // floor. Correct the last millimeters against skinned sole geometry.
    return actor.userData.campIdentity?.model==='camper-f'?.142:.152;
  }
  function settleHips(b,dests,weight,remember,mode='walk',trip=0,tracks=[]){
    if(!b.hips||weight<.04)return;
    let maxLift=Infinity;
    const reserve=mode==='sneak'?.022:mode==='run'?.012:.0045;
    for(const [i,side] of ['left','right'].entries()){
      const hip=get(b,side+'upleg'),knee=get(b,side+'leg'),ankle=get(b,side+'foot'),p=dests[i];
      if(!hip||!knee||!ankle||!p)continue;
      const reach=hip.distanceTo(knee)+knee.distanceTo(ankle)-reserve;
      const dx=hip.x-p.x,dz=hip.z-p.z;
      const allowedY=Math.sqrt(Math.max(.018,reach*reach-dx*dx-dz*dz));
      // The same pelvis drives both legs. Set its height as high as both
      // ankles can reach, rather than starting from a hunched mocap hip.
      const swingLift=clamp((tracks[i]?.height||0)*(mode==='walk'?1.05:.50),0,mode==='walk'?.091:.055);
      maxLift=Math.min(maxLift,p.y+allowedY-hip.y+swingLift);
    }
    if(!Number.isFinite(maxLift))return;
    const strideRelief=mode==='sneak'?.035:mode==='run'?.018:.007;
    const lift=clamp(maxLift-strideRelief,-.160,.255)*weight*(1-clamp(trip)*.86);
    if(Math.abs(lift)>.001){
      const h=b.hips,p=get(b,'hips');
      remember(h);p.y+=lift;h.position.copy(h.parent.worldToLocal(p));h.updateWorldMatrix(true,true);
    }
  }
  function guideSwing(b,side,dest,height,mode){
    if(height<.005)return height;
    const hip=get(b,side+'upleg'),knee=get(b,side+'leg'),ankle=get(b,side+'foot');
    if(!hip||!knee||!ankle)return height;
    const reach=hip.distanceTo(knee)+knee.distanceTo(ankle)-(mode==='walk'?.015:.020);
    const dx=hip.x-dest.x,dz=hip.z-dest.z;
    const allowedY=Math.sqrt(Math.max(.018,reach*reach-dx*dx-dz*dz));
    const extra=clamp(hip.y-dest.y-allowedY,0,Math.min(.096,1.10*height));
    dest.y+=extra;
    return height+extra;
  }
  function fit(actor,b,side,dest,front,w,swingY,solve){
    if(!dest||w<.04)return;
    const goal=Math.max(.0018,swingY);
    // Full knee/ankle IK plus a tiny terrain-screen correction. Reduced
    // weights only occur at starts and stops, where the authored transition
    // remains in control; do not aggressively chase the blend.
    for(let j=0;j<2;j++){
      actor.updateWorldMatrix(true,false);
      actor.updateMatrixWorld(true);
      const delta=soleDistance(actor,side)-goal;
      if(!Number.isFinite(delta)||Math.abs(delta)<.0027)break;
      dest.y-=clamp(delta,-.057,.057)*smooth(w);
      solve(b,side,dest,front,w);
    }
    if(w<.89){
      actor.updateMatrixWorld(true);
      const below=soleDistance(actor,side);
      const ankle=get(b,side+'foot');
      // A stride blending out can put the animated toe below a crest.
      // Keep its interpolated X/Z but arrest that vertical penetration.
      if(ankle&&Number.isFinite(below)&&(below<-.008||goal<.003&&below>.009)){
        ankle.y+=clamp(.002-below,-.058,.072);
        solve(b,side,ankle,front,1);
      }
    }
  }
  return {ankleHeight,settleHips,guideSwing,fit,soleDistance};
}
