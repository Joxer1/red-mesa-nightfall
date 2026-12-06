// Original fictional package art. The shipped Poly Molly meshes are reused;
// only their printed sleeve UVs/material change. One atlas per finite SKU.
const entries=[
  ['Soğuk su','water','#087da3','#76e8f5','500 mL'],
  ['Sandviç','sandwich','#367847','#b8e276','160 g'],
  ['Kahve','coffee','#704233','#f7bf76','250 mL'],
  ['Çikolata','chocolate','#612f57','#fbb795','80 g'],
  ['Enerji içeceği','energy','#313d7c','#e6f46f','250 mL'],
  ['Cips','chips','#b94324','#ffdf72','110 g'],
  ['Bisküvi','cookie','#895127','#f7d187','140 g'],
  ['Soda','water','#16705d','#c4ed93','250 mL'],
  ['Süt','milk','#225e9a','#bfebf8','250 mL'],
  ['Ekmek','bread','#8f5127','#fae2a0','350 g'],
  ['Sakız','gum','#9d3e70','#f5c9e9','30 g'],
  ['Özel soğuk kahve','coffee','#4d386e','#f6d38e','250 mL'],
  ['Özel çikolata','chocolate','#462849','#ffe0a6','90 g'],
  ['Gurme bisküvi','cookie','#714320','#f8d483','170 g']
];
const catalog=new Map(entries.map(([name,art,color,accent,size],i)=>{
  const key=name.toLocaleLowerCase('tr-TR'),digits='2847'+String(i+1).padStart(3,'0');
  return [key,Object.freeze({name,art,color,accent,size,key,code:'RM-'+digits})];
}));
const defaults={'product-box':'Bisküvi','product-bag':'Cips','product-bottle':'Soğuk su',
  'premium-box':'Gurme bisküvi','premium-bag':'Özel çikolata','premium-bottle':'Özel soğuk kahve'};
export function productPackaging(label,kind){
  const key=String(label??'').replace(/^\s*\d+\s*[×x]\s*/i,'').trim().normalize('NFC').toLocaleLowerCase('tr-TR');
  return catalog.get(key)??catalog.get((defaults[kind]??'Bisküvi').toLocaleLowerCase('tr-TR'));
}
function capsule(ctx,x,y,w,h,r,color){
  ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
}
function ellipse(ctx,x,y,w,h,color,rotation=0){
  ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,w,h,rotation,0,Math.PI*2);ctx.fill();
}
function poly(ctx,points,color){
  ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();
}
function illustration(ctx,art){
  if(art==='water'||art==='milk'){
    poly(ctx,[[106,64],[116,89],[139,122],[146,145],[129,162],[107,167],[86,162],[70,145],[78,120],[97,91]],art==='milk'?'#fff9eb':'#24a9dc');
    ellipse(ctx,96,139,11,17,'#fff9ef',.35);
    for(const [x,y,r] of [[61,105,5],[142,89,7],[151,130,5],[76,80,7]])ellipse(ctx,x,y,r,r,'#fff8e7');
  }else if(art==='coffee'){
    ellipse(ctx,110,153,64,10,'#c88248');ellipse(ctx,151,120,25,21,'#f7e6b9');ellipse(ctx,151,120,15,11,'#663628');
    capsule(ctx,57,105,93,49,16,'#fff0cb');ellipse(ctx,104,106,47,10,'#e9bc92');ellipse(ctx,104,106,38,6,'#623324');
    for(const x of [91,108,125]){ctx.strokeStyle='#fff6dc';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(x,94);ctx.quadraticCurveTo(x-8,83,x+2,71);ctx.stroke();}
  }else if(art==='chocolate'){
    ctx.save();ctx.translate(104,126);ctx.rotate(-.24);
    capsule(ctx,-51,-44,104,84,10,'#4a2219');
    for(let i=0;i<3;i++)for(let j=0;j<2;j++)capsule(ctx,-44+i*31,-36+j*37,27,32,5,j?'#84422c':'#ad6648');
    ctx.restore();
  }else if(art==='sandwich'){
    poly(ctx,[[38,144],[112,83],[170,133],[168,158],[44,165]],'#9b501f');
    poly(ctx,[[40,138],[111,76],[173,131],[158,144],[46,154]],'#67a744');
    poly(ctx,[[50,133],[113,77],[169,128],[155,137],[56,146]],'#df6041');
    poly(ctx,[[40,127],[112,70],[175,121],[157,133],[55,138]],'#ffe5a5');
    for(const [x,y] of [[75,118],[113,88],[120,107],[140,116]])ellipse(ctx,x,y,5,2,'#bc783c',-.3);
  }else if(art==='energy'){
    poly(ctx,[[122,67],[74,122],[107,122],[89,170],[153,110],[118,110]],'#fff381');
    for(const [x,y] of [[58,102],[153,145],[150,82],[58,151]])poly(ctx,[[x,y-9],[x+3,y-3],[x+9,y],[x+3,y+3],[x,y+9],[x-3,y+3],[x-9,y],[x-3,y-3]],'#ffffd6');
  }else if(art==='gum'){
    capsule(ctx,55,104,91,39,17,'#f5effb');capsule(ctx,83,123,86,36,17,'#f9bcdf');ellipse(ctx,148,91,19,19,'#f28cb9');ellipse(ctx,143,85,5,5,'#fff9fa');
  }else{
    const color=art==='chips'?'#f2b94b':art==='bread'?'#b66830':'#d38a43';
    ellipse(ctx,76,128,35,26,color,-.35);ellipse(ctx,130,115,36,25,color,.42);ellipse(ctx,119,145,38,22,color,.05);
    for(const [x,y,a] of [[64,121,-.7],[88,130,-.4],[128,105,.3],[144,121,.5],[112,140,0],[130,147,.15]]){
      ellipse(ctx,x,y,art==='cookie'?4:8,art==='cookie'?4:2,art==='cookie'?'#653421':'#ffe29b',a);
    }
  }
}
export function productBarcodeBars(code){
  const digits=Array.from(String(code).replace(/\D/g,''),v=>Number(v));
  let x=0;
  return Array.from({length:36},(_,i)=>{
    const width=1+(((digits[i%(digits.length||1)]||0)+i*7)%3);
    const bar={x,width,guard:i%17===0};x+=width+2;return bar;
  });
}
function bars(ctx,code){
  ctx.fillStyle='#111827';
  for(const bar of productBarcodeBars(code))ctx.fillRect(228+bar.x*.97,147,bar.width*.97,37+(bar.guard?5:0));
}
export function paintProductPackaging(ctx,p){
  const font=(px)=>'800 '+px+'px system-ui, sans-serif';
  ctx.fillStyle=p.color;ctx.fillRect(0,0,512,256);
  ctx.fillStyle=p.accent;ctx.fillRect(0,0,512,9);ctx.fillRect(0,247,512,9);
  ctx.fillStyle='#fff6df';ctx.font=font(12);ctx.fillText('SON ÇIKIŞ  /  MARKET',24,28);
  ctx.font=font(27);ctx.fillText(p.name,24,61,160);
  ellipse(ctx,101,128,72,49,p.accent);illustration(ctx,p.art);
  ctx.fillStyle='#fff6df';ctx.font=font(13);ctx.fillText(p.size,24,220);
  capsule(ctx,211,22,205,212,12,'#fff2d9');
  ctx.fillStyle='#2c2634';ctx.font=font(21);ctx.fillText(p.name,226,54,175);
  ctx.fillStyle=p.color;ctx.fillRect(226,64,174,2);
  ctx.fillStyle='#4e4350';ctx.font=font(12);ctx.fillText('NET  '+p.size,226,86);
  ctx.font=font(11);ctx.fillText('SON ÇIKIŞ MARKET',226,111);
  ctx.fillText('OYUN İÇİ BARKOD',226,129);
  bars(ctx,p.code);
  ctx.fillStyle='#111827';ctx.font='700 13px monospace';ctx.fillText(p.code,228,211,174);
  ctx.fillStyle=p.accent;ctx.save();ctx.translate(466,128);ctx.rotate(-Math.PI/2);ctx.font=font(22);
  ctx.textAlign='center';ctx.fillText(p.name,0,8,184);ctx.restore();
}

const renderCaches=new WeakMap();
function sleeveGeometry(THREE,source,band){
  const g=source.index?source.toNonIndexed():source.clone();
  g.computeBoundingBox();
  const box=g.boundingBox,span=box.getSize(new THREE.Vector3());
  const pos=g.attributes.position,uv=new Float32Array(pos.count*2),norm=g.attributes.normal;
  for(let j=0;j<pos.count;j+=3){
    const dot=i=>norm.getZ(i),nz=(dot(j)+dot(j+1)+dot(j+2))/3;
    const side=Math.abs(nz)<(band?.19:.44),back=nz<0;
    for(let i=j;i<j+3;i++){
      const val=(pos.getX(i)-box.min.x)/Math.max(.001,span.x);
      const depth=(pos.getZ(i)-box.min.z)/Math.max(.001,span.z);
      const front=back?1-val:val;
      uv[i*2]=(side?430+depth*73:(back?221:9)+front*(back?186:190))/512;
      uv[i*2+1]=.015+.97*(pos.getY(i)-box.min.y)/Math.max(.001,span.y);
    }
  }
  g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  return g;
}
export function applyProductPackaging(THREE,model,kind,label,baseKind=kind){
  if(!globalThis.document)return model;
  const p=productPackaging(label,kind),bottle=baseKind==='product-bottle';
  const body=model.getObjectByName(bottle?'band':'body');
  if(!body?.isMesh||!body.geometry?.attributes.normal)return model;
  let c=renderCaches.get(THREE);
  if(!c){c={materials:new Map(),bottles:new Map(),geometry:new WeakMap()};renderCaches.set(THREE,c);}
  let mat=c.materials.get(p.key);
  if(!mat){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
    const ctx=canvas.getContext('2d');if(!ctx)return model;
    paintProductPackaging(ctx,p);
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
    mat=new THREE.MeshStandardMaterial({map:tex,roughness:.86,emissiveMap:tex,emissive:0x333333,emissiveIntensity:.40});
    mat.name='Market label · '+p.name;c.materials.set(p.key,mat);
  }
  let geo=c.geometry.get(body.geometry);
  if(!geo){geo=sleeveGeometry(THREE,body.geometry,bottle);c.geometry.set(body.geometry,geo);}
  body.geometry=geo;body.material=mat;
  if(bottle){
    // Match the actual bottle to the drink rather than leaving every original
    // bottle red; keep its cap and faceted authored silhouette.
    const bottleBody=model.getObjectByName('body');
    if(bottleBody?.isMesh){
      if(!c.bottles.has(p.key)){
        const tint=p.art==='water'?p.accent:p.art==='milk'?'#f1eee1':p.color;
        c.bottles.set(p.key,new THREE.MeshStandardMaterial({color:tint,roughness:.56,metalness:.03,flatShading:true}));
      }
      bottleBody.material=c.bottles.get(p.key);
    }
  }
  for(const key of ['panel','label']){const old=model.getObjectByName(key);if(old)old.visible=false;}
  return model;
}
