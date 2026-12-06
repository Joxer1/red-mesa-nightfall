import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {worldDistanceProfile} from '../son-cikis/world-distance.mjs';
test('world geometry fades fully before render cutoff without shortening reachable map',()=>{
  const desktop=worldDistanceProfile(),mobile=worldDistanceProfile(true);
  for(const range of [desktop,mobile]){
    assert.ok(range.fogStart>=50);
    assert.ok(range.fogStart<range.fogEnd);
    assert.ok(range.cameraFar>range.fogEnd);
    assert.ok(range.cameraFar-range.fogEnd>=5);
  }
  assert.ok(mobile.cameraFar<desktop.cameraFar);
  const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(page,/new THREE\.Fog\(scene\.background,worldDistance\.fogStart,worldDistance\.fogEnd\)/);
  assert.match(page,/new THREE\.PerspectiveCamera\(72,[^\n]+worldDistance\.cameraFar\)/);
  assert.doesNotMatch(page,/playBounds\.[a-zA-Z]+=worldDistance\./);
});
