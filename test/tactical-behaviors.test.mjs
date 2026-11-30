import test from 'node:test';
import assert from 'node:assert/strict';
import { tacticalBehaviors as system, defaultBehaviorConfiguration } from '../src/framework/tactical-behaviors.mjs';
import { BehaviorSystem } from '../src/framework/behavior-system.mjs';
import { decisionExplanation } from '../src/wolf/decision-explanation.mjs';

function state(context={}){
  return {actionsRemaining:3,attacksMade:0,nearestEnemy:4,self:{cell:{x:1,y:1},reachSquares:1,speed:25},moves:[],
    enemies:[{id:'fighter',name:'Fighter',distance:20}],diagnostics:{},behavior:{
      configuration:system.configuration({},defaultBehaviorConfiguration('wolf')),
      context:{health:1,forceRatio:1,visibleEnemies:1,knownEnemies:1,melee:true,ranged:false,immediateAttack:true,
        allies:0,pack:true,swarmOpportunity:false,closingMelee:false,supportRecipients:0,hideUseful:false,hiddenBelief:false,emergency:false,...context}}};
}
const action=(id,kind,value,cost=1)=>({id,kind,legal:true,actionCost:cost,assessment:{value},scoringTerms:[{label:'Base',contribution:value}]});

test('plans respond to the global situation rather than the creature name',()=>{
  for(const [context,expected]of [
    [{},'aggressive'],[{immediateAttack:false},'charge'],[{caster:true,melee:false},'defensive'],
    [{ranged:true,rangedPrimary:true,closingMelee:true,kiteRetreatAvailable:true,allies:2},'kiting'],[{pack:true,allies:2,swarmOpportunity:true},'swarming'],
    [{supportRecipients:2},'supporting'],[{hideUseful:true,immediateAttack:false,caster:true},'hiding'],
    [{ranged:true,rangedPrimary:true,skulk:true,openingAmbush:true,immediateAttack:true},'hiding'],
    [{health:0.2,emergency:true},'avoiding'],
  ])assert.equal(system.select(state(context)).planId,expected);
});

test('kiting generates a real retreat that keeps a ranged lane instead of merely naming the tactic',()=>{
  const s=state({ranged:true,rangedPrimary:true,melee:false,closingMelee:true,kiteRetreatAvailable:true,allies:2});
  s.strikes=[{id:'bow',ranged:true}];s.enemies=[{id:'fighter',name:'Fighter',distance:20,tactics:{role:'melee',reach:10,speed:25}}];
  s.moves=[{x:6,y:1,kind:'stride',cost:25,path:[{x:2,y:1},{x:3,y:1},{x:4,y:1},{x:5,y:1},{x:6,y:1}],nearestEnemy:9,
    targets:{fighter:{id:'fighter',distance:45,lineOfSight:true,lineOfEffect:true,strikes:{bow:{geometryUsable:true,inReach:true}}}}}];
  const result=system.decide(s,[action('shot','strike',4),action('end','endTurn',0,0)]);
  assert.equal(result.diagnostics.tactic.planId,'kiting');assert.equal(result.chosen.kind,'stride');assert.equal(result.chosen.features.groupGoal,'kite');
  assert.ok(result.chosen.assessment.value>4);
});

test('a penalized ranged option selects explicit range-closing tactics and records fallback stages',()=>{
  const s=state({ranged:true,melee:true,immediateAttack:false,rangedAttackAvailable:true,bestRangePenalty:2,canCloseRange:true,
    rangedAttackValue:2,meleeAttackValue:6});
  const selection=system.select(s);
  assert.equal(selection.planId,'ranged');assert.equal(selection.hierarchy.preferred.planId,'ranged');
  assert.ok(selection.hierarchy.backup);assert.equal(selection.hierarchy.desperate.planId,'desperate');
  assert.match(selection.reason,/-2/);
});

test('charge commits a melee-primary actor to a full approach instead of a Step or futile long-range attack',()=>{
  const s=state({meleePrimary:true,ranged:true,melee:true,immediateAttack:false,rangedAttackAvailable:true,bestRangePenalty:8,
    canCloseRange:true,rangedAttackValue:0.1,meleeAttackValue:0});
  s.nearestEnemy=14;s.moves=[
    {x:2,y:1,kind:'step',cost:5,path:[{x:2,y:1}],nearestEnemy:13,targets:{fighter:{distance:65,strikes:{}}}},
    {x:6,y:1,kind:'stride',cost:25,path:[{x:2,y:1},{x:3,y:1},{x:4,y:1},{x:5,y:1},{x:6,y:1}],nearestEnemy:9,targets:{fighter:{distance:45,strikes:{}}}},
  ];
  const selection=system.select(s);assert.equal(selection.planId,'charge');assert.match(selection.reason,/full speed/);
  const result=system.decide(s,[action('step','step',0),action('bad-shot','strike',0.1),action('end','endTurn',0,0)]);
  assert.equal(result.chosen.id,'charge:6,1');assert.equal(result.chosen.kind,'stride');
  assert.ok(result.diagnostics.tactic.planningTrace.nodes.some(node=>node.data?.id==='battlefield-assessment')||
    result.diagnostics.tactic.planningTrace.nodes.some(node=>node.id==='battlefield-assessment'));
});

test('charge variation excludes shortened open-lane Strides unless the short leg reaches melee',()=>{
  const s=state({meleePrimary:true,ranged:false,melee:true,immediateAttack:false,rangedAttackAvailable:false,
    bestRangePenalty:0,canCloseRange:false,rangedAttackValue:0,meleeAttackValue:0});
  s.nearestEnemy=12;s.strikes=[{id:'club',ranged:false}];s.enemies[0].distance=60;
  const move=(x,cost,nearest,usable=false)=>({x,y:1,kind:'stride',cost,path:[{x,y:1}],nearestEnemy:nearest,
    targets:{fighter:{distance:nearest*5,strikes:{club:{usable}}}}});
  s.moves=[move(4,15,9),move(5,20,8),move(6,25,7)];
  const candidates=system.portfolio(s,[action('end','endTurn',0,0)]).candidates.filter(candidate=>candidate.id.startsWith('charge:'));
  assert.deepEqual(candidates.map(candidate=>candidate.assessment.distanceMoved),[5]);
  s.moves=[move(4,15,1,true),move(6,25,7)];delete s.battlefield;
  const reaching=system.portfolio(s,[action('end','endTurn',0,0)]).candidates.filter(candidate=>candidate.id.startsWith('charge:'));
  assert.ok(reaching.some(candidate=>candidate.assessment.distanceMoved===3));
});

test('configured backup and desperate plans are tried only when an earlier tactic has no useful action',()=>{
  const custom=new BehaviorSystem().registerComponent({id:'signal',label:'Signal',kind:'policy',candidates:(_state,selection)=>
    selection.planId==='backup'?[action('signal','signal',2)]:[]})
    .registerPlan({id:'preferred',label:'Preferred',components:[],score:()=>({value:5,reason:'First choice'})})
    .registerPlan({id:'backup',label:'Backup',components:['signal'],score:()=>({value:3,reason:'Second choice'})})
    .registerPlan({id:'desperate',label:'Desperate',components:[],score:()=>({value:1,reason:'Last choice'})});
  const s=state();s.behavior.configuration=custom.configuration({backupPlan:'backup',desperatePlan:'desperate'},
    {components:['signal'],plans:['preferred','backup','desperate']});
  const result=custom.decide(s,[action('end','endTurn',0,0)]);
  assert.equal(result.chosen.kind,'signal');assert.equal(result.diagnostics.tactic.stage,'backup');
  assert.equal(result.diagnostics.tactic.hierarchy.used,'backup');
});

test('continuity prevents plan flicker but critical danger immediately permits a switch',()=>{
  const s=state({caster:true,melee:false,hideUseful:true,immediateAttack:false});
  s.behavior.previous={planId:'defensive'};
  assert.equal(system.select(s).planId,'defensive');
  s.behavior.context.emergency=true;s.behavior.context.health=0.2;
  s.behavior.configuration.preferredPlan='aggressive';
  assert.equal(system.select(s).planId,'avoiding');
});

test('a viable goal retains its target and retargets when that opponent disappears from knowledge',()=>{
  const s=state();s.enemies.push({id:'magus',name:'Magus',distance:25});
  s.behavior.previous={planId:'aggressive',goal:{targetId:'magus'}};
  assert.equal(system.select(s).goal.targetId,'magus');
  s.enemies=s.enemies.filter(enemy=>enemy.id!=='magus');
  assert.equal(system.select(s).goal.targetId,'fighter');
});

test('a committed engagement target survives team-board recomputation within the same turn',()=>{
  const s=state();s.turn='combat:4:ogre';s.self.id='ogre';
  s.enemies.push({id:'magus',name:'Magus',distance:40});
  s.behavior.previous={turn:s.turn,planId:'aggressive',goal:{targetId:'magus'}};
  s.teamBoard={schema:'foundry-creature-ai/team-board@1',subjectId:'ogre',revision:'next-action',activeScenarios:[],
    subjectAssignment:{actorId:'ogre',targetId:'fighter',preferredPlans:['aggressive'],fallbackPlans:[]}};
  assert.equal(system.select(s).goal.targetId,'magus');
  s.turn='combat:5:ogre';delete s.battlefield;
  assert.equal(system.select(s).goal.targetId,'fighter');
});

test('End Turn remains a fallback while a useful ordinary action is available',()=>{
  const s=state({caster:true,immediateAttack:false,hiddenBelief:true});
  const result=system.decide(s,[action('reload','reload',0.2),action('end','endTurn',0,0)]);
  assert.equal(result.chosen.id,'reload');
  const held=result.ranked.find(entry=>entry.candidate.id==='end');
  assert.equal(held.layer,1);assert.ok(Math.abs(held.utility+0.15)<1e-10);
  assert.match(held.terms.at(-1).label,/3 ordinary actions unused/);
});

test('plan selection activates different policy components while retaining essential abilities',()=>{
  const aggressive=system.select(state()),defensive=system.select(state({caster:true}));
  assert.ok(aggressive.activeComponents.includes('pressure'));assert.ok(!aggressive.activeComponents.includes('protection'));
  assert.ok(defensive.activeComponents.includes('protection'));assert.ok(!defensive.activeComponents.includes('pressure'));
  for(const plan of [aggressive,defensive])for(const id of ['recovery','perception','strikes','movement'])assert.ok(plan.activeComponents.includes(id));
});

test('component attachments gate actions, but cannot remove core recovery or bypass costs',()=>{
  const s=state();s.behavior.configuration=system.configuration({components:[],plans:['aggressive']},defaultBehaviorConfiguration('wolf'));
  const result=system.decide(s,[action('cast','castSpell',100,2),action('hit','strike',3),action('stand','stand',2**30),action('end','endTurn',0,0)]);
  assert.equal(result.chosen.kind,'stand');assert.ok(result.rejected.some(option=>option.id==='cast'));
  s.actionsRemaining=0;
  const empty=system.decide(s,[action('attack','strike',3),action('end','endTurn',0,0)]);
  assert.equal(empty.chosen.kind,'endTurn');
});

test('tactics preserve priority recovery and negative risk and keep score terms consistent',()=>{
  const s=state(),stand=action('stand','stand',2**30),risky=action('risky','strike',-2),hit=action('hit','strike',4);
  const result=system.decide(s,[stand,risky,hit]);
  assert.equal(result.chosen.id,'stand');assert.equal(result.ranked.find(entry=>entry.candidate.id==='risky').utility,-2);
  for(const entry of result.ranked)assert.ok(Math.abs(entry.utility-entry.terms.reduce((sum,term)=>sum+term.contribution,0))<1e-8);
});

test('hiding beliefs retain the goal briefly but do not create an endless standoff or stall LOS pursuit',()=>{
  const s=state({caster:true,immediateAttack:false,hiddenBelief:true});
  assert.equal(system.select(s).planId,'hiding');
  s.behavior.context.planAge=2;assert.notEqual(system.select(s).planId,'hiding');
  s.behavior.context.planAge=0;s.behavior.context.visibleEnemies=0;assert.notEqual(system.select(s).planId,'hiding');
});

test('a hiding tactic does not advance into an exposed square merely to unlock an attack',()=>{
  const s=state({caster:true,immediateAttack:false,hideUseful:true});
  s.moves=[{x:2,y:1,targets:{fighter:{distance:10}}}];
  const move={...action('move','stride',8),destination:{x:2,y:1},assessment:{value:8,movement:true}};
  const hide=action('hide','hide',0.8),result=system.decide(s,[move,hide,action('end','endTurn',0,0)]);
  assert.equal(result.chosen.kind,'hide');assert.ok(result.rejected.some(entry=>entry.id==='move'));
});

test('an avoiding tactic can create a legal retreat and does not immediately approach again',()=>{
  const s=state({health:0.2,emergency:true});
  s.moves=[{kind:'stride',x:0,y:1,cost:5,path:[{x:1,y:1},{x:0,y:1}],targets:{fighter:{distance:30}},nearestEnemy:6},
    {kind:'stride',x:2,y:1,cost:5,path:[{x:1,y:1},{x:2,y:1}],targets:{fighter:{distance:10}},nearestEnemy:2}];
  const attackMove={...action('forward','stride',0),destination:{x:2,y:1},assessment:{value:0,movement:true,nearestEnemy:2,currentNearestEnemy:4}};
  const result=system.decide(s,[attackMove,action('end','endTurn',0,0)]);
  assert.equal(result.chosen.features.avoidance,true);assert.equal(result.chosen.destination.x,0);
});

test('custom components and plans compose without evaluating actor text',()=>{
  const custom=new BehaviorSystem().registerComponent({id:'core',core:true})
    .registerComponent({id:'signal',candidates:()=>[action('signal','signal',2)]})
    .registerPlan({id:'coordinate',label:'Coordinate',components:[],requires:['signal'],score:()=>({value:2,reason:'A signal helps'})});
  const s=state();s.behavior.configuration=custom.configuration({parameters:{signal:{phrase:'data only'}}},{components:['signal'],plans:['coordinate']});
  assert.equal(custom.decide(s,[action('end','endTurn',0,0)]).chosen.kind,'signal');
  assert.throws(()=>custom.configuration({components:['alert(1)']},{components:[],plans:['coordinate']}),/Unknown behavior/);
  assert.throws(()=>custom.configuration({parameters:{signal:()=>true}},{components:['signal'],plans:['coordinate']}),/JSON data/);
  assert.throws(()=>custom.registerComponent({id:'signal'}),/duplicate/);
  assert.throws(()=>custom.registerPlan({id:'bad',components:['missing'],score:()=>1}),/Unknown behavior/);
});

test('tactic records and goals are serializable and explaining the choice does not select again',()=>{
  const s=state(),decision=system.decide(s,[action('one','strike',4),action('two','strike',3)]);
  const record=decisionExplanation(decision);
  assert.equal(record.tactic.planId,'aggressive');assert.equal(record.tactic.goal.targetId,'fighter');
  assert.deepEqual(JSON.parse(JSON.stringify(record)),record);
});

test('opposing policy adjustments may cancel without producing NaN explanations',()=>{
  const custom=new BehaviorSystem().registerComponent({id:'plus',kind:'policy',adjust:()=>1})
    .registerComponent({id:'minus',kind:'policy',adjust:()=>-1})
    .registerPlan({id:'balanced',label:'Balanced',components:['plus','minus'],score:()=>({value:1})});
  const s=state();s.behavior.configuration=custom.configuration({}, {components:['plus','minus'],plans:['balanced']});
  const result=custom.decide(s,[action('hit','strike',4)]);
  assert.equal(result.ranked[0].utility,4);assert.ok(result.ranked[0].terms.every(term=>Number.isFinite(term.contribution)));
});

test('invalid assessments are rejected by the shared legality gate rather than scored by a tactic',()=>{
  const s=state(),bad={id:'bad',kind:'strike',legal:true,actionCost:1};
  const result=system.decide(s,[bad,action('end','endTurn',0,0)]);
  assert.equal(result.chosen.kind,'endTurn');assert.match(result.rejected.find(entry=>entry.id==='bad').reason,/assessment/);
});
