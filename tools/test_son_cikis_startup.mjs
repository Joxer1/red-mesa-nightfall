import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const page = readFileSync(new URL('../son-cikis/index.html', import.meta.url), 'utf8');
function get(name, next, prefix='function'){
  const start=page.indexOf(`${prefix} ${name}(`);
  const end=page.indexOf(next,start+1);
  assert.ok(start>=0 && end>start,name);
  return runInNewContext(`(${page.slice(start,end).trim()})`);
}

test('graphics fallback keeps trying even if the first GPU preference fails',()=>{
  const create=get('createStartupRenderer','function showStartupFailure(');
  const order=[];
  function Renderer(options){
    order.push(options.powerPreference);
    if(options.powerPreference==='high-performance')throw Error('GPU unavailable');
    this.preference=options.powerPreference;
  }
  assert.equal(create(Renderer,false).preference,'default');
  assert.deepEqual(order,['high-performance','default']);
  assert.throws(()=>create(function(){throw Error('No WebGL')},true),/No WebGL/);
});

test('startup asset batches keep their order without starting every request at once',async()=>{
  const mapAssets=get('mapStartupAssets','function partitionStartupCharacters(','async function');
  let load=0,high=0;
  const results=await mapAssets([5,4,3,2,1],2,async i=>{
    high=Math.max(high,++load);
    await new Promise(resolve=>setTimeout(resolve,i));
    load--;
    return i*2;
  });
  assert.equal(high,2);
  assert.deepEqual(Array.from(results),[10,8,6,4,2]);
});

test('start controls are disabled in markup and enabled after world initialization',()=>{
  for(const id of ['play','create-room','join-room','menu-world-map']){
    assert.match(page,new RegExp(`<button id="${id}"[^>]*\\sdisabled(?:\\s|>)`));
  }
  assert.match(page,/mapReady=true;\s*for\(const id of \['play','create-room','join-room','menu-world-map'\]\)document.getElementById\(id\).disabled=false;/);
  assert.match(page,/if\(!characters.size\)throw new Error/);
  assert.match(page,/if\(!models.has\('convenience-store'\)\)throw new Error/);
});

test('optional character assets are not part of the startup gate',()=>{
  const partition=get('partitionStartupCharacters','function resolveActiveCharacterId(');
  const sample=['trucker','cashier','yard-worker','mechanic-f','gas-attendant-f','office-worker']
    .map(id=>[id,{file:id+'.glb'}]);
  const {core,background}=partition(sample);
  assert.deepEqual(Array.from(core,([id])=>id),['gas-attendant-f','cashier','yard-worker','office-worker']);
  assert.deepEqual(Array.from(background,([id])=>id),['trucker','mechanic-f']);
  assert.deepEqual(Array.from(partition([sample[0]]).core,([id])=>id),['trucker']);
  const worldReady=page.indexOf('mapReady=true;');
  const backgroundRequest=page.indexOf('void mapStartupAssets(background,');
  assert.ok(worldReady>=0&&backgroundRequest>worldReady);
  assert.match(page,/const characterTask=mapStartupAssets\(core,3/);
});

test('an unavailable remote character keeps one fallback until its own asset arrives',()=>{
  const start=page.indexOf('function resolveActiveCharacterId(');
  const end=page.indexOf('async function loadPolyMollyScene(',start);
  const activeCharacters=new Map([['gas-attendant-f',{}]]);
  const resolve=runInNewContext(`(${page.slice(start,end).trim()})`,{activeCharacters});
  assert.equal(resolve('mechanic-f','gas-attendant-f'),'gas-attendant-f');
  activeCharacters.set('mechanic-f',{});
  assert.equal(resolve('mechanic-f','gas-attendant-f'),'mechanic-f');
  assert.match(page,/if\(remote.characterId!==resolvedIncomingId/);
});

test('the menu exposes real tab panels while retaining all game bindings',()=>{
  for(const id of ['play','create-room','join-room','player-name','join-code','character-choice',
    'outfit-color','open-friends','shift-save-resume','shift-save-host','shift-save-now','shift-save-slots','shift-save-new','shift-save-delete','menu-world-map','retry-startup']){
    assert.equal((page.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
  }
  for(const tab of ['play','character','save','settings']){
    assert.match(page,new RegExp('role="tab"[^>]+aria-controls="menu-view-'+tab+'"'));
    assert.match(page,new RegExp('id="menu-view-'+tab+'" role="tabpanel" aria-labelledby="menu-tab-'+tab+'"'));
  }
  assert.match(page,/getElementById\('menu-view-character'\)(?:\?)?\.hidden\|\|!characterPreviewRenderer/);
});

test('resuming from the pause menu leaves the existing save and room role alone',()=>{
  assert.match(page,/function startGame\(saveMode='solo',resume=false\)\s*\{\s*if\(!mapReady\)return;\s*if\(!resume\)markShiftSaveSession\(saveMode\);/);
  assert.match(page,/playButton\.addEventListener\('click', \(\) => startGame\('solo',Boolean\(shiftSaveRole\)\)\);/);
});
