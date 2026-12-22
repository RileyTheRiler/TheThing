using System;
using System.IO;
using UnityEngine;
using UnityEngine.Video;
using Rose.Public;

namespace Rose.Shell
{
    public sealed class Opening : MonoBehaviour
    {
        public bool Ready { get; private set; }
        public ISession Session { get; set; }
        VideoPlayer movie;
        AudioSource sound;
        Texture2D carrier;
        double began, lastProgress;
        long lastFrame = -1;
        string input = "", output = "";
        GUIStyle text;
        int entered;
        double Now => Time.realtimeSinceStartupAsDouble;
        bool probe, testSkip;
        float peak;
        readonly float[] samples = new float[1024];

        void Start()
        {
            var args = Environment.GetCommandLineArgs();
            testSkip = Array.IndexOf(args, "-roseSkipTest") >= 0;
            probe = testSkip || Array.IndexOf(args, "-roseOpeningTest") >= 0;
            if (probe) Application.runInBackground = true;
            carrier = Resources.Load<Texture2D>("Carrier");
            sound = gameObject.AddComponent<AudioSource>();
            sound.playOnAwake = false;
            sound.spatialBlend = 0;
            movie = gameObject.AddComponent<VideoPlayer>();
            movie.playOnAwake = false;
            movie.renderMode = VideoRenderMode.APIOnly;
            movie.source = VideoSource.Url;
            movie.url = Path.Combine(Application.streamingAssetsPath, "Opening.mp4");
            movie.audioOutputMode = VideoAudioOutputMode.AudioSource;
            movie.controlledAudioTrackCount = 1;
            movie.EnableAudioTrack(0, true);
            movie.SetTargetAudioSource(0, sound);
            movie.waitForFirstFrame = true;
            movie.skipOnDrop = false;
            movie.isLooping = false;
            movie.sendFrameReadyEvents = true;
            movie.frameReady += FrameDecoded;
            movie.loopPointReached += End;
            movie.errorReceived += Fail;
            lastProgress = Now;
            movie.Play();
        }

        void FrameDecoded(VideoPlayer player, long frame)
        {
            lastFrame = frame;
            lastProgress = Now;
        }

        void End(VideoPlayer player)
        {
            lastFrame = Math.Max(lastFrame, player.frame);
            Finish("end");
        }
        void Fail(VideoPlayer player, string reason) => Finish(reason);
        public void Skip() => Finish("skip");

        void Finish(string reason)
        {
            if (Ready) return;
            Ready = true;
            entered = Time.frameCount;
            began = Now;
            movie.frameReady -= FrameDecoded;
            movie.loopPointReached -= End;
            movie.errorReceived -= Fail;
            movie.Stop();
            sound.Stop();
            Debug.Log($"Rose terminal {reason} frame={lastFrame} audioPeak={peak}");
            if (probe)
            {
                Submit("HELP");
                bool ok = carrier && peak > .0001f && output.Length > 0 &&
                    (testSkip ? reason == "skip" && lastFrame >= 24 && lastFrame < 100 :
                    reason == "end" && lastFrame == 479);
                Debug.Log("ROSE_INTRO_TEST " + ok);
                Application.Quit(ok ? 0 : 1);
            }
        }

        void Update()
        {
            if (Ready) return;
            if (movie.frame > lastFrame)
            {
                lastFrame = movie.frame;
                lastProgress = Now;
            }
            if (probe)
            {
                AudioListener.GetOutputData(samples, 0);
                foreach (float sample in samples) peak = Mathf.Max(peak, Mathf.Abs(sample));
                if (testSkip && lastFrame >= 36) Skip();
            }
            if (Now - lastProgress > 10) Finish("timeout");
        }

        public void Submit(string command)
        {
            if (!Ready) return;
            input = "";
            switch (command.Trim().ToUpperInvariant())
            {
                case "LOG": output = ""; break;
                case "HELP": output = "LOG   READ TRANSMISSION\nSTATUS   CHECK LINK\nCLEAR   CLEAR SCREEN"; break;
                case "STATUS": output = "02:17   RX OFFLINE\nCARRIER LOST"; break;
                case "CLEAR": output = " "; break;
                default:
                    output = "TYPE HELP FOR COMMANDS";
                    if (Session != null)
                    {
                        var frame = Session.Read();
                        foreach (var action in frame.Actions)
                            if (string.Equals(action, command, StringComparison.OrdinalIgnoreCase))
                            {
                                output = Session.TrySubmit(new Command(Time.frameCount, Time.frameCount, action, ""), out var error)
                                    ? string.Join("\n", Session.Read().Objects) : error;
                                break;
                            }
                    }
                    break;
            }
        }

        void OnGUI()
        {
            if (!movie) return;
            var e = Event.current;
            if (!Ready && (e.type == EventType.MouseDown || (e.type == EventType.KeyDown &&
                (e.keyCode == KeyCode.Escape || e.keyCode == KeyCode.Space || e.keyCode == KeyCode.Return))))
            {
                e.Use();
                Skip();
            }
            if (Ready && Time.frameCount > entered && e.type == EventType.KeyDown)
            {
                if (e.keyCode == KeyCode.Return && input.Length > 0) Submit(input);
                else if (e.keyCode == KeyCode.Backspace && input.Length > 0) input = input.Substring(0, input.Length - 1);
                else if (e.character >= 32 && e.character < 127 && input.Length < 25) input += char.ToUpperInvariant(e.character);
                e.Use();
            }
            if (e.type != EventType.Repaint) return;
            GUI.color = Color.black;
            GUI.DrawTexture(new Rect(0,0,Screen.width,Screen.height), Texture2D.whiteTexture);
            GUI.color = Color.white;
            var old = GUI.matrix;
            float k = Mathf.Min(Screen.width / 1920f, Screen.height / 1080f);
            GUI.matrix = Matrix4x4.TRS(new Vector3((Screen.width-1920*k)/2,(Screen.height-1080*k)/2,0), Quaternion.identity, Vector3.one*k);
            Texture image = Ready ? carrier : movie.texture;
            if (image) GUI.DrawTexture(new Rect(0,0,1920,1080), image, ScaleMode.StretchToFill, false);
            if (Ready)
            {
                bool blink = (Now-began)%1 < .5;
                GUI.color = new Color(.008f,.077f,.052f);
                if (output.Length > 0) GUI.DrawTexture(new Rect(233,241,1470,568), Texture2D.whiteTexture);
                if (!blink || input.Length > 0) GUI.DrawTexture(new Rect(362,874,66,34), Texture2D.whiteTexture);
                GUI.color = Color.white;
                if (text == null)
                {
                    text = new GUIStyle { fontSize = 53, richText = false };
                    text.normal.textColor = new Color(.53f,.98f,.67f);
                }
                GUI.Label(new Rect(286,301,1350,480),output,text);
                if (input.Length > 0) GUI.Label(new Rect(370,836,1320,86),input+(blink ? "_" : ""),text);
            }
            GUI.matrix = old;
        }
    }
}
