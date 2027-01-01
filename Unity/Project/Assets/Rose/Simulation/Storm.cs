using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using Rose.Public;
using Rose.Simulation.M17;

namespace Rose.Simulation
{
    // The first night and The Frozen Line. Original watches still finish on the first night.
    // Time passes only when an offer says it does. Talking and looking are free.
    public sealed class StormSession : ISession
    {
        const string Original = "rose-storm/1", FirstNight = "rose-storm/2", Frozen = "rose-storm/3";
        const string FixedPosts = "rose-storm/4", Format = "rose-storm/5";
        readonly uint seed;
        // A visit to the lab after an hour's work must still find the same people
        // on a recorded watch. Keep the original posting rules across resaves.
        readonly string watch;
        readonly List<string> accepted = new List<string>();
        // Only this prefix was played on an earlier build. Never extend it when saving.
        int imported;
        Storm game;
        StormView view;
        Frame frame;

        public long Tick => accepted.Count;
        public long NextSequence => accepted.Count;
        public bool Ended => game.Part == StormPart.End;

        // New watches share a single story. The seed argument remains for existing launchers.
        public StormSession(uint seed) : this(0, "station") { }

        StormSession(uint seed, string watch)
        {
            this.seed = seed;
            this.watch = watch;
            game = Start();
            Observe();
        }

        Storm Start() => new Storm(seed, watch == "legacy", watch == "station", imported);

        void Observe()
        {
            view = game.View();
            frame = new Frame(view.Crew.Where(p => p.Here).Select(p => p.Id).ToArray(),
                view.Offers.Select(o => o.Id).ToArray(), new string[0], game.History());
        }

        public StormView View() => view;
        public Frame Read() => frame;

        // Who was human and what really happened. Empty until the chapter is over.
        public IReadOnlyList<StormLine> Truth() => Array.AsReadOnly(Ended ? game.Truth() : new StormLine[0]);

        public Command Prepare(string action)
        {
            if (string.IsNullOrWhiteSpace(action)) throw new ArgumentException("Missing action", nameof(action));
            int colon = action.IndexOf(':');
            return colon < 0
                ? new Command(Tick, NextSequence, action, null)
                : new Command(Tick, NextSequence, action.Substring(0, colon), action.Substring(colon + 1));
        }

        public bool TrySubmit(Command command, out string rejection)
        {
            rejection = null;
            string action = string.IsNullOrEmpty(command.Target) ? command.Id : command.Id + ":" + command.Target;
            if (Ended) rejection = "The chapter is over.";
            else if (command.Tick != Tick || command.Sequence != NextSequence) rejection = "That moment has passed.";
            else if (!frame.Actions.Contains(action)) rejection = "That is not possible now.";
            else
            {
                try
                {
                    game.Choose(action);
                }
                catch
                {
                    // Put the last good moment back before passing the fault on.
                    game = Replay();
                    throw;
                }
                accepted.Add(action);
                Observe();
            }
            return rejection == null;
        }

        Storm Replay(bool firstNightOnly = false)
        {
            var storm = Start();
            foreach (string action in accepted)
            {
                // A v2 arrival could end at the keeper's pledge, never beyond it.
                if (firstNightOnly && storm.Part == StormPart.Thaw || !storm.Choose(action))
                    throw new FormatException("Invalid chapter");
            }
            return storm;
        }

        // A command can cost no dice. Stream equality alone cannot detect a lost final answer.
        // This checksum detects damage, not tampering. Never display the payload or its seed.
        static string Checksum(string payload)
        {
            using (var hash = SHA256.Create())
                return Convert.ToBase64String(hash.ComputeHash(Encoding.UTF8.GetBytes(payload)));
        }

        public string Save()
        {
            string payload = string.Join("|", Format, watch,
                seed.ToString(CultureInfo.InvariantCulture), game.Stream.ToString(CultureInfo.InvariantCulture),
                string.Join(" ", accepted), imported.ToString(CultureInfo.InvariantCulture));
            return payload + "|" + Checksum(payload);
        }

        // Replays the accepted commands. A damaged save, or one from different rules, throws FormatException.
        public static StormSession Resume(string saved)
        {
            var fields = (saved ?? "").Split('|');
            bool original = fields.Length == 4 && fields[0] == Original;
            bool previous = fields.Length == 6 && fields[0] == FirstNight;
            bool frozen = fields.Length == 6 && fields[0] == Frozen;
            bool fourth = fields.Length == 7 && fields[0] == FixedPosts;
            bool current = fields.Length == 7 && fields[0] == Format;
            if (!original && !previous && !frozen && !fourth && !current)
                throw new FormatException("Incompatible chapter");
            string watch = original ? "legacy" : fields[1];
            if (watch != "arrival" && !(watch == "legacy" && !frozen) && !(watch == "station" && current))
                throw new FormatException("Unknown watch");
            if (!original && fields[fields.Length - 1] != Checksum(saved.Substring(0, saved.LastIndexOf('|'))))
                throw new FormatException("Damaged chapter");
            int start = original ? 1 : 2;
            var session = new StormSession(Number(fields[start]), watch);
            if (fields[start + 2].Length > 0)
                session.accepted.AddRange(fields[start + 2].Split(' '));
            uint prefix = current || fourth ? Number(fields[5]) : (uint)session.accepted.Count;
            if (prefix > session.accepted.Count || watch == "station" && (prefix != 0 || session.seed != 0))
                throw new FormatException("Invalid checkpoint");
            session.imported = (int)prefix;
            if (session.accepted.Count > 0)
            {
                session.game = session.Replay(previous && watch == "arrival");
                session.Observe();
            }
            if (session.game.Stream != Number(fields[start + 1])) throw new FormatException("Incompatible chapter");
            return session;
        }

        static uint Number(string text) =>
            uint.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out uint value)
                ? value : throw new FormatException("Invalid chapter");
    }

    // Private state. Each file below adds one part of the chapter.
    internal sealed partial class Storm
    {
        const int Mac = 0, Childs = 1, Blair = 2, Garry = 3, Copper = 4, Palmer = 5, Norris = 6, Fuchs = 7;
        static readonly string[] Id = { "macready", "childs", "blair", "garry", "copper", "palmer", "norris", "fuchs" };
        static readonly string[] Names = { "MacReady", "Childs", "Blair", "Garry", "Copper", "Palmer", "Norris", "Fuchs" };
        static readonly int[] Everyone = { 1, 2, 3, 4, 5, 6, 7 };

        // Old watches must still reproduce both their original deal and dice sequence.
        readonly Stream32 deal, dice;
        public uint Stream => dice.State;
        public StormPart Part { get; private set; } = StormPart.Evening;

        readonly bool[] thing = new bool[8], alive = Enumerable.Repeat(true, 8).ToArray();
        readonly bool[] hurt = new bool[8], tied = new bool[8], fled = new bool[8];
        // Zero is fed or rested. Two missed half meals or a whole watch is the limit.
        readonly int[] hunger = new int[8], fatigue = new int[8];
        // 0 to 10. The player sees a word for it.
        readonly int[] trust = { 10, 4, 5, 5, 6, 6, 6, 5 };
        readonly string[] place = new string[8];
        string here = "rec_room";
        int hours = 4, food = 22, fuel = 2, kits = 3, parts = 3;
        bool power = true;
        readonly HashSet<string> done = new HashSet<string>();
        readonly HashSet<string> built = new HashSet<string>();

        // What the player is in the middle of: a person, a reply list or a single choice.
        int talking = -1;
        Reply[] replies;

        sealed class Promise
        {
            public int Who;
            public string Key, Text, State = "Open";
        }
        readonly List<Promise> promises = new List<Promise>();
        // The casebook and the words available at the table are two views of the
        // same observation. A witness needn't be the person the entry is filed under.
        sealed class Entry
        {
            public int Who, Source;
            public string Time, Heading, Text, Key;
            public string Credit => Source > 0 ? Names[Source] : Heading;
            public StormNote Visible() => new StormNote(Who < 0 ? null : Id[Who], Time + " / " + Credit, Text);
        }
        readonly List<Entry> notes = new List<Entry>();
        readonly List<StormLine> page = new List<StormLine>();
        readonly List<Perception> history = new List<Perception>();
        readonly List<(StormOffer offer, Action act)> offers = new List<(StormOffer, Action)>();
        long moment;

        readonly bool legacy, station;

        // During replay, apply historical consequences only to recorded commands.
        // The offers at the checkpoint itself always belong to the live rules.
        int priorSteps;
        bool Restoring => priorSteps > 0;

        public Storm(uint seed, bool legacy, bool station, int priorSteps)
        {
            this.legacy = legacy;
            this.station = station;
            this.priorSteps = priorSteps;
            deal = new Stream32(seed);
            dice = new Stream32(deal.Draw());
            if (legacy) Deal();
            else FirstShift();
            Open();
            Build();
        }

        public bool Choose(string id)
        {
            int i = offers.FindIndex(o => o.offer.Id == id);
            if (i < 0) return false;
            var act = offers[i].act;
            page.Clear();
            moment++;
            act();
            if (Restoring) priorSteps--;
            if (Part == StormPart.Breakfast && step == 2 && kits == 1 && NeedsKit && done.Add("last.kit"))
                Speak(Palmer, done.Contains("topic.girl") ? "\"One box, Mac. I want to be here on Sunday.\"" :
                    "\"I'd like to know who's sitting next to me, too. But that's the last box.\"");
            Build();
            return true;
        }

        void Build()
        {
            offers.Clear();
            if (replies != null)
            {
                for (int i = 0; i < replies.Length; i++)
                {
                    var reply = replies[i];
                    if (reply.When != null && !reply.When(this)) continue;
                    Offer("SAY:" + (i + 1), reply.Prompt, StormKind.Say, () => Answer(reply), 0,
                        talking < 0 ? null : Id[talking], reply.Hint);
                }
                if (offers.Count > 0) return;
                replies = null;
            }
            switch (Part)
            {
                case StormPart.Evening: EveningOffers(); break;
                case StormPart.Supper: SupperOffers(); break;
                case StormPart.Dark: RotaOffers(); break;
                case StormPart.Ice:
                    if (here == "weather") WeatherOffers(Willingness(companion), ReturnToStation);
                    else IceOffers();
                    break;
                case StormPart.Morning: MorningOffers(); break;
                case StormPart.Breakfast: BreakfastOffers(); break;
                case StormPart.Tonight: TonightOffers(); break;
                case StormPart.Thaw: ThawOffers(); break;
                case StormPart.SecondSupper: SecondSupperOffers(); break;
                case StormPart.Rounds: RoundsOffers(); break;
                case StormPart.Count: CountOffers(); break;
            }
            if (offers.Count == 0 && Part != StormPart.End) throw new InvalidOperationException("Nothing to do in " + Part);
        }

        void Offer(string id, string label, StormKind kind, Action act, int cost = 0, string target = null, string hint = null) =>
            offers.Add((new StormOffer(id, label, kind, cost, target, hint), act));

        // Lines
        void See(string text, bool startsExchange = false) => Speak(-1, text, startsExchange);
        void Speak(int who, string text, bool startsExchange = false)
        {
            page.Add(new StormLine(who < 0 ? null : Id[who], text, startsExchange));
            history.Add(new Perception(history.Count + 1, moment, moment, who < 0 ? "MacReady" : Names[who],
                text, "", "", new[] { "macready" }, who <= 0 ? new string[0] : new[] { Id[who] }));
        }
        void Note(int who, string heading, string text, string key = null, int source = -1)
        {
            if (source < 0 && (heading == "Heard" || heading == "Says")) source = who;
            if (notes.Any(n => n.Who == who && n.Source == source && n.Text == text)) return;
            notes.Add(new Entry { Who = who, Source = source, Time = Clock(), Heading = heading, Text = text, Key = key });
        }

        void Hold(int who, string key, string text, string heading = "Seen", int source = -1) =>
            Note(who, heading, text, key, source);

        // A confession settles the theft alone. Keep the original statements on file.
        IEnumerable<Entry> Evidence(int who) => notes.Where(n => n.Who == who && n.Key != null &&
            !(n.Key == "plate" && mug != SupperMug.None) &&
            !(owned && who == thief && (n.Key == "wrapper" || n.Key.StartsWith("named.", StringComparison.Ordinal))));

        void Trust(int who, int change)
        {
            if (who > 0) trust[who] = Math.Max(0, Math.Min(10, trust[who] + change));
        }

        void Vow(int who, string key, string text)
        {
            if (promises.All(p => p.Key != key)) promises.Add(new Promise { Who = who, Key = key, Text = text });
        }
        bool Owed(string key) => promises.Any(p => p.Key == key && p.State == "Open");
        void Settle(string key, bool kept)
        {
            var promise = promises.FirstOrDefault(p => p.Key == key && p.State == "Open");
            if (promise == null) return;
            promise.State = kept ? "Kept" : "Broken";
            Trust(promise.Who, kept ? 3 : -3);
        }

        void Spend(int cost) => hours = Math.Max(0, hours - cost);
        bool Chance(int percent) => dice.Range(1, 100) <= percent;
        T Pick<T>(IReadOnlyList<T> from) => from[dice.Range(0, from.Count - 1)];
        static string List(IEnumerable<int> people)
        {
            var names = people.Select(i => Names[i]).ToArray();
            return names.Length < 2 ? string.Concat(names)
                : string.Join(", ", names.Take(names.Length - 1)) + " and " + names[names.Length - 1];
        }
        static string Poss(int i) => Names[i] + (i == Childs ? "'" : "'s");
        bool Able(int i) => alive[i] && !tied[i] && !fled[i];
        // A kit stops the bleeding. A splint doesn't make a broken leg bear weight.
        bool Splinted(int i) => !legacy && i == Palmer && treated;
        bool FitForDuty(int i) => Able(i) && !hurt[i] && (Restoring || !Splinted(i));
        IEnumerable<int> Living => Everyone.Where(i => alive[i] && !fled[i]);
        int Willingness(int i) => trust[i] - (legacy ? 0 : (hunger[i] + fatigue[i] + 1) / 2);

        static string Mood(int trust) =>
            trust <= 2 ? "Against you" : trust <= 4 ? "Wary" : trust <= 6 ? "Steady" : trust <= 8 ? "Warm" : "With you";

        string Condition(int i)
        {
            if (!alive[i]) return "Dead";
            if (fled[i]) return "Gone";
            var words = new List<string>();
            if (hurt[i]) words.Add("hurt");
            else if (Splinted(i)) words.Add("splinted");
            if (hunger[i] > 0) words.Add(hunger[i] == 2 ? "famished" : "hungry");
            if (fatigue[i] > 0) words.Add(fatigue[i] == 2 ? "exhausted" : "tired");
            string text = string.Join(", ", words);
            return text.Length == 0 ? "Well" : char.ToUpperInvariant(text[0]) + text.Substring(1);
        }

        public StormView View()
        {
            var crew = Enumerable.Range(0, 8).Select(i => new StormPerson(Id[i], i == 0 ? here : Known(i),
                i == 0 ? "" : Mood(trust[i]), Condition(i), i == 0 ? "" : Job(i), alive[i],
                i > 0 && alive[i] && !fled[i] && place[i] == here)).ToArray();
            var book = promises.Select(p => new StormNote(Id[p.Who], "Promise / " + p.State, p.Text))
                .Concat(notes.Select(n => n.Visible())).ToArray();
            return new StormView(Part, Clock(), here, Goal(), talking < 0 ? null : Id[talking], !power || Part == StormPart.Ice,
                hours, warmth, food, fuel, kits, parts, BagRoom, bag.Select(b => ItemNames[b]).ToArray(),
                page.ToArray(), offers.Select(o => o.offer).ToArray(), crew, book, water);
        }

        // Nobody has a place on the page until MacReady would know it.
        string Known(int i) => i == missing && Part >= StormPart.Dark && !found ? null : fled[i] ? null : place[i];

        public Perception[] History() => history.ToArray();

        string Clock()
        {
            switch (Part)
            {
                case StormPart.Evening: return (19 - Math.Min(4, hours)) + ":00";
                case StormPart.Supper: return "19:00";
                case StormPart.Dark: return "20:10";
                case StormPart.Ice: return here == "weather" ? "Night 2" : "Night";
                case StormPart.Morning: return "0" + (8 - Math.Min(4, hours)) + ":00";
                case StormPart.Breakfast: return "08:00";
                case StormPart.Tonight: return legacy ? "19:00" : "12:00";
                case StormPart.Thaw: return (16 - hours) + ":00";
                case StormPart.SecondSupper: return "16:00";
                case StormPart.Rounds: return step == 0 ? nextPartner > 0 ? "23:00" : "20:00" : "02:10";
                case StormPart.Count: return "05:10";
                default: return legacy ? "Day two" : "Day 3";
            }
        }

        string Goal()
        {
            switch (Part)
            {
                case StormPart.Evening:
                    if (hours == 0) return "Supper is on the table";
                    if (!station) return "Get to know the crew before supper";
                    if (step == 1) return "Who gets an hour off?";
                    return hours == 1 ? "One hour till supper" : hours + " hours till supper";
                case StormPart.Supper:
                    if (step < 0) return "Get the dog in out of the wind";
                    if (step == 5) return "Who gets the supper in the mug?";
                    if (step == 2) return "One plate came back full";
                    if (step == 3) return "Who keeps the key?";
                    if (step == 4) return "What do you tell the table?";
                    return "Decide how the food goes round";
                case StormPart.Dark:
                    if (asked > 0) return "Hear " + Names[asked] + " out";
                    if (!Home.Any(i => job[i] == Along)) return Names[missing] + " missing. Ask for a partner";
                    if (!Home.Any(i => job[i] == Engine)) return "Ask someone to take the engine";
                    int open = Home.Count(i => job[i] == None);
                    if (open == 0 && mug == SupperMug.Watch)
                        return MugGuard == 0 ? "No hall watch. The mug goes cold" : Names[MugGuard] + " gets the mug on watch";
                    return open == 0 ? "Follow the rope to " + Names[missing] : "Still to ask (" + open + " of 6)";
                case StormPart.Ice: return here == "weather" ? WeatherGoal : found ? "Get home before the cold wins" : "Find " + Names[missing];
                case StormPart.Morning:
                    if (step == -1) return "Hear both sides";
                    if (owned) return done.Contains("checked.hatch") ? "Compare the red gloves" : "Check the Rec Room door";
                    if (done.Contains("wrapper")) return "Ask " + Names[thief] + " about the kit";
                    return legacy ? "Find the missing kit" : "Check " + Poss(names[witness]) + " story";
                case StormPart.Breakfast:
                    if (step == 6) return "What will you put to " + Names[accused] + "?";
                    if (step == 5) return "They want your blood first";
                    if (step == 4) return "The next watch is due";
                    if (step == 3) return "Stop the fight";
                    if (step == 2)
                    {
                        if (NeedsKit && kits == 1) return "Last kit. Palmer still needs it";
                        if (NeedsKit && kits == 0) return "No kits left for Palmer";
                        return "Treat, test or keep the kits";
                    }
                    if (step == 0) return "Feed the crew";
                    return "The crew want an answer";
                case StormPart.Tonight: return legacy ? "Choose who keeps the generator alive" : "Who stays with the engine?";
                case StormPart.Thaw:
                    if (OnBuckets) return Names[hauler] + " hauls when you work";
                    if (StoveReady) return "Haul in Mess or ask a hand";
                    return hours == 0 ? "Call the crew to supper" : water < 2 ? "Water in Mess or Hangar" : "Save a pot for morning";
                case StormPart.SecondSupper:
                    if (step == 0) return "Share supper and water";
                    if (step == 4) return "Who gets the extra tin?";
                    if (step == 1) return "Where does the heat go?";
                    return keeper == Mac ? "Ask for relief or stay" : "Go out or keep watch";
                case StormPart.Rounds: return step == 0 ? "Get through the night" : "Two knocks under the floor";
                case StormPart.Count:
                    if (here == "generator") return firstSound == null ? "Try the two sounds" : "Try the other sound";
                    if (here == "sleeping_quarters") return "Who gets to read it?";
                    return ReadBoth ? "Who keeps the pump key?" : "Compare the two accounts";
                default: return legacy ? "The first night is over" : "The Frozen Line";
            }
        }
    }
}
