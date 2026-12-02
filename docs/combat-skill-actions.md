# Combat skill actions

The shared planner considers a combat skill when an NPC's prepared modifier is at least **level + 5**. Meeting the threshold unlocks choices; it does not force the creature to use them. Every choice still competes with Strikes, movement, spells, recovery, and the current team objective.

## Implemented actions

| Action | Skill and defense | Planning constraints | Automated outcome |
| --- | --- | --- | --- |
| Demoralize | Intimidation vs. Will | 30 feet, target aware, auditory/mental/fear eligibility, source-specific 10-minute immunity; applies the native -4 when no language is shared | Frightened 1 or 2 |
| Feint | Deception vs. Perception | Target in melee reach and at least one action remains for a melee Strike; skipped when off-guard is already available | Source-specific off-guard for the next melee attack, or through the next turn on a critical success |
| Grapple | Athletics vs. Fortitude | Free hand or Grapple weapon, size and immunity checks, attack MAP | Grabbed or restrained with a recorded source and Escape DC; released on movement, death, range loss, Escape, or expiry |
| Trip | Athletics vs. Reflex | Free hand or Trip weapon, size and prone checks, attack MAP | Prone; critical damage and critical-failure prone result |
| Disarm | Athletics vs. Reflex | Free hand or Disarm weapon and a known held item, attack MAP | Native Disarm-success effect, dropped item on a critical success, and the critical-failure penalty |

The planner scores each action against its relevant target defense rather than armor class. It never reads the result of a secret roll. Native PF2e action macros perform the live check in Foundry.

## Team behavior

The team board assigns the strongest qualified Athletics user as a **controller**. Only one creature receives that role by default. Its control plan values Grapple, Trip, and Disarm against a high-threat target, prioritizing casters because Grabbed makes manipulate actions unreliable. If the target is distant, the same assignment permits Charge as setup rather than asking every ally to abandon its role.

Target selection now records a doctrine:

- **Focus isolated** is the normal doctrine and favors an accessible, weakly supported enemy.
- **Collapse back line** favors a fragile caster, support, or ranged threat. An outmatched team uses it more often; an even or advantaged team reassesses it on a stable four-round cadence.
- **Disable high threat** is the controller's separate target and does not make the entire team spam maneuvers.
- The existing engagement budget still prevents excessive attackers from wasting actions on the same nearly defeated target.

## Deliberately deferred

Shove and Reposition require the planner to choose and validate forced-movement destinations, including walls, pits, hazards, reactions, and immobilization. Tumble Through needs occupied-square pathing. Create a Diversion needs per-observer secret state. Aid needs a prepared action plus a later reaction. Recall Knowledge needs a creature-knowledge model. Feat actions such as Bon Mot and Battle Medicine remain locked unless the actor actually has the feat.

Those actions should use the same eligibility catalog when their missing geometry or lifecycle model exists; they should not be implemented as creature-specific exceptions.

## Rules references

The action contracts were checked against the PF2e 8.7.1 action localization shipped with the installed Foundry system and the public action references for [Demoralize](https://pf2e.fyi/action/demoralize), [Feint](https://pf2e.fyi/action/feint), [Grapple](https://pf2e.fyi/action/grapple), [Trip](https://pf2e.fyi/action/trip), and [Disarm](https://pf2e.fyi/action/disarm). The critical-failure choice for Grapple is a table policy: the automated controller falls prone rather than forcing the target to become the new grappler.
