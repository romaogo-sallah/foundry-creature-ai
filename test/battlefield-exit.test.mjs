import test from 'node:test';
import assert from 'node:assert/strict';
import {battlefieldExitAt,battlefieldExitConfig,battlefieldExitZones,BATTLEFIELD_EXIT_BEHAVIOR_TYPE} from '../src/foundry/battlefield-exit-geometry.mjs';
import {escapeBattlefield} from '../src/foundry/battlefield-exit-action.mjs';
import {registerBattlefieldExitBehavior} from '../src/foundry/battlefield-exit-behavior.mjs';
import {battlefieldExitCandidates,withdrawalCandidates} from '../src/framework/withdrawal.mjs';
import {fixture} from './helpers/ogre-fixture.mjs';

function setup(){
  const flags=new Map(),calls=[];
  const behavior={type:BATTLEFIELD_EXIT_BEHAVIOR_TYPE,disabled:false},region={id:'exit-west',name:'West exit',hidden:false,
    elevation:{bottom:0,top:10},behaviors:{contents:[behavior]},includedInLevel:level=>level==='ground',
    testPoint:point=>point.x>=0&&point.x<=100&&point.y>=0&&point.y<=200};
  const scene={id:'scene',grid:{size:100},regions:{contents:[region]}};
  const actor={isOfType:type=>type==='creature'},document={id:'runner',parent:scene,x:0,y:0,width:1,height:1,elevation:0,level:'ground',
    getFlag:(namespace,key)=>flags.get(`${namespace}:${key}`),setFlag:async(namespace,key,value)=>flags.set(`${namespace}:${key}`,value),
    update:async change=>{Object.assign(document,change);calls.push(['token',change]);}};
  const token={id:'runner',name:'Runner',actor,document};
  const combatant={id:'combatant',tokenId:'runner',sceneId:'scene',defeated:false,update:async change=>{Object.assign(combatant,change);calls.push(['combatant',change]);}};
  const combat={id:'combat',started:true,round:2,turn:1,combatant,combatants:[combatant]};
  globalThis.game={combat};globalThis.ChatMessage={getSpeaker:()=>({token:'runner'}),create:async data=>{calls.push(['chat',data]);return data;}};
  return {flags,calls,region,scene,actor,document,token,combatant,combat};
}

test('battlefield exit geometry honors behavior, level, elevation and token center',()=>{
  const f=setup();assert.equal(battlefieldExitConfig(f.region).enabled,true);assert.deepEqual(battlefieldExitZones(f.scene),[f.region]);
  assert.equal(battlefieldExitAt(f.document)?.id,'exit-west');
  f.document.x=100;assert.equal(battlefieldExitAt(f.document),null,'the center must remain inside the Region');
  f.document.x=0;f.document.level='upper';assert.equal(battlefieldExitAt(f.document),null);
  f.document.level='ground';f.document.elevation=15;assert.equal(battlefieldExitAt(f.document),null);
  f.region.behaviors.contents[0].disabled=true;assert.equal(battlefieldExitConfig(f.region),null);
  assert.equal(battlefieldExitConfig(f.region,{includeDisabled:true}).enabled,false);
});

test('battlefield exit behavior registers its live document subtype for hot module upgrades',()=>{
  const previous={foundry:globalThis.foundry,CONFIG:globalThis.CONFIG,game:globalThis.game};
  class RegionBehaviorType {}
  globalThis.foundry={data:{regionBehaviors:{RegionBehaviorType}}};
  globalThis.CONFIG={RegionBehavior:{dataModels:{},typeLabels:{},typeIcons:{},typeHints:{}}};
  globalThis.game={model:{RegionBehavior:{}}};
  try{
    assert.equal(registerBattlefieldExitBehavior(),true);
    assert.deepEqual(game.model.RegionBehavior[BATTLEFIELD_EXIT_BEHAVIOR_TYPE],{});
    assert.equal(CONFIG.RegionBehavior.dataModels[BATTLEFIELD_EXIT_BEHAVIOR_TYPE].prototype instanceof RegionBehaviorType,true);
  }finally{
    for(const [key,value] of Object.entries(previous))value===undefined?delete globalThis[key]:globalThis[key]=value;
  }
});

test('escape battlefield marks the combatant defeated, hides the token, and records a distinct escape',async()=>{
  const f=setup(),result=await escapeBattlefield(f.token,{combat:f.combat});
  assert.equal(result.zoneId,'exit-west');assert.equal(f.combatant.defeated,true);assert.equal(f.document.hidden,true);
  assert.equal(f.flags.get('foundry-creature-ai:escapedBattlefield').combatId,'combat');
  assert.equal(f.calls.filter(call=>call[0]==='chat').length,1);
});

test('avoiding routes into an explicit exit and spends one action there',()=>{
  const base={actionsRemaining:3,bonusMovementActions:0,morale:{broken:false},visited:[],self:{immobile:false,unable:false,restrained:false},
    enemies:[{id:'enemy',distance:40,tactics:{role:'melee',reach:5,speed:25}}],
    battlefieldExit:{available:true,inside:false,zoneId:null,distance:4},moves:[{kind:'stride',x:1,y:1,cost:20,escapeDistance:0,
      targets:{enemy:{distance:55}},reactionRisk:0,terrainRisk:0,nearestEnemy:11}]};
  const moves=withdrawalCandidates(base,{planId:'avoiding'});assert.equal(moves.length,1);assert.equal(moves[0].features.battlefieldExit,true);
  assert.deepEqual(battlefieldExitCandidates(base,{planId:'avoiding'}),[]);
  const actions=battlefieldExitCandidates({...base,battlefieldExit:{available:true,inside:true,zoneId:'west',distance:0}},{planId:'avoiding'});
  assert.equal(actions[0].kind,'escapeBattlefield');assert.equal(actions[0].actionCost,1);
});

test('Foundry snapshot assigns route distances to reachable exit Regions without blocking movement',async()=>{
  const f=fixture(),scene=f.boss.document.parent;
  scene.regions.contents.push({id:'west',name:'West exit',hidden:false,elevation:{bottom:0,top:10},
    includedInLevel:level=>level==='ground',testPoint:point=>point.x>=0&&point.x<=200&&point.y>=0&&point.y<=1600,
    behaviors:{contents:[{type:BATTLEFIELD_EXIT_BEHAVIOR_TYPE,disabled:false,system:{}}]}});
  const ledger=await f.adapter.readLedger(f.adapter.turnKey()),state=await f.adapter.snapshot(ledger);
  assert.equal(state.battlefieldExit.available,true);assert.equal(state.battlefieldExit.inside,false);
  assert.ok(Number.isFinite(state.battlefieldExit.distance));assert.ok(state.moves.some(move=>move.escapeDistance===0));
  assert.equal(state.diagnostics.movementBlocked,null);
});
