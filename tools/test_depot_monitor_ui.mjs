import test from 'node:test';
import assert from 'node:assert/strict';
import {depotMonitorButtonAt,paintDepotMonitor} from '../son-cikis/depot-monitor-ui.mjs';

const base={cash:3000,maxCartons:10,maxShelves:5,available:1,installed:2,shelfBuy:35,shelfSell:25,
  dogCost:400,cashierStatus:'working',cashierCost:3000,confirmFire:true,pumpSlots:[
    {id:'a',label:'1',price:50},{id:'b',label:'2',price:50},{id:'c',label:'3',price:59},{id:'d',label:'4',price:50}],
  pumpWorkers:{a:true},stationProgress:{shopOpened:true,pumps:['a','b'],neighborhood:false},
  pumpUpgrades:['a','b','c','d'].map(id=>({id,label:id,price:50})),neighborhoodPrice:222,
  ledger:{day:5,due:95,pendingPolice:0},electricity:45,billDays:30,
  products:[{id:'bottle',name:'İçecek',price:80,kind:'product-bottle'},{id:'box',name:'Gıda',price:95,kind:'product-box'}],
  premium:[{id:'premium-bottle',name:'Özel kahve',price:360,kind:'product-bottle'}],
  money:n=>'₺ '+n,cart:{bottle:1},totals:{cartons:1,subtotal:80,shipping:20,total:100},notice:'Kontrol'};
function render(state){
  const words=[],art=[];
  const noop=()=>{};
  const ctx=new Proxy({fillText:(...args)=>words.push(args)},{
    get(target,key){return key in target?target[key]:noop;}
  });
  const buttons=paintDepotMonitor(ctx,{...base,drawSupplyIcon:(_,kind)=>art.push(kind),...state});
  return {words,art,buttons};
}
test('all nine tabs have a single visible exact hit area per active button, within monitor and clear of notices',()=>{
  for(const tab of ['products','drinks','premium','shelves','security','staff','pumps','billing','growth']){
    const {buttons}=render({tab});
    assert.equal(buttons.filter(r=>r.action==='tab').length,9);
    assert.equal(buttons.filter(r=>r.action==='close').length,1);
    const noticeTop=['products','drinks','premium'].includes(tab)?650:633;
    const noticeBottom=noticeTop+33;
    for(const r of buttons){
      assert.ok(r.x>=0&&r.x+r.w<=1024&&r.y>=0&&r.y+r.h<=768);
      assert.ok(r.y+r.h<=noticeTop||r.y>=noticeBottom);
      assert.equal(r,depotMonitorButtonAt(buttons,r.x+r.w/2,r.y+r.h/2));
      for(const b of buttons.filter(b=>b!==r))
        assert.ok(!(r.x<b.x+b.w&&r.x+r.w>b.x&&r.y<b.y+b.h&&r.y+r.h>b.y));
    }
  }
  assert.equal(depotMonitorButtonAt([{x:10,y:10,w:10,h:10}],9,15),undefined);
  assert.equal(depotMonitorButtonAt([{x:10,y:10,w:10,h:10}],NaN,15),undefined);
});
test('product art makes an appearance and catalog price is rendered below product label and icon panel',()=>{
  const {words,art}=render({tab:'products'});
  assert.deepEqual(art,['product-bottle','product-box']);
  assert.ok(words.find(x=>x[0]==='₺ 80')[2]>words.find(x=>x[0]==='İçecek')[2]);
});
test('controls match actual ownership, balances, quantities and receipt state',()=>{
  const actions=options=>render(options).buttons.filter(r=>!['tab','close'].includes(r.action));
  assert.equal(actions({tab:'products',pending:true}).some(r=>r.action==='order'),false);
  assert.equal(actions({tab:'products',cash:30}).some(r=>r.action==='order'),false);
  assert.equal(actions({tab:'products',totals:{cartons:10,total:800}}).some(r=>r.action==='qty'&&r.delta>0),false);
  assert.deepEqual(actions({tab:'pumps'}).map(r=>r.id),['b']);
  assert.deepEqual(actions({tab:'growth',guest:true}),[]);
  assert.equal(actions({tab:'shelves',available:0,installed:5,drinkInstalled:2}).length,0);
  assert.equal(actions({tab:'security',dogOwned:true}).length,0);
  assert.equal(actions({tab:'billing',ledger:{due:0}}).length,0);
  assert.deepEqual(actions({tab:'staff'}).map(r=>r.id),['pause','fire']);
});

test('the first-shelf gate keeps all three catalogs locked, with a single reachable link to buy a rack',()=>{
  for(const tab of ['products','drinks','premium']){
    const {buttons,words}=render({tab,stockUnlocked:false});
    assert.ok(words.some(x=>x[0]==='Önce bir raf satın al'));
    assert.ok(buttons.some(r=>r.action==='tab'&&r.id==='shelves'&&r.y>175));
    assert.ok(!buttons.some(r=>r.action==='order'||r.action==='qty'));
  }
});

test('ordering stays enabled alongside older cartons and only runs out at pallet capacity',()=>{
  assert.ok(render({tab:'products',boxCount:5,freeSlots:5}).buttons.some(b=>b.action==='order'));
  assert.ok(!render({tab:'products',boxCount:10,freeSlots:0}).buttons.some(b=>b.action==='order'));
  const before=render({tab:'shelves',stockReserve:85,cash:155,shelfBuy:115});
  assert.ok(!before.buttons.some(b=>b.action==='shelf-buy'));
  assert.ok(before.words.some(w=>String(w[0]).includes('ayrılan para')));
  assert.ok(render({tab:'shelves',stockReserve:0,cash:120,shelfBuy:115}).buttons.some(b=>b.action==='shelf-buy'));
});
