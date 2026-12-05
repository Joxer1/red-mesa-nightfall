import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SCENERY_MODELS,planStationScenery} from '../son-cikis/station-scenery.mjs';

const assets=new URL('../son-cikis/assets/station-scenery/',import.meta.url);
const layout={items:[
  {id:'road-0',position:[-30,0,18]},
  {id:'road-3',position:[0,0,18]},
  {id:'road-6',position:[30,0,18]}
]};

test('outer scenery stays off active traffic, forecourt and depot, deterministically',()=>{
  const desktop=planStationScenery(layout),mobile=planStationScenery(layout,{mobile:true});
  assert.deepEqual(desktop,planStationScenery(layout));
  assert.ok(mobile.length<desktop.length*.68);
  for(const points of [desktop,mobile]){
    for(const p of points){
      assert.ok(p.z>=24.65 || (p.x< -40 && p.z<=12),'left an unobstructed corridor around the road and parking');
      assert.ok(!([p.x,p.y,p.z,p.s,p.yaw].some(n=>!Number.isFinite(n))));
    }
    for(const kind of [...SCENERY_MODELS,'sand'])assert.ok(points.some(p=>p.kind===kind),kind);
  }
  assert.deepEqual(planStationScenery(undefined),[]);
});

test('licenses and GLB geometry ship with local texture dependencies and capped size',()=>{
  let bytes=0;
  for(const kind of SCENERY_MODELS){
    const bin=readFileSync(new URL(kind+'.glb',assets));
    bytes+=bin.length;
    assert.equal(bin.subarray(0,4).toString(),'glTF');
    const json=JSON.parse(bin.subarray(20,20+bin.readUInt32LE(12)).toString());
    const triangles=json.meshes.flatMap(m=>m.primitives).reduce((sum,p)=>sum+json.accessors[p.indices].count/3,0);
    assert.ok(triangles<400);
    for(const {uri} of json.images||[])if(uri)assert.ok(readFileSync(new URL(uri,assets)).length>0);
    assert.ok((json.buffers||[]).every(b=>!b.uri));
  }
  bytes+=readFileSync(new URL('Textures/colormap.png',assets)).length;
  assert.ok(bytes<110000);
  for(const kit of ['CAR','NATURE']){
    assert.match(readFileSync(new URL('KENNEY-'+kit+'-LICENSE.txt',assets),'utf8'),/Creative Commons Zero, CC0/);
  }
});
