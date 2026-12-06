// Standalone western roadside workshop. This does not change the player's
// fuel recovery destination, road traffic lanes or the nearby housing plan.
const MODEL=new URL('./assets/station-scenery/far-mechanic/kenney-workshop.glb',import.meta.url).href;
const WIDTH=10, DEPTH=9.92;
const point=(x,z)=>({x,z});
export function planFarMechanic(road,{bounds,groundAt=()=>0,surfaceAt=groundAt,blocked=()=>false,reserve=()=>false}={}){
  if(![road?.west,road?.east,road?.approach,road?.z,road?.width,bounds?.minX,bounds?.maxX,bounds?.minZ,bounds?.maxZ].every(Number.isFinite)
    ||road.width<=0||road.east<=road.west)return null;
  const baseX=road.approach-355;
  for(const offset of [0,-25,25,-50,50,-75,75]){
    const x=baseX+offset;
    if(x<Math.max(bounds.minX+14,road.west+25)||x>Math.min(bounds.maxX-14,road.east-25)||road.approach-x<275)continue;
    for(const side of [1,-1])for(const setback of [10.5,13.5,16.5]){
      const edge=road.z+side*road.width/2;
      const z=edge+side*setback;
      if(z<bounds.minZ+DEPTH/2+3||z>bounds.maxZ-DEPTH/2-3)continue;
      const roadFront=z-side*DEPTH/2;
      const footprint=[];
      let clear=true;
      for(let dx=-WIDTH/2;dx<=WIDTH/2+.001;dx+=WIDTH/4){
        for(let dz=-DEPTH/2;dz<=DEPTH/2+.001;dz+=DEPTH/4){
          const sx=x+dx,sz=z+dz,y=surfaceAt(sx,sz);
          if(blocked(sx,sz)||reserve(sx,sz)||!Number.isFinite(y)){clear=false;break;}
          footprint.push(y);
        }
        if(!clear)break;
      }
      const low=Math.min(...footprint),high=Math.max(...footprint);
      if(!clear||high-low>.29)continue;
      // A two-car-width lane from the actual asphalt edge to the forecourt;
      // grade and obstructions must be safe across the lane, not just at center.
      for(const dx of [-2.35,0,2.35]){
        let last=groundAt(x+dx,edge);
        for(let d=0;d<=setback-DEPTH/2+.001;d+=.5){
          const pz=edge+side*d,y=groundAt(x+dx,pz);
          if(blocked(x+dx,pz)||reserve(x+dx,pz)||!Number.isFinite(y)||!Number.isFinite(last)||Math.abs(y-last)>.18){
            clear=false;break;
          }
          last=y;
        }
        if(!clear)break;
      }
      if(!clear)continue;
      const driveway=point(x,edge+side*2.6),forecourt=point(x,roadFront-side*1.75);
      return {x,z,y:low-.015,yaw:side>0?Math.PI:0,side,width:WIDTH,depth:DEPTH,
        driveway,forecourt,waypoint:{id:'mechanic',label:'Tamirci',...forecourt},
        reserve(px,pz,pad=0){
          return Math.abs(px-x)<WIDTH/2+pad+1 &&
            side*(pz-edge)>-pad&& side*(pz-z)<DEPTH/2+pad+1;
        }
      };
    }
  }
  return null;
}

function workshopSign(THREE){
  const canvas=document.createElement('canvas');canvas.width=384;canvas.height=88;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  ctx.fillStyle='#172430';ctx.fillRect(0,0,384,88);
  ctx.fillStyle='#f5ac48';ctx.fillRect(4,4,376,5);ctx.fillRect(4,79,376,5);
  ctx.fillStyle='#fff2ce';ctx.font='bold 51px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText('TAMİRCİ',192,45);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(3.8,.87),new THREE.MeshBasicMaterial({map}));
}

export async function addFarMechanic({THREE,root,loader,plan,collisionBoxes=[],warmVisual}={}){
  if(!root||!loader||!plan)return null;
  let gltf;
  try{gltf=await loader.loadAsync(MODEL);}catch{console.warn('Tamirci modeli yüklenemedi.');return null;}
  const visual=gltf?.scene;
  if(!visual)return null;
  const bounds=new THREE.Box3().setFromObject(visual);
  const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
  if(!(size.x>0&&size.y>0&&size.z>0))return null;
  const scale=plan.width/size.x;
  const workshop=new THREE.Group();
  workshop.name='Tamirci · roadside workshop';
  workshop.position.set(plan.x,plan.y,plan.z);workshop.rotation.y=plan.yaw;
  visual.scale.setScalar(scale);
  visual.rotation.y=Math.PI; // Kenney bay doors face local -Z.
  visual.position.set(center.x*scale,-bounds.min.y*scale,center.z*scale);
  visual.traverse(node=>{
    if(node.isMesh){node.castShadow=false;node.receiveShadow=true;}
  });
  workshop.add(visual);
  if(typeof document!=='undefined'){
    const sign=workshopSign(THREE);
    if(sign){
      sign.position.set(0,size.y*scale*.65,plan.depth/2+.03);
      workshop.add(sign);
    }
  }
  const blocker={x:plan.x,z:plan.z,halfX:plan.width/2,halfZ:plan.depth/2,y1:plan.y+size.y*scale,part:'far-mechanic'};
  root.add(workshop);collisionBoxes.push(blocker);warmVisual?.(workshop);
  return {root:workshop,blocker,waypoint:plan.waypoint};
}
