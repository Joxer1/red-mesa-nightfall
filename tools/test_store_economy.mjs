import test from 'node:test';
import assert from 'node:assert/strict';
import {cashierAction,cashierJob,cashierStatus,cashierDialogueLines,CASHIER_COST,PREMIUM_PRODUCTS,baseProductKind,
  isStoreProduct,premiumCart,premiumLabelKind,SUPPLIER_IDS,DRINK_PRODUCTS,specialtyCart,
  specialtyLabelKind,specialtyProduct,storeProductDetails,supplierStockReserve} from '../son-cikis/store-economy.mjs';
import {cleanShiftSave,SHIFT_SAVE_VERSION} from '../son-cikis/shift-save.mjs';
import {productPackaging} from '../son-cikis/product-packaging.mjs';

test('hire deducts 3000 once; leave/reinstate are free; firing does not refund',()=>{
  assert.deepEqual(cashierAction('none','hire',2999),{status:'none',cash:2999,result:'poor'});
  const hired=cashierAction('none','hire',CASHIER_COST+150);
  assert.deepEqual(hired,{status:'working',cash:150,result:'hired'});
  assert.equal(cashierAction(hired.status,'hire',9000).cash,9000);
  const leave=cashierAction(hired.status,'pause',hired.cash);
  assert.deepEqual(leave,{status:'leave',cash:150,result:'paused'});
  const back=cashierAction(leave.status,'resume',leave.cash);
  assert.deepEqual(back,{status:'working',cash:150,result:'resumed'});
  assert.deepEqual(cashierAction(back.status,'fire',back.cash),{status:'none',cash:150,result:'fired'});
  assert.equal(cashierStatus(undefined),'none');
});
test('auto checkout waits for other cashier, pauses for panic/leave, scans before settling',()=>{
  const base={status:'working',waiting:true,owned:false,blocked:false,busy:false,ready:true,remaining:2};
  assert.equal(cashierJob(base),'start');
  for(const patch of [{blocked:true},{busy:true},{status:'leave'},{ready:false},{waiting:false}])
    assert.equal(cashierJob({...base,...patch}),null);
  assert.equal(cashierJob({...base,waiting:false,owned:true,busy:true}),'scan');
  assert.equal(cashierJob({...base,waiting:false,owned:true,remaining:0}),'pay');
  assert.equal(cashierJob({...base,waiting:false,owned:true,remaining:0,blocked:true}),null);
});
test('cashier dialogue is two alternating lines cast for the actual character models',()=>{
  assert.deepEqual(cashierDialogueLines('greet','cashier','camper-f'),[
    {key:'cashier_greet',voice:'m',name:'Kasiyer'},
    {key:'shopper_greet',voice:'f',name:'Müşteri'}
  ]);
  assert.deepEqual(cashierDialogueLines('done','gas-attendant-f','grandpa'),[
    {key:'cashier_done',voice:'f',name:'Kasiyer'},
    {key:'shopper_done',voice:'m',name:'Müşteri'}
  ]);
  assert.deepEqual(cashierDialogueLines('invalid','cashier','barista'),[]);
});

test('premium carts conserve original variant and charge per unit',()=>{
  assert.equal(PREMIUM_PRODUCTS.length,3);
  for(const p of PREMIUM_PRODUCTS){
    const stock=[{kind:p.kind,shelfId:'s1',slot:1},{kind:p.kind,shelfId:'s2',slot:0}];
    const cart=premiumCart(stock,()=>.99);
    assert.deepEqual(cart.picks,stock);
    assert.equal(cart.catalog.total,p.retail*2);
    assert.deepEqual(cart.catalog.items,['2 × '+p.label]);
    assert.ok(p.retail*6>p.price);
    assert.equal(premiumLabelKind(p.label),p.kind);
    assert.equal(baseProductKind(p.kind),p.base);
    assert.ok(isStoreProduct(p.kind)&&SUPPLIER_IDS.includes(p.id));
  }
  assert.equal(premiumCart([{kind:'product-box'}]),null);
  assert.equal(isStoreProduct('some-other-id'),false);
});
test('v1 save roundtrips cashier status and all store variants; retains legacy saves',()=>{
  const xyz={x:0,y:0,z:0};
  const world={cash:400,stock:1,served:0,shopOpened:false,generatorFound:false,
    doors:{store:false,staff:false,garage:false},redCar:{x:0,z:0,yaw:0,fuel:12},
    supplier:{bottle:0,bag:0,box:0},shelves:[{id:'s1',products:[]}],shelfLayout:{installed:['s1'],available:1},crates:[]};
  const save={version:SHIFT_SAVE_VERSION,savedAt:10,player:{position:xyz,yaw:0,pitch:0,character:'cashier',color:'#ffffff'},world};
  assert.deepEqual(cleanShiftSave(save),save);
  world.cashier='leave';
  for(const [slot,p] of [...PREMIUM_PRODUCTS,...DRINK_PRODUCTS].entries()){
    world.supplier[p.id]=1;
    world.shelves[0].products.push({slot,kind:p.kind});
    world.crates.push({id:'p'+slot,kind:p.kind,position:xyz,yaw:0,items:[p.kind]});
  }
  assert.deepEqual(cleanShiftSave(JSON.parse(JSON.stringify(save))),save);
  world.cashier='working';
  assert.equal(cleanShiftSave(save).world.cashier,'working');
});

test('supplier requires ownership of a first rack, installed or still in the depot',async()=>{
  const {supplierMayOrderStock}=await import('../son-cikis/store-economy.mjs');
  assert.equal(supplierMayOrderStock({installed:[],available:0}),false);
  assert.equal(supplierMayOrderStock({installed:[],available:1}),true);
  assert.equal(supplierMayOrderStock({installed:['shelf-0'],available:0}),true);
  assert.equal(supplierMayOrderStock({installed:null,available:'1'}),false);
});

test('starter cash covers first carton after three shelves, even when a fourth shelf is selected',async()=>{
  const {supplierStockReserve,supplierOrderStatus,supplierQuantity}=await import('../son-cikis/store-economy.mjs');
  const {marketFixtureAction,freePalletBoxSlots}=await import('../son-cikis/market-fixture-placement.mjs');
  const products=[{kind:'product-bag',price:65},...PREMIUM_PRODUCTS];
  const reserve=supplierStockReserve(products);
  assert.equal(reserve,85);
  let layout={available:0,installed:[]},cash=500;
  for(let n=0;n<3;n++){
    const r=marketFixtureAction(layout,{action:'buy',canEdit:true,stockReserve:reserve,cash});
    assert.equal(r.code,'buy');({layout,cash}=r);
  }
  assert.equal(cash,155);
  assert.equal(marketFixtureAction(layout,{action:'buy',canEdit:true,stockReserve:reserve,cash}).code,'stock-reserve');
  const slots=freePalletBoxSlots([0,1,3,4,5,8,8]);
  assert.deepEqual(slots,[2,6,7,9]);
  const order={stockUnlocked:true,pending:false,cash,total:85,cartons:1,freeSlots:slots.length};
  assert.equal(supplierOrderStatus(order),'ordered');
  assert.equal(supplierOrderStatus({...order,cartons:5}),'capacity');
  assert.equal(supplierOrderStatus({...order,pending:true}),'pending');
  assert.equal(supplierOrderStatus({...order,cartons:0}),'empty');
  assert.equal(supplierOrderStatus({...order,cartons:1.5}),'empty');
  assert.equal(supplierQuantity(1.7),1);
  assert.equal(supplierStockReserve(products,{stocked:true}),0);
  assert.equal(marketFixtureAction(layout,{action:'buy',canEdit:true,stockReserve:0,cash:cash-85+50}).code,'buy');
});


test('drink cartons have unique shelf SKUs, visible packages, accessible prices and intact starter reserve',()=>{
  assert.equal(DRINK_PRODUCTS.length,3);
  const codes=new Set();
  for(const p of DRINK_PRODUCTS){
    assert.ok(!PREMIUM_PRODUCTS.includes(p)&&SUPPLIER_IDS.includes(p.id));
    assert.equal(baseProductKind(p.kind),'product-bottle');
    assert.equal(specialtyProduct(p.kind),p);
    assert.equal(specialtyLabelKind(p.label),p.kind);
    assert.equal(storeProductDetails(p.kind),p);
    assert.ok(isStoreProduct(p.kind));
    assert.ok(80<p.price&&p.price<150&&p.retail*6>p.price);
    const packaging=productPackaging(p.label,p.kind);
    assert.equal(packaging.name,p.label);
    assert.equal(packaging.color,p.color);
    codes.add(packaging.code);
  }
  assert.equal(codes.size,3);
  assert.deepEqual(storeProductDetails('product-bottle'),{label:'Soğuk su',retail:15});
  assert.equal(supplierStockReserve([{kind:'product-bottle',price:80},...PREMIUM_PRODUCTS,...DRINK_PRODUCTS]),100);
});

test('specialty orders preserve real shelf SKU mixed with other stock and charge only the picked units',()=>{
  for(const drink of DRINK_PRODUCTS){
    const bottles=[1,2,3].map(slot=>({kind:drink.kind,shelfId:'s1',slot}));
    const basic={kind:'product-bottle',shelfId:'s2',slot:0};
    const premium={kind:'premium-bottle',shelfId:'s2',slot:1};
    const stock=[...bottles,basic,premium];
    assert.equal(specialtyCart(stock,()=>.8),null);
    const cart=specialtyCart(stock,()=>0);
    assert.deepEqual(cart.picks,bottles.slice(0,2));
    assert.equal(cart.catalog.total,drink.retail*2);
    assert.deepEqual(cart.catalog.items,['2 × '+drink.label]);
    assert.deepEqual(specialtyCart(bottles,()=>.8).picks,bottles.slice(0,2));
    assert.equal(premiumCart(bottles,()=>0),null);
    assert.equal(specialtyCart(stock,(()=>{let n=0;return()=>n++===0?.1:.99;})()).picks[0],premium);
  }
});
