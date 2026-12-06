export const DEALERSHIP_MODELS=Object.freeze({
  'rally-hatch':'rally-hatch.glb',
  'utility-pickup':'utility-pickup.glb',
  'desert-suv':'desert-suv.glb',
  'mesa-comfort':'mesa-comfort.glb',
  showroom:'showroom.glb',
});
const loads=new Map();
export function dealershipModelURL(id){
  return Object.hasOwn(DEALERSHIP_MODELS,id)?
    new URL('./assets/station-scenery/dealership/'+DEALERSHIP_MODELS[id]+'?v=garage1',import.meta.url).href:null;
}
export function loadDealershipAsset(loader,id){
  const url=dealershipModelURL(id);
  if(!url||!loader)return Promise.resolve(null);
  if(!loads.has(id))loads.set(id,loader.loadAsync(url).catch(()=>{loads.delete(id);return null;}));
  return loads.get(id);
}
