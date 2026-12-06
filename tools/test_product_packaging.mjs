import test from 'node:test';
import assert from 'node:assert/strict';
import {paintProductPackaging,productBarcodeBars,productPackaging} from '../son-cikis/product-packaging.mjs';
const grocery=['Soğuk su','Sandviç','Kahve','Çikolata','Enerji içeceği','Cips','Bisküvi','Soda','Süt','Ekmek','Sakız','Özel soğuk kahve','Özel çikolata','Gurme bisküvi'];
test('checkout labels use exact Turkish products and distinct stable SKU barcodes',()=>{
  const packs=grocery.map(name=>productPackaging('2 × '+name,'product-box'));
  assert.deepEqual(packs.map(p=>p.name),grocery);
  assert.equal(new Set(packs.map(p=>p.code)).size,grocery.length);
  assert.equal(productPackaging('  ÇİKOLATA ','product-box'),productPackaging('Çikolata','product-bag'));
  assert.equal(productPackaging(null,'premium-bag').name,'Özel çikolata');
  for(const {code} of packs){
    assert.match(code,/^RM-\d{7}$/);
    const bars=productBarcodeBars(code);assert.equal(bars.length,36);
    assert.ok(bars.at(-1).x<160);assert.notDeepEqual(bars,productBarcodeBars('RM-0000'));
  }
});
test('package canvas prints the name twice and a fiction-only barcode on the reverse',()=>{
  const text=[],ink=[];
  const ctx=new Proxy({}, {get(o,k){
    if(k==='fillText')return (...args)=>text.push(args);
    if(k==='fillRect')return (...args)=>ink.push(args);
    if(k in o)return o[k];return ()=>{};
  }});
  const chocolate=productPackaging('Çikolata','product-box');
  paintProductPackaging(ctx,chocolate);
  assert.ok(text.some(([t,x])=>t==='Çikolata'&&x<200));
  assert.ok(text.some(([t,x])=>t==='Çikolata'&&x>220));
  assert.ok(text.some(([t,x])=>t===chocolate.code&&x>220));
  assert.ok(ink.filter(([x,y])=>x>=228&&y===147).length===36);
});
