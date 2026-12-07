// The six-sided interior was measured from the shipped Kenney cup's
// inner floor and rim after fitting it to .11 × .21 × .11 m.
const FLOOR=-.079,RIM=.098,BASE=.0365,LIP=.0415,SIDES=6;
const clamp=(x,low=0,high=1)=>Math.max(low,Math.min(high,x));
export function homeDrinkFill(t){
  const progress=clamp((t-.39)/.29);
  return .76*(1-progress*progress*(3-2*progress));
}
export function createHomeCupWater(T){
  const geometry=new T.BufferGeometry(),vertices=new Float32Array((SIDES*2+2)*3);
  const positions=new T.BufferAttribute(vertices,3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',positions);
  const index=[];
  for(let i=0;i<SIDES;i++){
    const n=(i+1)%SIDES;
    index.push(i,n,i+SIDES,n,n+SIDES,i+SIDES,2*SIDES,n,i);
  }
  geometry.addGroup(0,index.length,0);
  const surfaceStart=index.length;
  for(let i=0;i<SIDES;i++)index.push(2*SIDES+1,SIDES+i,SIDES+(i+1)%SIDES);
  geometry.addGroup(surfaceStart,index.length-surfaceStart,1);geometry.setIndex(index);
  const material=(color,opacity)=>new T.MeshBasicMaterial({color,opacity,transparent:true,depthWrite:false,side:T.DoubleSide});
  const mesh=new T.Mesh(geometry,[material(0x329ac2,.83),material(0x99deed,.92)]);
  mesh.name='Visible drinking water';mesh.frustumCulled=false;mesh.renderOrder=10;
  const inverse=new T.Quaternion(),up=new T.Vector3();
  let lastFill=-1,lastUPx,lastUPy,lastUPz;
  mesh.userData.setFill=(amount)=>{
    const fill=clamp(Number.isFinite(amount)?amount:0);
    mesh.visible=fill>.006;if(!mesh.visible)return;
    mesh.getWorldQuaternion(inverse).invert();
    up.set(0,1,0).applyQuaternion(inverse);
    if(lastFill===fill&&lastUPx===up.x&&lastUPy===up.y&&lastUPz===up.z)return;
    lastFill=fill;lastUPx=up.x;lastUPy=up.y;lastUPz=up.z;
    const riser=RIM-FLOOR,taper=(LIP-BASE)/riser;
    const surface=FLOOR+fill*riser;
    for(let i=0;i<SIDES;i++){
      const angle=i*Math.PI/3,dx=Math.sin(angle),dz=Math.cos(angle);
      const lateral=up.x*dx+up.z*dz;
      const rise=clamp((up.y*(surface-FLOOR)-lateral*BASE)/Math.max(.12,up.y+lateral*taper),0,riser);
      const radius=BASE+taper*rise;
      positions.setXYZ(i,dx*BASE,FLOOR,dz*BASE);
      positions.setXYZ(i+SIDES,dx*radius,FLOOR+rise,dz*radius);
    }
    positions.setXYZ(SIDES*2,0,FLOOR,0);
    positions.setXYZ(SIDES*2+1,0,surface,0);
    positions.needsUpdate=true;
  };
  return mesh;
}
