import {createCampBootGrounding} from './camp-grounded-gait.mjs?v=upright1';

// Contact is measured over the support that is actually visible. Don't
// assume the path/collider height describes a raised building floor.
export function characterFloorLevel(...surfaces){
  let top=-Infinity;
  for(const y of surfaces)if(Number.isFinite(y))top=Math.max(top,y);
  return Number.isFinite(top)?top:0;
}
export const solePenetrationLift=(gap,max=.29)=>Number.isFinite(gap)?Math.min(max,Math.max(0,.002-gap)):0;

export function createOriginalSoleSupport(THREE,supportAt){
  const boots=createCampBootGrounding(THREE,supportAt),offsets=new Map();
  function restore(actor){
    if(offsets.has(actor)){actor.position.y=offsets.get(actor);offsets.delete(actor);}
  }
  function restoreAll(){for(const actor of offsets.keys())restore(actor);}
  function apply(actor){
    if(!actor?.visible)return 0;
    restore(actor);actor.updateWorldMatrix(true,false);actor.updateMatrixWorld(true);
    const gap=Math.min(boots.soleDistance(actor,'left'),boots.soleDistance(actor,'right'));
    const lift=solePenetrationLift(gap);
    if(lift>.0002){
      offsets.set(actor,actor.position.y);actor.position.y+=lift;actor.updateMatrixWorld(true);
    }
    return lift;
  }
  return {apply,restore,restoreAll};
}

// Remote avatars use individually fitted shoe meshes. Sample their actual
// sole perimeter/edges in world space; the nearest surface can be a step
// under only one boot, especially on the doorway lip or uneven desert.
export function createFittedSoleDistance(THREE){
  const sampled=new WeakMap(),point=new THREE.Vector3();
  function bottomSamples(geometry){
    if(sampled.has(geometry))return sampled.get(geometry);
    const vertices=geometry?.getAttribute?.('position');
    if(!vertices)return [];
    let low=Infinity;const cache=new Map();
    for(let i=0;i<vertices.count;i++)low=Math.min(low,vertices.getY(i));
    for(let i=0;i<vertices.count;i++){
      const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
      if(y>low+.003)continue;
      cache.set(x.toFixed(4)+','+z.toFixed(4),[x,y,z]);
    }
    const values=[...cache.values()];
    sampled.set(geometry,values);
    return values;
  }
  return function fittedSoleDistance(sole,support){
    let lowest=Infinity;
    for(const pose of bottomSamples(sole?.geometry)){
      point.set(...pose).applyMatrix4(sole.matrixWorld);
      const y=support(point.x,point.z);
      if(Number.isFinite(y))lowest=Math.min(lowest,point.y-y);
    }
    return lowest;
  };
}
