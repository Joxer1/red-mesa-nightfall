export const fuelDriverRoster=Object.freeze(['gas-attendant-f','cashier','yard-worker','office-worker']);
export function fuelDriverForSale(id){
  let seed=Number(id)>>>0;
  seed=Math.imul(seed^(seed>>>16),0x45d9f3b);seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
  return fuelDriverRoster[(seed^(seed>>>16))>>>0 & 3];
}
