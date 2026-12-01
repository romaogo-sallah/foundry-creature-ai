# Battlefield exits

The Movement module adds a **Battlefield exit** Region behavior. Draw a Region over a doorway, road, map edge, portal, or other valid withdrawal point, select the Region controls, and click **Battlefield exits**. The Region remains ordinary passable terrain.

A creature is inside an exit when the center of its token is within the enabled Region at the token's current level and elevation. On that creature's active combat turn, select it and click **Escape battlefield (1 action)** in the Token controls. The action:

1. costs 1 action by table convention;
2. records `flags.foundry-creature-ai.escapedBattlefield` for the current combat;
3. marks the combatant defeated for encounter administration;
4. hides its token without deleting the actor or token; and
5. posts an escape message to chat.

The defeated marker means initiative skips the escaped combatant and victory checks no longer treat it as an active opponent. The separate escape flag distinguishes withdrawal from death. Resetting a selected actor to its prototype clears this combat-scoped flag and restores the normal defeated state; reveal the token when returning it to play.

Creature AI sees enabled exit Regions as route goals. The **Avoiding** tactic continues toward a reachable exit even after the current square is safe from immediate weapon exposure. A group whose morale is broken uses the same exit distance instead of an arbitrary scene edge. When the creature reaches the Region, **Escape battlefield** has priority and spends the required action. Reactions, hazardous terrain, walls, pits, occupancy, movement costs, and the creature's actual Speed remain part of the route.

The public manual API is:

```js
const exits = game.modules.get('pf2e-tactical-movement').api.exits;
await exits.configure(region, { enabled: true });
await exits.use(token); // active turn, token center inside an enabled exit
```

In the headless combat lab, `>` marks an escape square. Escaped actors retain their HP in the report and receive `escaped: true`, but leave the living encounter roster.
