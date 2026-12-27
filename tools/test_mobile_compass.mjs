import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mobileAimHorizontal,mobileActionText} from '../son-cikis/mobile-context.mjs';
const read=(s)=>readFileSync(new URL('../'+s,import.meta.url),'utf8');
test('mobile context only advertises reachable and forward targets',()=>{
 const pos={x:0,z:0},door={x:0,z:-2};
 assert(mobileAimHorizontal(pos,door,0,2.6));
 assert(!mobileAimHorizontal(pos,door,Math.PI,2.6));
 assert(!mobileAimHorizontal(pos,door,0,1));
 assert(mobileAimHorizontal(pos,{x:1,z:0},-Math.PI/2,2.6));
 assert(!mobileAimHorizontal(pos,{x:1,z:0},0,2.6));
 assert(!mobileAimHorizontal(pos,{x:0,z:Infinity},0,2.6));
});
test('context labels remove keyboard hints, preserving Turkish spelling',()=>{
 assert.equal(mobileActionText('[ E ] KAPIYI AÇ'),'Kapıyı aç');
 assert.equal(mobileActionText('[ KULLAN ] TELEFONU AÇ'),'Telefonu aç');
 assert.equal(mobileActionText('KULLAN · YAKIT DOLDUR'),'Yakıt doldur');
 assert.equal(mobileActionText(''),'');
});
test('compass layout leaves its empty touch areas transparent to camera and keeps map and menu access',()=>{
 const css=read('son-cikis/assets/station-scenery/mobile-compass.css'),html=read('son-cikis/index.html');
 assert.match(css,/#mobile-actions\{[^}]*pointer-events:none/);
 assert.match(css,/#mobile-actions>button\{[^}]*pointer-events:auto/);
 assert.match(css,/#mobile-actions>\[hidden\]\{display:none!important;pointer-events:none/);
 assert.match(css,/world-map:not\(\[data-open=true\]\)\{[^}]*left:[^;]+;top:/);
 assert.match(css,/world-map-toggle\{grid-column:1\/-1;grid-row:1;z-index:1;width:100%;height:100%;/);
 assert.match(html,/id="mobile-interact" type="button" hidden/);
 assert.match(html,/const target=mobileContextAction\(\);\s*if\(isTouchDevice\(\)\)\{if\(target\?\.run\)target.run\(\);return;\}/);
 assert.match(html,/updateMobileContextButton\(now\)/);
 assert.match(html,/class="menu-button" type="button" disabled><span>Açık oda kur<small>/);
});
