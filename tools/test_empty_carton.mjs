import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const code=src.match(/^function nearestStockCrate\([\s\S]*?^}/m)[0];
test('ground carton pickup includes an empty nearby carton, but ignores detached ones',()=>{
  const entry=(x,attached,len)=>({items:Array(len),root:{parent:attached,
    getWorldPosition:point=>{point.x=x;point.z=0;}}});
  const empty=entry(.85,true,0),full=entry(1.5,true,6),stale=entry(.3,false,0);
  const pick=runInNewContext('('+code+')',{THREE:{Vector3:class{}},
    playerBody:{position:{x:0,z:0}},stockSupplyCrates:[stale,full,empty]});
  assert.equal(pick()?.crate,empty);
  assert.equal(pick(.75),null);
});
