import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const production=name=>{
  const m=source.match(new RegExp('^function '+name+'\\([\\s\\S]*?^}', 'm'));
  assert.ok(m,name);return m[0];
};
function game(names,scope){
  runInNewContext(names.map(production).join('\n'),scope);return scope;
}
const catalog=[
  {items:['2 × Su','1 × Cips'],itemPrices:[15,30]},
  {items:['1 × Cips','1 × Bisküvi'],itemPrices:[20,25]}
];
const kind=label=>({'Su':'product-bottle','Cips':'product-bag','Bisküvi':'product-box'}[label]);
const goods=(...kinds)=>kinds.map((kind,i)=>({kind,shelfId:'rack',slot:i}));
test('a basket picks actual distinct slots; out-of-stock lines never appear',()=>{
  const {planCustomerCart}=game(['planCustomerCart'],{});
  const stock=goods('product-bottle','product-bag','product-box');
  const plan=planCustomerCart(stock,catalog,kind,()=>0);
  assert.deepEqual(Array.from(plan.picks,p=>p.slot),[1,2]);
  assert.deepEqual(Array.from(plan.catalog.items),['1 × Cips','1 × Bisküvi']);
  assert.equal(planCustomerCart([],catalog,kind,()=>0),null);
  assert.equal(stock.length,3);
});
test('first delivery can sell in-stock goods even without a matching catalog basket',()=>{
  const {planCustomerCart}=game(['planCustomerCart'],{});
  const stock=goods('product-box','product-box');
  const plan=planCustomerCart(stock,catalog,kind,()=>0);
  assert.deepEqual(Array.from(plan.picks,p=>p.slot),[0,1]);
  assert.equal(plan.catalog.total,50);
  assert.equal(plan.catalog.units,2);
});
test('basket reserves original shelf slots until settled and only a decline restores them',()=>{
  const state={stock:5},customer={shopping:{picks:goods('product-box','product-box'),taken:1}};
  state.customer=customer;
  const restored=[],marketWaitState={rows:[]};
  const g=game(['customerShelfReserved','customerShelfSlotReserved','customerShelfInUse','settleCustomerShopping'],{
    marketWaitState,
    shiftState:state,addSharedShelfProduct:(...args)=>{restored.push(args);return true;},
    syncShelfCompletion:()=>{},
  });
  assert.equal(g.customerShelfSlotReserved({id:'rack'},1),true);
  assert.equal(g.customerShelfInUse('rack'),true);
  g.settleCustomerShopping(customer,true);
  g.settleCustomerShopping(customer,true);
  assert.deepEqual(restored,[['rack','product-box',0]]);
  assert.equal(state.stock,6);
  assert.equal(g.customerShelfSlotReserved({id:'rack'},1),false);
  customer.shopping={picks:goods('product-box'),taken:1};
  g.settleCustomerShopping(customer,false);
  assert.equal(state.stock,6);
  assert.equal(restored.length,1);
  const queued={shopping:{picks:goods('product-box','product-box'),taken:1}};
  marketWaitState.rows.push(queued);
  assert.equal(g.customerShelfSlotReserved({id:'rack'},1),true);
  g.settleCustomerShopping(queued,true);
  assert.equal(g.customerShelfSlotReserved({id:'rack'},1),false);
  assert.equal(state.stock,7);
  assert.equal(restored.length,2);
});
test('theft cannot occur in the first five active minutes or within five minutes of last appearance',()=>{
  const {thiefCanAppear}=game(['thiefCanAppear'],{MIN_THIEF_GAP_MS:300000});
  assert.equal(thiefCanAppear(299999,0),false);
  assert.equal(thiefCanAppear(300000,0),true);
  assert.equal(thiefCanAppear(599999,300000),false);
  assert.equal(thiefCanAppear(600000,300000),true);
  assert.equal(thiefCanAppear(799999,500000),false);
  assert.equal(thiefCanAppear(800000,500000),true);
});
