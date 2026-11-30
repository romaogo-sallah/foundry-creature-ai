# Arena combat audit — 2026-11-27

This audit covers Arena combat `yEcyDyEvYwFJn9wH`, rounds 1–8, running Creature AI 0.55.2. The review used 206 Creature AI decision records from the Foundry chat ledger and matched them by combat, round, combatant and remaining action budget.

## Confirmed defects

- **End Turn competed as a high-priority tactical action.** Seven decisions ended with ordinary actions remaining, discarding ten actions in total. One hidden kobold ended with all three actions even though Reload was legal. The hierarchy had promoted End Turn to layer 6 with a `+3` “retain hiding” term, so it could beat productive setup and could enter the weighted random pool. End Turn now receives a small explicit penalty for every unused ordinary action and stays a fallback layer while any useful action remains.
- **Charge admitted shortened open-lane Strides.** Fourteen of 37 selected Charge movements cost less than 25 feet. Eight were legitimate final legs that entered the ogre's 10-foot reach; six stopped short while the target was still outside reach even though a full-movement candidate existed. Charge now keeps only full-budget destinations on the near-best progress frontier, plus shorter destinations that actually enter reach. Difficult terrain and genuinely constrained routes still use their full available movement budget rather than requiring 25 feet of displacement.
- **Engagement targets changed during a committed turn.** One ogre's first turn visibly changed Goblin Pyro → Kobold Scout → Goblin Pyro across three Strides. Several later turns also accepted new team assignments after each action. A living target selected earlier in the current turn now remains the engagement target; the actor can retarget on its next turn or immediately if that target disappears.
- **The lab's range warning treated an unaffordable approach as avoidable.** A final-action hidden crossbow shot at -2 was reported as avoidable even though the actor could not both close and shoot. The warning now requires at least two actions before claiming that the shot could have been replaced by a documented close-and-attack sequence.

## Javelin accounting

The suspected javelin error was not present. Ogre melee attacks used Strike item `tPwrqa02BjnamNT9`; thrown javelins used `EP7BGX9RahSwYusH`. Every thrown-javelin Strike was prepared correctly:

- four throws followed `drawJavelin` earlier in the same turn;
- the last throw used the javelin drawn as the preceding turn's third action;
- concealment failures still spent the thrown javelin, as the chat record states.

The action is Draw/Interact from the carried supply, rather than retrieving a previously thrown javelin from the battlefield.

## Other observations

- A constrained movement reported that Foundry stopped or changed the movement context, but the runner correctly continued with the remaining action. This matches the current recovery policy.
- Some ogres made second and third melee Strikes when already in reach. Those were legal and no universally better action existed in these statblocks, so this audit does not classify them as defects.
- The combat stopped immediately after the last opposing combatant was defeated; the round-8 victory condition worked.

The new regression coverage exercises action-economy fallback, full-budget Charge filtering, same-turn target commitment, and the headless combat lab's affordable range-warning rule.
