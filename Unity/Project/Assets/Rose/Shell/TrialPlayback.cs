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
                if (room.Outside && !Check(sound.BedPlaying(Noise.Passage), "passage wind")) yield break;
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
            Debug.Log("ROSE_FIELD_OK " + Screen.width + "x" + Screen.height + " smallest caption " + smallest);
            Debug.Log("ROSE_ROOM_FRAME_OK " + Application.unityVersion + " muted resume glove");
            Application.Quit(0);
        }
    }
}
