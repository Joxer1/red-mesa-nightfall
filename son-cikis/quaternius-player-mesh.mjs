// Quaternius UBC packs the full skinned outfit in one primitive. Divide its
// indexed triangles into semantic render parts without changing the skin.
const PARTS=['body','head','arm_L','arm_R','hand_L','hand_R','foot_L','foot_R'];
const PART=Object.freeze(Object.fromEntries(PARTS.map((p,i)=>[p,i])));
const CLOTH=/^(?:male|female)_peasant_(?:arms|feet)(?:_[0-9]+)?$/i;
const BODY=/^superhero_(male|female)(?:_fullbody)?(?:_\d+)?$/i;
const normalize=name=>String(name??'').toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z0-9]/g,'');

function influencePart(name){
  const n=normalize(name);
  if(/^(?:head|neck|jaw|eye|ear|nose|tongue|teeth)/.test(n))return PART.head;
  for(const [letter,prefix] of [['L','left'],['R','right']]){
    const side=letter.toLowerCase();
    const sided=(key,plural=false)=>n===prefix+key||n===key+side||
      (plural&&(n.startsWith(prefix+key)||new RegExp('^'+key+'\\d+?(?:leaf)?'+side+'$').test(n)));
    if(['foot','toe','toebase','ball','ballleaf'].some(k=>sided(k)))return PART['foot_'+letter];
    if(sided('hand')||['index','middle','ring','pinky','thumb'].some(k=>sided(k,true)||n.startsWith(prefix+'hand'+k)))
      return PART['hand_'+letter];
    if(['upperarm','lowerarm','arm','forearm'].some(k=>sided(k)))return PART['arm_'+letter];
  }
  return PART.body;
}

const components=['getX','getY','getZ','getW'];
function classifyTriangle(index,weights,partOf,a,b,c,score){
  score.fill(0);
  let mostHead=0;
  for(const v of [a,b,c]){
    let vertexHead=0;
    for(let k=0;k<index.itemSize;k++){
      const w=weights[components[k]](v);
      if(!(w>0))continue;
      const p=partOf[index[components[k]](v)]??PART.body;
      score[p]+=w;
      if(p===PART.head)vertexHead+=w;
    }
    mostHead=Math.max(mostHead,vertexHead);
  }
  // Keep any triangle on the head/neck seam with the head when a nearby
  // vertex is clearly neck/head. This leaves no hair sliver in the FPS view.
  if(score[PART.head]>=1.27||mostHead>=.51&&score[PART.head]>=.95)return PART.head;
  let primary=PART.body;
  for(const part of ['arm_L','arm_R','foot_L','foot_R']){
    if(score[PART[part]]>score[primary])primary=PART[part];
  }
  // Treat hand+arm as one side first; a split wrist triangle still belongs
  // on its correct arm even if the other influences are each smaller.
  for(const side of ['L','R']){
    const hand=PART['hand_'+side],arm=PART['arm_'+side];
    if(score[hand]+score[arm]>(primary===PART.arm_L||primary===PART.arm_R?
        score[primary]+score[primary===PART.arm_L?PART.hand_L:PART.hand_R]:score[primary]))
      primary=arm;
  }
  if(primary===PART.arm_L||primary===PART.arm_R){
    const hand=primary===PART.arm_L?PART.hand_L:PART.hand_R;
    if(score[hand]>score[primary])primary=hand;
  }
  return primary;
}

function copyAttribute(T,attribute,indices){
  const interleaved=attribute.isInterleavedBufferAttribute;
  const {itemSize,normalized}=attribute;
  const source=interleaved?attribute.data.array:attribute.array;
  const stride=interleaved?attribute.data.stride:itemSize,offset=interleaved?attribute.offset:0;
  const array=new source.constructor(indices.length*itemSize);
  for(let i=0;i<indices.length;i++){
    const from=indices[i]*stride+offset;
    for(let k=0;k<itemSize;k++)array[i*itemSize+k]=source[from+k];
  }
  const copy=new T.BufferAttribute(array,itemSize,normalized);
  copy.name=attribute.name;
  copy.setUsage(interleaved?attribute.data.usage:attribute.usage);
  if(attribute.gpuType!==undefined)copy.gpuType=attribute.gpuType;
  return copy;
}

function buildPart(T,source,faces,name){
  const g=source.geometry,oldIndices=g.index,vertexIds=[],remap=new Map(),out=[];
  const copy=new T.BufferGeometry();
  copy.name='Quaternius • '+name;copy.userData={...g.userData};
  let currentMaterial=null,first=0;
  for(const {at,materialIndex} of faces){
    if(currentMaterial!==materialIndex){
      if(currentMaterial!==null&&g.groups.length)copy.addGroup(first,out.length-first,currentMaterial);
      currentMaterial=materialIndex;first=out.length;
    }
    for(let k=0;k<3;k++){
      const original=oldIndices.getX(at+k);
      if(!remap.has(original)){remap.set(original,vertexIds.length);vertexIds.push(original);}
      out.push(remap.get(original));
    }
  }
  if(g.groups.length)copy.addGroup(first,out.length-first,currentMaterial);
  for(const [key,attribute] of Object.entries(g.attributes))copy.setAttribute(key,copyAttribute(T,attribute,vertexIds));
  for(const [key,attributes] of Object.entries(g.morphAttributes))
    copy.morphAttributes[key]=attributes.map(attribute=>copyAttribute(T,attribute,vertexIds));
  copy.morphTargetsRelative=g.morphTargetsRelative;copy.setIndex(out);
  // Unlike an index-only shared view, a compact attribute buffer gives each
  // part its own truthful bounds (used for the in-car fit and sole position).
  copy.computeBoundingBox();copy.computeBoundingSphere();
  const mesh=new T.SkinnedMesh().copy(source,false);
  mesh.geometry=copy;mesh.name=name;mesh.userData={...mesh.userData,quaterniusPart:name};
  mesh.boundingBox=null;mesh.boundingSphere=null;
  return mesh;
}

export function prepareQuaterniusPlayerMesh(T,scene,{weighted=false}={}){
  if(!scene?.traverse)return null;
  if(scene.userData?.quaterniusPlayerMesh?.version===1)return scene.userData.quaterniusPlayerMesh;
  const sources=[];
  scene.traverse(o=>{
    if(o.isSkinnedMesh&&o.parent&&o.skeleton?.bones.length>40&&(weighted||BODY.test(o.name)||CLOTH.test(o.name)))sources.push(o);
  });
  if(!sources.length||(!weighted&&sources.filter(o=>BODY.test(o.name)).length!==1))return null;
  const report={version:1,triangles:0,parts:Object.fromEntries(PARTS.map(p=>[p,0]))},replacements=[];
  for(const source of sources){
    const g=source.geometry,{skinIndex,skinWeight}=g?.attributes??{};
    if(!g?.attributes.position||!g.index?.count||!skinIndex||!skinWeight||
        skinIndex.itemSize!==skinWeight.itemSize||skinIndex.itemSize>4||
        g.index.count%3!==0||g.drawRange.start!==0||g.drawRange.count<g.index.count||source.children.length)return null;
    const partOf=source.skeleton.bones.map(b=>influencePart(b.name));
    const byPart=PARTS.map(()=>[]),score=new Float32Array(PARTS.length);
    let groupAt=0;
    for(let at=0;at<g.index.count;at+=3){
      const which=classifyTriangle(skinIndex,skinWeight,partOf,g.index.getX(at),g.index.getX(at+1),g.index.getX(at+2),score);
      while(groupAt+1<g.groups.length&&at>=g.groups[groupAt].start+g.groups[groupAt].count)groupAt++;
      byPart[which].push({at,materialIndex:g.groups[groupAt]?.materialIndex??0});
    }
    report.triangles+=g.index.count/3;
    replacements.push([source,byPart]);
  }
  for(const [source,byPart] of replacements){
    const parent=source.parent;
    byPart.forEach((faces,i)=>{
      if(!faces.length)return;
      const part=PARTS[i];
      const mesh=buildPart(T,source,faces,report.parts[part]?part+'_'+source.name:part);
      mesh.userData.quaterniusPart=part;
      parent.add(mesh);
      report.parts[part]+=faces.length;
    });
    parent.remove(source);
  }
  // Authored hair, eyes, brows and wardrobe retain their separate materials.
  scene.userData.quaterniusPlayerMesh=report;
  return report;
}
