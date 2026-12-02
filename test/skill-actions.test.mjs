import test from 'node:test';
import assert from 'node:assert/strict';
import {qualifiedCombatSkills,skillActionCandidates,skillThreshold} from '../src/framework/skill-actions.mjs';
import {CombatLab} from '../src/simulation/combat-lab.mjs';
import {fixture} from './helpers/ogre-fixture.mjs';
import {executeSkillAction,foundrySkillFacts} from '../src/foundry/skill-actions.mjs';

function state(overrides={}){
  const enemy={id:'mage',name:'Mage',distance:5,lineOfEffect:true,awareness:{state:'observed'},tactics:{role:'caster'},
    strikes:{club:{geometryUsable:true,inReach:true}},prone:false,offGuard:false,
    skillTarget:{intelligible:true,frightened:0,heldItem:{id:'staff',weapon:true},threat:1.4,
      defenses:{will:19,perception:20,fortitude:21,reflex:18}}};
  return {actionsRemaining:3,attacksMade:0,self:{referenceAC:20,mapPenalties:[0,-5,-10],reachSquares:1},
    strikes:[{id:'club',ranged:false}],enemies:[enemy],skillActions:{bonuses:{athletics:12,deception:11,intimidation:10},
      qualified:{athletics:true,deception:true,intimidation:true},freeHand:true,reach:5,traits:[],demoralizeImmune:[],feintedTargets:[]},
    teamBoard:{subjectAssignment:{role:'controller',targetId:'mage'}},morale:{broken:false},...overrides};
}

test('combat skills unlock exactly at level plus five',()=>{
  assert.equal(skillThreshold(7),12);
  assert.deepEqual(qualifiedCombatSkills(7,{athletics:12,deception:11,intimidation:13}),
    {athletics:true,deception:false,intimidation:true});
});

test('qualified actors consider all five feat-free combat skill actions when their setup is legal',()=>{
  const kinds=new Set(skillActionCandidates(state()).map(candidate=>candidate.kind));
  for(const kind of ['demoralize','feint','grapple','trip','disarm'])assert.ok(kinds.has(kind),kind);
});

test('skill candidates respect repeat immunity, redundant conditions, hands, size and melee follow-up',()=>{
  const s=state();s.skillActions.demoralizeImmune=['mage'];s.skillActions.freeHand=false;s.skillActions.traits=[];
  s.skillActions.feintedTargets=['mage'];s.enemies[0].prone=true;s.enemies[0].offGuard=true;
  s.enemies[0].skillTarget={...s.enemies[0].skillTarget,grabbed:true,tooLarge:true,disarmed:true};
  assert.deepEqual(skillActionCandidates(s),[]);
});

test('control actions account for MAP and reward disabling a caster assigned by the team',()=>{
  const fresh=skillActionCandidates(state()).find(candidate=>candidate.kind==='grapple'),late=state({attacksMade:2});
  const penalized=skillActionCandidates(late).find(candidate=>candidate.kind==='grapple');
  assert.ok(fresh.assessment.value>penalized.assessment.value);
  assert.ok(fresh.scoringTerms.some(term=>/Manipulate/.test(term.label)));
});

test('each skill action estimates its target-specific defense rather than generic armor class',()=>{
  const s=state(),hard=structuredClone(s.enemies[0]);hard.id='hard';hard.skillTarget.defenses={will:35,perception:35,fortitude:35,reflex:35};
  s.enemies.push(hard);const candidates=skillActionCandidates(s);
  for(const kind of ['demoralize','feint','grapple','trip','disarm']){
    const easy=candidates.find(entry=>entry.kind===kind&&entry.targetId==='mage'),difficult=candidates.find(entry=>entry.kind===kind&&entry.targetId==='hard');
    assert.ok(easy.assessment.value>difficult.assessment.value,kind);
  }
});

test('combat lab executes skill actions through the production planner',()=>{
  const scenario={id:'skill-actions',maxRounds:1,map:['.....','.....','.....'],actors:[
    {id:'controller',team:'red',position:{x:1,y:1},level:3,skills:{athletics:12,intimidation:10},hp:40,ac:20,referenceAC:19,
      strikes:[{id:'club',bonus:11,damage:8,reach:5}]},
    {id:'caster',team:'blue',position:{x:2,y:1},level:3,caster:true,hp:35,ac:19,referenceAC:19,
      strikes:[{id:'staff',bonus:9,damage:6,reach:5}]},
  ]};
  const report=new CombatLab(scenario,{seed:4,maxRounds:1}).run(),choices=report.rounds.flatMap(round=>round.turns.flatMap(turn=>turn.decisions.map(decision=>decision.chosen?.kind)));
  assert.ok(choices.some(kind=>['demoralize','grapple','trip','disarm'].includes(kind)),choices.join(','));
  assert.equal(report.rounds[0].turns.flatMap(turn=>turn.decisions).some(decision=>decision.effect.unsupported),false);
});

test('Foundry skill facts require printed NPC skills and native action macros',()=>{
  const f=fixture(),state={enemies:[{id:f.player.id,tactics:{role:'melee'}}]};
  game.pf2e.actions.set('demoralize',{use:async()=>[{outcome:'success'}]});
  foundrySkillFacts(f.adapter,state);
  assert.equal(state.skillActions.qualified.athletics,true);assert.equal(state.skillActions.qualified.intimidation,true);
  assert.equal(state.skillActions.qualified.deception,false);assert.ok(state.skillActions.available.includes('demoralize'));
});

test('Foundry Demoralize uses the native action and records source-specific immunity',async()=>{
  const f=fixture();game.pf2e.actions.set('demoralize',{use:async options=>{f.calls.push(['demoralize',options]);return [{outcome:'criticalSuccess'}];}});
  const ledger={turn:f.adapter.turnKey(),attacksMade:0},choice={id:`skill:demoralize:${f.player.id}`,kind:'demoralize',targetId:f.player.id,mapIncreases:0,features:{skill:'intimidation',languagePenalty:0}};
  const result=await executeSkillAction(f.adapter,choice,ledger,{canContinue:()=>true});
  assert.equal(result.lastAction.outcome,'criticalSuccess');assert.equal(f.calls.filter(call=>call[0]==='demoralize').length,1);
  assert.ok(f.calls.some(call=>call[0]==='condition'&&call[1]===f.player.actor.id&&call[2]==='frightened'));
  assert.equal(f.boss.document.getFlag('foundry-creature-ai','demoralizeImmunity')[f.player.id].combatId,f.combat.id);
});
