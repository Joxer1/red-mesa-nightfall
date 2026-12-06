import assert from 'node:assert/strict';
import {mapFrame,waypointReached,mapBuildingCorners,mapIconHeading} from '../son-cikis/world-minimap.mjs';
const bounds={minX:-500,maxX:250,minZ:-125,maxZ:145};
for(const [w,h] of [[720,330],[128,128],[844,141]]){
  const f=mapFrame(bounds,w,h);
  for(const point of [{x:-185,z:25},{x:bounds.minX,z:bounds.maxZ},{x:bounds.maxX,z:bounds.minZ}]){
    const screen=f.point(point),round=f.world(screen.x,screen.y);
    assert.ok(Math.abs(point.x-round.x)<1e-9 && Math.abs(point.z-round.z)<1e-9);
    assert.ok(f.point(point,4).y<screen.y);
  }
  assert.ok(f.world(-2048,2048).x>=bounds.minX);
  assert.ok(f.world(-2048,2048).z<=bounds.maxZ);
}
const footprint=mapBuildingCorners({x:9,z:10,width:6,depth:8,yaw:Math.PI/2});
assert.deepEqual(footprint.map(({x,z})=>[Math.round(x),Math.round(z)]),[[5,13],[5,7],[13,7],[13,13]]);
assert.ok(mapIconHeading(Math.PI/2)<0);
assert.ok(Math.abs(Math.cos(mapIconHeading(0)-mapIconHeading(Math.PI))+1)<1e-10);
assert.ok(waypointReached({x:0,z:0},{x:8,z:0}));
assert.ok(!waypointReached({x:0,z:0},{x:8,z:-1}));
assert.ok(!waypointReached({x:0,z:0},null));
