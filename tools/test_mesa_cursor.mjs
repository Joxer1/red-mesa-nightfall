import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

const load=name=>readFileSync(new URL('../son-cikis/'+name,import.meta.url),'utf8');
const css=load('assets/station-scenery/mesa-cursor.css'),page=load('index.html');

test('the shipped page uses local game cursor sprites with only an invisible fallback',()=>{
  assert.match(page,/href="\.\/assets\/station-scenery\/mesa-cursor\.css\?v=1"/);
  const sprites=[...css.matchAll(/url\("data:image\/svg\+xml,([^"]+)"\) (\d+) (\d+),none/g)];
  assert.equal(sprites.length,4);
  assert.equal(new Set(sprites.map(s=>s[1])).size,4);
  for(const [,image,x,y] of sprites){
    assert.match(decodeURIComponent(image),/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="32" height="32"/);
    assert.ok(Number(x)<32&&Number(y)<32);
  }
  assert.match(css,/:root :where\(body,body \*\)\s*\{cursor:var\(--mesa-cursor\)!important/);
  assert.match(css,/:root\.mesa-pointer-locked :is\(body,body \*\)\s*\{cursor:none!important/);
});
test('only the gameplay reticle remains when locked; the 3D depot no longer draws a duplicate mouse pointer',()=>{
  assert.match(page,/classList\.toggle\('mesa-pointer-locked',controls\.isLocked\)/);
  assert.match(css,/:root\.mesa-pointer-locked #cross::after/);
  assert.doesNotMatch(page,/handleStaffStockPointerMove/);
  assert.doesNotMatch(load('depot-monitor-ui.mjs'),/cursorInside|cursorX|cursorY/);
});
