import {battlefieldExitAt} from './battlefield-exit-geometry.mjs';
import {MODULE_ID,escapeHTML} from './rules-context.mjs';

const sceneId=(entry,combat)=>entry.sceneId??entry.token?.parent?.id??combat?.scene?.id;

export async function escapeBattlefield(token,{combat=game.combat,requireTurn=true,announce=true}={}){
  if(!token?.document||!token.actor?.isOfType?.('creature'))throw new Error('Select one creature token.');
  if(!combat?.started)throw new Error('Start combat before escaping the battlefield.');
  const combatant=Array.from(combat.combatants??[]).find(entry=>entry.tokenId===token.id&&sceneId(entry,combat)===token.document.parent?.id);
  if(!combatant)throw new Error('This creature is not a combatant in the viewed scene.');
  if(requireTurn&&combat.combatant?.id!==combatant.id)throw new Error('Escape battlefield can be used only on this creature\'s turn.');
  if(combatant.defeated||combatant.isDefeated)throw new Error('This combatant has already left or been defeated.');
  const zone=battlefieldExitAt(token.document);
  if(!zone)throw new Error('Move the creature into an enabled Battlefield exit Region first.');
  const record={combatId:combat.id,sceneId:token.document.parent.id,zoneId:zone.id,round:combat.round,turn:combat.turn};
  await token.document.setFlag(MODULE_ID,'escapedBattlefield',record);
  await combatant.update({defeated:true});
  await token.document.update({hidden:true});
  if(announce)await ChatMessage.create({speaker:ChatMessage.getSpeaker({token}),content:`<p><strong>${escapeHTML(token.name)}</strong> spends 1 action and escapes the battlefield.</p>`,
    flags:{[MODULE_ID]:{battlefieldExit:record}}});
  return {tokenId:token.id,combatantId:combatant.id,zoneId:zone.id,record};
}

export async function escapeSelectedBattlefield(){
  const tokens=canvas.tokens?.controlled??[];
  if(tokens.length!==1)throw new Error('Select exactly one creature token.');
  const result=await escapeBattlefield(tokens[0]);
  ui.notifications.info(`${tokens[0].name} escaped the battlefield.`);return result;
}
