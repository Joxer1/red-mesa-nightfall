import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SCENERY_MODELS,planStationScenery,planDesertRidges} from '../son-cikis/station-scenery.mjs';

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
    for(const kind of [...SCENERY_MODELS.slice(0,7),'sand'])assert.ok(points.some(p=>p.kind===kind),kind);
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
  assert.ok(bytes<153000);
  const albedo=readFileSync(new URL('gravelly-sand.jpg',assets));
  assert.ok(albedo[0]===0xff&&albedo[1]===0xd8&&albedo.length<100000);
  for(const kit of ['CAR','NATURE']){
    assert.match(readFileSync(new URL('KENNEY-'+kit+'-LICENSE.txt',assets),'utf8'),/Creative Commons Zero, CC0/);
  }
});

test('distant ridge meshes clear the extended road, stops, home and entire walking area',()=>{
  for(const {bounds,center} of [
    {bounds:{minX:-222,maxX:222,minZ:-121,maxZ:132},center:{x:0,z:5.5}},
    {bounds:{minX:-255,maxX:222,minZ:-110,maxZ:134},center:{x:-16.5,z:12}}
  ])for(const mobile of [false,true]){
    const poses=planDesertRidges(center,bounds,{mobile});
    assert.equal(poses.length,mobile?12:28);
    assert.deepEqual(poses,planDesertRidges(center,bounds,{mobile}));
    for(const {x,z,width} of poses){
      // Conservative cylinder-base radius, regardless of the ridge rotation.
      assert.ok(x+width<bounds.minX||x-width>bounds.maxX||
        z+width<bounds.minZ||z-width>bounds.maxZ,'the backdrop is entirely outside playable bounds');
    }
  }
});

test('asphalt tile GLB survives and sandy shoulders stay strictly off the travel lanes',()=>{
  const main=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const terrain=readFileSync(new URL('../son-cikis/station-scenery.mjs',import.meta.url),'utf8');
  const court=readFileSync(new URL('../son-cikis/forecourt.js',import.meta.url),'utf8');
  assert.doesNotMatch(main,/models\.set\('road-tile'/);
  assert.match(court,/buildRoadExtension\(THREE,root,models\.get\('road-tile'\)\?\.scene,highway\)/);
  assert.match(terrain,/side\*\(road\.width\*\.5\+l\)/);
});

test('actual ground mesh includes dunes and low basins and walks on the same triangle height',async()=>{
  const {createDesertHeightfield}=await import('../son-cikis/station-scenery.mjs');
  const road={first:-30,last:30,z:18,width:8,west:-215,east:215};
  const bounds={minX:-222,maxX:222,minZ:-115,maxZ:126};
  const home={exterior:{x:-201,z:-7},homeStop:{x:-201,z:25.1},stationStop:{x:-40,z:10.9}};
  for(const mobile of [false,true]){
    const mesh=createDesertHeightfield(bounds,road,home,{mobile});
    const peak=Math.max(...mesh.heights),lowest=Math.min(...mesh.heights);
    assert.ok(peak>1.25&&lowest<-.45,'there is genuine 3D relief');
    assert.ok(mesh.heights.length<(mobile?4500:11500));
    for(const p of [[0,18],[-168,15],[-200,-6],[-201,25.1],[-40,10.9],[20,-16]])
      assert.equal(Math.abs(mesh.walkHeightAt(...p)),0,'flat routes do not change height');
    for(const [ix,iz] of [[20,16],[21,44],[33,9]]){
      const x=mesh.minX+(ix+.25)*mesh.dx,z=mesh.minZ+(iz+.32)*mesh.dz;
      const i=iz*(mesh.nx+1)+ix,j=i+mesh.nx+1;
      const h=(ix+iz)%2===0
        ?mesh.heights[i]*.43+mesh.heights[i+1]*.25+mesh.heights[j]*.32
        :mesh.heights[i]*.68+mesh.heights[j]*.07+mesh.heights[j+1]*.25;
      assert.ok(Math.abs(mesh.heightAt(x,z)-h)<1e-7);
    }
  }
});

test('additional cactus and dune batches keep both travel lanes and the porch clear',async()=>{
  const {desertClearance,desertHeightAt,planRoadsideDetails}=await import('../son-cikis/station-scenery.mjs');
  const road={first:-30,last:30,z:18,width:8,west:-215,east:215};
  const bounds={minX:-222,maxX:222,minZ:-115,maxZ:126};
  const home={exterior:{x:-201,z:-7},homeStop:{x:-201,z:25.1},stationStop:{x:-40,z:10.9}};
  for(const [x,z] of [[0,18],[-168,15],[-200,-6],[-201,25.1],[-40,10.9],[20,-16]])
    assert.equal(desertHeightAt(x,z,road,home),-.16);
  assert.notEqual(desertHeightAt(-60,50,road,home),-.16);
  for(const mobile of [false,true]){
    const points=planRoadsideDetails(road,bounds,home,{mobile});
    assert.deepEqual(points,planRoadsideDetails(road,bounds,home,{mobile}));
    const cacti=points.filter(p=>p.kind.startsWith('cactus_'));
    assert.ok(cacti.length>(mobile?42:98));
    assert.ok(cacti.some(p=>p.x<-120)&&cacti.some(p=>p.x>125)&&cacti.some(p=>p.z<0));
    for(const p of points)assert.ok(desertClearance(p.x,p.z,road,home)>2.4);
  }
});
