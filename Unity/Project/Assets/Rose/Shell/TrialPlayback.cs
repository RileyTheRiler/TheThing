using System;
using System.Collections;
using System.IO;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        bool drivingTest, probePortraitNotes;

        // Only the explicit offline verification launch takes screenshots.
        static void Capture(string name)
        {
            var shot = ScreenCapture.CaptureScreenshotAsTexture();
            File.WriteAllBytes(Path.Combine(Application.dataPath, "..", name + ".png"), shot.EncodeToPNG());
            Destroy(shot);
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
            Capture("journal-" + Screen.width + "x" + Screen.height);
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

            // Exercise the public evidence layout only in the isolated smoke player.
            var empty = Array.Empty<string>();
            var first = new Rose.Public.Perception(1, 3, 3, "PANEL", "The lamp went out.", "", "", empty, empty);
            var radio = new Rose.Public.Perception(2, 2, 5, "RADIO", "A relay clicked twice.", "", "", empty, empty);
            var third = new Rose.Public.Perception(3, 6, 6, "PANEL", "The lamp came on.", "", "", empty, empty);
            var fourth = new Rose.Public.Perception(4, 6, 7, "RADIO", "The line went quiet.", "", "", empty, empty);
            journal.ReplaceFrom(EvidenceFrame(first, radio));
            journal.ReplaceFrom(EvidenceFrame(first, radio, third));
            if (!Check(journal.Count == 3 && journal.Current.Caption == third.Caption, "follow latest receipt")) yield break;

            journal.Older();
            journal.ReplaceFrom(EvidenceFrame(first, radio, third, fourth));
            yield return frame;
            if (!Check(journal.Count == 4 && journal.Index == 1 && journal.Current.Caption == radio.Caption &&
                journal.Current.Stamp == "T02   Noted T05", "retain older receipt without event ID")) yield break;
            Capture("receipt-" + Screen.width + "x" + Screen.height);

            journal.ReplaceFrom(EvidenceFrame(first));
            if (!Check(journal.Count == 1 && journal.Current.Caption == first.Caption, "missing receipt fallback")) yield break;
            journal.ReplaceFrom(EvidenceFrame());
            yield return frame;
            if (!Check(journal.Count == 0, "clear stale receipts")) yield break;
            Debug.Log("ROSE_JOURNAL_OK");
            Debug.Log("ROSE_FIELD_OK " + Screen.width + "x" + Screen.height + " smallest caption " + smallest);
            Debug.Log("ROSE_ROOM_FRAME_OK " + Application.unityVersion + " muted resume glove");
            Application.Quit(0);
        }
    }
}
