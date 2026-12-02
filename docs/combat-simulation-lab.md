# Headless combat simulation lab

The lab and Foundry use the same combat-skill candidate builder and tactical plans. Scenario actors can declare `level`, `skills`, `languages`, `freeHand`, `caster`, and condition/immunity facts. The virtual resolver models Demoralize, Feint, Grapple, Trip, and Disarm, including MAP and enough condition lifecycle to expose repeated or redundant choices in the replay. See [combat-skill-actions.md](./combat-skill-actions.md) for the shared policy and current boundaries.

The combat lab runs the production decision hierarchy without Foundry, PIXI, canvas state, or a browser. It turns a compact ASCII battlefield into the same serializable state consumed by `planCreatureDecision`, executes the selected primitive, then rebuilds the state for the next action. This catches multi-action and multi-turn failures that isolated candidate tests cannot show.

Run every documented scenario:

```powershell
npm run simulate
```

Run one scenario and print its complete Markdown trace:

```powershell
npm run simulate -- ranged-closes-before-bad-shot --print
```

Run only the combat-lab tests:

```powershell
npm run test:combat
```

Open the standalone browser viewer:

```powershell
npm run view:combat
```

Then open `http://127.0.0.1:4173/`. The page does not load Foundry. It runs the planner in a dedicated Web Worker and replays the finished simulation one decision at a time.

Use **Decision tree** in the replay header, or open `http://127.0.0.1:4173/web/combat-lab/tree.html`, to inspect the actual planning trace for any recorded decision. Select a decision by round, actor and chosen action. `planning-trace@3` displays the causal reduction from battlefield evidence through active scenarios, team objective, actor assignment and role bids, legality, surviving methods, timing, unique merged actions, competitive choice and outcome. When several methods produce the same action, their branches converge on one action node. It creates an activity layer only for a real multi-action activity. Full observations, engagement relations, reservations and budgets remain inspectable in node details without appearing as unconnected causal branches. Click a node for its recorded data; drag to pan; use the wheel to zoom. The toolbar can fit the graph, reveal genuinely pruned or rejected branches and score terms, search nodes, and download PNG or JSON. See the [saved-tree audit](decision-graph-audit-2026-11-26.md) for the reason behind the bounded structure and the [tactical scenario runtime](tactical-scenario-runtime.md) for the new layers.

Reports are written to `.scratch/combat-lab/`. The normal test command also runs these scenarios and prints each report path as TAP diagnostics.

## Scenario format

Scenarios live in `src/simulation/scenarios.mjs`. Their map uses one character per grid square:

- `#` is a solid wall or blocked square.
- `+` is cover.
- `?` is an obscuring square. A targeting ray through it applies a DC 5 concealment flat check.
- `~` is difficult terrain.
- `^` is hazardous terrain.
- `>` is a battlefield exit. A retreating creature routes to it and, while standing there, can spend 1 action to leave the encounter.
- `.` is an open square.
- Any other character is an actor marker referenced by `marker`.

Actors declare team, HP, AC, Speed, reach, and one or more melee or ranged Strikes. A reload weapon also declares `reload` (its action cost), `ammunition`, and optional `loaded` state. The virtual adapter persists that state across actions and turns: a shot spends one piece of ammunition and unloads the weapon even when concealment prevents the attack from affecting its target, and another shot is illegal until the actor chooses Reload. The planner values Reload by the ranged attack it prepares instead of treating it as a creature-specific script.

Actors can declare `role: "melee"` or `role: "ranged"` to identify their primary doctrine when they carry a backup weapon of the other type. A ranged scout carrying a shortsword consequently remains a ranged unit until the situation makes its backup necessary; a melee bruiser carrying javelins can Charge instead of treating a remote throw as its primary plan.

The virtual adapter derives legal movement destinations, PF2e alternating-diagonal costs, line of sight, cover, range increments, MAP, threat exposure, and hazard cost. Allies can be crossed but cannot share a destination; enemies and walls block movement; defeated actors no longer occupy a square.

Battlefield exits are explicit tactical goals rather than implicit map edges. The Avoiding plan continues toward a reachable `>` even after ordinary weapon exposure becomes safe. Once the actor occupies that square, **Escape battlefield** costs 1 action, removes it from the active encounter, and records it as escaped rather than killed. This models an actual withdrawal route and lets simulations distinguish survival by retreat from defeat.

The saved `simulations/ogres-vs-kobolds.json` fixture starts two ogres and two kobold scouts 24 squares apart. It contains six cover features and two obscuring features, each no larger than two squares. Run its text report with `npm run simulate -- simulations/ogres-vs-kobolds.json --print`.

The browser scenario list also includes `simulations/six-ogres-vs-six-kobolds.json`: a 60×60-square, 300×300-foot battlefield for six ogres and six kobold scouts. Its broken ruin walls retain multiple crossings, while twelve cover sources, six fog patches, four rubble fields and four hazardous pit clusters create distinct lanes. The compact browser rendering keeps the complete sixty-column map visible. In this headless scenario, `^` pit cells use hazardous-terrain damage; falling, Climb and Leap are outside the lab's current resolver scope.

Each action report records the selected tactical plan, plan reason, objective, chosen primitive, score layer, score terms, five leading alternatives, representative rejections, resolution, and the production planning DAG. Automatic findings identify no-progress rounds, early end turns, avoidable penalized shots, invalid execution, hazard entry, and two-cell movement cycles.

The planning DAG begins with a battlefield assessment. It records primary role, enemy range composition, distance band, nearby protection, numerical advantage, losses, close pressure, formation spread, and friendly/enemy AOE clustering before comparing tactical plans. Charge is a component-backed plan: a healthy melee-primary actor keeps near-maximal, safe Strides toward a distant foe rather than taking short Steps or extreme-range desperation shots.

The battlefield-state architecture from [the tactical scenario research](tactical-scenarios-and-battlefield-state-research-2026-11-26.md) now runs in both the lab and Foundry. Confidence-rated evidence feeds multi-label scenario hypotheses and a team board with frontline, objectives, role bids, assignments, lane reservations, and target engagement budgets. The implemented contracts, policies, and remaining scenario modules are documented in [Tactical scenario runtime](tactical-scenario-runtime.md).

Live Foundry audits test the same hierarchy against PF2e execution, token deltas, spell outcomes, and region behavior that the headless lab intentionally omits. The [2026-12-02 Arena audit](battle-analysis-2026-12-02.md) records a complete 11-round caster-versus-ogre fight and identifies effect-lifecycle, Sustain, spell-completeness, and retreat-commitment gaps for the next regression scenarios.

Ranged skulks use two explicit phases. Before melee pressure arrives, **Opening ambush** routes them toward cover or concealment that can support a ranged lane, performs Hide, and consumes that advantage on an off-guard attack with precision damage. Once a melee enemy can approach within roughly one turn, **Kiting** generates actual Step or Stride destinations rather than acting as a label: the destination must increase separation, retain line of sight and line of effect, and leave a ranged weapon geometrically usable. It also values cover, concealment, and escaping one-turn pursuit. A normal Stride breaks the lab's Hidden state; only supported stealth movement may preserve it.

## Scope

The lab is deterministic and intentionally smaller than the PF2e system. It models the parts needed to test planning continuity: square-grid navigation, visibility, cover, terrain, ordinary Strikes, opening Hide attacks, off-guard precision, kiting, reload weapons and ammunition, action budgets, damage, defeat, and multiple teams. Multi-goal reverse distance fields preserve wall, occupancy and alternating-diagonal routing while avoiding a separate full path search for every candidate destination on large maps. Foundry remains the integration owner for native rolls, item consumption beyond the declared virtual ammunition, effects, reactions, spell templates, token sizes, elevation, and module interoperability. New virtual resolvers can be added as those behaviors receive multi-turn regression scenarios.
