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
