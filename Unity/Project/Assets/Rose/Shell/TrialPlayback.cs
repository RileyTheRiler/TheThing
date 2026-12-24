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

        // Verify and CheckLayout move a fixed list of PNGs out of Player.
        // Write extra views directly into each run's separate log directory.
        static string EvidenceFolder()
        {
            string[] args = Environment.GetCommandLineArgs();
            int i = Array.IndexOf(args,"-logFile");
            if (i >= 0 && i+1 < args.Length && Path.IsPathRooted(args[i+1]))
                return Path.GetDirectoryName(args[i+1]);
            return Path.Combine(Application.dataPath,"..");
        }

        // Only the explicit offline verification launch takes screenshots.
        static void Capture(string name, bool besideLog = false)
        {
            string folder = besideLog ? EvidenceFolder() : Path.Combine(Application.dataPath,"..");
            var shot = ScreenCapture.CaptureScreenshotAsTexture();
            try { File.WriteAllBytes(Path.Combine(folder,name + ".png"),shot.EncodeToPNG()); }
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

        bool VentToSouthHall() => night.Choose("MOVE:N") && night.Choose("VENT_MOVE:v_ne_in") &&
            night.Choose("VENT_MOVE:v_ce_in") && night.Choose("VENT_MOVE:v_se_in");

        bool NightQuestionAt(int turn)
        {
            for (long i=night.Turn; i<turn; i++)
            {
                if (!night.Moving && !night.Begin(true)) return false;
                night.Advance();
            }
            return night.Turn == turn && !night.Moving && night.Page == NightPage.Question &&
                night.Reports.OnAir && !night.Choose("WAIT") && !night.Begin();
        }

        bool ReachDawn(string result)
        {
            for (long i=night.Turn; i<NightWatch.Dawn; i++)
                if (!night.Choose(night.Questioned ? "ANSWER:truth" : "WAIT")) return false;
            return night.Ended && night.Turn == NightWatch.Dawn && night.Reports.Outcome != null &&
                night.Frame.Events.Last().Caption.EndsWith(": "+result+".",StringComparison.Ordinal);
        }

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
            // Discard the real-time approach's fractional step before manual ticks.
            clock.Reset();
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

            Rect cueKey = default;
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
                if (room.Beat == SceneBeat.Question)
                {
                    cueKey = Choice(0,Portrait);
                    Capture("call");
                }
                if (room.Beat == SceneBeat.Cue)
                {
                    Capture("confirm");
                    if (!Check(ActionAt(0) == 1 && ActionAt(1) == 0, "safe defaults")) yield break;
                    if (!Check(cueKey.height > 0 && !cueKey.Overlaps(Choice(1,Portrait)),
                        "repeat click could broadcast")) yield break;
                    elapsed = .1f;
                    SelectAction(0);
                    if (!Check(!Busy && room.Beat == SceneBeat.Cue,"broadcast guard")) yield break;
                }
                if (room.Outside)
                {
                    if (!Check(sound.BedPlaying(Noise.Passage), "passage wind")) yield break;
                    Capture("passage",besideLog:true);
                }
                if (room.Beat == SceneBeat.Return)
                {
                    if (!Check(sound.BedPlaying(Noise.Room), "room tone on return")) yield break;
                    Capture("palmer");
                }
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
                ToggleHistory();
                var past = watch.History;
                if (!Check(past.Current?.Report == watch.Response && past.Earlier?.Report.Source == "Copper",
                    "past contact")) yield break;
                yield return frame;
                Capture("crew-history" + size, true);
                journal.Latest();
                journal.TogglePin();
                int pin = journal.PinnedIndex;
                past.Older();
                HistoryNote();
                if (!Check(Controls.Paused && reviewing && journal.Comparing && journal.PinnedIndex == pin &&
                    journal.Current.Caption == past.Current?.Report.Caption && watch.Turn == 14,
                    "history back to notes")) yield break;
                yield return frame;
                Toggle();
                Back();
                if (!Check(!watch.ReadingHistory && watch.Investigating && journal.PinnedIndex == pin &&
                    watch.Turn == 14, "return to decision")) yield break;
                Pause();
                SwitchHearing();
                if (!Check(watch == prior && watch.Turn == 5 && file == watch.Investigation && !Controls.Paused,
                    "leave hearing")) yield break;

                watch = LiveWatch.Open(slot + "-living", 1, true);
                if (!Check(watch.Living && !watch.Guest && SmokeAction("INTERROGATE:garry"),
                    "living watch")) yield break;
                var livingJournal = journal;
                var firstEncounter = watch.History.Current?.Report;
                watch = LiveWatch.Open(slot + "-living", 2, true);
                if (!Check(watch.Living && !watch.Guest && watch.Turn == 1 && SameJournal(livingJournal) &&
                    LiveWatch.Open(slot, 1, true).Guest && LiveWatch.Open(slot, 1).Turn == 5,
                    "separate living journal")) yield break;
                watch.Investigation.Select("garry");
                if (!Check(firstEncounter != null && watch.History.Current?.Report.Caption == firstEncounter.Caption,
                    "resumed encounter")) yield break;
                Debug.Log("ROSE_HISTORY_OK");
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
                SwitchCrisis();
                foreach (var step in PlayCutLoose(frame,size)) yield return step;
                if (!Check(watch == prior && watch.Turn == 5 && !Controls.Paused &&
                    LiveWatch.Open(slot,1).Turn == 5,"return from Cut Loose")) yield break;
                Debug.Log("ROSE_TRUST_OK");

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

                // A fresh guest uses the ordinary wait action. These reports come from the live watch.
                watch = LiveWatch.Open(null,32);
                ToggleMap();
                for (int turn=1; turn<=26; turn++)
                {
                    if (!Check(SmokeAction("WAIT") && watch.Turn == turn, "wait for station reports")) yield break;
                    if (turn != 20 && turn != 26) continue;

                    var notice = watch.Map.Notice;
                    if (!Check(notice != null && notice.Observed == turn && journal.Count == watch.Frame.Events.Count,
                        "current station notice")) yield break;
                    var entry = journal[(int)notice.Number-1];
                    if (!Check(entry.Caption == notice.Caption && entry.Source == notice.Source &&
                        entry.Stamp == $"T{turn:00}   Noted T{turn:00}", "station journal entry")) yield break;
                    if (turn == 20)
                    {
                        if (!Check(watch.Map.PowerReport == "Power back" &&
                            notice.Caption.StartsWith("HYPOTHERMIA WARNING: Copper ",StringComparison.Ordinal) &&
                            watch.Frame.Events.Any(e => e.Observed == turn && e.Source == "Norris" &&
                                e.Caption.Contains("over the intercom")), "cold warning above intercom")) yield break;
                    }
                    else if (!Check(watch.Map.PowerReport == "Power out" && notice.Source == "Palmer" &&
                        notice.Caption.Contains("having run through the dark: Blair is found dead"),
                        "runner in the blackout")) yield break;
                    yield return frame;
                    Capture((turn == 20 ? "cold-warning" : "runner") + size, true);
                }
                watch = prior;
                ResetWatchFocus();
                Debug.Log("ROSE_STATION_REPORTS_OK");

                // Palmer's notebook and slot never replace either MacReady watch.
                watch = null;
                string nightSlot = slot+"-night";
                night = NightWatch.Open(nightSlot,57);
                if (!Check(night.Here == 3*StationPlan.Size+7 && night.CanFind && night.Case.Count == 0 &&
                    night.Begin() && HoldNightMap, "reduced motion search from Mess Hall")) yield break;
                PaceNight(5);
                OpenJournal();
                Toggle();
                PaceNight(5);
                if (!Check(!night.Moving && night.Turn == 1, "stop search on notes")) yield break;
                // Take the grate north of the table to Radio and meet Norris at the east door.
                night = night.Restart(57);
                if (!Check(night.Choose("MOVE:N") && night.Choose("VENT_MOVE:v_ne_in") &&
                    night.Choose("MOVE:E") && night.Turn == 3, "night route to Radio")) yield break;
                if (!Check(night.InReach && night.Chance == 28 && night.Choose("TALK:norris") &&
                    night.Choose("INVITE:norris") && night.Chance == 42 && night.Witnesses.Count == 0 &&
                    night.History.Count == 2, "night conversation")) yield break;
                yield return frame;
                Capture("night-contact" + size, true);
                const int forecastTurn = 5;
                if (!Check(night.Choose(NightWatch.Take) && night.Turn == forecastTurn, "forecast is free")) yield break;
                Pause();
                Toggle();
                if (!Check(!night.Confirm() && night.Turn == forecastTurn, "cancel take")) yield break;
                var previousNight = journal;
                night = NightWatch.Open(nightSlot,1);
                if (!Check(!night.Guest && SameJournal(previousNight) && night.History.Count == 2 &&
                    night.Choose(NightWatch.Take) && night.Confirm() && !night.Confirm() &&
                    night.Reports.Taken && !night.Ended && night.Case.Count == 0, "night resume")) yield break;
                ToggleNightCrew();
                night.Cycle(1,night.Positions.Count);
                if (!Check(night.Positions.Count == 7 && night.Plotted.id == "macready" && night.Plotted.turn == 0 &&
                    night.Plotted.tile >= 0 && !night.Choose("WAIT"), "crew after takeover")) yield break;
                yield return frame;
                Capture("night-crew" + size, true);
                ToggleNightCrew();
                if (!Check(ReachDawn("NORRIS_TAKEN") && night.Case.Count > 0, "night dawn")) yield break;

                // The vent alarm and the local grate discovery arrive together.
                night = night.Restart(1);
                if (!Check(VentToSouthHall() &&
                    night.Reports.News?.Caption.StartsWith("Fuchs reports over the intercom: ",StringComparison.Ordinal) == true &&
                    night.Choose("VENT_MOVE:v_se"), "intercom alarm en route to Generator")) yield break;
                if (!Check(NightQuestionAt(14) && night.Reports.Question == "MacReady asks about turn 4.",
                    "intercom interruption")) yield break;
                previousNight = journal;
                night = NightWatch.Open(nightSlot,57);
                if (!Check(!night.Guest && SameJournal(previousNight) && night.Page == NightPage.Question &&
                    night.Reports.OnAir && night.Reports.Question == "MacReady asks about turn 4." &&
                    night.Positions.Any(p => p.id == "macready" && p.tile == 8*StationPlan.Size+13 && p.turn == 3),
                    "resume intercom and dated report")) yield break;
                if (!Check(night.Choose("REFUSE") && night.Reports.RefusedOnAir &&
                    night.Reports.News?.Caption == NightReports.Refusal, "station hears refusal")) yield break;
                if (!Check(night.Choose("CUT_POWER") && night.Page == NightPage.Risk && night.Turn == 15,
                    "power warning")) yield break;
                yield return frame;
                Capture("night-power" + size, true);
                if (!Check(night.Confirm() && night.Turn == 16 && !night.Offered("CUT_POWER") &&
                    night.Reports.News?.Caption.EndsWith("The station goes dark.",StringComparison.Ordinal) == true &&
                    ReachDawn("DAWN"), "blackout to dawn")) yield break;

                night = night.Restart(2);
                if (!Check(VentToSouthHall() && night.Choose("VENT_MOVE:v_se") &&
                    night.Choose("CUT_POWER") && night.Confirm() && night.Offered("CUT_POWER") &&
                    night.Reports.News?.Caption == "Childs restores generator power.", "same-turn repair")) yield break;

                night = night.Restart(2);
                int post = night.Lead;
                if (!Check(post >= 0 && night.LeadTurn == 0 && night.Choose("MOVE:N") &&
                    night.Choose("VENT_MOVE:v_ne_in") && night.Choose("VENT_MOVE:v_ne") &&
                    night.Here == post && night.Lead < 0 && !night.CanFind &&
                    NightWatch.Open(nightSlot,1).Lead < 0, "empty post stays unknown")) yield break;

                PlayerPrefs.SetString(nightSlot,"invalid-night");
                night = NightWatch.Open(nightSlot,20);
                if (!Check(night.Guest && NightQuestionAt(14) && night.Reports.Question == "MacReady asks about turn 11.",
                    "guest intercom question")) yield break;
                night.ChangeStory(1,false);
                night.ChangeStory(1,true);
                yield return frame;
                Capture("night-question" + size, true);
                if (!Check(night.Choose(night.Story) && night.Turn == 15 && night.Restart(1).Guest &&
                    PlayerPrefs.GetString(nightSlot) == "invalid-night", "night guest protection")) yield break;
                night = null;
                Debug.Log("ROSE_NIGHT_OK");

                if (!Check(KeepsFinishedGames(slot+"-finished"), "finished games survive the menu")) yield break;

                // The menu finds each save without touching it and never
                // replaces one without asking.
                string crewSave = PlayerPrefs.GetString(slot+"-living"), classicSave = PlayerPrefs.GetString(slot);
                OpenMenu(nightSlot,slot+"-living",slot);
                if (!Check(menu.Page == MenuPage.Title && menu.Night.Guest && !menu.Crew.Guest &&
                    menu.Crew.Turn == 1 && menu.Classic.Turn == 5, "menu saves")) yield break;
                yield return frame;
                Capture("menu" + size, true);
                menu.Choose(0);
                yield return frame;
                Capture("menu-human" + size, true);
                menu.Choose(0);
                if (!Check(menu.Page == MenuPage.Saved && watch == null, "saved watch first")) yield break;
                yield return frame;
                Capture("menu-saved" + size, true);
                menu.Choose(1);
                if (!Check(menu.Page == MenuPage.Replace && !menu.Rows[menu.Index].Warning,
                    "ask before replacing")) yield break;
                yield return frame;
                Capture("menu-replace" + size, true);
                menu.Choose(1);
                menu.Choose(0);
                if (!Check(menu == null && watch.Living && watch.Turn == 1 && !Controls.Paused &&
                    PlayerPrefs.GetString(slot+"-living") == crewSave && PlayerPrefs.GetString(slot) == classicSave,
                    "continue from the menu")) yield break;
                watch = LiveWatch.PracticeCase();
                Pause();
                LeaveGame();
                if (!Check(menu?.Page == MenuPage.Leave && !menu.Rows[menu.Index].Warning, "warn guests")) yield break;
                yield return frame;
                Capture("menu-leave" + size, true);
                menu.Choose(1);
                if (!Check(menu == null && watch.Practice && Controls.Paused, "stay in the game")) yield break;
                Toggle();
                watch = null;
                Debug.Log("ROSE_MENU_OK");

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
                menu = null;
                watch = null;
                night = null;
                PlayerPrefs.DeleteKey(slot + "-night");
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

        // A finished game opens on its ending. Only a confirmed restart replaces it,
        // and that leaves the other two alone.
        bool KeepsFinishedGames(string prefix)
        {
            string[] slots = { prefix+"-night", prefix+"-living", prefix };
            var palmer = new AlienSession(57);
            while (!palmer.Ended)
                if (!palmer.TrySubmit(palmer.Prepare(palmer.Read().Actions.Contains("ANSWER:truth") ?
                    "ANSWER:truth" : "WAIT"),out _)) return false;
            var crew = ClassicSession.WithLivingCrew(32,1);
            var classic = new ClassicSession(32,1);
            if (!crew.TrySubmit(crew.Prepare("WAIT"),out _) ||
                !classic.TrySubmit(classic.Prepare("WAIT"),out _)) return false;
            string[] endings = { palmer.Save(), crew.Save(), classic.Save() };

            bool Kept(int except = -1) => Enumerable.Range(0,slots.Length)
                .All(i => i == except || PlayerPrefs.GetString(slots[i]) == endings[i]);
            void Pick(int game)
            {
                night = null;
                watch = null;
                OpenMenu(slots[0],slots[1],slots[2]);
                menu.Choose(game == 0 ? 1 : 0);
                if (game > 0) menu.Choose(game-1);
            }
            bool Playing(int game, bool ended) => menu == null && (game == 0 ? night != null && night.Ended == ended :
                watch != null && watch.Ended == ended && watch.Living == (game == 1));

            try
            {
                for (int i=0; i<slots.Length; i++) PlayerPrefs.SetString(slots[i],endings[i]);
                for (int i=0; i<slots.Length; i++)
                {
                    Pick(i);
                    menu.Choose(menu.Index);
                    if (!Playing(i,true) || !Kept()) return false;

                    // Enter on the focused row and Esc on the last row both cancel.
                    Pick(i);
                    for (int cancel=0; cancel<2; cancel++)
                    {
                        menu.Choose(1);
                        if (menu?.Page != MenuPage.Replace || menu.Rows[menu.Index].Warning) return false;
                        menu.Choose(cancel == 0 ? menu.Index : menu.Rows.Count-1);
                        if (menu?.Page != MenuPage.Saved || !Kept()) return false;
                    }

                    menu.Choose(1);
                    menu.Choose(0);
                    if (!Playing(i,false) || !Kept(i) || PlayerPrefs.GetString(slots[i]) == endings[i]) return false;
                    PlayerPrefs.SetString(slots[i],endings[i]);
                }
                return true;
            }
            finally
            {
                menu = null;
                night = null;
                watch = null;
                foreach (string saved in slots) PlayerPrefs.DeleteKey(saved);
            }
        }

        IEnumerable PlayCutLoose(WaitForEndOfFrame frame,string size)
        {
            bool Release(string person)
            {
                string action = "RELEASE:"+person;
                if (SmokeAction(action) || watch.PendingAction != action) return false;
                long turn = watch.Turn;
                CommitDecision();
                return !watch.Deciding && watch.Turn == turn+1;
            }

            if (!Check(watch.CutLoose && watch.Guest && watch.Facing && watch.Turn == 10 &&
                watch.Ropes.Subject == "palmer","join Cut Loose")) yield break;
            yield return frame;
            Capture("cut-loose"+size,true);
            if (!Check(!SmokeAction("RELEASE:palmer") && watch.PendingAction == "RELEASE:palmer",
                "release needs confirmation")) yield break;
            Back();
            if (!Check(watch.Facing && !watch.Deciding && watch.Turn == 10,"keep the ropes tied")) yield break;
            if (!Check(SmokeAction("OBSERVE:palmer") && watch.CanStandBy,"first look")) yield break;
            watch.StandBy();
            if (!Check(watch.Turn == 14 && SmokeAction("OBSERVE:palmer") && watch.Ropes.BreathChanged &&
                watch.Ropes.First.Observed == 15 && watch.Ropes.Second.Observed == 11,"two dated looks")) yield break;
            yield return frame;
            Capture("breath-check"+size,true);
            RopesNote(watch.Ropes.Second);
            if (!Check(reviewing && journal.Current.Caption == watch.Ropes.Second.Caption && watch.Turn == 15,
                "original observation")) yield break;
            Toggle();
            Restart();
            Restart();
            if (!Check(Release("palmer") && watch.Map.PowerReport == "Power back" && CanPlanRadio &&
                watch.Ropes.First.Caption == "Palmer restores generator power.","extra hands")) yield break;
            yield return frame;
            Capture("power-back"+size,true);
            PlanRadio();
            if (!Check(!watch.Facing && watch.Map.Plan.Open && watch.Map.Plan.Destination == StationPlan.Radio &&
                watch.Turn == 11 && !watch.Walking,"plan without moving")) yield break;
            Restart();
            Restart();
            if (!Check(SmokeAction("OBSERVE:palmer"),"revisit generator")) yield break;
            watch.StandBy();
            if (!Check(Release("palmer") && watch.Ropes.Threat == "palmer" && !watch.CanStandBy &&
                RopesOffer(KeyCode.O) < 0 && RopesOffer(KeyCode.X) >= 0,"ambush after waiting")) yield break;
            yield return frame;
            Capture("loose-ambush"+size,true);
            var ambushFrame = watch.Frame;
            LeaveRopes(true);
            if (!Check(watch.Mapping && !watch.Investigating && !watch.Facing && watch.Encounter == null &&
                watch.Frame == ambushFrame, "go straight to the map after an ambush")) yield break;
            yield return frame;
            Capture("crisis-map"+size,true);
            Pause();
            BackToRopes();
            if (!Check(watch.Facing && watch.Investigation.Subject == "palmer" && watch.Frame == ambushFrame &&
                journal.Count == ambushFrame.Events.Count, "return to the same decision")) yield break;

            // Repeat from the ordinary crew file. An alert should still open
            // there, and an explicit return to the ropes should dismiss it.
            Restart();
            Restart();
            if (!Check(SmokeAction("OBSERVE:palmer"),"look before leaving")) yield break;
            watch.StandBy();
            LeaveRopes();
            if (!Check(Release("palmer") && watch.Encounter?.Ambushed == true,"crew file alert")) yield break;
            var alert = watch.Encounter.Lead;
            Pause();
            BackToRopes();
            if (!Check(watch.Facing && watch.Encounter == null && watch.Frame.Events.Contains(alert) &&
                journal.Count == watch.Frame.Events.Count, "retain the report without the overlay")) yield break;

            NextCrisis();
            if (!Check(watch.Ropes.Threat == "fuchs" && !watch.CanStandBy && Release("garry") &&
                watch.Map.Outcome != null && watch.Ropes.First.Caption == "Fuchs was killed by Garry.",
                "crew intervention")) yield break;
            yield return frame;
            Capture("last-stand"+size,true);
            Restart();
            Restart();
            if (!Check(SmokeAction("WAIT") && watch.Map.Outcome != null &&
                watch.Frame.Events.Any(e => e.Caption.Contains("MacReady was killed by Fuchs")),"hold off")) yield break;
            NextCrisis();
            if (!Check(watch.Ropes.Cold && !watch.CanStandBy && SmokeAction("OBSERVE:norris") &&
                Release("norris") && watch.Map.PowerReport == "Power back","restart in the cold")) yield break;
            NextCrisis();
            if (!Check(watch.Map.Signal != null && watch.Ropes.First.Source == "Norris" &&
                watch.Ropes.Second.Observed == 16,"check the alibi")) yield break;
            yield return frame;
            Capture("last-flight"+size,true);
            if (!Check(Release("norris") && watch.Map.Outcome?.Contains("assimilated") == true,
                "risk before rescue")) yield break;
            var finished = watch.Frame;
            watch.Ropes.ToggleReview();
            if (!Check(watch.Ropes.Reviewing && watch.Ropes.Top.Source == "Norris" &&
                watch.Ropes.Bottom.Observed == 16 && watch.Frame == finished && journal.PinnedIndex == -1,
                "review without rewinding")) yield break;
            yield return frame;
            Capture("before-choice"+size,true);
            watch.Ropes.ToggleReview();
            NextCrisis();
            if (!Check(watch.Crisis == 1 && watch.Turn == 15 && watch.Ropes.Threat == "palmer",
                "preserve each crisis")) yield break;
            Pause();
            SwitchCrisis();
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
