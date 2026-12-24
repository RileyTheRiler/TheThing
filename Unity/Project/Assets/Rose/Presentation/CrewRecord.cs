using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;

namespace Rose.Presentation
{
    // One person's public file, including what they said about someone else.
    // No names extracted from prose, verdicts, trust estimates or private state.
    public sealed class CrewRecord
    {
        readonly List<Perception> entries = new List<Perception>();
        Frame frame;
        string subject;
        public int Count => entries.Count;
        public int Index { get; private set; }
        public Perception Current => Index < Count ? entries[Index] : null;
        public Perception Alongside { get; private set; }
        public long? CurrentClaim { get; private set; }
        public long? AlongsideClaim { get; private set; }
        public Perception News { get; private set; }
        public Perception Warning { get; private set; }
        public string Other { get; private set; }
        public bool Quiet => quiet && Index == Count;
        public bool CanAdvance => Index+1 < Count || (quiet && Index < Count);
        bool quiet;

        static bool From(Perception item, string id) =>
            string.Equals(item.Source, id, StringComparison.OrdinalIgnoreCase);

        internal static string Byline(Perception item) => CrewId(item.Source);

        internal static string CrewId(string name)
        {
            string id = name?.ToLowerInvariant();
            switch (id)
            {
                case "garry": case "fuchs": case "copper": case "norris":
                case "palmer": case "blair": case "childs": return id;
                default: return null;
            }
        }

        public static string Sample(Frame source)
        {
            if (!source.Actions.Contains("BLOOD_TEST_HEAT") && !source.Actions.Contains("BLOOD_TEST_APPLY")) return null;
            var draw = source.Events.LastOrDefault(item => item.Source == "MacReady" &&
                item.Participants.Count == 1 && item.Caption.StartsWith("MacReady draws a blood sample from ", StringComparison.Ordinal));
            return draw?.Participants[0];
        }

        internal static bool IsWarning(Perception item) => item.Source == "MacReady" &&
            item.Caption == "Conversations stop when MacReady walks in. Someone has moved the flamethrower.";

        public void Show(Frame source, string id, Perception reply = null, string quietTarget = null)
        {
            if (frame == source && subject == id) return;
            frame = source;
            subject = id;
            entries.Clear();
            Warning = null;
            foreach (var item in frame.Events)
            {
                if (IsWarning(item)) Warning = item;
                if (id != null && (From(item,id) || item.Participants.Contains(id))) entries.Add(item);
            }

            // Start with the requested result, or the statement against someone
            // still tied here. A quiet look has no entry in the history.
            quiet = id != null && quietTarget == id;
            int first = entries.IndexOf(reply);
            if (first < 0 && frame.Actions.Contains("RELEASE:"+id))
                first = entries.FindLastIndex(item => Speaker(item) != null);
            Focus(quiet ? Count : first >= 0 ? first : Math.Max(0,Count-1));
        }

        public void Older() { if (Index > 0) Focus(Index-1); }
        public void Newer() { if (CanAdvance) Focus(Index+1); }

        public void Follow(Perception statement, Perception companion)
        {
            int other = entries.IndexOf(companion);
            int at = entries.IndexOf(statement);
            if (other >= 0 && Speaker(companion) != null) Focus(other);
            else if (at >= 0) Focus(at);
        }

        string Speaker(Perception item)
        {
            return From(item,subject) || !item.Participants.Contains(subject) ? null : Byline(item);
        }

        // Two people can describe the same shift several turns apart. A later
        // dispute between the same people may be about a different shift.
        Perception Companion(Perception current, string speaker)
        {
            bool Reciprocal(Perception item) => Other != null && item != current &&
                (speaker != null ? From(item,subject) && item.Participants.Contains(Other) :
                    From(item,Other) && item.Participants.Contains(subject));

            if (CurrentClaim is long turn)
            {
                var reverse = entries.LastOrDefault(item => Reciprocal(item) && CrewEncounter.About(item) == turn);
                if (reverse != null) return reverse;
                if (current.Participants.Contains(subject))
                {
                    // A first-person alibi names only its speaker in Participants.
                    // Prefer their own reply to a challenge (or the reverse).
                    var reply = entries.LastOrDefault(item => item.Participants.Contains(subject) &&
                        (speaker != null ? From(item,subject) : Speaker(item) != null) &&
                        CrewEncounter.About(item) == turn);
                    if (reply != null) return reply;
                    // A dated note by MacReady is another way to check a claim.
                    var note = entries.LastOrDefault(item => item.Source == "MacReady" && item.Occurred == turn &&
                        item.Participants.Contains(subject));
                    if (note != null) return note;
                }
            }
            return entries.LastOrDefault(Reciprocal);
        }

        void Focus(int index)
        {
            Index = index;
            var current = Current;
            Other = null;
            Alongside = null;
            CurrentClaim = current == null ? null : CrewEncounter.About(current);
            AlongsideClaim = null;
            News = null;
            if (current != null)
            {
                string speaker = Speaker(current);
                Other = speaker ?? current.Participants.FirstOrDefault(id => id != subject && id != "macready");
                Alongside = Companion(current,speaker);
            }
            if (frame.Events.Count == 0) return;
            long turn = frame.Events[frame.Events.Count-1].Observed;
            // Keep the latest public reaction visible while browsing. A warning
            // can be followed by several other events in the same frame.
            if (Warning?.Observed == turn && Warning != current) News = Warning;
            bool Reaction(Perception item) => item != current && item != Alongside && item.Observed == turn;
            if (News == null)
                News = frame.Events.LastOrDefault(item => Reaction(item) && item.Participants.Contains(subject)) ??
                    frame.Events.LastOrDefault(item => Reaction(item) && item.Participants.Count > 0) ??
                    frame.Events.LastOrDefault(Reaction);
            if (Alongside == null)
                Alongside = entries.LastOrDefault(item => item != current && item != News &&
                    item.Observed == current?.Observed) ??
                    entries.LastOrDefault(item => item != current && item != News);
            if (Alongside != null) AlongsideClaim = CrewEncounter.About(Alongside);
        }
    }
}
