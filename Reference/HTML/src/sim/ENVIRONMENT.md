# Environmental Simulation — rendering interface

Owner: Claude (`src/sim/`). Audience: ChatGPT/Codex (`src/ui/deck.ts`) and Antigravity (review).
Everything below is headless, deterministic and RNG-free. Save schema **v8**.

## 1. Proposed station layout (please confirm or adjust)

The grid, room rectangles (`ROOMS`) and vents (`VENTS`) are **unchanged** from `main`, so the
overhead renderer's room art still lines up. New: thin walls on tile edges, 20 doorways, and
furniture along each room's north row (where every room illustration puts its furniture).

```text
     0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9
    +---------------------------------------+
  0 |# # # # #|# # # # #|.|# # # #|# # # # #|
    |                                       |
  1 |i i i i i|m m m m m|.|r r r r|s s s s s|
    |                                       |
  2 |i i v i iDm m v m mD.Dr r v rDs s v s s|
    |                                       |
  3 |i i i i i|m m m m m|.|r r r r|s s s s s|
    |                                       |
  4 |i i i i i|m m m m m|.|r r r r|s s s s s|
    |----D---------D---------D---------D----|
  5 |. . . . .|# # c # # #|. . . . . . . . .|
    |----D-----                             |
  6 |# # q # #|c c c c c c|. . . . . . . . .|
    |                                       |
  7 |q q q q q|c c c c c cD. . . . . . . . .|
    |                                       |
  8 |q q v q qDc c v c c c|. . v . . . v . .|
    |                                       |
  9 |q q q q q|c c c c c c|. . . . . . . . .|
    |                                       |
 10 |q q q q q|c c c c c c|. . . . . . . . .|
    |----D---------D---------------         |
 11 |. . . . . . . . . . .|# # # #|. . . . .|
    |                                       |
 12 |. . . . . . . . . . .Dl l l lD. . . . .|
    |                                       |
 13 |. . . . . . . . . . .|l l l l|. . . . .|
    |                                       |
 14 |. . . . . . . . . . .|l l l l|. . . . .|
    |------------------------D-------------D|
 15 |# # # # #|# # # # # #|. . . .|# # # # g|
    |                                       |
 16 |k k k k k|h h h h h h|. . . .|g g g g g|
    |                                       |
 17 |k k v k kDh h v h h hD. . v .Dg g v g g|
    |                                       |
 18 |k k k k k|h h h h h h|. . . .|g g g g g|
    |                                       |
 19 |k k k k k|h h h h h h|. . . .|g g g g g|
    +---------------------------------------+
```

Legend: letter = room floor (i Infirmary, m Mess Hall, r Radio, s Storage, q Sleeping Quarters,
c Rec Room, l Lab, k Kennel, h Hangar, g Generator), `.` corridor floor, `#` furniture (not
walkable, does not block sight), `v` floor vent, `|` / `-` wall, `D` doorway.

Rules: a wall sits between two 4-adjacent tiles whenever they are in different areas (a corridor is
its own area) and no door is defined there. The map border is solid. Furniture = each room's top row
minus doorway and vent tiles.

### Doors (`DOORS` in `map.ts`, a/b = the two tiles it joins)

| id | joins | where | matches renderer? |
|---|---|---|---|
| infirmary_s | (2,4)/(2,5) | Infirmary south | yes, painted south threshold |
| infirmary_mess | (4,2)/(5,2) | Infirmary / Mess Hall side wall | new |
| mess_s | (7,4)/(7,5) | Mess Hall south into Rec Room | yes |
| mess_e, radio_w | (9,2)/(10,2), (10,2)/(11,2) | north passage between Mess and Radio | new |
| radio_s | (12,4)/(12,5) | Radio south | yes (threshold is centred on the 12/13 seam) |
| radio_storage | (14,2)/(15,2) | Radio / Storage side wall | new |
| storage_s | (17,4)/(17,5) | Storage south | yes |
| quarters_n | (2,5)/(2,6) | Sleeping Quarters **north** | needs a gap in the bunk art |
| quarters_rec | (4,8)/(5,8) | Quarters / Rec Room | new |
| quarters_s | (2,10)/(2,11) | Quarters south | yes |
| rec_s | (7,10)/(7,11) | Rec Room south | yes (threshold on the 7/8 seam) |
| rec_e | (10,7)/(11,7) | Rec Room east to concourse | new |
| lab_w, lab_e | (10,12)/(11,12), (14,12)/(15,12) | Lab sides | new |
| lab_s | (12,14)/(12,15) | Lab south | yes |
| kennel_hangar | (4,17)/(5,17) | Kennel / Hangar | new |
| hangar_e | (10,17)/(11,17) | Hangar east | new |
| generator_w | (14,17)/(15,17) | Generator west | new |
| generator_n | (19,14)/(19,15) | Generator north-east corner | needs a gap by the red lamp |

**Renderer notes:** the bottom-row rooms (Kennel, Hangar, Generator) currently get a painted south
threshold that would lead off the map; drop those. `quarters_n` and `generator_n` cut the north
furniture row. If the art can't take that, tell me and I'll move or drop them (only connectivity
tests and pinned balance numbers depend on the exact door list).

## 2. Public API (import from `src/sim`)

| call | returns | use |
|---|---|---|
| `getStationLayout()` | `{ width, height, rooms, doors, walls, furniture, vents }` | static; cache once |
| `getEnvironmentView(state)` | `EnvironmentView` (below) | every render |
| `getPlayerView(state).doors` | `Record<doorId, DoorState>` | door board |
| `getPlayerView(state).crew[i].inSight / inReach` | booleans | draw crew if `inSight`; target actions need `inReach` |
| `getDoorActions(view)` | `{ action: DoorAction, label }[]` | door buttons beside MacReady |
| `step(state, action)` | accepts `Action \| DoorAction` | `{ type: 'DOOR', doorId, op: 'OPEN'\|'CLOSE'\|'LOCK'\|'UNLOCK' }` |
| `findPath(doors, from, to)` / `nextStep` / `canStep` / `stepBlocker` | path helpers | click-to-walk previews, bump feedback |

`Action` itself is unchanged (your exhaustive `Record<Action['type'], …>` in `main.ts` still compiles);
door actions are the separate `DoorAction` type. `getAvailableActions` now lists only moves the
engine will make (walls, furniture and locked doors are excluded).

### EnvironmentView

```ts
{
  turn, powerOn,
  sightRadius,                 // 7 with power, 3 (flashlight) in a blackout
  doors: { id, name, a, b, orientation: 'NS'|'EW', state: 'OPEN'|'CLOSED'|'LOCKED'|'BROKEN' }[],
  visibleTiles: Coord[],       // MacReady's line of sight now: fog everything else
  footprints: { x, y, dir, tread: 'BOOT'|'SNOW'|'BLOOD', age, freshness /* 1..0 → opacity */ }[],
  evidence: { id, kind, x, y, turn, detail, visibleNow }[],
  events: { turn, kind, doorId?, evidenceId?, pos?, actorId?, message }[],
}
```

- **Doors:** `OPEN` walk + see through; `CLOSED` walk through (swings shut behind you), blocks sight;
  `LOCKED` blocks both; `BROKEN` smashed by an exposed Thing, permanently open. All start `CLOSED`.
- **Visibility:** your whole current room, plus anything within `sightRadius` that a ray reaches without
  crossing a wall or a closed/locked door. Crew are `inSight` exactly when on such a tile (or in reach).
- **Footprints:** only those on visible tiles; they last 8 turns. `SNOW` = in/just out of Kennel or
  Hangar; `BLOOD` = walker is wounded. `dir` is the heading when they stepped on the tile.
- **Evidence kinds:** `BLOOD` (someone hurt here, 40 turns), `BODY` (permanent), `VENT_DISTURBED`
  (someone came out of this vent, 8 turns), `TAMPERING` (sabotage, permanent), `BROKEN_DOOR`.
  Only items MacReady has found are listed; `visibleNow` false = remembered.
- **Events kinds:** `DOOR_OPENED / CLOSED / LOCKED / UNLOCKED / BROKEN / BLOCKED`, `EVIDENCE_FOUND`.
  These are **not** `SimEvent`s (your exhaustive event records are untouched); show them in the log
  or as world FX.

### Guarantees (tested in `tests/sim/environment.test.ts`)

- No view ever says who made a footprint or caused evidence; `actorId` on an event appears only when
  MacReady could see the actor. Swapping which crew are infected leaves the environment view identical.
- Silent assimilation leaves no evidence. Nothing here reads `infected` or touches the RNG.

## 3. Crew movement

NPCs and the bots walk shortest paths (cached distance fields, ties N/E/S/W) around walls and
furniture. A locked door on the way costs the walker a turn: humans and hidden Things unlock it,
exposed Things smash it. Every walkable tile reaches every room centre; nobody can be trapped.

## 4. Environmental Forensics (save v9)

Physical traces now feed the forensics layer, from MacReady's point of view only.

| PlayerView field | type | use |
|---|---|---|
| `crew[i].physicalClues` | `PhysicalClue[]` | `{ turn, crewId, kind, room, placedTurn, placedRoom, evidenceId, detail }`; kinds `SNOW_TRACKS`, `BLOOD_TRAIL`, `VENT_EXIT`, `TAMPERING_SCENE` |
| `crew[i].contradictions[].kind` | adds `'PHYSICAL'` | a statement a trace disproves |
| `evidence` | `EvidenceView[]` | found evidence, same as `getEnvironmentView().evidence` |
| `tracks` | `TrackView[]` | visible prints `{ x, y, dir, tread, age, mine }`; `mine` = MacReady's own boots |

`buildEvidenceReceipt` adds two kinds: `PHYSICAL` (severity 2, vent exit or alone over fresh
sabotage, +25) and `TRACKS` (severity 0, snowy/bloody tracks, neutral). Clues also appear in
the log as `OBSERVE` entries about the crew member; physical contradictions as `CONTRADICTION`.
No `Action`, `SimEvent` or `EndReason` member was added.
