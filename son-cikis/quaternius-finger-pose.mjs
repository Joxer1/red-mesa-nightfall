// Contact poses for Quaternius Universal Base Characters. Each angle is an
// anatomical flexion about a measured local joint axis, never a global Euler
// offset. The skin and weighted finger bones are the original Quaternius rig.
const DIGITS=['index','middle','ring','pinky','thumb'];
const SIDES=['left','right'];
const SHAPES={
  open:[[.040,.050,.018],[.055,.073,.026],[.077,.090,.035],[.102,.110,.040],[.07,.09,.04]],
  grip:[[.63,.91,.43],[.72,1.00,.47],[.82,1.08,.54],[.90,1.11,.59],[.51,.30,.20]],
  lever:[[.24,.48,.31],[.30,.54,.35],[.36,.58,.39],[.42,.64,.43],[.22,.15,.12]],
  box:[[.10,.19,.06],[.13,.21,.09],[.16,.24,.12],[.21,.30,.13],[.15,.12,.09]],
  cupGrip:[[.42,.79,.54],[.48,.86,.61],[.55,.92,.65],[.66,.96,.68],[.40,.30,.17]],
  mopGrip:[[.70,1.16,.72],[.75,1.25,.82],[.82,1.29,.86],[.88,1.35,.93],[.54,.30,.27]],
  cup:[[.33,.45,.22],[.40,.50,.27],[.47,.59,.32],[.57,.64,.32],[.27,.19,.13]],
  torch:[[.66,.90,.66],[.73,.97,.73],[.80,1.02,.80],[.86,1.09,.87],[.22,.15,.20]],
  torchPress:[[.66,.90,.66],[.73,.97,.73],[.80,1.02,.80],[.86,1.09,.87],[.39,.31,.29]],
  wheel:[[.50,1.15,.83],[.57,1.21,.87],[.67,1.27,.93],[.73,1.32,.94],[.49,.38,.21]],
  point:[[.006,.018,.009],[.95,1.19,.53],[1.00,1.27,.57],[1.04,1.30,.62],[.48,.35,.22]],
  fist:[[.96,1.61,.94],[1.02,1.66,.96],[1.05,1.69,1.00],[1.09,1.72,.99],[.66,.42,.28]]
};
const norm=name=>String(name??'').toLowerCase().replace(/^mixamorig[:_]?/,'');
const clamp01=value=>Math.max(0,Math.min(1,Number(value)||0));

// Parent-driven shoulder/wrist poses and mixer tracks still own the arm.
// Call restore() before sampling the next frame's mixer; repeated calls to
// pose() in one frame replace, rather than accumulate, this additive layer.
export function createPlayerFingerPose(THREE){
  const rigs=new WeakMap(),active=new Map();
  const point=(b)=>b.getWorldPosition(new THREE.Vector3());
  const q=new THREE.Quaternion();
  function mapRig(actor){
    if(rigs.has(actor))return rigs.get(actor);
    const nodes=new Map();
    actor.traverse(b=>{if(b.isBone)nodes.set(norm(b.name),b);});
    const result=Object.fromEntries(SIDES.map(side=>{
      const suffix=side==='left'?'l':'r';
      const wrist=nodes.get(side+'hand')??nodes.get('hand_'+suffix);
      const fingers=DIGITS.map(name=>[1,2,3,4].map(i=>nodes.get(side+'hand'+name+i)??
        nodes.get(name+'_0'+i+(i===4?'_leaf':'')+'_'+suffix)));
      if(!wrist||fingers.some(f=>f.length!==4||f.some(b=>!b)))return [side,null];
      const wristPoint=point(wrist),knuckles=fingers.slice(0,4).map(row=>point(row[0]));
      const center=knuckles.reduce((v,p)=>v.add(p),new THREE.Vector3()).multiplyScalar(1/4);
      const forward=center.clone().sub(wristPoint).normalize();
      const across=knuckles[0].clone().sub(knuckles[3]);
      across.addScaledVector(forward,-across.dot(forward)).normalize();
      const normal=forward.clone().cross(across).normalize();
      if(normal.lengthSq()<.5)return [side,null];
      // The native thumb phalanges live on the palm side of both hands. This
      // computes the sign automatically when the right-hand hierarchy flips.
      if(normal.dot(point(fingers[4][2]).sub(center))<0)normal.negate();
      const dof=fingers.map((children,digit)=>children.slice(0,3).map((bone,joint)=>{
        const segment=point(children[joint+1]).sub(point(bone)).normalize();
        const isThumb=digit===4;
        const target=isThumb?joint===0?
          // Oppose the fingers across the palm instead of hinging the whole
          // thumb up like a fifth finger or crossing through the palm.
          forward.clone().multiplyScalar(.38).addScaledVector(across,-.74).addScaledVector(normal,.62):
          normal.clone().multiplyScalar(.52).addScaledVector(across,-.84):
          normal;
        const axis=segment.clone().cross(target).normalize();
        if(axis.lengthSq()<.5)return null;
        // Express the bind/sample axis in the current joint basis so the
        // same calibration follows authored wrist rotations and IK later.
        axis.applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert());
        return {bone,axis};
      }));
      if(dof.some(chain=>chain.some(j=>!j)))return [side,null];
      return [side,dof];
    }));
    rigs.set(actor,result);return result;
  }
  function restore(actor=null,side='both'){
    if(!actor){
      for(const key of active.keys())restore(key,side);
      return;
    }
    const current=active.get(actor);
    if(!current)return;
    for(const direction of side==='both'?SIDES:[side]){
      const rows=current[direction];
      if(rows){
        for(const {bone,base} of rows)bone.quaternion.copy(base);
        delete current[direction];
      }
    }
    if(!current.left&&!current.right)active.delete(actor);
  }
  function pose(actor,side='both',mode='open',weight=1,blend=null){
    if(!actor?.traverse||!Object.hasOwn(SHAPES,mode)||!(side==='both'||SIDES.includes(side)))return false;
    const w=clamp01(weight);
    restore(actor,side);
    if(w<=.001)return false;
    const rig=mapRig(actor),angles=SHAPES[mode],alternate=SHAPES[blend?.mode],mix=clamp01(blend?.weight);
    let changed=false;
    for(const direction of side==='both'?SIDES:[side]){
      const digits=rig[direction];
      if(!digits)continue;
      if(!active.has(actor))active.set(actor,{});
      const entries=[];
      active.get(actor)[direction]=entries;
      digits.forEach((joints,digit)=>joints.forEach(({bone,axis},joint)=>{
        entries.push({bone,base:bone.quaternion.clone()});
        bone.quaternion.multiply(q.setFromAxisAngle(axis,(angles[digit][joint]*(alternate?1-mix:1)+(alternate?.[digit]?.[joint]??0)*mix)*w)).normalize();
      }));
      changed=true;
    }
    return changed;
  }
  return {pose,restore};
}
