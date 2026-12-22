using System;
using System.Collections;
using System.IO;
using Rose.Presentation;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        bool drivingTest;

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
            Capture("journal-" + Screen.width + "x" + Screen.height,besideLog:true);
            journal.Older();
            yield return frame;
            journal.Newer();
            if (!Check(journal.Index == journal.Count-1 && Controls.Paused && walk.Bookmark == bookmark &&
                !sound.Playing, "silent review")) yield break;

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
            Capture("receipt-" + Screen.width + "x" + Screen.height,besideLog:true);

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
