import assert from 'node:assert/strict';
import test from 'node:test';
import {createCartoonInk,inkLightChunk} from '../son-cikis/cartoon-ink.mjs';
const physical='float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\nvec3 irradiance = dotNL * directLight.color;';

test('cel bands preserve the original light color and attenuation path',()=>{
  const source=inkLightChunk(physical);
  assert.match(source,/celNL/);
  assert.match(source,/dotNL \* directLight\.color/);
  assert.equal(inkLightChunk('unrecognized shader source'),'unrecognized shader source');
});

test('only opaque standard materials opt into the stable actor and world shader variants',()=>{
  const art=createCartoonInk({Vector3:class {},Matrix4:class {},ShaderChunk:{lights_physical_pars_fragment:physical}});
  let compiled=0;
  const base={isMeshStandardMaterial:true,onBeforeCompile:()=>compiled++,customProgramCacheKey:()=>'base'};
  const coat={...base},prop={...base},glass={...base,transparent:true};
  art.material(coat,'actor');
  art.material(coat,'actor');
  art.material(prop,'world');
  art.material(glass,'world');
  assert.match(coat.customProgramCacheKey(),/\/actor$/);
  assert.match(prop.customProgramCacheKey(),/\/world$/);
  assert.equal(glass.customProgramCacheKey(),'base');
  const shader={fragmentShader:'#include <lights_physical_pars_fragment>\n#include <color_fragment>\n#include <opaque_fragment>'};
  coat.onBeforeCompile(shader);
  assert.equal(compiled,1);
  assert.match(shader.fragmentShader,/celFacing/);
});

test('replaced walls lose every stroke, even when hidden after model placement',()=>{
  class Matrix4{
    x=0;
    copy(m){this.x=m.x;return this;}
    invert(){this.x=-this.x;return this;}
    multiplyMatrices(a,b){this.x=a.x+b.x;return this;}
  }
  class Vector3{
    fromArray(a,i){[this.x,this.y,this.z]=a.slice(i,i+3);return this;}
    applyMatrix4(m){this.x+=m.x;return this;}
  }
  class Mesh{
    visible=true;name='';matrixWorld=new Matrix4();children=[];
    constructor(geometry,material){this.geometry=geometry;this.material=material;this.isMesh=!!geometry;}
    add(child){child.parent=this;this.children.push(child);}
    updateWorldMatrix(){}
    traverseVisible(fn){if(this.visible){fn(this);for(const child of this.children)child.traverseVisible(fn);}}
  }
  const THREE={Matrix4,Vector3,Mesh,Vector2:class {},Color:class {},
    ShaderMaterial:class {},
    ShaderChunk:{lights_physical_pars_fragment:physical},
    EdgesGeometry:class {
      constructor(geometry){this.geometry=geometry;}
      getAttribute(){return {array:this.geometry.edge};}
      dispose(){}
    },
    BufferGeometry:class {
      attributes={};
      setAttribute(name,value){this.attributes[name]=value;return this;}
      setIndex(index){this.index=index;}
    },
    Float32BufferAttribute:class {constructor(array){this.array=array;}},
  };
  for(const mobile of [false,true]){
    const art=createCartoonInk(THREE,{mobile});
    const world=new Mesh(),store=new Mesh(),hiddenParent=new Mesh();
    world.matrixWorld.x=5;
    world.add(store);store.add(hiddenParent);
    const addWall=(parent,name,worldX)=>{
      const mesh=new Mesh({edge:[0,0,0,1,0,0]});
      mesh.name=name;mesh.matrixWorld.x=worldX;parent.add(mesh);
      return mesh;
    };
    const rear=addWall(store,'wall_back',90);
    addWall(hiddenParent,'wall_right',120);
    addWall(store,'wall_left',15);
    art.markPart(store,'convenience-store');
    rear.visible=false;hiddenParent.visible=false;
    art.finish(world);
    const ink=world.children.find(x=>x.name==='Exterior architectural ink');
    assert.equal(ink.geometry.index.length,6);
    assert.deepEqual(ink.geometry.attributes.position.array,[10,0,0,10,0,0,10,0,0,10,0,0]);
    assert.deepEqual(ink.geometry.attributes.endPoint.array,[11,0,0,11,0,0,11,0,0,11,0,0]);
    art.finish(world);
    assert.equal(world.children.filter(x=>x.name===ink.name).length,1);
  }
});
