import {BATTLEFIELD_EXIT_BEHAVIOR_TYPE,battlefieldExitConfig} from './battlefield-exit-geometry.mjs';
import {escapeHTML} from './rules-context.mjs';

export async function configureBattlefieldExit(region,{enabled=true}={}){
  if(!game.user?.isGM)throw new Error('Only a GM can configure battlefield exits.');
  if(!region||region.parent?.id!==canvas.scene?.id)throw new Error('Choose a Region in the viewed scene.');
  const existing=(region.behaviors?.contents??[]).find(behavior=>behavior.type===BATTLEFIELD_EXIT_BEHAVIOR_TYPE);
  if(existing){await existing.update({disabled:enabled===false});return existing;}
  const [created]=await region.createEmbeddedDocuments('RegionBehavior',[{name:'Battlefield exit',type:BATTLEFIELD_EXIT_BEHAVIOR_TYPE,
    disabled:enabled===false,system:{}}]);
  return created;
}

export async function openBattlefieldExits(regionId){
  if(!game.user?.isGM||!canvas.ready)throw new Error('Open a scene as GM first.');
  const regions=canvas.scene.regions.contents;
  if(!regions.length){ui.notifications.info('Draw a Scene Region over an exit first, then open Battlefield exits.');return;}
  const region=regions.find(entry=>entry.id===regionId)??canvas.regions?.controlled?.[0]?.document??regions[0];
  const saved=battlefieldExitConfig(region,{includeDisabled:true});
  const answer=await foundry.applications.api.DialogV2.wait({window:{title:'Tactical Rules — Battlefield exits'},
    content:`<p>A creature whose center is inside this Region can spend <strong>1 action</strong> to leave the encounter. Creature AI uses reachable exits when its selected tactic is Avoiding or its group breaks.</p>
      <div class="form-group"><label>Region</label><select name="region">${regions.map(entry=>`<option value="${escapeHTML(entry.id)}" ${entry.id===region.id?'selected':''}>${escapeHTML(entry.name)}</option>`).join('')}</select></div>
      <p>Click <strong>Load region</strong> before editing another Region. Disable the behavior from here or from the Region sheet to close the exit.</p>
      <div class="form-group"><label>Enabled</label><input name="enabled" type="checkbox" ${saved?.enabled===false?'':'checked'}></div>`,
    buttons:[{action:'load',label:'Load region',callback:(event,button)=>({action:'load',region:button.form.elements.region.value})},
      {action:'save',label:'Save exit',default:true,callback:(event,button)=>({action:'save',region:button.form.elements.region.value,
        enabled:button.form.elements.enabled.checked})}],rejectClose:false});
  if(!answer)return;if(answer.action==='load')return openBattlefieldExits(answer.region);
  const behavior=await configureBattlefieldExit(regions.find(entry=>entry.id===answer.region),answer);
  ui.notifications.info('Battlefield exit saved. A creature standing inside can use Escape battlefield.');return behavior;
}
