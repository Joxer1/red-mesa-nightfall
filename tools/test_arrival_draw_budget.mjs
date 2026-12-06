import assert from 'node:assert/strict';
import test from 'node:test';
import {createArrivalWarmup,createArrivalDrawPrimer} from '../son-cikis/vehicle-arrival.mjs';

test('large arrival assets split each expensive operation across idle callbacks',()=>{
  const slices=[],work=[],textures=[{isTexture:true},{isTexture:true}],geo={};
  const node=(name,i)=>({name,isMesh:true,geometry:geo,material:{map:textures[i]},traverse(fn){fn(this);}});
  const root={traverse(fn){fn(this);for(const n of [node('car',0),node('jacket',0),node('cap',1)])fn(n);}};
  const warm=createArrivalWarmup({renderer:{
    initTexture:x=>work.push(['texture',x]),
    compileAsync:x=>work.push(['mesh',x.name])
  },schedule:fn=>slices.push(fn),primeDraw:x=>work.push(['draw',x.name])});
  warm(root,{urgent:true});warm(root,{urgent:true});
  for(let i=0;slices.length;i++){
    assert.ok(i<16);
    const before=work.length;
    slices.shift()();
    assert.ok(work.length-before<=1);
  }
  assert.deepEqual(work.filter(x=>x[0]==='texture').length,2);
  assert.deepEqual(work.filter(x=>x[0]==='mesh').length,3);
  assert.deepEqual(work.filter(x=>x[0]==='draw').length,1);
});

test('offscreen buffer primer keeps the gameplay object and renderer target intact',()=>{
  const targets=[],previous={},geo={},world={};
  const ghost={position:{set(){}},layers:{set(){}},removeFromParent(){this.parent=null;}};
  const mesh={geometry:geo,parent:world,clone(recurse){assert.equal(recurse,false);return ghost;}};
  const three={
    Scene:class{add(obj){obj.parent=this;}},
    PerspectiveCamera:class{},WebGLRenderTarget:class{constructor(w,h){assert.deepEqual([w,h],[2,2]);}},
    MeshBasicMaterial:class{}
  };
  const renderer={
    getRenderTarget:()=>previous,
    getActiveCubeFace:()=>2,getActiveMipmapLevel:()=>1,
    setRenderTarget:(...args)=>targets.push(args),
    render(scene){assert.equal(ghost.parent,scene);assert.equal(mesh.parent,world);throw Error('GPU busy');}
  };
  assert.throws(()=>createArrivalDrawPrimer(three,renderer)(mesh),/GPU busy/);
  assert.deepEqual(targets.at(-1),[previous,2,1]);assert.equal(ghost.parent,null);
});
