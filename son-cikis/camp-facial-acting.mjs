// Scene-driven facial acting for the licensed Poly Molly cast.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const finite=(x,f=0)=>Number.isFinite(x)?x:f;
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const bump=(p,x,c,w)=>Math.max(0,1-Math.abs(x-c)/w)**p;
const noise=(k,s)=>{const n=Math.sin(k*91.139+s*38.017)*43758.5453;return n-Math.floor(n);};
// Vertex groups in the deployed, direct-source head meshes. Features are
// duplicated from the same skin-weighted source, not separately animated models.
const HEADS=Object.freeze([
  Object.freeze({vertices:1737,index:2550,skin:156,lip:[762,771],eye:[771,781],brow:[781,791],glint:[791,845],
    nose:[373,378,695],plane:.140197,mouthFloor:1.51259,mouthY:1.52215,mouthX:.034692,eyeY:1.60110,eyeX:.05593}),
  Object.freeze({vertices:1511,index:2304,skin:184,lip:[856,865],eye:[865,881],brow:[881,899],glint:[899,953],
    nose:[421,426,789],plane:.131472,mouthFloor:1.426651,mouthY:1.43566,mouthX:.032351,eyeY:1.51013,eyeX:.05216}),
  // Same authored mesh structure with outfit-specific base scales and vertex offsets.
  Object.freeze({vertices:1217,index:1878,skin:159,lip:[774,783],eye:[783,793],brow:[793,803],glint:[803,857],
    nose:[385,390,707],plane:.140197,mouthFloor:1.512594,mouthY:1.522149,mouthX:.034692,eyeY:1.60311,eyeX:.05593}),
  Object.freeze({vertices:2230,index:3216,skin:184,lip:[856,865],eye:[865,881],brow:[881,899],glint:[899,953],
    nose:[421,426,789],plane:.132231,mouthFloor:1.426651,mouthY:1.435663,mouthX:.03272,eyeY:1.51013,eyeX:.052755}),
  Object.freeze({vertices:1479,index:2226,skin:184,lip:[794,803],eye:[803,819],brow:[819,837],glint:[837,891],
    nose:[421,426,789],plane:.135806,mouthFloor:1.461029,mouthY:1.470257,mouthX:.03370,eyeY:1.546515,eyeX:.054335}),
  Object.freeze({vertices:1905,index:2790,skin:156,lip:[762,771],eye:[771,781],brow:[781,791],glint:[791,845],
    nose:[373,378,695],plane:.143794,mouthFloor:1.546971,mouthY:1.556743,mouthX:.03568,eyeY:1.637485,eyeX:.057525})
]);
const spokenText=new Map();
function speechUnits(text){
  text=String(text??'').slice(0,400).toLocaleLowerCase('tr-TR');
  if(spokenText.has(text))return spokenText.get(text);
  const units=[...text].map(c=>{
    if(/[mbp]/.test(c))return [.02,0,.8]; // bilabial closure
    if(/[ouöü]/.test(c))return [.62,.83,.10];
    if(/[eiı]/.test(c))return [.54,.05,.32];
    if(c==='a')return [.86,.12,.08];
    if(/[,.;!? ]/.test(c))return [0,0,0];
    return [.30,.06,.18];
  });
  if(spokenText.size>=192)spokenText.delete(spokenText.keys().next().value);
  spokenText.set(text,units);return units;
}
export function sampleCampFace({time=0,role=0,action='',speaking=false,lineElapsed=0,
    lineDuration=0,lineText='',speechLevel,lookX=0,lookY=0,expression,actionElapsed,anger=0,strictSpeech=false,liveSpeech=false,expressiveSpeech=false,cameraFace=null}={}){
  const t=Math.max(0,finite(time)),r=role===1?1:0;
  const blinkCell=Math.floor((t+r*.96)/3.12);
  let blink=0;
  for(let i=blinkCell-1;i<=blinkCell+1;i++){
    const since=t+r*.96-(i*3.12+.60+noise(i,r)*1.57);
    if(since>=0&&since<.174)blink=Math.max(blink,since<.064?smooth(since/.064):1-smooth((since-.064)/.110));
  }
  const dwell=Math.floor((t+r*.71)/1.38),saccade=smooth(((t+r*.71)%1.38)/.093);
  const drift=(noise(dwell-1,r)+(noise(dwell,r)-noise(dwell-1,r))*saccade-.5);
  const scan=action==='tracks'||action==='search'||action==='sneak'||action==='inspect'||action==='notice';
  const shock=expression==='startle'||expression==='trip'||action==='trip'||action==='stumble';
  const strain=action==='chase'||action==='run'||action==='sneak';
  const warm=action==='rest'||action==='bank-fire';
  const curiosity=scan?.56:action==='pack'?.23:.10;
  const emph=shock*(Number.isFinite(actionElapsed)?1-smooth((actionElapsed-.15)/.85):.8);
  const speechTime=Math.max(0,finite(lineElapsed));
  const duration=Math.max(.10,finite(lineDuration,1));
  const envelope=speaking?smooth(speechTime/.055)*(1-smooth((speechTime-duration+.105)/.105)):0;
  const units=speechUnits(lineText);
  let mouth=0,round=0,press=0;
  const spokenLevel=liveSpeech&&speaking?clamp(finite(speechLevel)):0;
  if(liveSpeech){
    mouth=spokenLevel*.93;
    round=spokenLevel*(.23+.09*Math.sin(t*12));
  }else if(envelope>.001){
    const actualLevel=Number.isFinite(speechLevel)?clamp(speechLevel):null;
    if(units.length){
      const p=clamp(speechTime/duration)*Math.max(units.length-1,0),i=Math.min(units.length-1,Math.floor(p)),w=smooth(p-i);
      const a=units[i],b=units[Math.min(i+1,units.length-1)];
      mouth=a[0]+(b[0]-a[0])*w;
      round=a[1]+(b[1]-a[1])*w;
      press=a[2]+(b[2]-a[2])*w;
    }else{
      mouth=.38+.20*Math.sin(speechTime*17)+.105*Math.sin(speechTime*30);
      round=.22+.13*Math.sin(speechTime*11);
    }
    if(actualLevel!==null){
      mouth=clamp(mouth*((strictSpeech?0:.24)+.91*actualLevel));
      if(anger)mouth=clamp(mouth+.30*actualLevel*anger*(1-.75*press));
      round*=Math.sqrt(actualLevel);
    }else mouth*=.80+.20*Math.cos(speechTime*12.5);
    mouth*=envelope;round*=envelope;press*=envelope;
  }
  const expressionVoice=expressiveSpeech&&speaking?clamp(finite(speechLevel)):0;
  if(expressionVoice)mouth=Math.max(mouth,.37*expressionVoice*(1-press*.7)*envelope);
  const breath=(.5+.5*Math.sin(t*(strain?4.8:2.06)+r*2.1));
  const smile=clamp((warm?.33+r*.06:action==='hunt-end'?.16:.04)-anger*.27,-1,1);
  const sampled={
    shut:clamp(blink*Math.max(.82,1-.13*emph)+(.10*(strain?1:0)+.05*(scan?1:0))*(1-blink)-emph*.10+anger*.25*(1-blink)+(spokenLevel+expressionVoice)*.09*(1-blink),0,.994),
    gazeX:clamp(finite(lookX)*1.12+drift*(scan?.22:.12),-.95,.95),
    gazeY:clamp(finite(lookY)*.96+(noise(dwell,r+3)-.5)*.08,-.8,.8),
    brow:clamp(curiosity+emph*.65+(mouth*.22)+spokenLevel*.24+expressionVoice*.23+(warm?-.12:0)-strain*.08,0,1),
    browTilt:clamp((r===0?.18:-.12)+(scan?.28:0)+drift*.16+anger*.58,-1,1),anger,
    open:clamp(mouth+emph*.28+(strain?.08*breath:0)),round:clamp(round), press,smile,
    nose:.0003+(strain?.0015:.00048)*breath+.0008*mouth+.0016*emph+.0011*anger,
    noseLift:.00024*breath+.0012*emph+.00055*mouth,
    // Stable, slight unevenness reads as expression rather than symmetry noise.
    balance:(r===0?.35:-.25)+drift*.15
  };
  // Optional camera-driven game expression; individual values were already
  // reduced locally and validated by room-avatar-voice. Guard again here to
  // keep callers from moving geometry outside the authored bounds.
  if(cameraFace&&Number.isFinite(cameraFace.weight)&&cameraFace.weight>0){
    const w=clamp(cameraFace.weight);
    const mix=(k,n)=>{sampled[k]+=(n-sampled[k])*w;};
    mix('shut',clamp(finite(cameraFace.blink),0,.994));
    mix('gazeX',clamp(finite(cameraFace.eyeYaw)/.096,-.95,.95));
    mix('gazeY',clamp(finite(cameraFace.eyePitch)/(.079),-.8,.8));
    mix('open',clamp(finite(cameraFace.jawOpen)));
    mix('round',clamp(finite(cameraFace.mouthRound)));
    mix('smile',clamp(finite(cameraFace.smile),-1,1));
    mix('brow',clamp(finite(cameraFace.browRaise)));
    mix('anger',0);
    mix('balance',0);
    mix('browTilt',0);
    if(Number.isFinite(cameraFace.mouthPress))mix('press',clamp(cameraFace.mouthPress));
    if(Number.isFinite(cameraFace.mouthStretch))sampled.stretch=clamp(cameraFace.mouthStretch)*w;
    if(Number.isFinite(cameraFace.noseSneer)){mix('nose',.0025*clamp(cameraFace.noseSneer));mix('noseLift',.002*clamp(cameraFace.noseSneer));}
    for(const side of ['Left','Right']){
      if(Number.isFinite(cameraFace['blink'+side]))sampled['shut'+side]=sampled.shut+(clamp(cameraFace['blink'+side],0,.994)-sampled.shut)*w;
      if(Number.isFinite(cameraFace['smile'+side]))sampled['smile'+side]=sampled.smile+(clamp(cameraFace['smile'+side],-1,1)-sampled.smile)*w;
      if(Number.isFinite(cameraFace['brow'+side]))sampled['brow'+side]=sampled.brow+(clamp(cameraFace['brow'+side])-sampled.brow)*w;
      if(Number.isFinite(cameraFace['browDown'+side]))sampled['browDown'+side]=clamp(cameraFace['browDown'+side])*w;
      if(Number.isFinite(cameraFace['eyeWide'+side]))sampled['wide'+side]=clamp(cameraFace['eyeWide'+side])*w;
    }
  }
  return sampled;
}
const band=(i,range)=>i>=range[0]&&i<range[1];
const meshProfile=(mesh,profiles)=>{
  const g=mesh?.geometry,p=g?.getAttribute?.('position'),uv=g?.getAttribute?.('uv');
  if(!mesh?.isSkinnedMesh||!p||!uv||!g.index)return null;
  return profiles.find(h=>p.count===h.vertices&&g.index.count===h.index&&
    Math.abs(p.getZ(h.eye[0])-h.plane)<.000008&&Math.abs(p.getX(h.lip[0]))<.000002&&
    Math.abs(p.getY(h.lip[0])-h.mouthFloor)<.00002)??null;
};
function makeGeometry(THREE,source,profile){
  if(Object.values(source.attributes).some(a=>a.isInterleavedBufferAttribute))return null;
  const features=[
    {band:profile.lip,name:'lip',dz:.00076},
    {band:profile.lip,name:'inner',dz:.00127},
    {band:profile.eye,name:'eye',dz:.00068},
    {band:profile.brow,name:'brow',dz:.00087}
  ];
  const baseCount=profile.vertices,originalIndex=source.index.array,srcUV=source.getAttribute('uv');
  let n=baseCount;
  for(const f of features){f.offset=n-f.band[0];n+=f.band[1]-f.band[0];}
  const geometry=source.clone();
  for(const [key,attr] of Object.entries(source.attributes)){
    const size=attr.itemSize;
    const arr=new attr.array.constructor(n*size);
    arr.set(attr.array);
    for(const f of features){
      arr.set(attr.array.subarray(f.band[0]*size,f.band[1]*size),(f.band[0]+f.offset)*size);
    }
    const next=new THREE.BufferAttribute(arr,size,attr.normalized);
    if(key==='position')next.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(key,next);
  }
  const idx=Array.from(originalIndex);
  for(let i=0;i<originalIndex.length;i+=3){
    const a=originalIndex[i],b=originalIndex[i+1],c=originalIndex[i+2];
    for(const f of features)if(band(a,f.band)&&band(b,f.band)&&band(c,f.band)){
      idx.push(a+f.offset,b+f.offset,c+f.offset);
    }
  }
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(idx),1));
  geometry.clearGroups();
  const uv=geometry.getAttribute('uv'),skinU=srcUV.getX(profile.skin),skinV=srcUV.getY(profile.skin);
  for(const f of features){
    for(let i=f.band[0];i<f.band[1];i++){
      if(f.name==='inner')uv.setXY(i+f.offset,srcUV.getX(profile.eye[0]),srcUV.getY(profile.eye[0]));
      else uv.setXY(i,skinU,skinV); // Keep the face closed behind the moving feature.
    }
  }
  return {geometry,features};
}
export function createCampFacialActing(THREE,{profiles=HEADS}={}){
  const active=new WeakMap(),look=new THREE.Vector3();
  function bind(actor){
    if(active.has(actor))return active.get(actor);
    let mesh=null,profile=null,head=null;
    actor.traverse(node=>{
      if(!head&&node.isBone&&/^mixamorig[:_]?head$/i.test(node.name))head=node;
      if(!mesh&&(profile=meshProfile(node,profiles)))mesh=node;
    });
    if(!mesh||!profile||!head){active.set(actor,null);return null;}
    const source=mesh.geometry,built=makeGeometry(THREE,source,profile);
    if(!built){active.set(actor,null);return null;}
    mesh.geometry=built.geometry;
    const {geometry,features}=built;
    const pos=geometry.getAttribute('position'),origin=source.getAttribute('position');
    const st={mesh,head,source,geometry,pos,origin,profile,features,last:null};
    active.set(actor,st);return st;
  }
  function apply(actor,frame={}){
    if(!actor?.visible||!actor.traverse)return false;
    const state=bind(actor);
    if(!state)return false;
    const {head,profile:h,origin,pos,features}=state;
    const p=frame.look;
    let lookX=finite(frame.lookX),lookY=finite(frame.lookY);
    if(Number.isFinite(p?.x)&&Number.isFinite(p?.y)&&Number.isFinite(p?.z)){
      head.worldToLocal(look.set(p.x,p.y,p.z));
      // The mesh's face is bind-space +Z. Don't make eyes turn backwards.
      const f=Math.max(.26,Math.abs(look.z));
      lookX=clamp(Math.atan2(look.x,f),-.82,.82);
      lookY=clamp(Math.atan2(look.y,Math.hypot(look.x,f)),-.72,.72);
    }
    const a=sampleCampFace({...frame,lookX,lookY});
    const eye=(side)=>{
      const label=side>0?'Left':'Right',shut=a['shut'+label]??a.shut,wide=a['wide'+label]??0;
      return {shut,remain:Math.max(.015,1-shut)*(1+.19*wide),eyeY:h.eyeY+.0017*a.gazeY-.0045*shut,gazeX:a.gazeX*.0056*(1-shut),gazeY:a.gazeY*.0047,label};
    };
    for(const f of features){
      for(let i=f.band[0];i<f.band[1];i++){
        const x=origin.getX(i),y=origin.getY(i),z=origin.getZ(i),side=Math.sign(x);
        let ox=x,oy=y,oz=z+f.dz;
        const {shut,remain,eyeY,gazeX,gazeY,label}=eye(side);
        const brow=a['brow'+label]??a.brow,smile=a['smile'+label]??a.smile,browDown=a['browDown'+label]??0;
        if(f.name==='eye'){
          ox=h.eyeX*side+(x-h.eyeX*side)*(1-.065*shut)+gazeX;
          oy=eyeY+(y-h.eyeY)*remain+gazeY*remain*.36;
        }else if(f.name==='brow'){
          const lateral=clamp((Math.abs(x)-h.eyeX)/.022,-1,1);
          ox=x-.0020*side*brow;
          oy=y+.011*brow-.010*shut-.012*browDown+.0076*a.browTilt*(-lateral)+side*a.balance*.0025
            -.013*a.anger*(1-lateral*.76);
        }else if(f.name==='lip'||f.name==='inner'){
          const outer=clamp(Math.abs(x)/h.mouthX);
          const lower=y<h.mouthY;
          const corner=smile*.018*outer+side*a.balance*.0014*outer;
          const jaw=lower?-.031*a.open*(1-.58*outer):.007*a.open*(1-.51*outer);
          const narrow=1-.24*a.round-.10*a.press+.055*smile+.10*(a.stretch??0);
          ox=x*narrow;
          oy=h.mouthY+(y-h.mouthY)*(.59+.48*a.open-.30*a.press)+jaw+corner;
          if(f.name==='inner'){
            ox*=.68+.19*a.open;
            oy=h.mouthY+(oy-h.mouthY)*(.18+.52*a.open)-.002*a.open;
            if(a.open<.037)oz=h.plane-.002; // Mouth closes while listening.
          }
        }
        pos.setXYZ(i+f.offset,ox,oy,oz);
      }
    }
    for(let i=h.glint[0];i<h.glint[1];i++){
      const x=origin.getX(i),y=origin.getY(i),z=origin.getZ(i);
      const {shut,remain,eyeY,gazeX,gazeY}=eye(Math.sign(x));
      const hidden=shut>.72;
      pos.setXYZ(i,x+gazeX*.83+a.gazeX*.0021,
        hidden?eyeY:eyeY+(y-h.eyeY)*remain+gazeY*remain,
        hidden?h.plane-.006:z+.00036);
    }
    for(const i of h.nose)pos.setXYZ(i,origin.getX(i)+a.balance*a.nose*.22,origin.getY(i)+a.noseLift,origin.getZ(i)+a.nose);
    pos.needsUpdate=true;
    state.last=a;
    return true;
  }
  function dispose(actor){
    const s=active.get(actor);
    if(s){if(s.mesh.geometry===s.geometry)s.mesh.geometry=s.source;s.geometry.dispose();}
    active.delete(actor);
  }
  return {apply,dispose};
}
