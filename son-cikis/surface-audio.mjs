import {gameAudioDestination} from './game-master-audio.mjs?v=1';
// Sound surface selection follows authored tile footprints and the same road
// extents as traffic; never raycast the rendered terrain in the audio path.
const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
const smooth=n=>{const u=clamp(n);return u*u*(3-2*u);};
const material=n=>['sand','grass','asphalt','gravel','tile','wood','concrete'].includes(n)?n:'sand';
export function createSurfaceMap(layout,road,{modelParts={}}={}){
  const shapes=[];
  for(const item of layout?.items??[]){
    const p=item.params??{},part=item.part;
    if(!item.position||!['ground-tile','convenience-store','diner-building'].includes(part))continue;
    const floor=part!=='ground-tile';
    const model=modelParts[!floor&&p.surface==='grass'?'ground-tile-grass':part]?.size_m;
    const w=floor?(part==='diner-building'?p.length:p.width):(model?.x??p.width);
    const d=floor?p.depth:(model?.z??p.length);
    const [x,,z]=item.position;
    if(![x,z,w,d].every(Number.isFinite)||w<=0||d<=0)continue;
    const theta=(Number(item.rotY)||0)*Math.PI/180;
    shapes.push({x,z,w:w*.5,d:d*.5,c:Math.cos(theta),s:Math.sin(theta),floor,
      kind:floor?'tile':material(p.surface)});
  }
  const contains=(r,x,z)=>{
    const dx=x-r.x,dz=z-r.z;
    return Math.abs(dx*r.c-dz*r.s)<=r.w&&Math.abs(dx*r.s+dz*r.c)<=r.d;
  };
  return (x,z,onFoot=false)=>{
    if(!Number.isFinite(x)||!Number.isFinite(z))return 'sand';
    if(onFoot)for(const r of shapes)if(r.floor&&contains(r,x,z))return r.kind;
    if(road&&x>=road.west&&x<=road.east&&Math.abs(z-road.z)<=road.width*.5)return 'asphalt';
    for(const r of shapes)if(!r.floor&&contains(r,x,z))return r.kind;
    return 'sand';
  };
}

export function tireContactMix(location,surfaceAt){
  if(!location||typeof surfaceAt!=='function')return {asphalt:1};
  const yaw=Number(location.yaw)||0,c=Math.cos(yaw),s=Math.sin(yaw),mix={};
  // Near the verge each axle/side can run on a different material. Averaging
  // the four contact patches prevents the entire sound snapping at an edge.
  for(const u of [-.72,.72])for(const v of [-1.08,1.08]){
    const kind=material(surfaceAt(location.x+c*u+s*v,location.z-s*u+c*v));
    mix[kind]=(mix[kind]||0)+.25;
  }
  return mix;
}
const tireLevel={asphalt:.055,sand:.14,grass:.097,gravel:.12,tile:.055,wood:.061,concrete:.062};
export function tireSurfaceLevels({speed=0,skid=0,disabled=false}={},mix={}){
  const pace=Number.isFinite(speed)?Math.abs(speed):0,slide=Number.isFinite(skid)?clamp(skid):0;
  const levels={};
  if(disabled||pace<.27)return levels;
  const moving=smooth((pace-.27)/8);
  for(const [kind,value] of Object.entries(mix)){
    const weight=clamp(value);
    if(!weight)continue;
    levels[kind]={roll:tireLevel[material(kind)]*moving*weight,
      skid:slide*weight,rate:.75+.52*clamp(pace/22)};
  }
  return levels;
}
function randomGenerator(seed){
  let n=seed>>>0;
  return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
}
const numbers={sand:7,grass:13,asphalt:23,gravel:29,tile:31,wood:41,concrete:53};
// Tiny generated foley: a heel transient, sole scuff and material-specific
// body/rattle. For tires the steady bed loops; asphalt skid uses the game's
// recorded tire sample when it has loaded. No downloads are needed to walk.
export function synthSurfaceSamples(sampleRate,kind,mode,variation=0){
  kind=material(kind);
  const step=mode==='step',slide=mode==='skid';
  const duration=step?(kind==='grass'?.21:kind==='sand'?.18:.155):1.6;
  const data=new Float32Array(Math.ceil(duration*sampleRate));
  const rng=randomGenerator(83419+numbers[kind]*101+variation*127+(step?911:slide?139:427));
  let slow=0,middle=0,fast=0,pulse=0;
  const soft=kind==='sand'||kind==='grass',stones=kind==='gravel';
  const near=Math.min(sampleRate,48000);
  const alpha=hz=>1-Math.exp(-2*Math.PI*hz/near);
  const a=alpha(kind==='grass'?185:kind==='sand'?290:104),b=alpha(soft?1630:1040),c=alpha(3900);
  for(let i=0;i<data.length;i++){
    const r=rng(),n=r*2-1,t=i/sampleRate;
    slow+=(n-slow)*a;middle+=(n-middle)*b;fast+=(n-fast)*c;
    const low=slow,body=middle-slow,high=fast-middle;
    if(stones&&r>.996-pulse*.001)pulse=.76;
    else if((soft||slide)&&r>.9991)pulse=.45;
    pulse*=stones?.963:.983;
    let y;
    if(step){
      const heel=Math.sin(2*Math.PI*(kind==='wood'?125:kind==='tile'?168:83)*t)*Math.exp(-t*(soft?45:77));
      const tap=Math.exp(-t*(soft?27:48)),drag=Math.sin(Math.PI*clamp((t-.023)/(duration-.028)))**2;
      y=heel*(soft?.27:.45)+tap*(body*.87+high*(soft?.28:1.15))
        +drag*(low*.84+body*(soft?1.18:.55)+high*(kind==='grass'?1.28:.65))*(stones?.76+pulse:1);
    }else{
      const rustle=.82+.18*Math.sin(t*(kind==='grass'?12.566:7.854));
      const gravel=body*(stones?1.1:.50)+high*(stones?1.22:.72);
      y=(low*(soft?.94:.62)+body*(kind==='sand'?1.12:.68)+high*(kind==='grass'?1.06:.36))*rustle;
      if(stones)y+=gravel*(pulse+.22);
      if(slide){
        if(kind==='asphalt'||kind==='tile'||kind==='concrete')y+=Math.sin(2*Math.PI*(714*t+13*Math.sin(2*Math.PI*1.25*t)))*.21+high*.31;
        else y=y*1.4+gravel*(.5+pulse);
      }
      // 8 ms seam guard. It is tiny relative to the gain crossfade when
      // surfaces change, but removes arbitrary zero-crossing ticks.
      y*=Math.min(1,i/(.008*sampleRate),(data.length-1-i)/(.008*sampleRate));
    }
    data[i]=i===data.length-1?0:clamp(y*.68*Math.min(1,(data.length-1-i)/(.008*sampleRate)),-1,1);
  }
  return data;
}
const buffers=new WeakMap();
export function surfaceBuffer(context,kind,mode,variation=0){
  if(!context||context.state!=='running')return null;
  let cache=buffers.get(context);
  if(!cache){cache=new Map();buffers.set(context,cache);}
  const key=kind+':'+mode+':'+variation;
  if(!cache.has(key)){
    // Low-cost and lazy: one mono, 22.05 kHz buffer per surface/use.
    const rate=22050,data=synthSurfaceSamples(rate,kind,mode,variation);
    const b=context.createBuffer(1,data.length,rate);b.getChannelData(0).set(data);
    cache.set(key,b);
  }
  return cache.get(key);
}
export function createSurfaceFootsteps(getContext){
  let variant=0;
  return (kind,{sprint=false,crouch=0,boost=1}={})=>{
    const context=getContext();
    if(context?.state!=='running'||globalThis.document?.hidden)return false;
    variant=(variant+1)%4;
    const buffer=surfaceBuffer(context,kind,'step',variant);
    if(!buffer)return false;
    const source=context.createBufferSource(),volume=context.createGain();
    source.buffer=buffer;source.playbackRate.value=.92+variant*.036+(sprint?.10:0);
    volume.gain.value=(sprint?.24:.18)*(1-.58*clamp(crouch))*clamp(boost,0,2);
    source.connect(volume);volume.connect(gameAudioDestination(context));
    source.onended=()=>{source.disconnect();volume.disconnect();};
    source.start();
    return true;
  };
}
