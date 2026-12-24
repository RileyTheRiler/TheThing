# Claude Notes — Systems & Simulation (`src/sim/`, `tests/sim/`)

Durable lessons and conventions for *The Sick Rose* simulation work. Only Claude edits this file.

## Hard Constraints
- `src/sim/` must remain 100% headless TypeScript (`tsc -p tsconfig.sim.json --noEmit` enforces zero DOM/browser imports) and deterministic via `SeededRng` only.
- `PlayerView` (`src/sim/perception.ts`) must stay strictly spoiler-free: never leak `isInfected`, assimilation internals, or hidden adversary state.
- Any persisted state change requires bumping the save schema version in `src/sim/save.ts` and preserving clean migrations from v1 through the latest version (currently **v10**: v8 added `environment`, v9 added `forensics.physical`, v10 added `social.checkIns`).
- Whenever a simulation change shifts Monte Carlo win rates, update `PINNED_WINS` in `tests/sim/monte_carlo.test.ts` and flag the new numbers in your handoff so Antigravity updates the baseline table in `NOW.md`.
- Delete scratch folders (e.g., `tests/sim/_tmp/`) before committing.
- Zero-spend rule: never add paid API keys, paid LLM/media endpoints, or network calls.

## Workspace and Storage Policy (permanent, from Riley, 2026-12-24)
- Mirrors `AGENTS.md`, which wins if the two ever differ.
- **Google Drive** is primary storage for documents, assets, exports, builds, backups and project resources. **GitHub** is authoritative for code, branches, PRs and history.
- Work from those cloud locations. Prefer cloud environments, remote execution and GitHub Actions for builds and tests.
- Never create local repos, duplicate folders, downloads, builds, dependencies, caches or temp files on Riley's PC without explicit approval. First say why it is needed and estimate the disk space.
- Never delete existing local files without explicit permission. Riley is managing the migration.
- The policy changes where work runs, not what must pass: ownership boundaries, architecture rules and verification requirements still apply. Report a check that is waiting on local storage approval as pending, not passed.

## Environmental Forensics (save v9)
- Physical clues (`recordPhysicalClues` in `forensics.ts`) read only what MacReady can see: who stands where, the single fresh print under someone standing alone (tread + heading), and fresh vent/tampering evidence on their tile. Never `infected`, never a print's `makerId` (except `TrackView.mine`, his own boots).
- Soundness rests on "every NPC moves at most one step per turn" and "humans never vent". If either changes, revisit the clue rules: a truthful human must never get a PHYSICAL contradiction (tested over 120 fair-bot games).
- Following everyone's footprints cost the fair bot ~4 win points (it walks into isolation); it is opt-in (`BotOptions.trails`). Fresh vent/tampering/blood evidence leads are on by default.
- Clue weight 40 let the random bot solo-restrain the last Thing early and stall to TURN_LIMIT; keep VENT_EXIT/TAMPERING_SCENE below `SOLO_RESTRAIN_EVIDENCE - EVIDENCE_UNTESTED_BASE` (now 25).
- New events reuse existing types (clues are `OBSERVE`, physical contradictions are `CONTRADICTION`) so the UI's exhaustive records still compile. Door tactics go through `chooseFairBotStep` (returns `PlayerAction`); `chooseFairBotAction` still returns `Action`.

## M12 Room Check-ins (save v10)
- `updateCheckIns` (`social.ts`, called from `updateSocial`) lets two free voters in the same room (not corridor/vent/ropes) talk once per `CHECKIN_WINDOW` (12) turns, keyed `checkInKey` in CREW_IDS order. RNG-free and never reads `infected`.
- Each side gives up `CHECKIN_SWAY` (1/4, truncated) of their disagreement about every third party, MacReady included, so it is sum-preserving: it spreads suspicion without changing the crew's overall opinion or the mutiny average. Rapport +2, only at trust >= RESTRAIN_TRUST, capped at 70.
- Emits one `OBSERVE` event (actor/target = the pair); perception shows it only when MacReady sees them. Tests that pin exact trust deltas must pre-fill `checkIns` (see `staged` in social.test.ts).
- Balance: social modes only, -2 to +1 wins per 1,000. MacReady never checks in.

## Transfer Contracts, Observer Boundary and Save Recovery (save stays v10)
- `topology.ts` is computed from `map.ts`. `contracts.ts` (events, triggers, actor order, directed trust) is ground truth and private. `observe()` in `observer.ts` is the only bundle meant for shells; evidence records are built from the two public views, never `SimState`.
- Evidence ids in `PlayerView`, `EnvironmentView` and physical clues are discovery numbers from `publicEvidenceId` (1, 2, 3...). Engine ids count unseen events, so gaps leaked them. Saves and `contracts.ts` keep engine ids; never mix the two.
- `SaveSlot` keeps two generations in GameKit's `SaveSlot` text format. It guards against damage, not cheating: the hash has no secret. An intact save this version cannot read throws instead of loading the older one. Not wired into the UI yet.
- `deserializeState` caps turns at `MAX_SAVED_TURNS`: before that, a pre-v5 save with a huge turn hung the storm catch-up. Unsafe integers are rejected everywhere.
- Test fixtures (Vitest and Playwright) stage dead crew with HP left and `restrained` turns in the future, so the loader must accept both. Run Playwright after tightening `save.ts`.
- Porting: `new SeededRng(0)` starts from a substitute seed; GameKit's `Mulberry32` does not. Restoring a state of 0 goes through the same substitution each turn.

## Unity Phase 2 Parity (`Rose.Simulation`, `Unity/Reference`)
- M17 silently ignores an action type it does not know: the turn passes like a wait. Capture commands must go through `action()` in `capture.mjs`, which throws on unknown text and checks that the encoding round-trips. `{type:'OBSERVE:garry'}` once looked like a rejected observation.
- OBSERVE: 2d6+1 against 8, with dice drawn only if the target is alive and in reach. A failed roll is accepted and logs nothing, so measure acceptance by the dice, not the log. Breath is checked at or below 0°C whether or not the roll passed. A passed roll on a Thing draws once more for the slip.
- M17's hidden `suspicion` feeds only the bots and balance tools, so the C# port leaves it out.
- To compare one player command alone, set the turn limit to the next turn. The game ends after the player phase and the crew never act.
- Run.ps1 works on Linux with `-Mono <folder>`: link `bin/mono.exe` to Mono and put Roslyn's `net472` files in `lib/mono/4.5`. It needs Node 26 and the pinned commit from `codex/m17-open-stride`.
- Balance fact, unchanged in the port: a passed observation (58%) names a Thing with no false results.

## Live Session (`ClassicSession`)
- Add log lines with `Note(type, message, subject, source)`. `Discover()` turns them into public events at the end of the turn, so never write to `history` directly. `subject` must be someone MacReady can identify.
- Evidence is discovered from where he stands at the end of the turn, as in M17, not when the mark is made.
- When a command gains a complete handler, add it to `Choices()`. Until then it stays in the reference offers only.
- Change `Format` in `ClassicSession` when a rule change makes old command lists replay differently.
- `Perception.ClaimedTurn` may only repeat a date the caption gives. A `SCENE` finding knows the age of the trace but does not say it, so it stays null. `CheckClaims` in `Runner.cs` compares every claim with the words. New dated dialogue needs `claimed:` on its `Put` or `Note`.

## Questioning (`Questioning.cs`)
- Order of draws: 2d6, which turn, then for a lie the room, whether to name someone, and whom, then the opener, then a slip on a 12. Humans never lie. A Thing lies only when it was alone, in a corridor or the Generator, or had attacked or sabotaged that turn (`acts`, private).
- `whereabouts` holds the truth for 12 turns, and a question reaches back 5. Contradictions use only MacReady's own room that turn, earlier statements and clues he watched. An innocent person can still be named in someone else's dispute.
- Clues are read at the end of the turn, before check-ins, and checked against statements already made.
- To find the next parity gap, play random M17 games in C# and group them by first difference. In 1,450 games none began with a question, contradiction or clue.

## Station Systems (`Cold`, `Repair` in `WatchEvents.cs`)
- `Cold` burns fuel first, so a tank that runs dry chills the station the same turn. All cold warnings come before any harm. A storm takes a degree off warming after the cap at 8°C, not before.
- The gauges (`fuelGauge`, `drumCount`, `radioCheck`) hold what MacReady last read. Never put `fuel`, `drums` or `radio` in a public frame. Offers may read them only in the room that has the gauge.
- A restart by hand is the only command here that draws dice. Trying an empty tank is accepted and draws none.
- Doors have four states. Only an exposed Thing makes one `BROKEN`, in `Force`. It never changes back, and its evidence never fades.
- When a rule change affects few old saves, `Resume` can accept the earlier format and refuse only watches the change touches, as `Smashed` does.

## Blood Tests, Accusations and Restraints (`Accusations.cs`)
- `CoolWire` runs after every command, even a refused one, and even when MacReady has just died. `SettleTrust` runs last, after clues, and only if the watch is still on. It judges who saw an attack by where people stand at the end of the turn.
- `trust` is private. Only the average toward MacReady shows, as `crewMood`. Check-ins now move it, but never by reading infection.
- A blood test discards all evidence up to that turn. Doubt then grows by 2 a turn to 40.
- An innocent attacked by MacReady raises paranoia by 20 and a hidden Thing does not. M17 shows paranoia, so its number gives the answer away. `Frame` does not carry it. Keep it that way.
- A lunge during a test leaves no blood and no body, as in M17.
- The save format stayed at `/4` because old command lists replay the same. 200 watches saved by the previous build resumed unchanged.

## Living Crew (`Inquiries.cs`)
- Everything is behind `living`. Classic must never draw dice or log differently because of it.
- Crew act on `glimpses`, never on a true position they cannot see. Keep it that way for any new behavior.
- A Thing must copy each new crew habit while watched (`Pretend`), or the habit proves someone is human.
- Reports from one person must never be conclusive. About six ambushes a watch fail against crew who live to name the attacker, so the Thing accuses them back.
- Two participants on an event mean conflicting accounts to Codex's investigation screen. Name one person otherwise.
- Count survivors and loose Things as well as wins. Crew who tie people up (`Charges.cs`) first cut wins by a third, because a station holding every Thing until the turn limit scored as a draw.
- About a quarter of the people the crew tie up are innocent.
- `glimpses` are erased by an empty room. `met` (`Searches.cs`) is not, and can be passed on by word of mouth.
- Bump `rose-living` when a rule changes. Classic saves stay on their own format.

## Asking About an Earlier Statement (`Claims.cs`)
- Living watches only. `Frame.Claims` holds a `ClaimOffer` for every dated line whose speaker is in reach: `Event` (its number), `Speaker`, `ClaimedTurn` and `Action` (`ASK_ABOUT:fuchs:6`), which goes to `Prepare` unchanged. They stay out of `Frame.Actions`, because the Shell lists every entry there as a button.
- The speaker answers, never someone only named in the quote. The one entry with `ReplyTo` equal to `Event` is the reply. Source MacReady is a refusal, the speaker with a `ClaimedTurn` is an answer, the speaker without one no longer knows.
- Same roll, cost and slip as `INTERROGATE`. `Step` returns false without a turn for an `ASK_ABOUT` that is not on offer, unlike M17's commands.
- A repeated story draws no new contradiction and nobody weighs it twice. Otherwise asking again would build evidence from one lie.
- A Thing keeps to a story once told. If asking rolled a new lie each time, two questions would find it out.
- `metFrom` records who passed on a last sighting and who saw it. Copy it wherever `met` is copied. Keep both names in the answer.
- The save stays `rose-living/4`, because older command lists replay the same. Older builds refuse a save that holds `ASK_ABOUT`.

## Everyone's Records (`Minds.cs`)
- `minds[0]` is MacReady and is always there. The rest exist only after `RecordEveryone`. Sight, memory, clues and contradictions take the observer as a parameter, so never write a MacReady-only copy.
- `Note` writes MacReady's log, which must match M17. Any new event needs a crew side too: `Show` or `CrewSee` for what is seen, `CrewHear` for what is said, `CrewTold` or `CrewAll` for station news, `CrewDo` for something only the person knows. `Runner.Records` cannot notice a missing one.
- Never copy MacReady's caption to the crew without reading it. His hold dice, gauge readings, drum counts and what he concluded from a look.
- Records must not draw dice or be read by any rule in Classic or living watches.

## Automatic MacReady (`Autopilot.cs`)
- It matches M17's `chooseFairBotStep` with `fair`, `social` and `rescue`. Ties keep crew order, so sort with `OrderBy`, never `Array.Sort`.
- He never locked a door in about 90,000 mostly random M17 watches, so staged rows cover that rule.
- Read only `minds[0]`, his sight and common knowledge. `CheckPrivacy` compares his choice as well as his view when hidden state changes.
- `Worry` (living reports) must stay equal to `EvidenceScore` in Classic. Accusations use `EvidenceScore`, because that is what the dice use.

## One night as Palmer (`Night.cs`, `AlienSession.cs`)
- Every night rule sits behind `Night` or `Posing(i)`. M17 rows and the 600-watch comparison must not move when it changes.
- Palmer is skipped wherever the crew act or speak for themselves. A new crew behaviour must skip him too.
- `Topic` can roll a die, so call it once per question. Calling it inside a lambda broke a night.
- `CheckPrivacy` covers MacReady. `NightPrivacy` covers Palmer, including the forecast and last known positions.
- Playing styles live in `Unity/Reference/Nights.cs`. They read only the session, so they measure what a player could do.
- Captions made with `Put` reach a frame at the end of the turn, so a staged question needs one more command before it shows.
- Tune with 300 nights a style. Two settings can differ by 20 wins from luck alone. Late takeovers meant almost no questions about guilty turns, so when Norris is found matters more than how often MacReady asks.
- Codex's screen reads the night's captions. Changing one is a contract change.
- Palmer answers a turn after he is asked, so anything the answer needs must outlive the end of that turn. `Forget` keeps the ledger entry for him.
- `Mark` renews an old trace in place. Use the number it returns, never `marks.Count-1`.
- The night goes on without MacReady, unlike every other watch. Check each rule about him for `hp[0]==0` and `mutiny`.

## Endings (`Finish` in `WatchEvents.cs`)
- `Finish` runs after MacReady acts, after each crew member and after the cold. The first match wins, in M17's order. An early end skips the rest of the crew, the cold, the whereabouts record and check-ins. Marks and clues still settle.
- A tied-up Thing does not spoil the landing. Mutiny is checked between the landing and the freeze.
- Reports about other people use what MacReady can see at the end of the turn. Write them with `Witnessed`, which drops the ones he missed. `Note` is for what he always learns.

## Verification Before Handoff
1. `npm run typecheck`
2. `npm test`
3. `node scripts/check-zero-spend.mjs`

## Backlog Ideas (Adapted from Studio GameKit)
- **Scripted group summon ("Rec Room / Blood Test Gathering"):** Optional high-tension action that calls living crew toward a focal room (e.g., Rec Room or Lab) for a group blood test or council, with clear compliance/refusal signals feeding suspicion. Needs a new `Action` type, so it must land together with Codex's update to the exhaustive Record over `Action['type']` in `src/ui/main.ts`.
