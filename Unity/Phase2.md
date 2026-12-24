# Phase 2 · M17 turn reference
The main branch includes the M20 C# checkpoint from b123fe1. Phase 2 is independent of the pending five-player trial. Preserve the Field rehearsal. Real-time changes and Phase 3 remain out of scope.

1. Freeze versioned offline M17 observations. Require matching unsigned draws, zero restore, dice, shuffle and independent weather progression.
2. Replay ordered inputs in Rose.Simulation and stop at first difference in acceptance, turn, public view, ordered offers or outcome. Require identical resumed and uninterrupted paths and safe rejection of incompatible saves.
3. Sweep the grid, both sides of every threshold, vents, reach, sight and memory. Require hidden-state twins to project identical public data.
4. Extend through testimony, rescue and watch endings. Require complete step comparisons and two clean Unity verification cycles before declaring parity.

## Local reproduction

From the repository root run `./Unity/Reference/Run.ps1 -Capture` using PowerShell 7, Node 26 and Unity 6000.7.0f1. Omit -Capture to replay the frozen local trace. No checkout, browser runtime, package restore or network access is required. The loader reads TypeScript directly from local Git object c82f6cf1c7b0013d400a42362a61362108bc55d3. It rejects a changed digest before replacing the v8 fixture. Pass `-Mono <MonoBleedingEdge folder>` when the Editor is installed elsewhere. The folder needs `bin/mono.exe` and `lib/mono/4.5/csc.exe`.

Keep Artifacts/Reference private. It contains M17 v10 setup saves, random states, observations and development journals. Only static geometry and headless simulation code live in Assets. The Mono runner builds the same Rose.Simulation sources as Unity. Field still uses its existing rehearsal. The reference rules have no clock, device, file or Unity dependencies.

## Strict replay

The driver receives the seed, setup, turn limit and ordered commands. The first snapshot and every subsequent public view are compared in full, including ordered action objects, targets, labels, door options, turn, end reason and detail. The checker derives availability from the prior offers independently of the action result. Both random stream states must agree after each input. A failed vent roll is an accepted attempt. An invalid link is rejected. Both cost a turn while a post-ending command changes nothing.

| M17 scenario | Seed | Inputs | What matched |
| --- | ---: | ---: | --- |
| Grid | 1 | 10 | Ordered vent offers, south door lock, blocked step, unlock, open, cross, turn limit and post-end input |
| Testimony | 1 | 2 | Opening question to Garry, dated reply, companion and next turn |
| Radio setup | 1 | 31 | Relocate to radio and refresh perception, call rescue, combat, reports, human victory on turn 18 before landing, then ignored inputs |
| Snag | 1 | 3 | Failed vent roll then an unlinked destination |
| Crawl | 2 | 3 | Blackout, vent travel to Sleeping Quarters, disturbed grate and exit on foot |
| Wait through cold | 1 | 32 | Sabotage, crew check-ins, ambush, combat, tracks, exposure, blizzard, warning and MacReady death |
| Observe | 1 | 7 | First and repeated look at Garry, an unseen target, MacReady, an unknown name, the last turn and post-end input |
| Scrutiny | 61 | 27 | Observation after questioning and movement, five targets, blackout, breath in the cold, missing breath and slips |
| Exposed | 205 | 21 | Targets already exposed, which M17 accepts without offering, plus breath and rejected targets |
| Lies | 7 | 35 | Refusals, repeated questions, a lie MacReady can disprove, a blood trail that breaks an account, slips |
| Accounts | 1444 | 45 | Starts in the corridor by the Hangar. Changed stories, two people who disagree, snowy tracks |
| Traces | 197 | 7 | Starts by the Generator. Someone alone over fresh sabotage who later claims to have been elsewhere |
| Grate | 1060 | 6 | Starts in the corridor by the Hangar. A vent exit that contradicts an account |
| Taken | 178 | 19 | Questions two people until one takes MacReady over, then a post-end input |
| Frozen | 1097 | 19 | The station reaches -45°C and the watch ends, then a post-end input |
| Killed | 16 | 13 | A vent crawl, then Norris kills MacReady partway through the crew's turn, then a post-end input |
| Landing | 17 | 23 | Starts at the radio. The helicopter lands with a Thing still loose, then a post-end input |
| Blackout | 3621 | 25 | Power returns out of sight, two failed restarts then a good one, a crew member shaking in the cold, a post-end input |
| Drum | 3280 | 63 | Fetching a drum, a second one refused, a check-in seen through a doorway, a restart by Palmer, refuelling |
| Runner | 4091 | 25 | A death reported by runner, another found at the head count, two deaths by cold on one turn, then a post-end input |
| Topup | 2061 | 55 | Palmer restores power and refuels a low tank in front of MacReady |
| Dry | 645 | 107 | Starts in the Generator. Low fuel, an empty tank, a dry restart, a drum from Storage and a restart |
| Infirmary | 4040 | 22 | Readings in the Infirmary, which is a degree warmer, until the station freezes |
| Refusals | 1 | 17 | Blood tests, accusations, attacks and releases with nobody there, no test and nobody tied up |
| Needle | 1902 | 25 | A positive test, a second wire heated over a break, a lunge that kills MacReady, then a post-end input |
| Cooling | 2229 | 39 | A wire that cools, repeat tests, accusing someone just cleared, tying up and releasing Fuchs |
| Ropes | 2716 | 12 | Copper is tied up in front of a witness, exposed by the wire and out of his ropes |
| Alone | 8781 | 20 | Copper is tied up, cut loose, tied up again on evidence with nobody watching, and tested |
| Mutiny | 1808 | 9 | A warning, then the crew tie MacReady up, then a post-end input |
| Rescued | 1564 | 31 | The helicopter lands with the last living Thing tied up, then a post-end input |
| Radio | 20005 | 23 | The radio is found wrecked. A failed repair, a good one, a refused third, then a call for rescue |
| Smashed | 20194 | 13 | An exposed Thing breaks through a locked door, which can no longer be shut, locked or opened |

M17 reloads a v10 save at each boundary. C# compares uninterrupted play with an in-memory copy and a versioned disk command journal reconstructed after every step. Invalid journal versions are rejected and earlier checkpoints retained. Isolated C# tests vary unexposed infection flags, stream states, what the crew think of each other, unread gauges and unseen living crew health separately. M17 also checks hidden-state twins. These checks cover the sampled states.

Fixture v9 adds rows for MacReady playing himself and leaves everything in v8 identical. Fixture v8 added the last two scenarios and left everything in v7 identical. Fixture v7 added the seven before them and 1,920 accusation rows, and leaves every v6 row and scenario identical. Fixture v6 added the six before them. Fixture v5 added another four. Fixture v4 added another four and 1,536 questioning rows. The first nine scenarios are identical to v3. In 32 of the older testimony rows, companions are now named in crew order, as they are in play.

The 9,416 comparison rows include 2,859 for MacReady playing himself, 1,920 accusations (48 streams, eight levels of evidence or earlier blood test, five sets of witnesses), 1,536 questions (128 streams, human or Thing, six questions each to Garry and Blair about the same few turns), 1,206 isolated observations (128 streams with either infection state at four temperatures, then reach, walls, exposed and dead targets), 492 random and weather probes, 400 grid origins with reach and sight masks, 10 grid steps, 160 door operations, 4 sightings, 129 testimony cases, 124 radio and landing probes, and 576 vent pairs across four seeds. Landing probes supply the loose-infection predicate. The 789 strict frames overlap these component checks.

## Live session

`Rose.Simulation.ClassicSession` implements `Rose.Public.ISession` over the classic watch. The [Classic watch](README.md#classic-watch) reads these public frames into its paused journal. The Field Rec Room keeps its own rehearsal captions.

```csharp
var session = new ClassicSession(seed, maxTurns: 120);
Frame frame = session.Read();
bool ok = session.TrySubmit(session.Prepare("OBSERVE:garry"), out string rejection);
string saved = session.Save();
session = ClassicSession.Resume(saved);
```

- Each entry of `Frame.Actions` is the command ID, then a colon and target where there is one: `MOVE:N`, `VENT_MOVE:v_cw`, `OPEN:rec_s`, `CLOSE:`, `LOCK:`, `UNLOCK:`, `OBSERVE:garry`, `INTERROGATE:garry`, `BLOOD_TEST_START:garry`, `BLOOD_TEST_HEAT`, `BLOOD_TEST_APPLY`, `ACCUSE:garry`, `RELEASE:garry`, `ATTACK:garry`, `REPAIR_GENERATOR`, `REFUEL`, `FETCH_FUEL`, `REPAIR_RADIO`, `CALL_RESCUE`, `WAIT`. `Prepare` adds the current `Tick` and `NextSequence`.
- An accepted command spends one turn. A refused one changes nothing, unlike M17, where an unavailable command costs the turn. Every unavailable command gets the same reason, so a refusal gives nothing away.
- `Frame.Events` is MacReady's whole history on every read. It only grows and is numbered from 1 in discovery order. Times are turns. Physical evidence appears when he first sees it, so `Occurred` can be earlier than `Observed`. Evidence renewed out of his sight is not reported until he sees it again.
- `INTERROGATE` is offered every turn for anyone in reach, exposed or not. One question can add several events: the answer, then any contradictions and slip. A refusal is an event too.
- A blood test takes several turns. `BLOOD_TEST_START` draws the sample, `BLOOD_TEST_HEAT` is offered until the wire reaches 90°C, then `BLOOD_TEST_APPLY` gives a certain answer. The wire cools by 10°C on any turn spent on something else, which can bring `BLOOD_TEST_HEAT` back. The person being tested stays put. Moving out of reach abandons the test. Neither cooling nor abandoning adds an event, so watch the offers. A positive result exposes a Thing, which may strike at once.
- `ACCUSE` is a roll helped by evidence. If witnesses are convinced the person may be tied up. Alone, MacReady needs strong evidence. A failed accusation costs him the crew's trust. Someone tied up does nothing until `RELEASE`, which then replaces `ACCUSE`. An exposed Thing tears free.
- `ATTACK` is offered against anyone in reach. Attacking someone not exposed costs trust. When trust runs low a warning appears, and below the limit the crew tie MacReady up and the watch ends.
- `REPAIR_RADIO` is offered in the Radio Room while the radio is wrecked. It can fail, which is an event.
- An exposed Thing smashes a locked door instead of unlocking it. The door stays open for good and loses its actions. The wreckage is an event once MacReady sees it.
- `FETCH_FUEL` is offered in Storage while drums remain and his hands are free, `REFUEL` in the Generator while he carries one, and `REPAIR_GENERATOR` there while the power is out and the tank is not empty. A restart can fail, which is an event. The tank starts at 70, burns 1 a turn while the power is on, and warns at 15. An empty tank cuts the power, and nobody can restart it before it is refuelled.
- Everyone hears the power return, but only those he sees are named. He is told that a crew member may soon die of cold only while he can see them. The warning goes by health, so it can also name a Thing.
- A death out of his reach is reported by whoever is at the scene, over the intercom or, in a blackout, by runner. With nobody there, the head count finds it and `Source` is Station.
- A watch ends when MacReady dies or is taken over, no living Thing remains, the helicopter lands, the crew mutiny, the station reaches -45°C or the turn limit passes. The session publishes all final-turn clues before its closing report while preserving the original M17 log. The last event is `Simulation ended on turn N: REASON.` with `MACREADY_DEAD`, `MACREADY_ASSIMILATED`, `HUMANS_WIN`, `THINGS_WIN`, `MACREADY_RESTRAINED`, `FROZEN_OUTPOST` or `TURN_LIMIT`, and `Actions` is empty.
- `Source` is MacReady, the crew member speaking or reporting, or Station. `Participants` holds crew IDs he can name. There are two when two accounts disagree. `Objects` lists crew in sight. `Route`, `Direction` and `Cue` are empty.
- `ClaimedTurn` is the turn a speaker says they are describing, or null. It is set on a crew member's account of where they were, and on a report to MacReady that gives a date. It dates the claim, which may be a lie. `Occurred` and `Observed` still say when it was spoken and heard. Turn 0 is a date, so test for null. Refusals, questions, contradictions, MacReady's own sightings and reports that give no date (`Somebody has been in the vent in the Lab.`) have none. Saves do not hold it. It comes back when the watch is replayed.
- A failed look is accepted and adds no event. A landing is `HUMANS_WIN` when every living Thing is tied up.
- The save holds the seed, both random streams and accepted commands. It reveals who is infected, so store it and never display it. The format is `rose-classic/5`. A `rose-classic/4` save still opens, unless replaying it would now smash a door. Damaged saves and saves from different rules throw `FormatException`.

`Run.ps1` also plays 24 sessions through public actions. Each turn it compares the streams and log with the reference turn, checks history, refusals and hidden-state twins, and regularly continues from a restored save. Gaps listed below also apply to live sessions.

## Living crew

`ClassicSession.WithLivingCrew(seed, maxTurns)` starts a watch whose crew investigate for themselves. This goes beyond M17, so it is a separate kind of watch. `new ClassicSession(...)` and every M17 comparison are unchanged. Commands and frames have the same shape. Saves start with `rose-living/4`, and `rose-living/3` opens on the same terms as an earlier Classic save. `Resume` reads both kinds, and `LivingCrew` tells them apart. No player screen starts one yet.

- **Noticing.** At the end of each turn everyone remembers who and what they can see. Someone who sees a person alone over a fresh vent grate or torn wiring knows who it was. This is the rule MacReady's own clues use, and it applies to him too: anyone who sees him leave a vent trusts him less, and he is told if he can see them.
- **Checking.** One free person at a time takes up a fresh trace, walks to it and examines it. Then they look for whoever they last saw nearest to it, at the place they last saw them, and ask about that turn. They may check the answer with someone it names. Emergencies come first: fights, repairs, refuelling and hunting an exposed Thing.
- **Judging.** Everyone in earshot weighs an answer against where they were and what they have already heard, including answers given to MacReady. Humans tell the truth, but anyone may refuse. A dispute counts against both people, so an innocent person can lose trust.
- **Telling.** Someone who trusts MacReady at 30 or more tells him one thing at a time when he is within reach. The latest incident stands for earlier ones of the same sort. Those with serious news go to where they last saw him. MacReady also hears any questioning within reach, and it counts as if he had asked.
- **Searching.** Someone who trusts a person at 50 or more and has not seen them for 15 turns goes to look, MacReady included. They try the last place they know of, then where that person works, and ask anyone they pass. Finding them builds a little trust. Giving up costs a little, and MacReady hears who is missing. This comes last among the crew's concerns, and they do not search in a blackout or once the station is below freezing.
- **Fear.** Nobody stays alone with someone they trust at 25 or less, and they stop trading quiet words.
- **Accusing.** Someone with a solid reason and trust of 25 or less accuses the person to their face, but only with another free crew member there to help. The crowd leans toward whichever of the two it trusts more, then it comes down to 2d6. A failed charge costs the accuser. A convinced crowd may tie the person up, by the same limits MacReady faces. The same accusation waits 12 turns before a repeat. Innocent people can be tied up.
- **Untying.** MacReady can release anyone as before, though accusers resent it unless a blood test cleared them. After a clean test taken since they were tied up, any free crew member nearby will also cut them loose. The whole station hears who is tied up or freed, by intercom or runner if MacReady cannot see it.
- **Holding out.** Reaching the turn limit with every living Thing tied up is `HUMANS_WIN` here, as it already is when a helicopter lands. In Classic it stays `TURN_LIMIT`.
- **Things.** A Thing goes through the same motions only while a human can see it, and only after its M17 chances to strike or sabotage. It may blame a human for a trace. After a failed ambush on a crew member, both sides accuse each other in the same words. If MacReady was with the accused at the time, he catches the false report.

New event captions, all with one participant unless noted:

| Source | Caption |
| --- | --- |
| The person reporting | `Garry: "I saw Fuchs climb out of the vent in the Lab 3 shifts back."` Names the accused, both people for a dispute, or the reporter when only a scene was found |
| MacReady | `Garry stops to examine the vent grate in Lab.` |
| MacReady | `Garry asks Fuchs to account for 3 shifts back.` The answer follows as an ordinary account, or `Fuchs won't answer Garry.` |
| MacReady | `Garry is questioning Fuchs, too far off to hear.` |
| MacReady | `Garry goes to look for Fuchs.`, `Garry finds Fuchs in Lab.` or `Garry has been looking for MacReady.` |
| The person reporting | `Blair: "I can't find Fuchs. Last seen in the Lab 18 shifts back."` |
| MacReady | `Garry will not stay alone with Fuchs.` |
| MacReady | `Blair accuses Fuchs. Garry is convinced.` or `Blair accuses Fuchs. Nobody buys it.` |
| MacReady | `Blair and Fuchs are shouting at each other in Lab.` |
| MacReady | `Blair ties Fuchs to a chair (Rec Room).` or `Garry cuts Fuchs loose.` |
| The person reporting | `Blair reports over the intercom: Fuchs is tied up in the Lab.` or `Fuchs has been cut loose.` |
| MacReady | `Garry watches MacReady climb out of the vent, and says nothing.` |
| MacReady | `Fuchs puts Garry in the Lab on turn 12, but Garry was with MacReady in the Rec Room.` |

`Run.ps1` plays 40 of these watches with the same history, refusal, privacy and restore checks as Classic. It also checks that no honest witness holds something false against anyone, and stages each rule above on its own. Crew do not yet run blood tests themselves or question MacReady.

## Everyone's records

MacReady's senses and memory now work for all eight people, as groundwork for playing somebody else. `ReferenceTurn.Classic(...)` or `Living(...)` followed by `RecordEveryone()` before the first turn keeps a record for each person. `Through("palmer")` returns that person's `Frame`: who is in sight and everything learned so far. `Actions` is empty for everyone but MacReady. `MemoryOf("palmer")` returns last sightings, rooms visited, gauges, accounts, contradictions, clues, found evidence and an evidence score.

- **Same rules.** Sight, memory, clues, contradictions and evidence run the same code for MacReady and the crew, so the M17 comparison checks that code too. Records draw no dice and change no decision. Every live session replays its turns with records on and gets the same log and streams.
- **Presence.** People learn what they see from where they stand, hear accounts, reports and accusations within reach, and know their own steps, words and vent crawls. Deaths, blood tests, restraints, power and weather reach the whole station.
- **Watching MacReady.** The crew see him look at someone, ask questions, attack, accuse, test, repair and climb out of a vent. They never see his dice, his gauges or what he concluded from a look.
- **Private.** A person's frame never says who is infected, not even themselves. It does hold their own secrets, such as an ambush they failed or a vent they used.

`ClassicSession` does not keep or offer these records, and no player screen can reach them. Commands, frames and saves are unchanged. Not done: a close look or a blood test by anyone but MacReady, what one Thing knows about another, and actions for anyone else.

## MacReady playing himself

`ReferenceTurn.ChooseForMacReady()` returns what he would do now, as input for `Step`. It is the opponent for a player who is the alien. It draws no dice, changes nothing and offers only what a player in his place could do. It follows M17's fair bot with the social and rescue options, in this order:

1. Locks a door against an exposed Thing when badly hurt, fights one within reach, finishes a blood test, then chases a known Thing.
2. Calls for rescue once almost everyone is tied up or freshly cleared, repairing the radio first. Restores power when the station gets cold.
3. Unties people the wire has cleared and accuses strong suspects.
4. Tests a strong suspect, or else questions people, watches their breath in the cold and tests them.
5. Goes to where he last saw someone doubtful, then to fresh traces, then to the room he has left longest.

He uses his own record, the door board and what the whole station knows. He never uses infection, private trust, unseen positions or gauges he has not read.

In a living watch he also weighs what people tell him when choosing whom to test or look for. Being seen at a vent or named as an attacker counts 25, being caught in a lie by someone counts 12, once per person telling him. He ignores anyone he has caught lying and anyone exposed. A blood test wipes the slate. This is new, not from M17. It has not changed how often humans win: 264 of 1,000 living watches with it and 266 without. In Classic nobody reports to him, so his choices there are M17's.

Fixture v9 adds 100 watches he plays alone, 49 where he advises while somebody else mostly plays at random, and every door with a Thing nearby. `Run.ps1` also has him play 60 living watches. He is the opponent in the night below.

## One night as Palmer

`Rose.Simulation.AlienSession` implements `ISession` for a prototype of playing the alien. Palmer is the only Thing. He starts at the table in the Mess Hall and has 40 turns to take over Norris without being found out. MacReady plays himself and the crew are a living crew. This is a separate session with its own rules, so Classic and living watches are unchanged. No player screen starts one yet.

```csharp
var night = new AlienSession(seed);
Frame frame = night.Read();
bool ok = night.TrySubmit(night.Prepare("TALK:norris"), out string rejection);
night.TryForecast(out int percent, out var watchers);
night.TryLocate("norris", out int x, out int y, out int turn);
night = AlienSession.Resume(night.Save());
```

A turn runs Palmer first, then MacReady, then the crew. Commands, refusals and `Frame` work as in `ClassicSession`, but everything is Palmer's: `Objects` is who he can see and `Events` is what he has learned.

| Command | What it does |
| --- | --- |
| `MOVE`, `VENT_MOVE`, door commands, `WAIT` | As for MacReady, except that he never snags in a vent. A vent leaves its grate ajar where he climbs out. A closed door blocks sight |
| `TALK:garry` | Builds that person's trust in him by 10, at most once every three turns. The reply shows roughly how they feel. Crew on speaking terms also say where they last saw Norris. MacReady's reply hints at how much he suspects |
| `INVITE:norris` | Norris comes along for ten turns if he trusts Palmer at 60 or more |
| `TAKE_OVER:norris` | Offered within reach. 2d6 needs 9 or more. Darkness helps by 2, trust of 60 by 1 or 70 by 2, a wound by 1. Trust of 35 or less hinders by 2 |
| `CUT_POWER` | In the Generator while the power is on. It leaves torn wiring, and the cold it brings shows who has no breath |
| `ANSWER:truth`, `ANSWER:corridor`, `ANSWER:lab`, `ANSWER:lab+copper`, `REFUSE` | Offered for one turn after somebody asks where he was, in person or over the intercom. Doing anything else counts as refusing |

- **Risk first.** `TryForecast` gives the chance of the takeover and everyone who would see it. One witness exposes Palmer, whether or not it works. If it fails unseen, he is hurt and Norris tells people.
- **After it works.** Shredded clothing and blood stay behind. Norris goes on as before, tells the truth about everything but that moment, blames nobody for a trace he did not see them leave, and does not attack anyone. If he is exposed he fights, and if he dies the night is lost.
- **What MacReady goes on.** Evidence and reports count as before. He also counts refusals (12), walking out on a blood test (20), being placed where he knows of a fresh trace (12) and having nobody to vouch for that turn (6). He asks about the latest trace he knows of, his own or reported, and goes to look at it. He notices when two people claim the same room without each other. Looking at someone only finds things with a cause: missing breath or a wound.
- **The intercom.** While the power is on MacReady can question anyone from anywhere, and the whole station hears the question and the answer. Every listener checks it against what they remember. The captions start with `Over the intercom, MacReady asks Palmer to account for`. He asks everyone about each trace he knows of, starting with whoever worries him most, and leaves three turns before asking the same person again. On a quiet night he checks in with whoever he has not heard from for longest. With the power off he has to walk over and find people.
- **Noise and alarms.** Climbing out of a vent carries 6 tiles and a takeover 8. The nearest person who hears it without seeing it goes to look, and only they get the caption `Copper hears something from the Kennel.` Whoever examines a trace calls it in, if the power is on and they trust MacReady at 30 or more: `Copper reports over the intercom: There's blood on the floor in the Kennel.` Everyone knows at once when Palmer cuts the power.
- **Norris's rounds.** He keeps to Storage, the Radio Room, the Mess Hall and the Rec Room when he has nothing else to do.
- **One blood test.** At 45 or more he starts it. It is certain and takes several turns. Moving out of his reach stops it without using it up. Once it is spent he accuses instead.
- **Endings.** `NORRIS_TAKEN` wins, at dawn. The rest lose: `DAWN`, `PALMER_EXPOSED`, `PALMER_RESTRAINED`, `PALMER_DEAD`, `NORRIS_DEAD` and `FROZEN_OUTPOST`. The night goes on if MacReady dies or the crew tie him up. `CaseAgainstPalmer()` then lists what MacReady held against him. It leaves out reports he gives no weight, such as somebody who could not find Palmer, and reports from anyone he had caught lying. It is empty before the end.
- **Finding people.** `TryLocate` gives where Palmer last saw or heard somebody was, starting from where they work. It is false once he has found them gone, from their post too.
- **Saves** start with `rose-night/3`. They hold the seed, both random streams and the accepted commands. A `rose-night/2` save still opens, unless it holds a takeover whose noise came from the wrong room, a blood test left standing after MacReady died or was tied up, or a taken Norris examining a vent or torn wiring when he could have blamed somebody. Nights saved as `rose-night/1` do not open, because the rules they were played under have changed.

`Run.ps1` stages these rules, plays 60 random nights with history, refusal, privacy and restore checks, and plays 200 nights each in two styles. Attacking Norris on sight won 4 (2%). Making friends, finding somewhere quiet, minding the odds and keeping his story straight won 116 (58%). The targets are at most 20% and 40 to 60%. The careful style was asked where he was 2.3 times a night, and 0.9 of those questions were about a turn when he had used a vent or attacked Norris. The check fails below 2 and 0.5. Before the intercom it was 1.2 and 0.1. These are simulated players, so they say nothing about whether it is fun. Most careful losses are nights that ran out, and few are Palmer being caught.

## Remaining scope

No mismatch remains in these thirty-two traces. The earlier first divergence at grid step 1 was missing VENT_MOVE. Later differences included an extra patrol draw, premature evidence expiry, blackout mechanics and witness selection before all deaths had resolved.

This is sampled classic parity. Some offers are projected without implemented command handlers. Every command is complete for Classic. Adaptive alibis are not ported. In 2,850 random watches using every command, no difference was found. Every Classic ending is in place. Adaptive AI and mixed settings need further replays. Several public fields still use opening defaults. The development journal is not a campaign save or browser save importer.

## Verification history

Run 71de2c40 verified the earlier subset. Run 61195277 passed one cycle before input drift stopped the second when the cold-watch rules changed. Only fresh matching cycles count for this revision. Automated checks do not replace the five independent human trials, which remain unmeasured.
