import {BATTLEFIELD_EXIT_BEHAVIOR_TYPE} from './battlefield-exit-geometry.mjs';

export function registerBattlefieldExitBehavior(){
  const Base=globalThis.foundry?.data?.regionBehaviors?.RegionBehaviorType;
  if(!Base)return false;
  class BattlefieldExitBehavior extends Base {static defineSchema(){return {};}}
  // Foundry builds game.model from server-cached module manifests. During an
  // in-place module upgrade the new document subtype is absent until the
  // server next restarts, even though the refreshed client loaded this model.
  // Keep a Ctrl+F5 upgrade usable without creating invalid Region documents.
  if(globalThis.game?.model?.RegionBehavior)game.model.RegionBehavior[BATTLEFIELD_EXIT_BEHAVIOR_TYPE]??={};
  CONFIG.RegionBehavior.dataModels[BATTLEFIELD_EXIT_BEHAVIOR_TYPE]=BattlefieldExitBehavior;
  (CONFIG.RegionBehavior.typeLabels??={})[BATTLEFIELD_EXIT_BEHAVIOR_TYPE]='Battlefield exit';
  (CONFIG.RegionBehavior.typeIcons??={})[BATTLEFIELD_EXIT_BEHAVIOR_TYPE]='fa-solid fa-person-running';
  (CONFIG.RegionBehavior.typeHints??={})[BATTLEFIELD_EXIT_BEHAVIOR_TYPE]='A creature whose center is inside this Region can spend 1 action to leave the encounter. Retreating Creature AI routes toward reachable exits.';
  return true;
}
