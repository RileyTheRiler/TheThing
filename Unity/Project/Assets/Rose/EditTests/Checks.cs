using System;
using System.IO;
using System.Collections.Generic;
using Rose.Public;
using Rose.Presentation;
using Rose.Persistence;
using Rose.Simulation;

namespace Rose.Tests
{
    public static class Checks
    {
        public static void Room()
        {
            foreach(var path in new[]{"000000000000","000010000000","00000010000","000000200000","001000100000","10000000"})
            {
                var game=new Rehearsal();
                foreach(char c in path)
                {
                    if(game.Offers.Length==0) break;
                    int i=c-'0';
                    while(game.X!=game.Targets[i]) Require(game.Step(game.X<game.Targets[i]?9:8));
                    Require(game.Step(i));
                    var restored=new Rehearsal(game.History);
                    Require(restored.Caption==game.Caption);
                    game=restored;
                }
                Require(game.Offers.Length==0);
                Require(game.Glove==(path.Contains("2")||path.StartsWith("001")));
            }
        }
        static void Require(bool ok)
        {
            if (!ok) throw new Exception("Contract check failed");
        }

        static void Reject<T>(Action action) where T : Exception
        {
            try { action(); }
            catch (T) { return; }
            throw new Exception("Expected " + typeof(T));
        }

        public static void Input()
        {
            var c = new Controls();
            Require(c.Press("Tap") == c.Press("Click"));
            c.Rebind("E", "F");
            Require(c.Press("E") == null && c.Press("F") == Intent.Interact);
            Reject<ArgumentException>(() => c.Rebind("J", "F"));
            c.Press("Drag");
            Require(c.Steering);
            c.Press("Release");
            Require(!c.Steering);
            c.Press("Drag");
            c.Suspend();
            Require(!c.Steering && c.Press("W") == null);
            c.ResumeExplicitly();
            Require(!c.Steering && c.Press("W") == Intent.North);
        }

        public static void Audio()
        {
            var p = new Preferences { Mono = true };
            p.SetLevel(Bus.Voice, 0.5f);
            Require(p.Mix(Bus.Voice, 1, 0) == (0.25f, 0.25f));
            Require(p.Mix(Bus.Music, 1, 1) == (1f, 1f));
            p.Muted = true;
            Require(p.Mix(Bus.Effects, 1, 1) == (0f, 0f));
            Reject<ArgumentOutOfRangeException>(() => p.SetLevel(Bus.Voice, float.NaN));
        }

        sealed class Sink : IOutput
        {
            public string Trace = "";
            public void Draw(Frame frame, Preferences preferences)
            {
                Trace += string.Join(",", frame.Objects) + "|" + string.Join(",", frame.Actions)
                    + "|" + string.Join(",", frame.Route);
            }
            public void Caption(Perception e) => Trace += "|" + e.Caption + " " + e.Direction;
            public void Sound(string cue, string direction) => Trace += "|" + cue;
        }

        public static void Presentation()
        {
            var names = new[] { "public" };
            var e = new Perception(3, 5, 9, "source", "signal", "left", "tone", names, names);
            var view = new Frame(names, new[] { "a" }, new[] { "b" }, new[] { e });
            names[0] = "changed";
            Require(e.Participants[0] == "public" && e.Occurred != e.Observed);
            Reject<ArgumentException>(() => new Frame(names, names, names, new[] { e, e }));
            var sink = new Sink();
            var p = new Preferences { Muted = true, ReducedMotion = true };
            var presenter = new Presenter(0);
            presenter.Show(view, p, sink);
            Require(sink.Trace == "public|a|b|signal left");
            p.Muted = false;
            sink.Trace = "";
            new Presenter(presenter.Delivered).Show(view, p, sink);
            Require(sink.Trace == "public|a|b");
            sink.Trace = "";
            new Presenter(0).Show(view, p, sink);
            Require(sink.Trace == "public|a|b|signal left|tone");
        }

        public static void Topics()
        {
            var a = new Topic("a", "speaker", "offer", "b");
            var b = new Topic("b", null, "offer", null);
            var used = new HashSet<string>();
            void Validate(params Topic[] nodes) => Narrative.Validate("a", nodes,
                new HashSet<string>(), new HashSet<string> { "offer" }, used);
            Validate(a, b);
            Reject<ArgumentException>(() => Validate(a));
            Reject<ArgumentException>(() => Validate(a, b, new Topic("c", null, "offer", null)));
            Reject<ArgumentException>(() => Validate(new Topic("a", "x", "offer", "a")));
            used.Add("b");
            Reject<ArgumentException>(() => Validate(a, b));
        }

        public static void Save()
        {
            var path = Path.Combine(Path.GetTempPath(), Guid.NewGuid() + ".sav");
            try
            {
                CheckpointStore.Save(path, new Checkpoint(1, 0, 0, 1, 2));
                CheckpointStore.Save(path, new Checkpoint(2, 1, 3, 0, uint.MaxValue));
                var loaded = CheckpointStore.Read(path);
                Require(loaded.Tick == 2 && loaded.Sequence == 1 && loaded.Delivered == 3 &&
                    loaded.WorldStream == 0 && loaded.WeatherStream == uint.MaxValue);
                var data = File.ReadAllBytes(path);
                data[6] ^= 1;
                File.WriteAllBytes(path, data);
                Reject<InvalidDataException>(() => CheckpointStore.Read(path));
                Reject<InvalidDataException>(() => CheckpointStore.Save(path, loaded));
                Require(CheckpointStore.Read(path + ".bak").Tick == 1);
            }
            finally
            {
                File.Delete(path);
                File.Delete(path + ".bak");
            }
        }
    }
}
