import {applyPlayerTurn} from './player-authored-locomotion.mjs?v=1';
// A camera-only skin of the selected character. Nothing from this rig is
// serialized, hit-tested, or added to remote player models.
import {createCampWalkClip,sampleSharedCampWalk} from './camp-ready-motion.mjs?v=shared-walk1';
import {createCampBootGrounding} from './camp-grounded-gait.mjs?v=upright1';

export const LOCAL_BODY_LAYER=7;
export function sampleLocalCampWalk(action,stridePhase){
  // Camera, footsteps and the legs use the same travel-driven phase.
  // Equivalent camper meters preserve pose order and contact order.
  sampleSharedCampWalk(action,stridePhase*.94);
}
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const nameOf=b=>String(b.name||'').toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z0-9]/g,'');
const HEAD=/^(neck|head|face|hair|eye|ear|jaw|nose|teeth|mouth|brow|tongue|hat|cap|glasses)/;
const ARM=/^(upperarm|lowerarm|forearm|arm|hand|wrist|fingers?|thumb|fingerindex|fingerpinky|fingermiddle|fingerring)/;

function getArm(mesh){
  const name=nameOf(mesh);
  if(ARM.test(name))return mesh;
  return null;
}

// One lower-body crouch on both peers. It keeps the mixer’s original
// ankle targets and uses world-space units regardless of character scale.
export function createPlayerCrouch(THREE,model,bones){
  const V=THREE.Vector3,Q=THREE.Quaternion;
  const normalized=Object.fromEntries(Object.entries(bones).map(([key,bone])=>[key.toLowerCase(),bone]));
  bones=normalized;
  const forward=new V(),target=new V(),ray=new V(),pole=new V(),kneeTarget=new V(),ankleTarget=new V();
  const hip=new V(),joint=new V(),p=new V(),q=new Q(),parentQ=new Q();
  const turn=new Q(),ax=new V(1,0,0),armSpin=new Q();
  const from=new V(),to=new V(),origin=new V();
  const legs=['left','right'].flatMap((side,i)=>{
    const upper=bones[side+'upleg'],shin=bones[side+'leg'],foot=bones[side+'foot'];
    return upper&&shin&&foot?[{upper,shin,foot,side:i?-1:1,end:new V(),rotation:new Q()}]:[];
  });
  function aim(bone,child,wanted,remember){
    bone.getWorldPosition(origin);
    child.getWorldPosition(from).sub(origin);
    to.copy(wanted).sub(origin);
    if(from.lengthSq()<1e-10||to.lengthSq()<1e-10)return;
    remember(bone);
    turn.setFromUnitVectors(from.normalize(),to.normalize()).multiply(bone.getWorldQuaternion(q));
    if(bone.parent)turn.premultiply(bone.parent.getWorldQuaternion(parentQ).invert());
    bone.quaternion.copy(turn);
    bone.updateWorldMatrix(true,false);
  }
  // Keep the base clip's weighted foot positions, with a slight ankle
  // spread and toe-forward motion. The planted shoes don't sink with hips.
  function crouch(weight,moving,remember=()=>{}){
    const hips=bones.hips;
    if(!hips||legs.length!==2||weight<.001)return false;
    model.updateWorldMatrix(true,true);
    forward.set(0,0,1).applyQuaternion(model.getWorldQuaternion(q)).setY(0).normalize();
    for(const l of legs){l.foot.getWorldPosition(l.end);l.foot.getWorldQuaternion(l.rotation);}
    remember(hips);
    // Meter-scale shift, converted to local bone coordinates below.
    const newlyAuthored=model.userData.playableQuaternius;
    const drop=newlyAuthored?(moving?.348:.395):.38;
    hips.getWorldPosition(target).addScaledVector(forward,-(newlyAuthored?(moving?.083:.105):.11)*weight);
    target.y-=drop*weight;
    hips.parent.worldToLocal(target);
    hips.position.copy(target);
    for(const [bone,angle] of [[bones.spine,.25],[bones.spine1,.11]]){
      if(!bone)continue;
      remember(bone);
      bone.quaternion.multiply(armSpin.setFromAxisAngle(ax,angle*weight));
    }
    hips.updateWorldMatrix(true,true);
    for(const l of legs){
      const {upper,shin,foot,end,rotation}=l;
      upper.getWorldPosition(hip);shin.getWorldPosition(joint);foot.getWorldPosition(p);
      const a=hip.distanceTo(joint),b=joint.distanceTo(p);
      l.end.addScaledVector(forward,(newlyAuthored?(moving?.070:.090):.135)*weight);
      // Preserve the left/right separation and most of the walking clip.
      l.end.x+=forward.z*l.side*.04*weight;
      l.end.z-=forward.x*l.side*.04*weight;
      if(!moving){
        // Stationary idle clips sometimes animate a few mm of foot height.
        // Dampen that motion while entering a grounded crouch.
        l.end.y=Math.max(l.end.y,model.parent?.getWorldPosition(origin).y+.085||l.end.y);
      }
      ray.copy(end).sub(hip);
      const distance=ray.length();
      if(Math.min(a,b,distance)<.002)continue;
      ray.divideScalar(distance);
      const d=clamp(distance,Math.abs(a-b)+.002,a+b-.002);
      pole.copy(forward);
      if(newlyAuthored){pole.x+=forward.z*l.side*.055;pole.z-=forward.x*l.side*.055;}
      pole.addScaledVector(ray,-pole.dot(ray));
      if(pole.lengthSq()<1e-7)continue;
      pole.normalize();
      const along=(a*a-b*b+d*d)/(2*d);
      kneeTarget.copy(hip).addScaledVector(ray,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      ankleTarget.copy(hip).addScaledVector(ray,d);
      aim(upper,shin,kneeTarget,remember);aim(shin,foot,ankleTarget,remember);
      remember(foot);
      foot.quaternion.copy(foot.parent.getWorldQuaternion(parentQ).invert().multiply(rotation));
      foot.updateWorldMatrix(true,false);
    }
    return true;
  }

  return crouch;
}

export function mountFirstPersonBody(THREE,model,{groundAt}={}){
  const V=THREE.Vector3;
  const bones={},arms=[],touched=new Map();
  const target=new V();
  const baseY=model.position.y;
  const boots=groundAt?createCampBootGrounding(THREE,groundAt):null;
  model.name='Yerel birinci şahıs bedeni';
  model.traverse(obj=>{
    if(obj.isBone)bones[nameOf(obj)]=obj;
    if(!obj.isMesh)return;
    // Do not alter source GLB geometry, materials, or avatar visibility.
    // Poly Molly uses separate head/neck, torso, arm and footwear meshes.
    if(HEAD.test(nameOf(obj))){obj.visible=false;return;}
    obj.layers.set(LOCAL_BODY_LAYER);
    obj.castShadow=false;obj.receiveShadow=false;
    if(obj.isSkinnedMesh)obj.frustumCulled=false;
    if(getArm(obj))arms.push([obj,obj.visible]);
  });
  function remember(bone){
    if(!bone||touched.has(bone))return;
    touched.set(bone,{position:bone.position.clone(),rotation:bone.quaternion.clone()});
  }
  function restore(){
    for(const [bone,state] of touched){bone.position.copy(state.position);bone.quaternion.copy(state.rotation);}
    touched.clear();
  }
  const crouch=createPlayerCrouch(THREE,model,bones);

  function pose({visible=false,turnYaw=0,crouchAmount=0,moving=false,campWalking=false,handsBusy=false,turn=0}={}){
    // Keep the same physical rig at every pitch. Its geometry naturally
    // falls out of frame when looking up; a camera-mounted idle arm must
    // never take its place. Only actual hand actions use the contact rig.
    const worldArms=visible&&!handsBusy&&arms.length>0;
    for(const [mesh,wasVisible] of arms)mesh.visible=wasVisible&&worldArms;
    model.visible=visible;
    if(!visible)return false;
    const amount=clamp(crouchAmount);
    const y=Number.isFinite(baseY)?baseY:0;
    const back=.18-.065*amount;
    // Turn the torso under the eye. In movement the horizontal character
    // position remains the normal collision-resolved player body.
    model.rotation.y=Math.PI+turnYaw;
    model.position.set(Math.sin(turnYaw)*back,y,Math.cos(turnYaw)*back);
    if(campWalking&&boots&&bones.hips&&amount<.001){
      model.updateWorldMatrix(true,true);
      const gap=Math.min(boots.soleDistance(model,'left'),boots.soleDistance(model,'right'));
      if(Number.isFinite(gap)){
        const correction=clamp(.003-gap,-.045,.24);
        if(Math.abs(correction)>.002){
          remember(bones.hips);
          bones.hips.getWorldPosition(target).y+=correction;
          bones.hips.position.copy(bones.hips.parent.worldToLocal(target));
        }
      }
    }
    crouch(amount,moving,remember);
    if(!handsBusy&&!moving)applyPlayerTurn(bones,turn,remember);
    return worldArms;
  }
  return {restore,pose,remember,campWalk:()=>createCampWalkClip(THREE,bones)};
}

export function withLocalBodyView(camera,enabled,draw){
  const mask=camera.layers.mask;
  if(enabled)camera.layers.enable(LOCAL_BODY_LAYER);
  else camera.layers.disable(LOCAL_BODY_LAYER);
  try{return draw();}
  finally{camera.layers.mask=mask;}
}
