import {COMBAT_SKILL_ACTIONS,skillThreshold,qualifiedCombatSkills} from '../framework/skill-actions.mjs';
import {concealmentCheck} from './environment-rolls.mjs';
import {MANAGED_OPTION,SKIP_RULE_AUTOMATION,rollEvent} from './rules-context.mjs';
import {breakFascination} from './fascination.mjs';

const ns='foundry-creature-ai',conditionUUID={grabbed:'kWc1fhmv9LBiTuei',restrained:'VcDeM8A5oI6VqhbM'};
const sizeOrder=['tiny','sm','med','lg','huge','grg'];
const items=actor=>Array.isArray(actor.items)?actor.items:actor.items?.contents??Object.values(actor.itemTypes??{}).flat();
const immunities=actor=>new Set((actor.attributes?.immunities??[]).map(entry=>entry.type));
const languages=actor=>new Set(actor.system?.details?.languages?.value??[]);
const held=actor=>items(actor).filter(item=>item.type==='weapon'&&item.system?.equipped?.carryType==='held'&&(item.system.equipped.handsHeld??0)>0);
const traits=actor=>new Set(held(actor).flatMap(item=>item.system?.traits?.value??[]));
const level=actor=>Number(actor.level??actor.system?.details?.level?.value??0);
// NPCs have ability-based untrained fallbacks for many checks. The user's
// threshold applies to a skill actually printed/prepared on the statblock.
const bonus=(actor,slug)=>actor.system?.skills?.[slug]?(actor.getStatistic?.(slug)?.check?.mod??actor.system.skills[slug].base):null;
const defense=(actor,slug,fallback)=>Number(actor.getStatistic?.(slug)?.dc?.value??fallback);
const activeGM=()=>game.users.activeGM?.id===game.user.id;

export function foundrySkillFacts(adapter,state){
  const bonuses=Object.fromEntries(['athletics','deception','intimidation'].map(slug=>[slug,bonus(adapter.actor,slug)]));
  const qualified=qualifiedCombatSkills(level(adapter.actor),bonuses),heldItems=held(adapter.actor),usedHands=heldItems.reduce((sum,item)=>sum+(item.system.equipped.handsHeld??0),0);
  const ownLanguages=languages(adapter.actor),demoralize=adapter.token.document.getFlag(ns,'demoralizeImmunity')??{};
  const round=game.combat?.round??0,combatId=game.combat?.id;
  const animalBody=adapter.actor.system?.traits?.value?.includes('animal'),releasableTwoHanded=heldItems.length===1&&usedHands===2;
  state.skillActions={level:level(adapter.actor),threshold:skillThreshold(level(adapter.actor)),bonuses,qualified,
    freeHand:!animalBody&&(usedHands<2||releasableTwoHanded),
    reach:adapter.actor.getReach?.({action:'interact'})??5,traits:[...traits(adapter.actor)],
    available:Object.keys(COMBAT_SKILL_ACTIONS).filter(kind=>game.pf2e?.actions?.get?.(kind)?.use),
    demoralizeImmune:Object.entries(demoralize).filter(([,value])=>value.combatId===combatId&&value.expiresRound>round).map(([id])=>id),
    feintedTargets:adapter.token.document.getFlag(ns,'feint')?.combatId===game.combat?.id?[adapter.token.document.getFlag(ns,'feint').targetId]:[]};
  for(const enemy of state.enemies??[]){const token=canvas.tokens.get(enemy.id),actor=token?.actor;if(!actor)continue;
    const immune=immunities(actor),targetLanguages=languages(actor),shared=[...ownLanguages].some(language=>targetLanguages.has(language));
    const targetHeld=held(actor)[0],actorSize=sizeOrder.indexOf(adapter.actor.size),targetSize=sizeOrder.indexOf(actor.size);
    enemy.skillTarget={deafened:actor.hasCondition?.('deafened'),mentalImmune:immune.has('mental'),fearImmune:immune.has('fear'),
      proneImmune:immune.has('prone'),incorporeal:actor.system?.traits?.value?.includes('incorporeal'),tooLarge:actorSize>=0&&targetSize>actorSize+1,
      intelligible:shared&&ownLanguages.size>0,frightened:actor.getCondition?.('frightened')?.value??0,
      defenses:{will:defense(actor,'will',state.self?.referenceAC??15),perception:defense(actor,'perception',state.self?.referenceAC??15),
        fortitude:defense(actor,'fortitude',state.self?.referenceAC??15),reflex:defense(actor,'reflex',state.self?.referenceAC??15)},
      grabbed:actor.hasCondition?.('grabbed'),restrained:actor.hasCondition?.('restrained'),heldItem:targetHeld?{id:targetHeld.id,name:targetHeld.name,weapon:true}:null,
      disarmed:Boolean((actor.itemTypes?.effect??[]).some(effect=>effect.flags?.[ns]?.disarmSuccess?.sourceTokenId===adapter.token.id)),
      threat:enemy.tactics?.role==='caster'?1.4:1};
  }
  return state;
}

async function outcomeFor(adapter,choice,ledger,target,context){
  const valid=()=>activeGM()&&(context.canContinue?.()??true)&&adapter.turnKey()===ledger.turn;
  if(['grapple','trip','disarm'].includes(choice.kind)&&!await concealmentCheck(adapter.token,target,{valid,attack:true}))return {outcome:null,valid,note:'Targeting flat check failed; the action and MAP remain spent.'};
  const options=[MANAGED_OPTION,SKIP_RULE_AUTOMATION,...choice.features?.languagePenalty?['action:demoralize:unintelligible']:[]];
  const result=await game.pf2e.actions.get(choice.kind).use({actors:[adapter.actor],target,
    multipleAttackPenalty:choice.mapIncreases?choice.features?.mapPenalty??0:0,rollOptions:options,event:rollEvent('check')});
  const outcome=result?.[0]?.outcome;if(!['criticalSuccess','success','failure','criticalFailure'].includes(outcome))throw new Error(`${choice.kind} was cancelled or unresolved`);
  if(!valid())throw new Error(`The turn changed while ${choice.kind} resolved`);return {outcome,valid,options};
}
const success=outcome=>['success','criticalSuccess'].includes(outcome);
async function grantGrapple(adapter,target,kind){
  const existing=(target.actor.itemTypes?.effect??[]).find(effect=>effect.flags?.[ns]?.skillGrapple?.sourceTokenId===adapter.token.id);
  if(existing)await target.actor.deleteEmbeddedDocuments('Item',[existing.id]);
  await target.actor.createEmbeddedDocuments('Item',[{name:`${adapter.token.name}: ${kind}`,type:'effect',img:'icons/svg/net.svg',
    system:{slug:'skill-action-grapple',duration:{value:-1,unit:'unlimited',expiry:null,sustained:false},
      rules:[{key:'GrantItem',uuid:`Compendium.pf2e.conditionitems.Item.${conditionUUID[kind]}`}],
      context:{origin:{actor:adapter.actor.uuid,token:adapter.token.document.uuid,item:null,spellcasting:null,rollOptions:[]}}},
    flags:{[ns]:{skillGrapple:{sourceTokenId:adapter.token.id,expiresRound:(game.combat?.round??0)+1},escapeDC:adapter.actor.getStatistic('athletics').dc.value}}}]);
}
async function temporaryEffect(actor,data){await actor.createEmbeddedDocuments('Item',[{type:'effect',img:'icons/svg/aura.svg',system:{slug:data.slug,duration:{value:1,unit:'rounds',expiry:'turn-start',sustained:false},rules:data.rules??[]},...data}]);}

export async function executeSkillAction(adapter,choice,ledger,context={}){
  const target=adapter.liveTarget(choice.targetId);if(!target)return {skipped:true,skipReason:'The skill-action target is no longer available'};
  await breakFascination(target.actor);
  if(['grapple','trip','disarm'].includes(choice.kind)){
    const heldItems=held(adapter.actor),trait=traits(adapter.actor);
    if(!trait.has(choice.kind)&&heldItems.length===1&&heldItems[0].system.equipped.handsHeld===2)
      await heldItems[0].update({'system.equipped.handsHeld':1});
  }
  const rolled=await outcomeFor(adapter,choice,ledger,target,context);if(rolled.outcome===null)return {resolved:true,lastAction:{kind:choice.kind,targetId:target.id},note:rolled.note};
  const {outcome}=rolled;
  if(choice.kind==='demoralize'){
    const memory=adapter.token.document.getFlag(ns,'demoralizeImmunity')??{};
    await adapter.token.document.setFlag(ns,'demoralizeImmunity',{...memory,[target.id]:{combatId:game.combat.id,expiresRound:(game.combat.round??0)+100}});
    if(success(outcome))await target.actor.increaseCondition('frightened',{value:outcome==='criticalSuccess'?2:1});
  }else if(choice.kind==='feint'&&success(outcome)){
    await adapter.token.document.setFlag(ns,'feint',{combatId:game.combat.id,targetId:target.id,critical:outcome==='criticalSuccess',round:game.combat.round,turn:game.combat.turn});
  }else if(choice.kind==='grapple'){
    if(success(outcome))await grantGrapple(adapter,target,outcome==='criticalSuccess'?'restrained':'grabbed');
    if(outcome==='criticalFailure'&&!adapter.actor.hasCondition('prone'))await adapter.actor.increaseCondition('prone');
  }else if(choice.kind==='trip'){
    if(success(outcome)&&!target.actor.hasCondition('prone'))await target.actor.increaseCondition('prone');
    if(outcome==='criticalFailure'&&!adapter.actor.hasCondition('prone'))await adapter.actor.increaseCondition('prone');
    if(outcome==='criticalSuccess'){const DamageRoll=CONFIG.Dice.rolls.find(cls=>cls.name==='DamageRoll'),damage=await new DamageRoll('1d6[bludgeoning]').evaluate();
      await damage.toMessage({speaker:ChatMessage.getSpeaker({token:adapter.token.document}),flavor:'Critical Trip',
        flags:{pf2e:{suppressDamageButtons:Boolean(adapter.config.applyDamage),context:{options:rolled.options}}}});if(adapter.config.applyDamage)await adapter.applyDamage(target,damage,null,outcome,{valid:rolled.valid});}
  }else if(choice.kind==='disarm'){
    const item=target.actor.items?.get(choice.features?.itemId);
    if(outcome==='criticalSuccess'&&item)await item.update({'system.equipped.carryType':'dropped','system.equipped.handsHeld':0});
    else if(outcome==='success'){const source=await fromUuid('Compendium.pf2e.other-effects.Item.PuDS0DEq0CnaSIFV').catch(()=>null);
      if(source)await target.actor.createEmbeddedDocuments('Item',[{...source.toObject(),_id:undefined,flags:{...source.flags,[ns]:{disarmSuccess:{sourceTokenId:adapter.token.id,itemId:item?.id??null}}}}]);}
    else if(outcome==='criticalFailure')await temporaryEffect(adapter.actor,{name:'Disarm: critical failure',slug:'disarm-critical-failure',
      rules:[{key:'GrantItem',uuid:'Compendium.pf2e.conditionitems.Item.AJh5ex99aV6VTggg'}],flags:{[ns]:{disarmCriticalFailure:true}}});
  }
  return {resolved:true,lastAction:{kind:choice.kind,targetId:target.id,outcome},note:`${choice.kind}: ${outcome}.`};
}

export function feintStrikeOptions(adapter,target,{melee=true}={}){if(!melee)return [];const value=adapter.token.document.getFlag(ns,'feint');if(!value||value.combatId!==game.combat?.id||value.targetId!==target.id)return [];
  const currentRound=game.combat?.round??0;if(value.critical?currentRound>value.round+1:currentRound!==value.round||game.combat.turn!==value.turn)return [];
  return ['target:condition:off-guard'];}
export async function consumeFeintStrike(adapter,target){const value=adapter.token.document.getFlag(ns,'feint');if(value?.combatId===game.combat?.id&&value.targetId===target.id&&!value.critical)await adapter.token.document.unsetFlag(ns,'feint');}
