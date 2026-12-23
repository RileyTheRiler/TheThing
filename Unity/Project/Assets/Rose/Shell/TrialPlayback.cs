using System;
using System.Collections;
using System.IO;
using System.Linq;
using Rose.Presentation;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        bool drivingTest, probePortraitNotes;

        // Only the explicit offline verification launch takes screenshots.
        static void Capture(string name, bool besideLog = false)
        {
            string folder = Path.Combine(Application.dataPath, "..");
            // Verify and CheckLayout move a fixed set of shots out of the player.
            if (besideLog)
            {
                var args = Environment.GetCommandLineArgs();
                int i = Array.IndexOf(args, "-logFile");
                if (i >= 0 && i+1 < args.Length && Path.IsPathRooted(args[i+1]))
                    folder = Path.GetDirectoryName(args[i+1]);
            }
            var shot = ScreenCapture.CaptureScreenshotAsTexture();
            try { File.WriteAllBytes(Path.Combine(folder, name + ".png"), shot.EncodeToPNG()); }
            finally { Destroy(shot); }
        }

        static bool Check(bool ok, string step)
        {
            if (ok) return true;
            Debug.LogError("ROSE_FAILED " + step);
            Application.Quit(3);
            return false;
        }

        static bool NotebookChecks()
        {
            var log = new Rose.Presentation.ObservationLog();
            log.TogglePin();
            if (log.PinnedIndex != -1) return false;
            log.Displayed("Recorder","Two clicks.");
            log.TogglePin();
            log.Displayed("Doorway","A gust.");
            if (!log.Comparing || log.PinnedIndex != 0) return false;

            var empty = Array.Empty<string>();
            var a = new Rose.Public.Perception(17,1,1,"Station","Power cut.","","",empty,empty);
            var b = new Rose.Public.Perception(38,1,3,"MacReady","A mark.","","",empty,empty);
            var c = new Rose.Public.Perception(53,4,4,"Station","Power restored.","","",empty,empty);
            log.ReplaceFrom(EvidenceFrame(a,b));
            if (log.PinnedIndex != -1) return false;
            log.TogglePin();
            log.ReplaceFrom(EvidenceFrame(b,c));
            if (!log.Comparing || log.PinnedIndex != 0 || log.Current.Caption != c.Caption) return false;
            log.SwapPin();
            if (log.Current.Caption != b.Caption || log.PinnedIndex != 1) return false;
            log.ReplaceFrom(EvidenceFrame(b));
            if (log.PinnedIndex != -1 || log.Comparing) return false;
            log.TogglePin();
            log.Reset();
            return log.PinnedIndex == -1 && log.Count == 0;
        }

        static Rose.Public.Frame EvidenceFrame(params Rose.Public.Perception[] history)
        {
            var empty = Array.Empty<string>();
            return new Rose.Public.Frame(empty, empty, empty, history);
        }

        bool SmokeAction(string action) => ChooseWatchAction(watch.Frame.Actions.ToList().IndexOf(action));

        bool SameJournal(ObservationLog previous)
        {
            if (!journal.IsEvidence || journal.Count != previous.Count || journal.Index != journal.Count-1)
                return false;
            previous.Latest();
            for (int i=0; i<journal.Count; i++)
            {
                if (!journal.Current.Equals(previous.Current)) return false;
                previous.Older();
                journal.Older();
            }
            journal.Latest();
            return true;
        }

        IEnumerator Start()
        {
            if (!smoke) yield break;
            Application.runInBackground = true;
            while (!UnityEngine.Rendering.SplashScreen.isFinished) yield return null;
            yield return new WaitForSecondsRealtime(4);
            var frame = new WaitForEndOfFrame();
            yield return frame;
            if (!Check(lens.orthographic && UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline &&
                SystemInfo.graphicsDeviceType != UnityEngine.Rendering.GraphicsDeviceType.Null && measured, "startup")) yield break;
            if (!Check(NotebookChecks(),"notebook pins")) yield break;
            Capture("room");
            SelectAction(0);
            float limit = Time.realtimeSinceStartup+5;
            while (Busy && Time.realtimeSinceStartup < limit) yield return null;
            if (!Check(room.Beat == SceneBeat.Cover && walk.Position.Equals(RoomWalk.Place(Rehearsal.Palmer)),
                "real-time approach")) yield break;
            Debug.Log("ROSE_APPROACH_OK");

            drivingTest = true;
            // Interrupt an approach without committing the choice. Continue only on explicit resume.
            SelectAction(0);
            Pause();
            if (!Check(Controls.Paused && !Busy && !sound.Playing && room.Beat == SceneBeat.Cover, "cancel")) yield break;
            Toggle();
            walk.Walk(new Spot(0,0));
            for (int i=0;i<6;i++) Tick(Vector2Int.zero);
            yield return frame;
            Capture("route");
            for (int i=0;i<40 && Busy;i++) Tick(Vector2Int.zero);
            if (!Check(walk.Position.Equals(new Spot(0,0)), "back aisle")) yield break;
            walk.Walk(new Spot(-7,0));
            for (int i=0;i<10;i++) Tick(Vector2Int.zero);
            yield return frame;
            Capture("aisle");
            StopInput();

            bool Act(int i)
            {
                elapsed = 2;
                SelectAction(i);
                if (walk.Pending != i) return false;
                for (int t=0;t<80 && Busy;t++) Tick(Vector2Int.zero);
                last = walk.Position;
                return !Busy && elapsed == 0;
            }

            foreach (int i in new[]{1,0,0,0,0,0,0,1,0,0,0,0,0,0})
            {
                if (!Check(Act(i),"broadcast path " + room.Beat)) yield break;
                elapsed = room.Flash ? .44f : room.Beat == SceneBeat.Quiet ? .76f : 1;
                yield return frame;
                if (room.Beat == SceneBeat.Quiet)
                {
                    if (!Check(sound.Motor, "cassette motor")) yield break;
                    Capture("recording");
                }
                if (room.Beat == SceneBeat.Switch) Capture("switch");
                if (room.Beat == SceneBeat.Question) Capture("call");
                if (room.Beat == SceneBeat.Cue)
                {
                    Capture("confirm");
                    if (!Check(ActionAt(0) == 1 && ActionAt(1) == 0, "safe defaults")) yield break;
                    elapsed = .1f;
                    SelectAction(0);
                    if (!Check(!Busy && room.Beat == SceneBeat.Cue,"broadcast guard")) yield break;
                }
                if (room.Beat == SceneBeat.Return) Capture("palmer");
            }
            if (!Check(room.TurnAway && !sound.Motor,"playback")) yield break;
            Debug.Log("ROSE_PLAYBACK_OK");
            Capture("rewind");

            muted = true;
            reduced = true;
            large = true;
            Load(new RoomWalk());
            string key = "test-" + Guid.NewGuid().ToString("N");
            try
            {
                foreach (int i in new[]{0,0,0,0,0,0,2,0,0,0,0,0})
                {
                    if (!Check(Act(i),"handset path " + room.Beat)) yield break;
                    PlayerPrefs.SetString(key,walk.Bookmark);
                    PlayerPrefs.Save();
                    Load(new RoomWalk(PlayerPrefs.GetString(key)));
                    yield return frame;
                    if (!Check(!sound.Playing,"muted restore")) yield break;
                    if (room.Beat == SceneBeat.Offering) Capture("offer");
                    if (room.Beat == SceneBeat.Answer) Capture("handset");
                }
            }
            finally
            {
                PlayerPrefs.DeleteKey(key);
                PlayerPrefs.Save();
            }
            if (!Check(room.Glove,"handset")) yield break;
            Capture("glove");
            Load(new RoomWalk());
            foreach (int i in new[]{0,0,1,0,0,0,0,0,0,0,0})
            {
                if (!Check(Act(i),"fault path " + room.Beat)) yield break;
                yield return frame;
                if (room.Beat == SceneBeat.Question && !Check(room.Offers.Length == 2, "short take")) yield break;
            }
            if (!Check(room.Signed && !sound.Playing, "tag")) yield break;
            Capture("tag");
            Pause();
            yield return frame;
            Capture("pause");
            var bookmark = walk.Bookmark;
            OpenJournal();
            yield return frame;
            if (!Check(journal.Count > 1 && journal.Current.Caption == room.Caption, "journal latest")) yield break;
            string size = "-" + Screen.width + "x" + Screen.height;
            Capture("journal" + size, true);
            journal.Older();
            journal.TogglePin();
            journal.Newer();
            yield return frame;
            if (!Check(journal.Comparing && Controls.Paused && !sound.Playing && walk.Bookmark == bookmark,
                "silent comparison")) yield break;
            // Exercise the 390-wide controls with the player's actual font during a normal 960x540 smoke run.
            if (!Portrait)
            {
                probePortraitNotes = true;
                yield return frame;
                probePortraitNotes = false;
            }
            journal.SwapPin();
            if (!Check(journal.PinnedIndex == journal.Count-1 && journal.Index == journal.Count-2,
                "swap notebook entries")) yield break;
            journal.TogglePin();
            journal.Newer();
            if (!Check(journal.PinnedIndex < 0 && journal.Index == journal.Count-1 && Controls.Paused && walk.Bookmark == bookmark &&
                !sound.Playing, "silent review")) yield break;
            Debug.Log("ROSE_NOTEBOOK_OK");

            int captionCount = captions.Count;
            string slot = key + "-watch";
            try
            {
                watch = LiveWatch.Open(slot, 1);
                Toggle();
                if (!Check(journal.IsEvidence && journal.Count == 0 && watch.Turn == 0, "fresh watch")) yield break;
                yield return frame;
                Capture("watch" + size, true);
                if (!Check(SmokeAction("OBSERVE:garry") && watch.Turn == 1 && journal.Count == 1 &&
                    watch.Frame.Events[0].Participants.Contains("garry") && watch.Feedback != "Nothing stands out." &&
                    journal.Current.Caption == watch.Frame.Events[0].Caption &&
                    journal.Current.Stamp == "T01   Noted T01", "observed crew")) yield break;
                OpenJournal();
                yield return frame;
                Capture("receipt" + size, true);
                if (!Check(!SmokeAction("WAIT") && watch.Turn == 1 && Controls.Paused, "paused watch")) yield break;
                Toggle();
                if (!Check(SmokeAction("MOVE:N") && journal.Count > 1, "watch history")) yield break;
                var prior = watch;
                watch = LiveWatch.PracticeCase();
                if (!Check(watch.Guest && watch.Investigating && watch.PracticeHint() != null &&
                    ChooseWatchAction(watch.Investigation.Observe) && watch.PracticeHint() == null,
                    "optional practice route")) yield break;
                watch = watch.Restart(2);
                if (!Check(watch.Guest && watch.Turn == 0 && watch.PracticeHint() != null,
                    "practice restart")) yield break;
                yield return frame;
                Capture("practice" + size, true);
                watch = LiveWatch.Open(slot, 2);
                if (!Check(!watch.Guest && watch.Turn == prior.Turn && SameJournal(prior.Journal) &&
                    watch.Map.Located && watch.Map.Count == 2 && watch.Map.Here.X == 7 && watch.Map.Here.Y == 6 &&
                    watch.Frame.Actions.SequenceEqual(prior.Frame.Actions), "resumed evidence")) yield break;
                OpenJournal();
                journal.Older();
                var reading = journal.Current;
                Toggle();
                if (!Check(SmokeAction("WAIT") && watch.Turn == 3 && journal.Current.Equals(reading) &&
                    journal.Count == watch.Frame.Events.Count, "retain resumed selection")) yield break;

                watch = watch.Restart(2);
                if (!Check(journal.Count == 0 && SmokeAction("OBSERVE:garry") && watch.Turn == 1 &&
                    watch.QuietTarget == "garry" && watch.Feedback == "Nothing stands out." && journal.Count == 1 &&
                    journal.Current.Source == "Station" && journal.Current.Caption == watch.Frame.Events[0].Caption &&
                    !watch.Frame.Events[0].Participants.Contains("garry"), "quiet look with station report")) yield break;
                yield return frame;
                Capture("quiet-look" + size, true);

                ToggleInvestigation();
                if (!Check(watch.Investigating && watch.Investigation.Count == 0 &&
                    watch.Response == null && journal.Count == 1, "quiet crew file")) yield break;
                yield return frame;
                Capture("quiet-file" + size, true);

                // Two public accounts conflict. Follow the shared report without moving
                // the journal cursor or committing to a question.
                watch = watch.Restart(40);
                ToggleInvestigation();
                var file = watch.Investigation;
                for (int i = 0; i < 3; i++)
                    if (!Check(file.Subject == "garry" && ChooseWatchAction(file.Question),
                        "initial interviews")) yield break;
                file.Cycle(1);
                if (!Check(file.Subject == "copper" && ChooseWatchAction(file.Question) &&
                    file.Current?.Source == "Copper" && file.Other == "garry" &&
                    file.Alongside == watch.Frame.Events.Last() && watch.Turn == 4, "linked reply")) yield break;
                yield return frame;
                Capture("investigation" + size, true);
                int readingIndex = journal.Index;
                var dispute = file.Alongside;
                var answer = file.Current;
                file.Follow();
                if (!Check(file.Subject == "garry" && file.Current == dispute && file.Other == "copper",
                    "follow shared report")) yield break;
                for (int i = file.Index; i > 0; i--) file.Older();
                if (!Check(file.Current.Observed == 1 && file.Comparison == answer &&
                    journal.Index == readingIndex && watch.Turn == 4,
                    "read earlier account")) yield break;
                yield return frame;
                Capture("compare" + size, true);
                Pause();
                if (!Check(!ChooseWatchAction(file.Question) && watch.Turn == 4, "paused interview")) yield break;
                Toggle();
                if (!Check(ChooseWatchAction(file.Question) && watch.Turn == 5 &&
                    file.Current.Observed == 5 && file.Comparison == null, "follow-up question")) yield break;
                watch = LiveWatch.Open(slot, 1);
                ToggleInvestigation();
                file = watch.Investigation;
                file.Older();
                file.Follow();
                if (!Check(file.Subject == "copper" && file.Current.Caption == dispute.Caption &&
                    file.Question < 0 && file.Observe < 0 && !ChooseWatchAction(file.Question) &&
                    watch.Turn == 5, "resumed out-of-reach witness")) yield break;
                yield return frame;
                Capture("follow-up" + size, true);
                Debug.Log("ROSE_INVESTIGATION_OK");

                prior = watch;
                Pause();
                SwitchHearing();
                var chair = watch;
                if (!Check(watch.Guest && watch.Hearing && watch.Living && watch.Turn == 13 &&
                    watch.Investigation.Subject == "copper" && watch.Record.Current?.Source == "Fuchs" &&
                    watch.Record.Alongside?.Source == "Copper", "conflicting accounts")) yield break;
                yield return frame;
                Capture("crew-accounts" + size, true);
                FollowSpeaker();
                if (!Check(watch.Investigation.Subject == "fuchs" && watch.Record.Current?.Source == "Copper" &&
                    watch.Record.Alongside?.Source == "Fuchs", "follow the speaker")) yield break;
                FollowSpeaker();
                if (!Check(!SmokeAction("RELEASE:copper") && watch.PendingAction == "RELEASE:copper" &&
                    !SmokeAction("WAIT") && watch.Turn == 13, "hold decision")) yield break;
                yield return frame;
                Capture("crew-choice" + size, true);
                Back();
                if (!Check(!watch.Deciding && watch.Turn == 13, "cancel decision")) yield break;
                Pause();
                OtherCase();
                if (!Check(watch.Guest && watch.SecondCase && watch.Investigation.Subject == "norris" &&
                    SmokeAction("INTERROGATE:norris") && watch.Turn == 11 && watch.Record.Current == watch.Response &&
                    watch.Response != null && watch.Map.Offer("RELEASE:fuchs") >= 0 &&
                    watch.Record.News?.Participants.Contains("fuchs") == true, "crew reaction")) yield break;
                yield return frame;
                Capture("crew-reaction" + size, true);
                Pause();
                OtherCase();
                if (!Check(watch == chair && !SmokeAction("RELEASE:copper") && watch.Deciding,
                    "suspended case")) yield break;
                CommitDecision();
                CommitDecision();
                if (!Check(watch.Turn == 14 && !watch.Deciding && watch.Response != null,
                    "one decision only")) yield break;
                Pause();
                SwitchHearing();
                if (!Check(watch == prior && watch.Turn == 5 && file == watch.Investigation && !Controls.Paused,
                    "leave hearing")) yield break;

                watch = LiveWatch.Open(slot + "-living", 1, true);
                if (!Check(watch.Living && !watch.Guest && SmokeAction("INTERROGATE:garry"),
                    "living watch")) yield break;
                var livingJournal = journal;
                watch = LiveWatch.Open(slot + "-living", 2, true);
                if (!Check(watch.Living && !watch.Guest && watch.Turn == 1 && SameJournal(livingJournal) &&
                    LiveWatch.Open(slot, 1, true).Guest && LiveWatch.Open(slot, 1).Turn == 5,
                    "separate living journal")) yield break;
                watch = prior;
                Debug.Log("ROSE_CREW_OK");

                // Suspend a live investigation. The guest never loads or writes the slot.
                prior = watch;
                Pause();
                SwitchDrill(false);
                var map = watch.Map;
                // An unfamiliar crew offer stays on the full action list. It
                // must not change which local shortcut selects a vent.
                var sample = new StationMap();
                var empty = Array.Empty<string>();
                sample.ReplaceFrom(new Rose.Public.Frame(empty,
                    new[]{"MOVE:N","OTHER:garry","VENT_MOVE:v_ce_in","WAIT","REPAIR_RADIO"}, empty, Array.Empty<Rose.Public.Perception>()));
                if (!Check(sample.NearbyCount == 2 && sample.Nearby(0) == 2 && sample.Nearby(1) == 4 &&
                    sample.Offer("OTHER:garry") == 1,
                    "station shortcuts")) yield break;
                if (!Check(watch.Guest && watch.RadioRun && watch.Mapping && SmokeAction("MOVE:S") &&
                    map.NearbyCount == 3 && map.Here.Y == 8, "guest vent choices")) yield break;
                yield return frame;
                Capture("radio-map" + size, true);
                if (!Check(SmokeAction("VENT_MOVE:v_ce_in") && watch.Turn == 2 && map.Count == 2 &&
                    SmokeAction("VENT_MOVE:v_ce_in") && map.Here.X == 13 && map.Here.Y == 8 &&
                    SmokeAction("VENT_MOVE:v_ne_in") && map.Here.Place == "Radio Room" &&
                    map.Crawls == 2 && map.Offer("CALL_RESCUE") == map.Nearby(0), "vent snag and retry")) yield break;
                if (!Check(!ChooseWatchAction(map.Nearby(0)) && watch.Calling && watch.Turn == 4 &&
                    !SmokeAction("WAIT"), "radio decision")) yield break;
                yield return frame;
                Capture("radio-choice" + size, true);
                Back();
                if (!Check(!watch.Calling && watch.Turn == 4 && !SmokeAction("CALL_RESCUE") &&
                    watch.Calling, "stay silent")) yield break;
                Transmit();
                Transmit();
                if (!Check(!watch.Calling && watch.Turn == 5 && map.Signal?.Observed == 5 &&
                    map.Offer("CALL_RESCUE") < 0, "single transmission")) yield break;
                yield return frame;
                Capture("radio-reply" + size, true);
                Pause();
                SwitchDrill(false);
                if (!Check(watch == prior && watch.Investigating && watch.Investigation == file &&
                    watch.Turn == 5 && !Controls.Paused && LiveWatch.Open(slot,1).Frame.Actions.SequenceEqual(watch.Frame.Actions),
                    "return from guest run")) yield break;
                Debug.Log("ROSE_RADIO_OK");

                // Same opening, different opportunities. Reading a statement
                // takes no time. Listening gives the crew a turn to move.
                Pause();
                SwitchThinIce();
                var scene = watch.Encounter;
                if (!Check(watch.ThinIce && watch.Guest && watch.Turn == 9 && scene?.BothWatched == true &&
                    scene.First == "childs" && scene.Second == "palmer" && scene.Lead.Source == "Childs" &&
                    watch.Investigation.InReach("childs") && watch.Investigation.InReach("palmer"),
                    "witnesses at the grate")) yield break;
                yield return frame;
                Capture("thin-ice" + size, true);
                var originalRoute = watch.Map.Plan;
                EncounterPlan();
                if (!Check(watch.Map.Preview?.Destination == StationPlan.Generator &&
                    !originalRoute.Open && watch.CanWalkToReport && !watch.Walking && watch.Turn == 9,
                    "preview the reported place")) yield break;
                yield return frame;
                Capture("reported-place" + size, true);
                Back();
                if (!Check(watch.Map.Plan == originalRoute && watch.Encounter == scene && watch.Turn == 9,
                    "return to witnesses")) yield break;
                EncounterNote(scene.Lead);
                if (!Check(reviewing && journal.Current.Caption == scene.Lead.Caption &&
                    !SmokeAction("WAIT") && watch.Turn == 9, "witness note")) yield break;
                Toggle();
                if (!Check(SmokeAction("INTERROGATE:childs") && watch.Encounter?.Lead.Source == "Palmer" &&
                    watch.Encounter.Alongside == scene.Lead && watch.Encounter.Reaction == watch.Response &&
                    watch.Encounter.Heading == "Both cite T08",
                    "two accounts")) yield break;
                yield return frame;
                Capture("two-accounts" + size, true);
                if (!Check(!SmokeAction("ACCUSE:palmer") && watch.Deciding, "hold charge")) yield break;
                Back();
                if (!Check(!watch.Deciding && watch.Turn == 10 && watch.Encounter != null,
                    "return to exchange")) yield break;

                watch = watch.Restart(1);
                EncounterPlan();
                WalkToReport();
                if (!Check(watch.Turn == 10 && watch.Encounter?.Lead.Source == "Palmer" &&
                    watch.Map.Preview == null && !watch.Walking && watch.Map.Plan.Destination == StationPlan.Generator,
                    "stop for a witness and keep the route")) yield break;
                watch = watch.Restart(1);
                if (!Check(!SmokeAction("BLOOD_TEST_START:childs") && watch.Deciding, "hold sample")) yield break;
                CommitDecision();
                EncounterPlan();
                WalkToReport();
                if (!Check(watch.SampleInProgress && watch.Map.Preview != null && !watch.CanWalkToReport &&
                    !watch.Walking && watch.Turn == 10, "keep the sample while planning")) yield break;
                watch = watch.Restart(1);
                if (!Check(SmokeAction("OBSERVE:childs") && watch.QuietTarget == "childs" &&
                    watch.Response == null && watch.Encounter?.Lead.Source == "Palmer" &&
                    !watch.Frame.Events.Any(e => e.Caption == "Nothing stands out."), "separate quiet look")) yield break;
                watch = watch.Restart(1);
                if (!Check(SmokeAction("WAIT") && !watch.Investigation.InReach("childs") &&
                    !SmokeAction("INTERROGATE:childs") && SmokeAction("INTERROGATE:palmer") &&
                    watch.Turn == 11 && watch.Encounter?.Lead.Source == "Childs" &&
                    watch.Encounter.Alongside == watch.Response && watch.Response?.Source == "Palmer" &&
                    watch.CanPlotReport && StationPlan.Rooms[watch.Encounter.ReportedRoom].Name == "Hangar",
                    "challenge the latest account")) yield break;
                yield return frame;
                Capture("alibi-challenge" + size, true);
                var firstCase = watch;
                Pause();
                OtherCase();
                if (!Check(watch.ThinIce && watch.SecondCase && watch.Encounter?.First == "garry" &&
                    SmokeAction("INTERROGATE:garry") && watch.Encounter?.Lead.Source == "Garry" &&
                    watch.Investigation.InReach("garry"), "question the witness")) yield break;
                watch = watch.Restart(1);
                if (!Check(!SmokeAction("ACCUSE:garry") && watch.PendingAction == "ACCUSE:garry" &&
                    watch.Turn == 4, "hold accusation")) yield break;
                CommitDecision();
                if (!Check(watch.Turn == 5 && !watch.Investigation.InReach("garry") &&
                    watch.Encounter?.Lead.Caption == "Garry will not stay alone with MacReady." &&
                    watch.Encounter.Reaction == watch.Response, "witness backs away")) yield break;
                yield return frame;
                Capture("keeping-clear" + size, true);
                Pause();
                OtherCase();
                if (!Check(watch == firstCase && watch.Turn == 11, "keep first exchange")) yield break;
                Pause();
                SwitchThinIce();
                if (!Check(watch == prior && watch.Turn == 5 && watch.Investigation == file &&
                    !Controls.Paused && heldWatch == null, "return from thin ice")) yield break;

                watch = LiveWatch.Open(null,4,true);
                OpenPlan(StationPlan.Radio);
                BeginWalk(true);
                if (!Check(watch.Turn == 1 && !watch.Walking && watch.Encounter?.Ambushed == true &&
                    watch.Investigation.Subject == "garry" && watch.Investigation.Observe < 0 &&
                    Confrontation() >= 0, "named attack stops the walk")) yield break;
                yield return frame;
                Capture("ambush" + size, true);
                if (!Check(!SmokeAction("ATTACK:garry") && watch.Deciding, "hold counterattack")) yield break;
                Back();
                Back();
                if (!Check(!watch.Deciding && watch.Encounter == null && !watch.Walking &&
                    watch.Map.Plan.Open && watch.Turn == 1, "return to route without attacking")) yield break;
                watch = prior;
                ResetWatchFocus();
                Debug.Log("ROSE_ENCOUNTER_OK");

                // Previewing a detour, reading the journal and changing plans
                // are free. Only explicitly ordered walking spends turns.
                Pause();
                SwitchDrill(false);
                TogglePlan();
                map = watch.Map;
                var plan = map.Plan;
                if (!Check(plan.Open && plan.Steps == 8 && plan.Count == 3 &&
                    watch.WalkingEstimate() == "Time for one more action", "walk estimate")) yield break;
                yield return frame;
                Capture("walk-plan" + size, true);
                comparing = true;
                ChooseDoor(0);
                if (!Check(watch.Turn == 0 && plan.Steps == 9 && watch.WalkingEstimate() == "Call on arrival",
                    "alternate entrance")) yield break;
                OpenPlan(StationPlan.Radio);
                BeginWalk(true);
                if (!Check(watch.Walking && watch.Turn == 1 && !SmokeAction("WAIT"), "walk order")) yield break;
                OpenJournal();
                Toggle();
                PaceWalk(5);
                if (!Check(!watch.Walking && watch.Turn == 1 && plan.Steps == 7, "journal stops walk")) yield break;
                BeginWalk(false);
                if (!Check(!watch.Walking && watch.Turn == 2, "single step")) yield break;
                BeginWalk(true);
                PaceWalk(5);
                if (!Check(watch.Turn == 4, "one step per frame")) yield break;
                for (int i=0; i<4; i++) PaceWalk(WalkInterval);
                if (!Check(!plan.Open && !watch.Walking && watch.Turn == 8 && map.Here.Place == "Radio Room" &&
                    map.Nearby(0) == map.Offer("CALL_RESCUE") && map.Nearby(0) >= 0 &&
                    !watch.Calling && map.Signal == null, "arrive without calling")) yield break;
                yield return frame;
                Capture("walk-arrival" + size, true);
                Pause();
                SwitchDrill(false);
                if (!Check(watch == prior && watch.Turn == 5 && !watch.Map.Plan.Open, "guest plan isolation")) yield break;
                Debug.Log("ROSE_ROUTE_OK");

                Pause();
                SwitchDrill(true);
                map = watch.Map;
                if (!Check(watch.Blackout && watch.Guest && SmokeAction("MOVE:S") && map.PowerReport == "Power out" &&
                    SmokeAction("VENT_MOVE:v_ce_in") && SmokeAction("VENT_MOVE:v_ce") &&
                    SmokeAction("VENT_MOVE:v_ne") && SmokeAction("FETCH_FUEL") &&
                    map.HasDrum && map.Offer("FETCH_FUEL") < 0, "one drum from Storage")) yield break;
                // Retries after snags are ordinary offers, each spending a turn.
                for (int i=0; i<5; i++)
                    if (!Check(SmokeAction(i < 2 ? "VENT_MOVE:v_ce" : "VENT_MOVE:v_se"),
                        "fuel route")) yield break;
                if (!Check(map.Here.Place == "Generator" && map.HasDrum && watch.Turn == 10 &&
                    SmokeAction("REPAIR_GENERATOR") && map.PowerReport == "Power out" &&
                    map.Offer("REPAIR_GENERATOR") >= 0, "restart retry")) yield break;
                yield return frame;
                Capture("blackout" + size, true);
                if (!Check(SmokeAction("REPAIR_GENERATOR") && map.PowerReport == "Power back" &&
                    map.Offer("REPAIR_GENERATOR") < 0 && SmokeAction("REFUEL") && !map.HasDrum &&
                    map.Refuel?.Observed == 13 && map.Offer("REFUEL") < 0, "generator restored")) yield break;
                yield return frame;
                Capture("refuel" + size, true);
                Pause();
                SwitchDrill(true);
                if (!Check(watch == prior && !Controls.Paused && !watch.Map.HasDrum && watch.Map.Refuel == null,
                    "return from blackout")) yield break;
                Debug.Log("ROSE_BLACKOUT_OK");

                PlayerPrefs.SetString(slot, "invalid-watch");
                watch = LiveWatch.Open(slot, 1);
                if (!Check(watch.Guest && journal.Count == 0 && SmokeAction("OBSERVE:garry") &&
                    PlayerPrefs.GetString(slot) == "invalid-watch", "guest watch protection")) yield break;
                watch = watch.Restart(2);
                if (!Check(watch.Guest && PlayerPrefs.GetString(slot) == "invalid-watch", "guest restart")) yield break;
                OpenJournal();
            }
            finally
            {
                watch = null;
                PlayerPrefs.DeleteKey(slot + "-living");
                PlayerPrefs.DeleteKey(slot);
                PlayerPrefs.Save();
            }
            yield return frame;
            if (!Check(Controls.Paused && !sound.Playing && walk.Bookmark == bookmark && !journal.IsEvidence &&
                journal.Count == captionCount && journal.Current.Caption == room.Caption, "isolated rehearsal")) yield break;
            if (!Check(ReceiptChecks(), "receipt navigation")) yield break;
            Debug.Log("ROSE_JOURNAL_OK");
            Debug.Log("ROSE_FIELD_OK " + Screen.width + "x" + Screen.height + " smallest caption " + smallest);
            Debug.Log("ROSE_ROOM_FRAME_OK " + Application.unityVersion + " muted resume glove");
            Application.Quit(0);
        }

        // Cover delayed and missing receipts without injecting fixtures into either player's journal.
        static bool ReceiptChecks()
        {
            var journal = new ObservationLog();
            var empty = Array.Empty<string>();
            var first = new Rose.Public.Perception(1, 3, 3, "PANEL", "The lamp went out.", "", "", empty, empty);
            var radio = new Rose.Public.Perception(2, 2, 5, "RADIO", "A relay clicked twice.", "", "", empty, empty);
            var third = new Rose.Public.Perception(3, 6, 6, "PANEL", "The lamp came on.", "", "", empty, empty);
            var fourth = new Rose.Public.Perception(4, 6, 7, "RADIO", "The line went quiet.", "", "", empty, empty);
            journal.ReplaceFrom(EvidenceFrame(first, radio));
            journal.ReplaceFrom(EvidenceFrame(first, radio, third));
            if (journal.Count != 3 || journal.Current.Caption != third.Caption) return false;

            journal.Older();
            journal.ReplaceFrom(EvidenceFrame(first, radio, third, fourth));
            if (journal.Count != 4 || journal.Index != 1 || journal.Current.Caption != radio.Caption ||
                journal.Current.Stamp != "T02   Noted T05") return false;

            journal.ReplaceFrom(EvidenceFrame(first));
            if (journal.Count != 1 || journal.Current.Caption != first.Caption) return false;
            journal.ReplaceFrom(EvidenceFrame());
            return journal.Count == 0;
        }
    }
}
