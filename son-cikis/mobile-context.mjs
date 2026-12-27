// Cheap, side-effect-free contextual mobile affordance. The game's actual
// interaction handlers remain authoritative, and the target is rechecked on tap.
export function mobileAimHorizontal(position,target,yaw,reach,minDot=.48){
  if(![position?.x,position?.z,target?.x,target?.z,yaw,reach,minDot].every(Number.isFinite)||reach<=0)return false;
  const dx=target.x-position.x,dz=target.z-position.z,d=Math.hypot(dx,dz);
  return d<=reach&&(d<.30||(-Math.sin(yaw)*dx-Math.cos(yaw)*dz)/d>=minDot);
}
export function mobileActionText(label){
  const text=String(label||'').replace(/^\s*\[\s*(?:E|KULLAN)\s*\]\s*/i,'').replace(/^\s*(?:E|KULLAN)\s*·\s*/i,'').split(' · ')[0].trim();
  if(!text)return '';
  const lower=text.toLocaleLowerCase('tr-TR');
  return lower[0].toLocaleUpperCase('tr-TR')+lower.slice(1,38);
}

// Door wins over a nearby guard dog when the player looks at the entry.
// A deliberate downward look remains available for reaching the animal.
export function marketDoorAim(position,door,yaw,forwardY,reach=2.6){
  return Number.isFinite(forwardY)&&forwardY>=-.40&&mobileAimHorizontal(position,door,yaw,reach,.40);
}
