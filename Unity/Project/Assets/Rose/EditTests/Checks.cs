using System;
using System.IO;
using System.Linq;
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
                    Require(restored.Caption==game.Caption && restored.Recording==game.Recording &&
                        restored.CoverHeld == game.CoverHeld);
                    if (game.Recording) Require(game.CoverHeld);
                    if (path.StartsWith("1")) Require(!game.CoverHeld);
                    if(game.Beat==SceneBeat.Switch) Require(game.Recording==(i==0));
                    if(game.Beat==SceneBeat.Question) Require(game.Offers.Length==(path.StartsWith("001") || path.StartsWith("1") ? 2 : 3));
                    game=restored;
                }
                Require(game.Offers.Length==0);
                Require(game.Glove==(path.Contains("2")||path.StartsWith("001")));
            }
        }
        static RoomWalk Decide(RoomWalk walk, int action)
        {
            Require(walk.Approach(action));
            for (int i = 0; i < 80; i++)
            {
                if (walk.Tick() != Footfall.Act) continue;
                var restored = new RoomWalk(walk.Bookmark);
                Require(restored.Position.Equals(walk.Position) && restored.Room.Caption == walk.Room.Caption);
                Require(restored.Room.Speaker == walk.Room.Speaker);
                return restored;
            }
            throw new Exception("Stalled action");
        }

        public static void Walk()
        {
            var walk = new RoomWalk();
            Require(!walk.Walk(new Spot(0, 7)));
            Require(walk.Approach(0));
            walk.Tick();
            walk.Tick(1);
            Require(!walk.Moving && walk.Pending == -1 && walk.Room.Beat == SceneBeat.Favor);
            foreach (var target in new[]{new Spot(0,0), new Spot(17,7), new Spot(-17,7),
                new Spot(0,17), new Spot(0,0), new Spot(-15,24)})
            {
                Require(walk.Walk(target));
                int ticks = 0;
                while (walk.Moving)
                {
                    var p = walk.Position;
                    Require(walk.Tick() == Footfall.Walk);
                    var q = walk.Position;
                    Require(RoomWalk.Open(q) && RoomWalk.Open(new Spot(q.X, p.Row)) &&
                        RoomWalk.Open(new Spot(p.X, q.Row)));
                    Require(Math.Abs(p.X-q.X) <= 1 && Math.Abs(p.Row-q.Row) <= 1 && ++ticks <= 60);
                }
                Require(walk.Position.Equals(target));
            }
            Reject<FormatException>(() => new RoomWalk("R1/7"));
            Reject<FormatException>(() => new RoomWalk("R1/22/23"));
            Reject<FormatException>(() => new RoomWalk("R19a/18"));

            // The previous player walked to the door before hanging up.
            var old = new Rehearsal();
            for (int i = 0; i < 8; i++)
            {
                while (old.X != old.Targets[0]) Require(old.Step(old.X < old.Targets[0] ? 9 : 8));
                Require(old.Step(0));
            }
            Require(old.Playback && old.Targets[0] == Rehearsal.Intercom);
            var prior = new RoomWalk(old.History + new string('8', 34) + "00");
            Require(prior.Room.Outside && prior.Position.Equals(RoomWalk.Place(Rehearsal.Exit)));
            Require(Decide(prior, 0).Room.Speaker == Source.Palmer);

            string Replay(int fps)
            {
                var clock = new WalkClock();
                int tick = 0;
                var run = new RoomWalk();
                for (int f = 0; f < fps * 5; f++)
                {
                    int steps = clock.Add(1f/fps);
                    for (int i=0;i<steps;i++)
                    {
                        if (tick == 0) run.Walk(new Spot(17, 7));
                        if (tick == 15) run.Approach(0);
                        run.Tick(tick == 5 ? -1 : 0);
                        tick++;
                    }
                }
                Require(tick == 50 && run.Room.Beat == SceneBeat.Cover);
                return run.Bookmark;
            }
            Require(Replay(5) == Replay(30) && Replay(30) == Replay(60) && Replay(60) == Replay(120));
        }

        public static void Replies()
        {
            for (int promise = 0; promise < 2; promise++)
            for (int reply = 0; reply < 3; reply++)
            for (int glove = 0; glove <= (reply == 2 ? 1 : 0); glove++)
            {
                var walk = new RoomWalk();
                foreach (int i in new[]{2,1,0,0,0,promise,0}) walk = Decide(walk, i);
                Require(walk.Room.Beat == SceneBeat.Question && walk.Room.Offers.Length == 3);
                string before = walk.Bookmark;
                walk = Decide(walk, 0);
                Require(walk.Room.Beat == SceneBeat.Cue && !walk.Room.Playback);
                walk = Decide(walk, 1);
                Require(walk.Bookmark == before);
                walk = Decide(walk, reply);
                if (reply == 0) walk = Decide(walk, 0);
                Require(walk.Room.Playback == (reply == 0));
                Require(walk.Position.Equals(RoomWalk.Place(Rehearsal.Intercom)));
                walk = Decide(walk, 0);
                Require(walk.Position.X == Rehearsal.Intercom);
                walk = Decide(walk, 0);
                Require(walk.Room.Outside && !walk.Walk(new Spot(0, 17)));
                walk = Decide(walk, 0);
                Require(walk.Room.Speaker == (reply == 0 ? Source.Palmer : Source.Norris));
                if (reply == 0) Require(walk.Room.Caption.Contains("birthday") == (promise == 0));
                walk = Decide(walk, 0);
                if (reply == 2) walk = Decide(walk, glove);
                Require(walk.Room.TurnAway == (reply == 0) && walk.Room.Signed == (reply == 1) &&
                    walk.Room.Glove == (reply == 2 && glove == 0));
                Require(!walk.Approach(0));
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

        public static void Foley()
        {
            foreach (Noise cue in Enum.GetValues(typeof(Noise)))
            {
                float[] a = RoomFoley.Samples(cue), b = RoomFoley.Samples(cue);
                Require(a.Length == b.Length && a.Length > 0);
                double energy = 0;
                for (int i = 0; i < a.Length; i++)
                {
                    Require(a[i] == b[i] && Math.Abs(a[i]) < .65);
                    energy += a[i] * a[i];
                }
                Require(energy / a.Length > .000003);
                if (cue == Noise.Room || cue == Noise.Passage || cue == Noise.Reels)
                    Require(Math.Abs(a[0] - a[a.Length - 1]) < .1);
            }
            var clicks = RoomFoley.Samples(Noise.Switch);
            var retry = RoomFoley.Samples(Noise.Retry);
            int i1 = RoomFoley.Rate * 12 / 100 + 10, i2 = RoomFoley.Rate * 38 / 100 + 10;
            Require(clicks[i1] != 0 && clicks[i1] != retry[i1] && clicks[i2] == retry[i2]);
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

        // The last action can reveal evidence even when the turn limit ends the watch.
        static void FinalTurnEvidence()
        {
            var session = new Rose.Simulation.ClassicSession(2, maxTurns: 2);
            Require(session.TrySubmit(session.Prepare("MOVE:S"), out _));
            var before = session.Read();
            Require(session.TrySubmit(session.Prepare("VENT_MOVE:v_nc"), out _));
            var restored = Rose.Simulation.ClassicSession.Resume(session.Save());
            foreach (var frame in new[] { session.Read(), restored.Read() })
            {
                Require(frame.Actions.Count == 0 && frame.Events.Count == before.Events.Count + 3);
                var journal = new ObservationLog();
                journal.ReplaceFrom(before);
                journal.ReplaceFrom(frame);
                Require(journal.Current.Source == "Station" &&
                    journal.Current.Caption == "Simulation ended on turn 2: TURN_LIMIT.");
                journal.Older();
                Require(journal.Current.Source == "MacReady" &&
                    journal.Current.Caption == "The vent grate in Mess Hall has been pushed ajar.");
                journal.Older();
                Require(journal.Current.Caption == "MacReady crawls through vents to Mess Hall.");
            }
        }

        // Use the player's offers, journal and map. No private crew or station state.
        public static void StationReports()
        {
            var session = new Rose.Simulation.ClassicSession(2);
            var map = new StationMap();
            var journal = new ObservationLog();
            void Act(string action)
            {
                if (!session.TrySubmit(session.Prepare(action), out string why))
                    throw new Exception($"Station turn {session.Tick} rejected {action}. {why}");
            }
            void Resume()
            {
                var before = session.Read();
                session = Rose.Simulation.ClassicSession.Resume(session.Save());
                var frame = session.Read();
                map.ReplaceFrom(frame);
                journal.ReplaceFrom(frame);
                Require(before.Actions.SequenceEqual(frame.Actions) && before.Events.Count == journal.Count);
                for (int i = 0; i < journal.Count; i++)
                {
                    var item = before.Events[i];
                    Require(journal[i].Source == item.Source && journal[i].Caption == item.Caption &&
                        journal[i].Stamp == $"T{item.Occurred:00}   Noted T{item.Observed:00}");
                }
            }
            void WaitUntil(int turn)
            {
                while (session.Tick < turn) Act("WAIT");
                Resume();
            }

            foreach (string step in new[] { "MOVE:S", "VENT_MOVE:v_ce_in", "VENT_MOVE:v_ce", "VENT_MOVE:v_ne", "FETCH_FUEL" })
                Act(step);
            Resume();
            Require(map.HasDrum && map.Offer("FETCH_FUEL") < 0 && map.PowerReport == "Power out");
            var loaded = session.Read();
            Require(!session.TrySubmit(session.Prepare("FETCH_FUEL"), out _) && ReferenceEquals(loaded, session.Read()));
            Act("VENT_MOVE:v_ce");
            Act("VENT_MOVE:v_se");
            Act("REFUEL");
            Resume();
            Require(!map.HasDrum && map.Refuel?.Observed == 8 && map.PowerReport == "Power out");
            Act("REPAIR_GENERATOR");
            Resume();
            Require(map.PowerReport == "Power out" && map.Offer("REPAIR_GENERATOR") >= 0);
            Act("REPAIR_GENERATOR");
            Resume();
            Require(map.PowerReport == "Power back" && map.Offer("REPAIR_GENERATOR") < 0);

            session = new Rose.Simulation.ClassicSession(32);
            journal.Reset();
            WaitUntil(17);
            Require(map.PowerReport == "Power back" && map.Notice.Source == "Station" &&
                map.Notice.Participants.Count == 0);
            WaitUntil(20);
            Require(map.Notice.Caption.StartsWith("HYPOTHERMIA WARNING: Copper ", StringComparison.Ordinal) &&
                map.Notice.Participants.Single() == "copper" &&
                session.Read().Events.Any(e => e.Observed == 20 && e.Source == "Norris" &&
                    e.Caption.Contains("over the intercom")));
            WaitUntil(26);
            Require(map.PowerReport == "Power out" && map.Notice.Source == "Palmer" &&
                map.Notice.Participants.Single() == "blair" && map.Notice.Caption.Contains("having run through the dark") &&
                session.Read().Events.Any(e => e.Observed == 24 && e.Caption == "Copper was killed by hypothermia."));

            session = new Rose.Simulation.ClassicSession(64);
            journal.Reset();
            WaitUntil(24);
            Require(map.Notice.Source == "Station" && map.Notice.Caption.Contains("Fuchs misses the head count") &&
                !session.Read().Events.Any(e => e.Caption.Contains("Fuchs is shaking badly")));

            session = new Rose.Simulation.ClassicSession(7);
            journal.Reset();
            WaitUntil(60);
            Require(map.Notice.Caption.Contains("Fuel is running low") && map.PowerReport == "Power back");
            WaitUntil(75);
            Require(map.Notice.Caption.Contains("The tank is dry") && map.PowerReport == "Power out");
        }

        public static void ClassicSession()
        {
            FinalTurnEvidence();
            var session = new Rose.Simulation.ClassicSession(1, 120);
            ISession api = session;
            var initial = api.Read();
            Require(session.Tick == 0 && session.NextSequence == 0 && ReferenceEquals(initial, api.Read()));
            Require(!api.TrySubmit(new Command(99, 0, "WAIT", null), out string stale) && !string.IsNullOrEmpty(stale));
            Require(!api.TrySubmit(new Command(0, 0, "OBSERVE", "nobody"), out string denied) && !string.IsNullOrEmpty(denied));
            Require(session.Tick == 0 && session.NextSequence == 0 && ReferenceEquals(initial, api.Read()));

            Require(api.TrySubmit(session.Prepare("OBSERVE:garry"), out string error) && error == null);
            var after = api.Read();
            Require(session.Tick == 1 && session.NextSequence == 1 && after.Events.Count > 0);
            for (int i = 0; i < after.Events.Count; i++)
                Require(after.Events[i].Number == i + 1);

            var log = new ObservationLog();
            log.ReplaceFrom(after);
            Require(log.IsEvidence && log.Count == after.Events.Count && !log.Current.Stamp.Contains("Event"));

            string saved = session.Save();
            var resumed = Rose.Simulation.ClassicSession.Resume(saved);
            Require(resumed.Tick == session.Tick && resumed.NextSequence == session.NextSequence &&
                resumed.Read().Events.Count == after.Events.Count);
            Reject<FormatException>(() => Rose.Simulation.ClassicSession.Resume(saved + "|extra"));
            Reject<FormatException>(() => Rose.Simulation.ClassicSession.Resume("bad-format"));
        }

        public static void StormChapter()
        {
            static string Page(StormView v) => string.Join("\n", v.Lines.Select(l => l.Speaker + l.Text + l.StartsExchange)
                .Concat(v.Offers.Select(o => o.Id + o.Label + o.Hint + o.Cost + o.Kind + o.Target))
                .Concat(v.Crew.Select(p => p.Id + p.Place + p.Mood + p.Condition + p.Job + p.Alive + p.Here))
                .Concat(v.Notes.Select(n => n.Subject + n.Heading + n.Text))
                .Concat(v.Bag).Concat(new[] { v.Talking + v.Dark + v.Hours + v.BagRoom })
                .Concat(new[] { v.Part + v.Clock + v.Place + v.Goal + v.Food + v.Fuel + v.Kits + v.Parts + v.Warmth + "/" + v.Water }));

            static void Do(StormSession session, string commands)
            {
                foreach (string command in commands.Split(' '))
                {
                    Require(session.Truth().Count == 0);
                    Require(session.TrySubmit(session.Prepare(command), out _));
                }
            }
            var shift = new StormSession(1);
            Require(shift.Save() == new StormSession(uint.MaxValue).Save());
            // A recorded v4 conversation in the lab must survive the new coffee round.
            const string fixedPosts = "rose-storm/4|arrival|0|1416247|GO:mess_hall WORK:cook GO:lab TALK:fuchs ASK:sleep|0|" +
                "HKy9wxjQeqvSAmIj1stb+uM+j2C8O6tdaxBgveYa9Ws=";
            var earlier = StormSession.Resume(fixedPosts);
            Require(earlier.View().Talking == "fuchs" && earlier.View().Place == "lab" && earlier.View().Hours == 3);
            Do(earlier, "SAY:1 LEAVE");
            Require(earlier.Read().Actions.Contains("TALK:fuchs") && Page(earlier.View()) == Page(StormSession.Resume(earlier.Save()).View()));

            var rounds = new StormSession(1);
            Do(rounds, "GO:radio_room TALK:garry ASK:food SAY:3 LEAVE GO:mess_hall WORK:cook");
            Require(rounds.Read().Actions.Contains("TALK:fuchs") && rounds.View().Clock == "16:00");
            Do(rounds, "LOOK:table TALK:fuchs LEAVE GO:hangar BUILD:alarm GO:radio_room");
            Require(rounds.Read().Actions.Contains("TALK:fuchs") && rounds.View().Clock == "17:00");
            rounds = StormSession.Resume(rounds.Save());
            Do(rounds, "GO:infirmary WORK:bandage GO:storage");
            Require(rounds.View().Food == 25 && rounds.View().Parts == 2 && !rounds.Read().Actions.Contains("WORK:shelves"));
            Require(rounds.Read().Actions.Contains("TALK:garry") && rounds.View().Clock == "18:00");
            Require(Page(rounds.View()) == Page(StormSession.Resume(rounds.Save()).View()));
            Do(shift, "GO:lab TALK:blair ASK:dog SAY:1 LEAVE TALK:fuchs ASK:blair SAY:1 LEAVE LOOK:jars");
            Require(shift.View().Hours == 4 && shift.View().Clock == "15:00");
            Do(shift, "GO:mess_hall WORK:cook GO:radio_room TALK:garry ASK:food");
            Require(shift.View().Food == 23 && shift.View().Notes.Any(n => n.Text.Contains("23 tins")));
            Do(shift, "SAY:1 LEAVE GO:kennel WORK:gate SUPPER LOOK:strap");
            Require(shift.View().Place == "yard" && !shift.View().Dark && shift.View().Offers.Count == 3);
            var handoff = StormSession.Resume(shift.Save());
            Require(Page(handoff.View()) == Page(shift.View()));
            Do(shift, "DOG:gate");
            Do(handoff, "DOG:tin");
            Require(shift.View().Food == 23 && handoff.View().Food == 22 && shift.View().Place == "mess_hall");

            static void PrivatePage(StormSession session)
            {
                string visible = Page(session.View()).ToLowerInvariant();
                Require(session.Truth().Count == 0 && !visible.Contains("human") && !visible.Contains("was a copy"));
            }
            const string supper = "MEAL:full SKIP:quiet KEY:macready DOG:tell";
            const string jobs = "ROTA:childs=2 ROTA:blair=3 ROTA:garry=1 ROTA:copper=4 ROTA:norris=4 ROTA:fuchs=4 GO_OUT";
            const string rope = "ICE:rope ROPE:haul";
            // The spare supper has already been paid for. Follow it through the count
            // and the hearing, including a save between the two private accounts.
            const string plates = "SUPPER DOG:tin MEAL:mine PLATE:fuchs SKIP:private";
            const string leave = " KEY:copper DOG:tell " + jobs;
            const string back = rope + " ICE:shed SAY:1 HOME:together";
            var mug = new StormSession(44);
            Do(mug, plates);
            Require(mug.View().Food == 17 && mug.View().Offers.Count == 3);
            var reclaimed = StormSession.Resume(mug.Save());
            Do(reclaimed, "MUG:macready" + leave);
            Require(reclaimed.View().Warmth == 8 && reclaimed.View().Food == 17);
            Do(mug, "MUG:norris" + leave);
            Require(mug.View().Warmth == 6 && mug.View().Food == 17);
            Do(mug, back + " COUNT:private GO:sleeping_quarters TALK:norris MUG");
            Require(mug.View().Hours == 4 && !mug.Read().Actions.Contains("MUG"));
            var oneStory = StormSession.Resume(mug.Save());
            Do(oneStory, "LEAVE BREAKFAST MEAL:full ACCUSE:fuchs");
            Require(!oneStory.Read().Actions.Contains("CITE:mug") && !oneStory.Read().Actions.Contains("CITE:plate"));
            Do(mug, "LEAVE TALK:fuchs MUG LEAVE");
            Require(mug.View().Hours == 4 && mug.View().Notes.Count(n => n.Heading.Contains("Compared")) == 1);
            Do(mug, "BREAKFAST MEAL:full ACCUSE:fuchs");
            var protect = StormSession.Resume(mug.Save());
            Require(Page(mug.View()) == Page(protect.View()));
            Require(mug.View().Offers.Single(o => o.Id == "CITE:mug").Hint.Contains("Break"));
            Do(protect, "BACK VOUCH");
            Do(mug, "CITE:mug");
            Require(protect.View().Notes.Any(n => n.Subject == "fuchs" && n.Heading == "Promise / Kept"));
            Require(mug.View().Notes.Any(n => n.Subject == "fuchs" && n.Heading == "Promise / Broken"));
            PrivatePage(mug);
            PrivatePage(protect);

            var reserve = new StormSession(19);
            Do(reserve, "GO:radio_room TALK:garry ASK:food SAY:3 LEAVE SUPPER DOG:coat MEAL:full SKIP:private");
            Require(!reserve.Read().Actions.Contains("MUG:macready"));
            Do(reserve, "MUG:watch" + leave.Replace("ROTA:norris=4", "ROTA:norris=3") + " " + back + " COUNT:private");
            Require(reserve.View().Crew.Single(p => p.Id == "blair").Condition == "Tired" &&
                reserve.View().Crew.Single(p => p.Id == "norris").Condition == "Exhausted");
            Do(reserve, "BREAKFAST");
            var ration = StormSession.Resume(reserve.Save());
            Require(reserve.View().Offers.Single(o => o.Id == "MEAL:full").Hint.Contains("Breaks"));
            Do(reserve, "MEAL:full");
            Do(ration, "MEAL:half");
            Require(reserve.View().Food == 6 && reserve.View().Notes.Any(n => n.Subject == "garry" && n.Heading == "Promise / Broken"));
            Require(ration.View().Food == 10 && ration.View().Notes.Any(n => n.Subject == "garry" && n.Heading == "Promise / Kept"));

            // Same last box. The player can treat either casualty or spend it on a test.
            const string morning = "SUPPER DOG:coat " + supper + " " + jobs + " " + back;
            const string table = "BREAKFAST MEAL:full NOBODY";
            var injury = new StormSession(82);
            Do(injury, morning + " COUNT:record " + table + " TEST:garry FIGHT:axe");
            PrivatePage(injury);
            Require(injury.View().Kits == 1 && injury.View().Goal.Contains("Palmer"));
            Require(injury.View().Offers.Single(o => o.Id == "TEST:childs").Hint.Contains("Last kit"));
            Require(injury.Read().Actions.Contains("TREAT:copper") && !injury.Read().Actions.Contains("TREAT:garry"));
            var doctor = StormSession.Resume(injury.Save());
            var sample = StormSession.Resume(injury.Save());
            Do(injury, "TREAT:palmer HOLD");
            Do(doctor, "TREAT:copper HOLD");
            Do(sample, "TEST:childs HOLD");
            Require(injury.View().Kits == 0 && doctor.View().Kits == 0 && sample.View().Kits == 0);
            Require(injury.View().Crew.Single(p => p.Id == "palmer").Alive && !doctor.View().Crew.Single(p => p.Id == "palmer").Alive);
            Require(!doctor.View().Crew.Single(p => p.Id == "copper").Condition.StartsWith("Hurt"));
            Require(!sample.View().Crew.Single(p => p.Id == "palmer").Alive &&
                sample.View().Crew.Single(p => p.Id == "copper").Condition.StartsWith("Hurt"));
            Require(!sample.View().Lines.Any(l => l.Text.Contains("Garry puts")));

            // The same wounds, no kits, one drum. A cold ward costs Copper his life
            // unless we spent a part lining the beds. Garry never returns to work.
            var unwatched = StormSession.Resume(injury.Save());
            Do(injury, "NIGHT KEEP:macready GO:infirmary");
            Require(injury.View().Crew.Single(c => c.Id == "copper").Here);
            Require(!injury.View().Crew.Single(c => c.Id == "garry").Alive);
            var insulated = StormSession.Resume(injury.Save());
            Do(insulated, "WORK:wrap");
            Require(insulated.View().Parts == injury.View().Parts - 1);
            const string coldWard = "SERVE DISH:half EXTRA:none HEAT:bunks STAY WATCH:guard";
            const string heatPromise = "GO:sleeping_quarters TALK:fuchs PROMISE:bunks LEAVE ";
            static string Hint(StormSession s, string id) => s.View().Offers.Single(o => o.Id == id).Hint;
            static string CountScene(StormSession s)
            {
                PrivatePage(s);
                var v = s.View();
                Require(v.Part == StormPart.Count && v.Clock == "05:10" && v.Lines.Count(l => l.StartsExchange) == 1);
                Require(v.Offers.All(o => !o.Id.StartsWith("KEY:")) && Page(v) == Page(StormSession.Resume(s.Save()).View()));
                return string.Join(" ", v.Lines.TakeWhile(l => !l.StartsExchange).Select(l => l.Text));
            }

            // Branch at the wheel. The man saved and the man who lost his heat
            // belong to the same morning. A death takes priority over the boots.
            var rescue = StormSession.Resume(injury.Save());
            Do(rescue, "GO:mess_hall WORK:melt " + heatPromise + coldWard);
            Require(Hint(rescue, "KNOCK:open").Contains("Last pot") && Hint(rescue, "KNOCK:open").Contains("Copper"));
            Require(Hint(rescue, "KNOCK:hold").Contains("Copper"));
            var kept = StormSession.Resume(rescue.Save());
            Require(Page(kept.View()) == Page(rescue.View()));
            Do(rescue, "KNOCK:open");
            Do(kept, "KNOCK:hold");
            Require(rescue.View().Water == 0 && kept.View().Water == 1);
            string opened = CountScene(rescue), shut = CountScene(kept);
            Require(opened.Contains("Copper taps") && opened.Contains("got 'em off"));
            Require(shut.Contains("Copper's place") && !shut.Contains("socks"));
            Require(rescue.View().Notes.Any(n => n.Subject == "fuchs" && n.Heading == "Promise / Kept"));

            var lined = StormSession.Resume(insulated.Save());
            Do(lined, "GO:mess_hall WORK:melt " + heatPromise + coldWard);
            Require(!Hint(lined, "KNOCK:open").Contains("Save") && !Hint(lined, "KNOCK:hold").Contains("Copper"));
            Do(lined, "KNOCK:hold");
            Require(CountScene(lined).Contains("in his socks"));

            Do(unwatched, "NIGHT KEEP:childs WORK:melt SERVE DISH:half EXTRA:none HEAT:bunks STAY WATCH:rest");
            string warning = Hint(unwatched, "KNOCK:hold");
            Require(warning.Contains("Copper") && warning.Contains("1 pot freezes"));
            Do(unwatched, "KNOCK:hold");
            Require(unwatched.View().Water == 0 && CountScene(unwatched).Contains("Copper's place"));

            var onDuty = new StormSession(1);
            Do(onDuty, morning + " COUNT:record " + table + " TREAT:palmer HOLD NIGHT KEEP:macready WORK:melt " +
                heatPromise + "TALK:fuchs RELIEVE LEAVE " + coldWard + " KNOCK:hold");
            Require(onDuty.View().Offers.Single(o => o.Id == "ACCOUNT:keeper").Target == "fuchs");
            Require(!CountScene(onDuty).Contains("Fuchs"));

            Do(injury, coldWard);
            Require(injury.Read().Actions.SequenceEqual(new[] { "KNOCK:hold" }) && Hint(injury, "KNOCK:hold").Contains("Copper"));
            Do(injury, "KNOCK:hold");
            Do(insulated, coldWard + " KNOCK:hold");
            Require(!injury.View().Crew.Single(c => c.Id == "copper").Alive);
            Require(insulated.View().Crew.Single(c => c.Id == "copper").Alive);
            Require(!insulated.View().Crew.Single(c => c.Id == "garry").Here);
            PrivatePage(injury);
            PrivatePage(insulated);

            var warm = new StormSession(82);
            Do(warm, morning + " COUNT:private WORK:sit " + table + " TEST:childs");
            Require(!warm.View().Goal.Contains("Palmer") && warm.View().Offers.Single(o => o.Id == "TREAT:palmer").Hint.Contains("Stable"));
            Do(warm, "HOLD");
            Require(warm.View().Crew.Single(p => p.Id == "palmer").Alive);
            var emptyPlace = new StormSession(28);
            Do(emptyPlace, morning.Replace("HOME:together", "HOME:left") + " COUNT:record BREAKFAST");
            var eighth = StormSession.Resume(emptyPlace.Save());
            Do(emptyPlace, "MEAL:seven");
            Do(eighth, "MEAL:full");
            Require(emptyPlace.View().Food == 7 && eighth.View().Food == 6);
            Require(!emptyPlace.View().Crew.Single(p => p.Id == "palmer").Alive);

            var negotiation = new StormSession(23);
            Do(negotiation, "SUPPER DOG:coat " + supper + " ROTA:garry=1 ROTA:norris=1");
            Require(negotiation.View().Offers.All(o => o.Id != "INSIST"));
            Do(negotiation, "INSTEAD ROTA:fuchs=3 ROTA:norris=4");
            Require(negotiation.View().Crew.Single(p => p.Id == "fuchs").Job == "No job yet");
            Do(negotiation, "ROTA:fuchs=3");
            Require(negotiation.View().Offers.All(o => o.Id != "INSIST"));
            Do(negotiation, "RELENT ROTA:blair=4 INSIST");
            Require(negotiation.View().Notes.Any(n => n.Heading.Contains("Refusal")));

            var replace = new StormSession(55);
            Do(replace, "SUPPER DOG:tin MEAL:half SKIP:quiet KEY:copper DOG:tell ROTA:garry=1 ROTA:childs=1 INSIST");
            Require(replace.View().Crew.Single(p => p.Job == "With you").Id == "childs");
            Require(replace.View().Crew.Single(p => p.Id == "garry").Job == "No job yet");

            var cold = new StormSession(9);
            Do(cold, "GO:hangar BUILD:flare SUPPER DOG:coat MEAL:half SKIP:quiet KEY:copper DOG:tell " + jobs + " " + rope);
            Require(cold.View().Warmth == 5 && cold.View().Offers.Single(o => o.Id == "ICE:snowcat").Hint.Contains("Last stop"));
            Do(cold, "ICE:snowcat SEARCH:snowcat TAKE:kit ICE:back");
            Require(!cold.View().Offers.Any(o => o.Id == "ICE:hut"));
            Do(cold, "ICE:shed SAY:1");
            Require(cold.View().Offers.Single(o => o.Id == "HOME:ahead").Hint.Contains("Frostbite"));
            var risk = StormSession.Resume(cold.Save());
            Do(risk, "HOME:ahead");
            Require(risk.View().Crew.Single(p => p.Id == "macready").Condition.StartsWith("Hurt"));
            Do(cold, "HOME:flare");
            Require(cold.View().Kits == 3 && cold.View().Fuel == 4 && cold.View().Crew.All(p => p.Id == "palmer" || !p.Condition.StartsWith("Hurt")));
            Do(cold, "COUNT:record BREAKFAST MEAL:full NOBODY TEST:garry");
            Require(cold.View().Offers.All(o => o.Id != "FIGHT:flare"));
            PrivatePage(cold);

            Do(shift, supper + " " + jobs + " " + rope + " ICE:hut SEARCH:hut TAKE:notebook ICE:back ICE:shed SAY:2 HOME:together");
            Require(shift.View().Part == StormPart.Morning && shift.View().Offers.Any(o => o.Id == "COUNT:record"));
            var hearing = StormSession.Resume(shift.Save());
            Do(hearing, "COUNT:record BREAKFAST MEAL:full ACCUSE:childs");
            Require(hearing.View().Offers.Any(o => o.Id == "CITE:named.2"));
            Do(hearing, "BACK ACCUSE:childs CITE:named.2");
            Require(hearing.View().Lines.Any(l => l.Text.Contains("infirmary passage")));
            Do(shift, "COUNT:private GO:sleeping_quarters WORK:bunk.childs TALK:fuchs GIVE:notebook LEAVE GO:generator TALK:childs WRAPPER");
            Require(shift.View().Goal.Contains("door"));
            Do(shift, "SAY:1 LEAVE GO:rec_room LOOK:hatch");
            Require(shift.View().Goal.Contains("gloves"));
            Do(shift, "GO:generator TALK:childs LOOKOVER");
            Require(shift.View().Offers.All(o => o.Id != "WHERE"));
            Do(shift, "LEAVE BREAKFAST MEAL:full ACCUSE:childs");
            Require(shift.View().Crew.Single(p => p.Id == "palmer").Here);
            Require(shift.View().Offers.Any(o => o.Id == "CITE:glove") && !shift.View().Offers.Any(o => o.Id == "CITE:wrapper" || o.Id.StartsWith("CITE:named.")));
            Do(shift, "CITE:glove TREAT:palmer");
            Require(shift.View().Kits == 1);
            Do(shift, "TEST:garry");
            PrivatePage(shift);
            Do(shift, "FIGHT:control");
            Require(shift.View().Kits == 0 && !shift.View().Offers.Any(o => o.Id.StartsWith("TEST:")));
            Do(shift, "HOLD NIGHT");
            PrivatePage(shift);
            Do(shift, "KEEP:macready");
            Require(shift.View().Part == StormPart.Thaw && shift.View().Hours == 4);
            PrivatePage(shift);
            Do(shift, "SERVE DISH:half EXTRA:none HEAT:bunks STAY WATCH:guard KNOCK:hold ACCOUNT:keeper ACCOUNT:bunks KEY:drain");
            Require(shift.Ended && shift.Truth().Any(l => l.Text.Contains("was human")));
            var timeline = shift.Truth().Take(3).Select(l => l.Text).ToArray();

            // A completed v2 arrival continues at the pledge. The second drum was never
            // burned, and nothing private carries over from the old ending.
            const string night = "SUPPER DOG:coat " + supper + " " + jobs + " " + back +
                " COUNT:record BREAKFAST MEAL:full NOBODY TREAT:palmer HOLD NIGHT";

            // One table, three ways to pass the tin. The same people remember
            // after reload. A refusal to climb is different from refusing the pump.
            static bool Said(StormSession s, string id, string words) =>
                s.View().Lines.Any(l => l.Speaker == id && l.Text.Contains(words));

            var cup = new StormSession(11);
            Do(cup, "GO:mess_hall");
            Require(cup.View().Lines.Count == 1 && Said(cup, null, "Norris") && Said(cup, null, "pipe"));
            Do(cup, "COFFEE");
            Require(cup.View().Hours == 4 && cup.View().Notes.Any(n => n.Heading.Contains("Coffee")));
            var macSleeps = StormSession.Resume(cup.Save());
            var fuchsSleeps = StormSession.Resume(cup.Save());
            Do(cup, "COFFEE:leave");
            Require(cup.View().Hours == 4 && !cup.Read().Actions.Contains("COFFEE"));
            Do(fuchsSleeps, "WORK:tray");
            Require(fuchsSleeps.View().Hours == 3 && fuchsSleeps.View().Crew.Single(c => c.Id == "fuchs").Condition == "Well");
            Do(macSleeps, "WORK:nap");
            Require(macSleeps.View().Hours == 3 && !macSleeps.Read().Actions.Contains("WORK:nap"));
            const string onIce = "SUPPER DOG:coat " + supper + " " + jobs;
            Do(macSleeps, onIce);
            Do(cup, onIce);
            Require(macSleeps.View().Warmth == cup.View().Warmth + 1 && cup.View().Food == macSleeps.View().Food);
            Do(fuchsSleeps, night + " KEEP:childs GO:sleeping_quarters TALK:fuchs AID");
            Require(Said(fuchsSleeps, "fuchs", "took my round"));
            Require(Page(fuchsSleeps.View()) == Page(StormSession.Resume(fuchsSleeps.Save()).View()));

            // Same men, same stores. Only the handling of Blair's signed report changes.
            const string round = "GO:mess_hall COFFEE WORK:tray ";
            // The bucket run and Mac's job share an hour and one stove burn.
            // No clock, payment or new worker is created by walking or reloading.
            static void BucketRun()
            {
                const string stove = " KEEP:childs TALK:norris AID LEAVE ";
                var team = new StormSession(3);
                Do(team, round + night + " KEEP:childs TALK:norris AID");
                Require(Hint(team, "LEAVE").Contains("Fuchs"));
                var solo = StormSession.Resume(team.Save());
                Do(solo, "WORK:melt");
                Require(solo.View().Hours == 3 && solo.View().Water == 3 && solo.View().Talking == null &&
                    !solo.Read().Actions.Contains("WORK:melt"));
                Do(team, "LEAVE GO:sleeping_quarters TALK:fuchs");
                var guard = StormSession.Resume(team.Save());
                Do(guard, "AID");
                Require(!guard.Read().Actions.Contains("BUCKETS:ask"));
                Do(team, "BUCKETS:ask");
                Require(Said(team, "fuchs", "coffee round"));
                var onShift = team.View();
                Require(onShift.Hours == 4 && onShift.Water == 1 &&
                    onShift.Crew.Any(p => p.Id == "fuchs" && p.Place == "mess_hall" && p.Job == "Hauling snow"));
                var pending = team.Save();
                var stop = StormSession.Resume(pending);
                Require(Page(stop.View()) == Page(onShift));
                Do(stop, "GO:mess_hall TALK:fuchs");
                Require(!stop.Read().Actions.Contains("AID") && !stop.Read().Actions.Contains("WORK:cover.fuchs"));
                Do(stop, "LEAVE BUCKETS:stop");
                Require(stop.View().Water == 1 && stop.View().Hours == 4 && stop.Read().Actions.Contains("WORK:melt"));
                Require(stop.View().Crew.Any(p => p.Id == "fuchs" && p.Place == "sleeping_quarters" && p.Condition == "Well"));
                var bell = StormSession.Resume(pending);
                Do(bell, "SERVE");
                Require(bell.View().Water == 1 && !bell.View().Notes.Any(n => n.Heading == "Promise / Open"));

                Do(team, "GO:mess_hall");
                Require(!team.Read().Actions.Contains("WORK:melt"));
                Do(team, "GO:radio_room LOOK:radio");
                Require(team.View().Hours == 4 && team.View().Water == 1);
                var work = team.Prepare("WORK:bearing");
                Require(team.TrySubmit(work, out _) && !team.TrySubmit(work, out _));
                Require(team.View().Hours == 3 && team.View().Water == 3 && team.View().Food == 6 &&
                    team.View().Crew.Any(p => p.Id == "fuchs" && p.Condition == "Tired"));
                var earned = StormSession.Resume(team.Save());
                Require(Page(team.View()) == Page(earned.View()));
                Do(earned, "GO:hangar WORK:sleeve GO:mess_hall");
                Require(earned.View().Hours == 1 && earned.View().Water == 5 && !earned.Read().Actions.Contains("WORK:melt"));
                Do(earned, "SERVE DISH:stew");
                Require(earned.View().Food == 0 && earned.View().Water == 3 && earned.View().Notes.Any(n =>
                    n.Subject == "fuchs" && n.Heading == "Promise / Kept" && n.Text.Contains("snow")));

                Do(team, "SERVE DISH:half");
                Require(team.View().Food == 2 && team.View().Offers[1].Id == "EXTRA:fuchs");
                var brokenPlate = StormSession.Resume(team.Save());
                Do(team, "EXTRA:fuchs HEAT:bunks INVITE:fuchs");
                Require(team.View().Food == 1 && team.Read().Actions.Contains("DEPART"));
                Do(brokenPlate, "EXTRA:none HEAT:bunks INVITE:fuchs");
                Require(brokenPlate.View().Food == 2 && Said(brokenPlate, "fuchs", "bowl") &&
                    !brokenPlate.Read().Actions.Contains("DEPART") && brokenPlate.Read().Actions.Contains("STAY"));
                PrivatePage(brokenPlate);

                var tired = new StormSession(3);
                Do(tired, night + stove + "GO:storage TALK:garry BUCKETS:ask");
                Require(Said(tired, "garry", "spill") && !tired.Read().Actions.Contains("BUCKETS:ask"));
                Do(tired, "WORK:cover.garry BUCKETS:ask GO:hangar WORK:sleeve");
                Require(tired.View().Hours == 1 && tired.View().Water == 5);
                var overworked = new StormSession(3);
                Do(overworked, night + " KEEP:macready TALK:norris AID LEAVE GO:generator TALK:childs BUCKETS:ask " +
                    "GO:hangar WORK:sleeve SERVE DISH:stew HEAT:bunks RELIEVE:childs");
                Require(Said(overworked, "childs", "asleep") && !overworked.Read().Actions.Contains("RELIEVE:childs"));
                var reserveBroken = new StormSession(3);
                Do(reserveBroken, "GO:radio_room TALK:garry ASK:food SAY:3 LEAVE " + night + stove +
                    "GO:storage TALK:garry WORK:cover.garry BUCKETS:ask");
                Require(Said(reserveBroken, "garry", "word") && reserveBroken.View().Water == 1);
            }
            BucketRun();
            const string atPump = night + " KEEP:childs WORK:melt SERVE DISH:save EXTRA:blair HEAT:bunks " +
                "STAY WATCH:rest KNOCK:hold ACCOUNT:keeper ACCOUNT:bunks";
            var check = new StormSession(3);
            Do(check, round + atPump);
            Require(!check.Read().Actions.Contains("KEY:pair"));
            int tins = check.View().Food, water = check.View().Water, notes = check.View().Notes.Count;
            Do(check, "PIPE:ask LOOK:wall");
            Require(!check.Read().Actions.Contains("LOOK:wall") && check.View().Place == "generator");
            Require(Page(check.View()) == Page(StormSession.Resume(check.Save()).View()));
            var retry = StormSession.Resume(check.Save());
            Do(retry, "PIPE:back");
            Require(retry.View().Place == "mess_hall" && retry.View().Notes.Count == notes);
            Do(retry, "PIPE:ask LOOK:return LOOK:wall");
            Do(check, "LOOK:return");
            PrivatePage(check);
            Require(check.View().Place == "sleeping_quarters" && check.View().Clock == "05:10");
            Require(check.View().Notes.Last().Text.StartsWith("Spoon first") && retry.View().Notes.Last().Text.StartsWith("Pipe first"));
            Require(check.View().Lines[1].Text == retry.View().Lines[1].Text && check.View().Offers.All(o => o.Cost == 0));
            var name = StormSession.Resume(check.Save());
            Do(name, "SLIP:show");
            Require(Said(name, "blair", "signature") && !name.Read().Actions.Contains("KEY:pair"));
            Do(retry, "SLIP:coffee");
            Require(Said(retry, "garry", "wall") && retry.Read().Actions.Contains("KEY:pair"));
            Do(check, "SLIP:private");
            Require(Said(check, "blair", "paper") && check.View().Offers.Single(o => o.Id == "KEY:pair").Target == "blair");
            foreach (var s in new[] { check, name, retry })
            {
                PrivatePage(s);
                Require(!s.Read().Actions.Contains("PIPE:ask") && s.View().Food == tins && s.View().Water == water);
                Require(Page(s.View()) == Page(StormSession.Resume(s.Save()).View()));
            }
            Do(check, "KEY:pair");
            Require(check.Ended && check.View().Food == tins - 1 && check.View().Water == water + 1);

            var noCoffee = new StormSession(4);
            Do(noCoffee, atPump + " PIPE:ask LOOK:wall LOOK:return");
            Require(!noCoffee.Read().Actions.Contains("SLIP:coffee"));
            var noCredit = new StormSession(4);
            Do(noCredit, "GO:radio_room TALK:garry ASK:food SAY:3 LEAVE " + round + atPump + " PIPE:ask LOOK:return LOOK:wall SLIP:coffee");
            Require(Said(noCredit, "garry", "eight tins") && !noCredit.Read().Actions.Contains("SLIP:coffee"));
            Do(StormSession.Resume(noCredit.Save()), "SLIP:private KEY:pair");
            var log = new StormSession(4);
            Do(log, "GO:radio_room TALK:garry ASK:log SAY:1 LEAVE " + round + atPump + " PIPE:ask LOOK:wall LOOK:return SLIP:coffee");
            Require(Said(log, "garry", "log") && !Said(log, "garry", "tins"));
            var refusedCheck = new StormSession(4);
            Do(refusedCheck, "GO:lab TALK:blair ASK:case SAY:1 LEAVE " + round + atPump + " PIPE:ask");
            Require(Said(refusedCheck, "blair", "trust") && refusedCheck.View().Place == "mess_hall");
            Require(!refusedCheck.Read().Actions.Contains("PIPE:ask") && !refusedCheck.Read().Actions.Contains("LOOK:wall"));
            Do(StormSession.Resume(refusedCheck.Save()), "KEY:drain");

            const string onWatch = "STAY WATCH:guard KNOCK:hold ACCOUNT:keeper ACCOUNT:bunks";
            var atSupper = new StormSession(1);
            Do(atSupper, night + " KEEP:childs WORK:melt SERVE");
            Require(atSupper.View().Offers.Single(o => o.Id == "DISH:save").Label.Contains("feed one"));
            Do(atSupper, "DISH:save");
            Require(atSupper.View().Offers.Where(o => o.Target != null).All(o => o.Hint == "1 tin"));
            var cook = StormSession.Resume(atSupper.Save());
            Do(cook, "EXTRA:norris HEAT:bunks INVITE:norris");
            Require(Said(cook, "norris", "chest") && !cook.Read().Actions.Contains("INVITE:norris"));
            cook = StormSession.Resume(cook.Save());
            Do(cook, onWatch);
            Require(Said(cook, "norris", "no to the climb") && cook.View().Offers.Single(o => o.Id == "KEY:pair").Target == "norris");
            Require(Page(cook.View()) == Page(StormSession.Resume(cook.Save()).View()));
            Do(cook, "KEY:pair");
            Require(cook.Ended && cook.View().Food == atSupper.View().Food - 2);

            var fedDoctor = StormSession.Resume(atSupper.Save());
            Do(fedDoctor, "EXTRA:copper");
            Require(Said(fedDoctor, null, "napkin"));
            fedDoctor = StormSession.Resume(fedDoctor.Save());
            Do(fedDoctor, "HEAT:bunks INVITE:copper");
            Require(fedDoctor.Read().Actions.Contains("DEPART") && Said(fedDoctor, "copper", "knot"));
            Do(fedDoctor, "RETHINK " + onWatch);
            Require(Said(fedDoctor, "copper", "napkin") && fedDoctor.View().Offers.Single(o => o.Id == "KEY:pair").Target == "copper");
            Do(fedDoctor, "KEY:pair");
            Require(Said(fedDoctor, null, "last night's napkin") && fedDoctor.View().Food == cook.View().Food);

            var fedMac = StormSession.Resume(atSupper.Save());
            Do(fedMac, "EXTRA:macready HEAT:bunks INVITE:copper");
            Require(!fedMac.Read().Actions.Contains("DEPART") && Said(fedMac, "copper", "watched you eat"));
            Do(fedMac, onWatch);
            Require(!fedMac.Read().Actions.Contains("KEY:pair") && Said(fedMac, "garry", "My turn"));
            Do(fedMac, "BREAK:share");
            Require(!fedMac.Read().Actions.Contains("PIPE:ask"));
            Do(fedMac, "KEY:pair");
            Require(fedMac.Ended && fedMac.View().Food == cook.View().Food && fedMac.View().Water == cook.View().Water - 1);

            var refusedPump = new StormSession(1);
            Do(refusedPump, night + " KEEP:macready GO:lab TALK:blair RELIEVE LEAVE GO:mess_hall WORK:melt SERVE DISH:save EXTRA:blair HEAT:bunks");
            Require(!refusedPump.Read().Actions.Contains("RELIEVE:blair") && !refusedPump.Read().Actions.Contains("RELIEVE:palmer"));
            Do(refusedPump, onWatch);
            Require(!refusedPump.Read().Actions.Contains("KEY:pair") && refusedPump.View().Offers.Single(o => o.Id == "BREAK:share").Target == "garry");

            const string oldEnd = "rose-storm/2|arrival|0|1416247|" + night +
                " KEEP:macready|gnelRPNVUeaFdkVSISVzrfdjr2REj/3AL6T2nZUT91I=";
            var imported = StormSession.Resume(oldEnd);
            Require(imported.View().Part == StormPart.Thaw && imported.View().Fuel == 1 && imported.View().Water == 1);
            Require(imported.Save().StartsWith("rose-storm/5|arrival|", StringComparison.Ordinal));
            PrivatePage(imported);
            Reject<FormatException>(() => StormSession.Resume(oldEnd.Replace("KEEP:macready", "KEEP:copper")));
            Do(imported, "TALK:norris AID LEAVE");
            Require(imported.View().Hours == 4 && imported.View().Water == 1);
            Do(imported, "WORK:melt");
            Require(imported.View().Hours == 3 && imported.View().Water == 3);
            Require(!imported.View().Offers.Any(o => o.Id == "WORK:melt"));

            var lastPot = StormSession.Resume(oldEnd);
            Do(lastPot, "WORK:melt SERVE DISH:save EXTRA:none HEAT:ward STAY WATCH:guard KNOCK:hold ACCOUNT:keeper ACCOUNT:bunks");
            Require(lastPot.View().Water == 1 && lastPot.View().Food == 6);
            Require(!lastPot.Read().Actions.Contains("KEY:pair"));
            Do(lastPot, "BREAK:share");
            Require(lastPot.View().Water == 0 && lastPot.View().Food == 5 && !lastPot.Read().Actions.Contains("BREAK:share"));
            Require(lastPot.View().Offers.Single(o => o.Id == "KEY:pair").Target == "garry");
            Do(lastPot, "KEY:pair");
            Require(lastPot.Ended && lastPot.View().Water == 1 && lastPot.View().Food == 5);

            var frost = new StormSession(1);
            Do(frost, "SUPPER DOG:tin MEAL:half SKIP:quiet KEY:macready DOG:keep " + jobs + " " + back +
                " COUNT:private WORK:sit BREAKFAST MEAL:half NOBODY TEST:garry FIGHT:axe TREAT:palmer HOLD NIGHT" +
                " KEEP:macready WORK:melt SERVE DISH:cold HEAT:bunks STAY WATCH:guard");
            Require(Hint(frost, "KNOCK:hold").Contains("Frostbite") && Hint(frost, "KNOCK:open").Contains("hand"));
            Do(frost, "KNOCK:hold");
            Require(CountScene(frost).Contains("good hand"));
            Require(frost.View().Lines.Any(l => l.Text.Contains("can't close your fingers")));
            frost = StormSession.Resume(frost.Save());
            Do(frost, "ACCOUNT:bunks ACCOUNT:keeper");
            Require(!frost.Read().Actions.Contains("KEY:alone"));
            Require(frost.View().Offers.Single(o => o.Id == "KEY:pair").Hint.Contains("1 tin"));
            int beforeShift = frost.View().Food;
            Do(frost, "KEY:pair");
            Require(frost.View().Food == beforeShift - 1);
            string workers = frost.View().Lines.Single(l => l.Text.Contains("near wheel")).Text;
            Require(workers.Contains("Copper") && workers.Contains("Norris") && !workers.Contains("MacReady") && !workers.Contains("Palmer"));

            // Stored pots and food do not mean the pipe works or anyone ate.
            var hoard = new StormSession(1);
            Do(hoard, night.Replace("MEAL:full", "MEAL:half") + " KEEP:macready WORK:melt SERVE DISH:save EXTRA:none" +
                " HEAT:off STAY WATCH:guard KNOCK:hold ACCOUNT:keeper ACCOUNT:bunks");
            var split = StormSession.Resume(hoard.Save());
            Do(hoard, "KEY:drain");
            Do(split, "KEY:alone");
            Require(hoard.View().Water == 1 && split.View().Water == 2 && hoard.View().Food == 14);
            Require(hoard.View().Lines.Any(l => l.Text.Contains("One pot between you")));
            Require(split.View().Lines.Any(l => l.Text.Contains("split opens")));
            foreach (var dry in new[] { hoard, split })
                Require(dry.View().Lines.Any(l => l.Text.Contains("Nobody ate")) &&
                    !dry.View().Lines.Any(l => l.Text.Contains("tap running")));

            var spareFuel = StormSession.Resume(oldEnd);
            Do(spareFuel, "SERVE DISH:half EXTRA:none HEAT:off STAY WATCH:guard");
            Require(spareFuel.View().Fuel == 1 && spareFuel.View().Water == 0);
            Require(spareFuel.View().Offers.Single(o => o.Id == "KNOCK:burn").Hint.Contains("Wake"));
            Do(spareFuel, "KNOCK:burn");
            Require(spareFuel.View().Fuel == 0 && spareFuel.View().Water == 0);
            PrivatePage(spareFuel);

            // Treating the break saves a guide, not a second climber. His map
            // still speeds up the search when someone else takes the rope.
            // Compare every visible page on both sides of every new decision.
            var line = new StormSession(2);
            Do(line, night);
            Require(!line.Read().Actions.Contains("KEEP:palmer"));
            Do(line, "KEEP:childs");
            var patient = line.View().Crew.Single(c => c.Id == "palmer");
            Require(patient.Condition.StartsWith("Splinted") && patient.Place == "infirmary");
            const string climb = "TALK:norris AID LEAVE WORK:melt GO:generator LOOK:belt TALK:childs AID LEAVE" +
                " GO:hangar WORK:sleeve GO:sleeping_quarters TALK:fuchs AID PROMISE:bunks LEAVE WORK:sleep" +
                " GO:infirmary TALK:palmer PROMISE:pouch AID LEAVE SERVE DISH:stew HEAT:bunks" +
                " INVITE:garry INVITE:copper DEPART LOOK:recorder SPLIT:ask SPLIT:go TAKE:coupling TAKE:tins" +
                " TAKE:pouch WEATHER:home WATCH:fit KNOCK:hold ACCOUNT:keeper ACCOUNT:bunks READ:pouch KEY:pair";
            foreach (string action in climb.Split(' '))
            {
                PrivatePage(line);
                var resume = StormSession.Resume(line.Save());
                Require(Page(line.View()) == Page(resume.View()));
                Do(line, action);
                Do(resume, action);
                var v = line.View();
                Require(line.Save() == resume.Save() && Page(v) == Page(resume.View()));
                if (action == "WORK:sleeve") Require(v.Hours == 2 && v.Parts == 2 && v.Water == 5);
                if (action == "DISH:stew") Require(v.Food == 0 && v.Water == 3);
                if (action == "INVITE:garry") Require(v.Offers.All(o => o.Id != action));
                if (action == "HEAT:bunks") Require(!line.Read().Actions.Contains("INVITE:palmer"));
                if (action == "DEPART")
                {
                    Require(v.Place == "weather" && v.Crew.Single(c => c.Here).Id == "copper");
                    Require(v.Offers.Single(o => o.Id == "SEARCH:rack").Cost == 2);
                }
                if (action == "TAKE:pouch") Require(v.BagRoom == 0 && !v.Offers.Any(o => o.Id == "TAKE:kit"));
                if (action == "WEATHER:home")
                {
                    Require(v.Food == 4 && v.Fuel == 0 && v.BagRoom == 4 && !line.Read().Actions.Contains("WATCH:guard"));
                    var cover = StormSession.Resume(line.Save());
                    Do(cover, "WATCH:cover KNOCK:hold");
                    Require(cover.View().Crew.Single(c => c.Id == "copper").Condition == "Well");
                    PrivatePage(cover);
                }
                if (action == "KNOCK:hold" || action == "ACCOUNT:keeper")
                    Require(!v.Offers.Any(o => o.Id.StartsWith("KEY:")));
                if (action == "ACCOUNT:bunks" || action == "READ:pouch")
                {
                    var alone = StormSession.Resume(line.Save());
                    int pots = v.Water;
                    Do(alone, "KEY:alone");
                    Require(alone.View().Water == pots + (action == "READ:pouch" ? 2 : 1));
                    Require(alone.View().Food == v.Food);
                }
            }
            Require(line.View().Food == 3 && line.View().Water == 7);
            Require(line.Ended && line.Truth().Take(3).Select(l => l.Text).SequenceEqual(timeline));
            Require(line.View().Notes.Count(n => n.Heading == "Promise / Kept") >= 2);

            for (uint seed = 1; seed <= 40; seed++)
            {
                var pick = new Random((int)seed);
                var played = new StormSession(seed);
                StormSession reopened = null;
                int opensAt = pick.Next(5, 60);
                var parts = new HashSet<StormPart>();
                for (int step = 0; !played.Ended; step++)
                {
                    Require(step < 5000);
                    var view = played.View();
                    parts.Add(view.Part);
                    Require(view.Offers.Count > 0 && view.Offers.Select(o => o.Id).Distinct().Count() == view.Offers.Count);
                    Require(view.Food >= 0 && view.Fuel >= 0 && view.Kits >= 0 && view.Parts >= 0 && view.BagRoom >= 0 && view.Water >= 0);
                    PrivatePage(played);
                    string saved = played.Save();
                    Require(!played.TrySubmit(new Command(played.Tick, played.NextSequence, "NOPE", null), out string refused) &&
                        !string.IsNullOrEmpty(refused) && played.Save() == saved && ReferenceEquals(view, played.View()));
                    if (step == opensAt) reopened = StormSession.Resume(saved);
                    string choice = view.Offers[pick.Next(view.Offers.Count)].Id;
                    Require(played.TrySubmit(played.Prepare(choice), out _));
                    if (reopened == null) continue;
                    Require(reopened.TrySubmit(reopened.Prepare(choice), out _));
                    Require(reopened.Save() == played.Save() && Page(reopened.View()) == Page(played.View()));
                }
                foreach (var part in new[] { StormPart.Evening, StormPart.Supper, StormPart.Dark, StormPart.Ice, StormPart.Morning,
                    StormPart.Breakfast, StormPart.Tonight, StormPart.Thaw, StormPart.SecondSupper, StormPart.Rounds, StormPart.Count })
                    Require(parts.Contains(part));
                Require(played.Truth().Count > 0);
                Require(played.Truth().Take(3).Select(l => l.Text).SequenceEqual(timeline));
                Require(played.View().Notes.All(n => n.Heading != "Promise / Open"));
            }
            string fresh = new StormSession(7).Save();
            Require(StormSession.Resume(fresh).Save() == fresh);
            foreach (string damaged in new[] { null, "", "rose-storm/1", "rose-storm/6" + fresh.Substring(12), fresh + "|more", fresh + "NOPE" })
                Reject<FormatException>(() => StormSession.Resume(damaged));

            // A completed v3 count could end before either interview.
            const string earlyEnd = "rose-storm/3|arrival|0|1416247|" + night +
                " KEEP:macready SERVE DISH:save EXTRA:none HEAT:off STAY WATCH:guard KNOCK:hold KEY:drain" +
                "|tiNlZoUdVC22fHGsVrQiImYopLZeraQtM8x5G+1Zw54=";
            var finished = StormSession.Resume(earlyEnd);
            Require(finished.Ended && Page(finished.View()) == Page(StormSession.Resume(finished.Save()).View()));
            Reject<FormatException>(() => StormSession.Resume(earlyEnd.Replace("KEY:drain", "KEY:alone")));

            // Checkpoints from the original PR, including a pending refusal and a rescue.
            const string first = "TALK:childs ASK:generator";
            const string objection = first + " SAY:1 LEAVE SUPPER MEAL:full SKIP:quiet KEY:macready DOG:keep" +
                " ROTA:childs=2 ROTA:blair=2 ROTA:garry=3 ROTA:copper=4 ROTA:norris=1";
            const string shed = objection + " INSIST ROTA:fuchs=4 GO_OUT ICE:rope ROPE:haul ICE:shed SAY:2";
            const string beforeTest = shed + " HOME:together BREAKFAST MEAL:half NOBODY TREAT:palmer";
            const string fight = beforeTest + " TEST:fuchs";
            void Reopen(string commands, uint stream, StormPart part, string offer)
            {
                var old = StormSession.Resume("rose-storm/1|17|" + stream + "|" + commands);
                PrivatePage(old);
                Require(old.View().Part == part && old.View().Offers.Any(o => o.Id == offer));
                var migrated = old.Save();
                Require(migrated.StartsWith("rose-storm/5|legacy|", StringComparison.Ordinal));
                var next = StormSession.Resume(migrated);
                Require(Page(old.View()) == Page(next.View()) && old.Tick == next.Tick);
                Require(next.TrySubmit(next.Prepare(offer), out _));
                Require(Page(next.View()) == Page(StormSession.Resume(next.Save()).View()));
                Reject<FormatException>(() => StormSession.Resume(migrated.Replace("ASK:generator", "ASK:boat")));
                Reject<FormatException>(() => StormSession.Resume(migrated.Substring(0, migrated.Length - 1)));
            }
            Reopen(first, 2908338376, StormPart.Evening, "SAY:1");
            Reopen(objection, 2908338376, StormPart.Dark, "INSIST");
            Reopen(shed, 444936893, StormPart.Ice, "HOME:together");
            Reopen(shed + " HOME:together", 380995696, StormPart.Morning, "BREAKFAST");
            Reopen(fight, 380995696, StormPart.Breakfast, "FIGHT:out");
            Reopen(beforeTest + " TEST:blair", 380995696, StormPart.Breakfast, "FIGHT:calm");

            // On this v1 seed the old dish always jumped for Fuchs and never
            // for Blair. Future tests use clues, even after a second reload.
            const string oldTable = "rose-storm/1|17|380995696|" + beforeTest;
            var interrupted = StormSession.Resume(oldTable + " TEST:fuchs");
            var quiet = StormSession.Resume(oldTable + " TEST:blair");
            Require(interrupted.Read().Actions.SequenceEqual(quiet.Read().Actions));
            foreach (var scene in new[] { interrupted, quiet })
            {
                PrivatePage(scene);
                Do(scene, "FIGHT:calm");
                Require(scene.View().Kits == 0 && scene.Read().Actions.Contains("HOLD"));
                Require(Page(scene.View()) == Page(StormSession.Resume(scene.Save()).View()));
            }
            var drop = StormSession.Resume(oldTable);
            var hiss = StormSession.Resume(drop.Save());
            Do(drop, "TEST:blair");
            Do(hiss, "TEST:fuchs");
            Require(drop.Read().Actions.Contains("FIGHT:out") && !hiss.Read().Actions.Contains("FIGHT:out"));
            foreach (var scene in new[] { drop, hiss })
            {
                PrivatePage(scene);
                Require(Page(scene.View()) == Page(StormSession.Resume(scene.Save()).View()));
            }
        }
    }
}
