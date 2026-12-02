import {checkProbabilities} from './math.mjs';

export const COMBAT_SKILL_ACTIONS=Object.freeze({
  demoralize:{skill:'intimidation',defense:'will',attack:false},
  feint:{skill:'deception',defense:'perception',attack:false},
  grapple:{skill:'athletics',defense:'fortitude',attack:true},
  trip:{skill:'athletics',defense:'reflex',attack:true},
  disarm:{skill:'athletics',defense:'reflex',attack:true},
});
export const skillThreshold=level=>Math.max(0,Number(level)||0)+5;
export const qualifiedCombatSkills=(level,bonuses={})=>Object.fromEntries(['athletics','deception','intimidation'].map(skill=>
  [skill,Number.isFinite(bonuses[skill])&&bonuses[skill]>=skillThreshold(level)]));

const chance=(bonus,dc)=>{const p=checkProbabilities(bonus,dc);return {p,value:p.success+p.criticalSuccess*2};};
const mapPenalty=state=>state.self.mapPenalties?.[Math.min(2,state.attacksMade)]??[-0,-5,-10][Math.min(2,state.attacksMade)]??0;
const observed=enemy=>enemy.awareness?.state!=='undetected'&&enemy.lineOfEffect!==false;
const threat=enemy=>Math.max(0.75,Number(enemy.skillTarget?.threat??(enemy.tactics?.role==='caster'?1.35:1)));
const targetDC=(kind,target,fallback)=>Number(target?.defenses?.[COMBAT_SKILL_ACTIONS[kind].defense]??fallback);
const candidate=(kind,enemy,value,terms,extra={})=>({id:`skill:${kind}:${enemy.id}`,kind,targetId:enemy.id,legal:true,actionCost:1,
  mapIncreases:COMBAT_SKILL_ACTIONS[kind].attack?1:0,features:{skillAction:true,controlAction:['grapple','trip','disarm'].includes(kind),...extra},
  assessment:{value},scoringTerms:terms});

/** Build feat-free combat skill actions from public/estimated battle facts. */
export function skillActionCandidates(state,selection={}){
  const facts=state.skillActions;if(!facts||selection.planId==='lay-low'||state.actionsRemaining<1||state.self.unable||state.self.restrained||state.morale?.broken)return [];
  const fallbackDC=Number(state.self.referenceAC??15),assigned=state.teamBoard?.subjectAssignment,controlTarget=assigned?.role==='controller'?assigned.targetId:null;
  const result=[];
  for(const enemy of state.enemies??[]){
    const target=enemy.skillTarget??{},focus=enemy.id===controlTarget?1.35:1,enemyThreat=threat(enemy);
    if((!facts.available||facts.available.includes('demoralize'))&&facts.qualified.intimidation&&enemy.distance<=30&&observed(enemy)&&!target.deafened&&!target.mentalImmune&&!target.fearImmune&&
      !facts.demoralizeImmune?.includes(enemy.id)&&(target.frightened??0)<2){
      const languagePenalty=target.intelligible===false?-4:0,estimate=chance(facts.bonuses.intimidation+languagePenalty,targetDC('demoralize',target,fallbackDC)),base=estimate.value*2.5*enemyThreat;
      result.push(candidate('demoralize',enemy,base,[{label:'Frightened reduces the target\'s checks and DCs',contribution:base},
        ...(languagePenalty?[{label:'No shared language or speech (-4)',contribution:-0.6}]:[])],{skill:'intimidation',languagePenalty}));
    }
    const melee=enemy.distance<=(facts.reach??5)&&observed(enemy),followUp=state.actionsRemaining>=2&&(state.strikes??[]).some(strike=>
      !strike.ranged&&enemy.strikes?.[strike.id]?.geometryUsable!==false&&enemy.strikes?.[strike.id]?.inReach!==false);
    if((!facts.available||facts.available.includes('feint'))&&facts.qualified.deception&&melee&&followUp&&!enemy.offGuard&&!enemy.prone&&!facts.feintedTargets?.includes(enemy.id)&&!target.mentalImmune){
      const estimate=chance(facts.bonuses.deception,targetDC('feint',target,fallbackDC)),base=estimate.value*2.2*enemyThreat;
      result.push(candidate('feint',enemy,base,[{label:'Off-guard improves the planned melee follow-up',contribution:base}],{skill:'deception',meleeFollowUp:true}));
    }
    if(!facts.qualified.athletics||!melee||target.tooLarge||target.incorporeal)continue;
    const penalty=mapPenalty(state),mapCost=Math.abs(penalty)*0.12;
    if((!facts.available||facts.available.includes('grapple'))&&(facts.freeHand||facts.traits?.includes('grapple'))&&!target.grabbed&&!target.restrained){
      const estimate=chance(facts.bonuses.athletics+penalty,targetDC('grapple',target,fallbackDC));
      const caster=enemy.tactics?.role==='caster'?2.3:0,base=(estimate.value*3.4+caster)*enemyThreat*focus-mapCost;
      result.push(candidate('grapple',enemy,base,[{label:'Grabbed denies movement and makes the target off-guard',contribution:estimate.value*3.4},
        ...(caster?[{label:'Manipulate actions are unreliable while grabbed',contribution:caster}]:[]),...(mapCost?[{label:'Multiple attack penalty',contribution:-mapCost}]:[])],{skill:'athletics',mapPenalty:penalty}));
    }
    if((!facts.available||facts.available.includes('trip'))&&(facts.freeHand||facts.traits?.includes('trip'))&&!enemy.prone&&!target.proneImmune){
      const estimate=chance(facts.bonuses.athletics+penalty,targetDC('trip',target,fallbackDC));
      const base=estimate.value*3.7*enemyThreat*focus-mapCost;
      result.push(candidate('trip',enemy,base,[{label:'Prone costs movement and enables allied attacks',contribution:estimate.value*3.7},
        ...(mapCost?[{label:'Multiple attack penalty',contribution:-mapCost}]:[])],{skill:'athletics',mapPenalty:penalty}));
    }
    if((!facts.available||facts.available.includes('disarm'))&&(facts.freeHand||facts.traits?.includes('disarm'))&&target.heldItem&&!target.disarmed){
      const estimate=chance(facts.bonuses.athletics+penalty,targetDC('disarm',target,fallbackDC));
      const weaponThreat=target.heldItem.weapon?1.5:0.5,base=(estimate.value*2.2+weaponThreat)*enemyThreat*focus-mapCost;
      result.push(candidate('disarm',enemy,base,[{label:'Loosen or remove a threatening held item',contribution:estimate.value*2.2+weaponThreat},
        ...(mapCost?[{label:'Multiple attack penalty',contribution:-mapCost}]:[])],{skill:'athletics',mapPenalty:penalty,itemId:target.heldItem.id}));
    }
  }
  return result.filter(entry=>entry.assessment.value>0.05);
}
