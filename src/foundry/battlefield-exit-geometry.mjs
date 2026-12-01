export const BATTLEFIELD_EXIT_BEHAVIOR_TYPE='pf2e-tactical-movement.battlefieldExit';

export function battlefieldExitConfig(region,{includeDisabled=false}={}){
  if(!region||region.hidden)return null;
  const behavior=(region.behaviors?.contents??region.behaviors??[]).find(entry=>entry.type===BATTLEFIELD_EXIT_BEHAVIOR_TYPE);
  if(!behavior||behavior.disabled&&!includeDisabled)return null;
  return {region,behavior,enabled:!behavior.disabled};
}

export function battlefieldExitZones(scene=globalThis.canvas?.scene,{includeDisabled=false}={}){
  return (scene?.regions?.contents??[]).flatMap(region=>battlefieldExitConfig(region,{includeDisabled})?[region]:[]);
}

export function battlefieldExitAt(document,position=document?._source??document,{scene=document?.parent}={}){
  if(!document||!position||!scene)return null;
  const size=scene.grid?.size??globalThis.canvas?.grid?.size??1;
  const point={x:position.x+(position.width??document.width??1)*size/2,
    y:position.y+(position.height??document.height??1)*size/2,elevation:position.elevation??document.elevation??0};
  const level=position.level??document.level;
  return battlefieldExitZones(scene).find(region=>{
    if(region.includedInLevel&&!region.includedInLevel(level))return false;
    const bottom=region.elevation?.bottom,top=region.elevation?.top;
    if(Number.isFinite(bottom)&&point.elevation<bottom||Number.isFinite(top)&&point.elevation>top)return false;
    try{return region.testPoint(point);}catch{return false;}
  })??null;
}
