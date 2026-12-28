// Nonsexual, clothed cartoon squash-and-stretch. Only the rear panel of
// the authored hips mesh is deformed; skeleton, hitboxes and controller stay intact.
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const ADULT_AVATARS=new Set(['barista','camper-f','camper','cashier','detective','diner-cook','diner-waiter','diner-waitress-f','gas-attendant-f','gas-attendant','grandma','grandpa','mechanic-f','office-worker','paramedic-f','paramedic','receptionist','trucker','yard-worker']);
export const gasHipModelEligible=id=>ADULT_AVATARS.has(id);
export function gasHipPuffFrame(now,phase='idle',event=null){
 const age=now-(event?.at??-Infinity);
 if(phase==='rise'){
   const wave=.5+.5*Math.sin(now*.025);
   return {puff:.86+.13*wave,wiggle:Math.sin(now*.033)*.9};
 }
 if(phase==='hover'&&age<750){
   const v=1-smooth(350,750,age);return {puff:.82*v,wiggle:.7*v*Math.sin(now*.031)};
 }
 if(event?.kind==='poop'&&age>=0&&age<850){
   const a=smooth(0,90,age),b=1-smooth(430,850,age),v=a*b;
   return {puff:v*(1.13+.10*Math.sin(age*.038)),wiggle:v*Math.sin(age*.041)*1.1};
 }
 if((event?.kind==='gas'||event?.kind==='lift')&&age>=0&&age<620){
   const v=smooth(0,55,age)*(1-smooth(290,620,age));
   return {puff:v*(.88+.10*Math.sin(age*.04)),wiggle:Math.sin(age*.045)*v};
 }
 return null;
}
export function buildHipPuffGeometry(T,base){
 if(!base?.attributes?.position||base.morphAttributes.position?.length)return null;
 base.computeBoundingBox();const bounds=base.boundingBox;
 if(!bounds||bounds.isEmpty())return null;
 const p=base.attributes.position,n=p.count,lo=bounds.min,hi=bounds.max,w=hi.x-lo.x,d=hi.z-lo.z,h=hi.y-lo.y;
 if(w<.15||w>.75||h<.12||h>.9||d<.08||d>.65)return null;
 const centerX=(lo.x+hi.x)/2,centerZ=(lo.z+hi.z)/2;
 // The Mixamo GLB faces +Z; preserve the front and the waist/leg seams.
 // The broad rear seat panel receives the exaggerated, soft cartoon puff.
 const centerY=hi.y-Math.min(.185,h*.56),spanY=Math.min(.15,h*.48);
 const puff=new Float32Array(n*3),wiggle=new Float32Array(n*3);
 let affected=0,maxBack=0;
 for(let i=0;i<n;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   const back=smooth(.02,.96,(centerZ-z)/Math.max(.025,d*.5)),
     vertical=(1-smooth(.30,1,Math.abs(y-centerY)/spanY))*smooth(lo.y,lo.y+Math.min(.045,h*.17),y)*(1-smooth(hi.y-.055,hi.y,y));
   const shape=back*vertical;
   if(shape<=.001)continue;
   const j=i*3,side=(x-centerX)/Math.max(.06,w*.5);
   puff[j]=side*w*.13*shape;puff[j+1]=.012*shape;puff[j+2]=-Math.min(.19,d*.70)*shape;
   wiggle[j]=Math.min(.055,w*.13)*shape;wiggle[j+1]=Math.sin(side*Math.PI*.5)*.018*shape;wiggle[j+2]=side*.025*shape;
   affected++;maxBack=Math.max(maxBack,-puff[j+2]);
 }
 if(!affected||maxBack<.012)return null;
 const geometry=base.clone();geometry.morphTargetsRelative=true;
 geometry.morphAttributes.position=[new T.Float32BufferAttribute(puff,3),new T.Float32BufferAttribute(wiggle,3)];
 geometry.morphAttributes.position[0].name='CartoonGasPuff';geometry.morphAttributes.position[1].name='CartoonGasWiggle';
 // Expand mesh frustum bounds only for the effect; never touch the original.
 geometry.computeBoundingBox();geometry.computeBoundingSphere();geometry.boundingBox.expandByScalar(.20);geometry.boundingSphere.radius+=.20;
 return {geometry,affected,maxBack};
}
export function createGasHipPuff(T){
 const variants=new WeakMap(),bindings=new WeakMap(),active=[];
 function bind(actor){
   if(bindings.has(actor))return bindings.get(actor);
   let hips=null;actor.traverse(o=>{if(!hips&&o.isSkinnedMesh&&/^hips$/i.test(o.name))hips=o;});
   if(!hips){bindings.set(actor,null);return null;}
   const base=hips.geometry;
   if(!variants.has(base))variants.set(base,buildHipPuffGeometry(T,base));
   const variant=variants.get(base);
   if(!variant){bindings.set(actor,null);return null;}
   const binding={hips,base,geometry:variant.geometry,influences:[0,0],dictionary:{CartoonGasPuff:0,CartoonGasWiggle:1},oldInfluences:null,oldDictionary:null,inUse:false};
   bindings.set(actor,binding);return binding;
 }
 function apply(actor,frame){
   if(!actor||!frame||frame.puff<=.001)return false;
   const b=bind(actor);if(!b)return false;
   if(!b.inUse){
     if(b.hips.geometry!==b.base)return false;
     b.oldInfluences=b.hips.morphTargetInfluences;b.oldDictionary=b.hips.morphTargetDictionary;
     b.hips.geometry=b.geometry;b.hips.morphTargetInfluences=b.influences;
     b.hips.morphTargetDictionary=b.dictionary;
     b.inUse=true;active.push(b);
   }
   b.influences[0]=frame.puff;b.influences[1]=frame.wiggle;
   return true;
 }
 function restore(){
   for(const b of active){
     b.hips.geometry=b.base;b.hips.morphTargetInfluences=b.oldInfluences;b.hips.morphTargetDictionary=b.oldDictionary;
     b.influences[0]=b.influences[1]=0;b.inUse=false;
   }
   active.length=0;
 }
 return {apply,restore};
}
