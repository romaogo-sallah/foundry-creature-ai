# Arena combat audit — 2026-12-02

This audit covers Arena combat `w9D3mw3SDttOElEN`, rounds 1–11, running Creature AI 0.55.4. The evidence is a timestamped snapshot taken immediately after the fight: 161 AI decisions, 418 chat messages in the combat window, the final combat document, token deltas, ongoing spell records, and the Valley region configuration.

The Vampire Count and two Dero Magisters defeated an Ogre Boss and four Ogres without losing a combatant. The fight ran from 08:53:04 to 08:58:00. The planner used its worker for 160 ordinary decisions: median 26 ms, 95th percentile 87 ms, maximum 223 ms. No ordinary turn ended early and full automation advanced through all eleven rounds. The final Count report left two actions because its first Strike defeated the last opponent and the battle-over check stopped the encounter; that is correct.

## What worked well

- **Opening movement and action economy were reliable.** The log contains 25 full 25-foot movements. Charge used full movement until a shorter leg reached the intended position. Bellow granted the expected extra movement action, and those bonus Strides occurred with zero ordinary actions remaining without breaking the turn runner.
- **The Ogre Boss used its equipment correctly.** It drew a javelin before throwing it in round 2, Regripped its melee weapon in round 3, and later Ogres also drew before throwing. There is no unsupported ammunition or hand-state transition in this fight.
- **The leader and control routines changed the battle.** The boss opened with Bellow and a committed advance. The Vampire Count used Dominate on two Ogres in the first two rounds; both low saves produced controlled combatants that attacked the Ogre side. The apparent `Ogre → Ogre` attacks are therefore intentional, not a team-selection failure.
- **The boss found an effective melee loop.** Trip repeatedly forced the Count to Stand, Sweeping Hook resolved without spending another ordinary action, and the boss followed with Strikes. The Count correctly stood six times and never tried to act while prone.
- **The casters used a broad set of supported tools.** The Deros used Laughing Fit, Blindness, Force Barrage, Soothe, Vampiric Feast, Void Warp, Daze, Sustain, and their gaze. They split the round-3 Blindness attempts between an Ogre and the boss, focused Vampiric Feast on the boss while gaining temporary HP, and healed the Count during the prolonged melee.
- **The Count behaved as a durable melee controller.** It combined Claw, Grab, Drink Blood, Dominate, fast healing, and movement. It stayed engaged with the boss while the Deros supplied control, damage, and healing.
- **Late combat awareness existed.** Damaged Ogres and the boss selected Avoiding and made genuine withdrawal moves. The boss also sought a protected position in round 9. Cover affected at least one spell target, so the environmental model participated in selection.

## Confirmed tactical defects

### 1. Control effects were coordinated by target, but not by compatibility

In round 1, a Dero cast Laughing Fit on Ogre `itKQg4eo1ZZFspS5`; immediately afterward the Count cast Dominate on that same Ogre. The rolls were 21 against DC 24 and 19 against DC 22, so the new thrall was both controlled and Slowed 1 with reactions denied. The Dero then spent actions sustaining the debuff and later cast Soothe on the controlled Ogre.

The choices are individually sensible but jointly contradictory. Dominate wants a productive thrall; Laughing Fit reduces that thrall's actions. The team board reserved a target but had no shared representation of desired and undesired conditions on that target.

### 2. Sustain did not revalidate its target

The second Laughing Fit, cast in round 6 on Ogre `Olyg9fJmnyt9BKBD`, remained in token state as ongoing cast `gc493NCUZj2XosNR` after the Count defeated that Ogre. The Dero sustained it in rounds 7, 8, 9, 10, and 11. Its final token delta still names the defeated Ogre as the ongoing target.

This wasted five actions. The earlier Laughing Fit also received a round-3 Sustain after its controlled target had stopped participating. Sustain generation currently trusts the caster's stored ongoing record without checking that the target remains undefeated, present, and affected.

### 3. Movement treated Sustain as a positional payoff

Round 11 is the clearest failure. With only the Ogre Boss alive, the Dero Strided 10 feet, Stepped 5 feet, and Sustained the stale Laughing Fit. Both movement candidates received `Affordable actions after moving: +5` because the projected follow-up was Sustain. Sustain did not require a new angle or range, and its target was already defeated.

The movement scorer therefore converted an invalid, position-independent action into a reason to move twice. The whole turn produced no effect on the living enemy.

### 4. A supported cantrip disappeared from the final-turn candidates

At the start of that round-11 Dero turn, the only living enemy was visible at roughly 50 feet. The diagnostic spell catalog marked Daze as available, and Daze has a 60-foot range, yet the decision contained movement-plus-Sustain candidates and no Daze candidate. After the first movement, the system again offered movement-plus-Sustain rather than a damaging spell.

This is a candidate-generation defect, not merely a low score. A visible, in-range, available spell never reached the competitive set.

### 5. One Dominate execution had no observable resolution

In round 8 the Count spent two actions casting Dominate on Ogre `lRPoWdErY1bzHntr`. The chat contains the spell card and AI completion report, but no Will save, degree of success, Stunned result, or Controlled effect. That Ogre then acted against the Count later in the round. The attempt ledger nevertheless recorded the Dominate attempt.

The executor treated issuing the spell as completion without verifying the required save or resulting state. The decision itself was defensible; the silent unresolved execution was not.

### 6. Withdrawal commitment broke across rounds despite available exits

The Valley had three enabled battlefield exits. In round 7 the last ordinary Ogre selected Avoiding, attacked once, then moved from approximately `(30,31)` toward the North Trail through `(30,29)` and `(29,27)`. In round 8 it abandoned that route, moved to `(30,27)` to improve a javelin lane, drew, and threw at the Count. The Count killed it before its next turn.

The fighting-withdrawal concept worked for one turn, but no persistent exit objective kept progress monotonic. A locally useful ranged sequence replaced the survival objective even though the actor had already decided the battle was lost.

## Tuning opportunities

- **Third attacks remain overused.** Ordinary Ogres completed eight turns with three Strikes, often against the Count's high AC and physical resistance. Those actions were legal, but a third MAP attack should compete against repositioning for a flank, drawing a javelin for the next turn, or committing to withdrawal. This is lower priority than the invalid Sustain and missing-spell defects.
- **Plan labels and actions can disagree.** Avoiding sometimes produced an approach for a javelin lane, while Defensive produced movement toward a stale Sustain. Plan membership currently adds score without requiring the selected sequence to achieve the plan's state transition.
- **Identical token names obscure the audit.** Chat reports should distinguish `Ogre #1`, `Ogre #2`, or include a short token identifier and current control allegiance. The raw IDs proved that the friendly-fire-looking attacks were correct, but the visible log did not.
- **The Count and Dero control package needs outcome-aware focus.** A target expected to die before its next turn should receive less value from a sustained disable. A target reserved for Dominate should normally reject action-reducing allied control unless the expected control result is uncertain or the effects serve different phases.

## Improvement plan

1. **Make effect lifecycle validation a hard legality gate.** Every Sustain candidate must resolve its source item and target, confirm the target is present and undefeated, confirm the ongoing effect still exists, and estimate a nonzero remaining benefit. Remove stale ongoing records on defeat, token deletion, combat removal, or effect removal. Add regression cases for a target dying before the caster's next turn and during the caster's current turn.
2. **Separate positional and position-independent follow-ups.** Sustain, self-buffs, and other actions without range or line requirements must not create caster movement timelines. A movement candidate receives setup value only when its destination changes the legality or expected value of the promised follow-up. Validate the entire timeline again after every primitive.
3. **Add team-level effect reservations.** Track desired outcomes per target: control allegiance, action denial, off-guard, damage-over-time, and support. Penalize hostile conditions on a controlled ally, redundant control, and disables on targets already expected to die before acting. Release reservations when a save succeeds, an effect ends, or the target is defeated.
4. **Verify spell execution outcomes.** For save spells, success requires either a resolved save/degree or an explicit manual-resolution state. Do not write a completed attempt as though the effect occurred when no roll or effect appears. An unresolved automatic cast should produce a diagnostic and pause or use a defined recovery path.
5. **Persist retreat objectives.** When Avoiding selects an exit, store that exit and route progress across turns. Continue toward it until reached, blocked, or the tactical state genuinely recovers. Permit a fighting-withdrawal attack only when it does not lose meaningful exit progress or when its expected immediate benefit exceeds a documented survival threshold.
6. **Audit spell candidate completeness before scoring.** For every visible target, record why each available supported spell was accepted or rejected. Add a test where Daze is available at 50–60 feet while another stale Sustain exists. The test must fail if the cantrip vanishes before ranking.
7. **Improve low-value third-action alternatives.** Compare a third MAP Strike against Step-to-flank, Draw, defensive movement, and active retreat. Keep the third Strike when no materially better action exists, but make its expected hit and damage explicit.
8. **Expose control and target identity in diagnostics.** Number duplicate names and show `controlled by <token>` or current effective team in AI cards. This will make future battle audits possible from chat without recovering raw token IDs.

The first four items should be implemented together: stale effects currently contaminate legality, movement, spell coverage, and team coordination. Retreat persistence is the next independent package. Third-attack tuning should follow after the planner stops spending actions on invalid state.
