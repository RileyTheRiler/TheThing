using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;

namespace Rose.Presentation
{
    // A view of one observer's public history. Browsing never touches the session or journal cursor.
    public sealed class Investigation
    {
        readonly List<string> crew = new List<string>();
        readonly List<Perception> reports = new List<Perception>();
        Frame frame;
        Perception followedAnswer;

        public int CrewCount => crew.Count;
        public string NameAt(int index) => crew[index];
        public int Selected { get; private set; }
        public string Subject => crew.Count == 0 ? null : crew[Selected];
        public int Count => reports.Count;
        public int Index { get; private set; }
        public Perception Current => Count == 0 ? null : reports[Index];
        public Perception Alongside { get; private set; }
        Perception Link => Current?.Participants.Count > 1 ? Current :
            Alongside?.Participants.Count > 1 && Alongside.Participants.Contains(Subject) ? Alongside : null;
        public string Other => Link?.Participants.FirstOrDefault(id => id != Subject && crew.Contains(id));
        public Perception Comparison => Link == null ? followedAnswer : null;
        public int Question => Offer("INTERROGATE", Subject);
        public int Observe => Offer("OBSERVE", Subject);
        public bool InSight(string id) => frame.Objects.Contains(id);
        public bool InReach(string id) => Offer("INTERROGATE", id) >= 0 || Offer("OBSERVE", id) >= 0;

        // A bystander can talk about the subject during a quiet observation.
        // Keep that report in the journal, separate from the result of looking.
        public static bool IsLook(Perception item, string id, bool breathOnly = false)
        {
            if (id == null || item.Source != "MacReady" || item.Participants.Count != 1 ||
                CrewRecord.CrewId(item.Participants[0]) != id) return false;
            string name = char.ToUpperInvariant(id[0])+id.Substring(1);
            return item.Caption.StartsWith(name+"'s breath fogs in the ", StringComparison.Ordinal) ||
                item.Caption.StartsWith("No vapor from "+name+"'s breath at ", StringComparison.Ordinal) ||
                (!breathOnly && (item.Caption.StartsWith("MacReady observes "+name+" (", StringComparison.Ordinal) ||
                    item.Caption.StartsWith("Observed: ", StringComparison.Ordinal)));
        }

        int Offer(string verb, string id)
        {
            if (id == null) return -1;
            string action = verb + ":" + id;
            for (int i = 0; i < frame.Actions.Count; i++)
                if (frame.Actions[i] == action) return i;
            return -1;
        }

        void Include(string id)
        {
            if (!string.IsNullOrEmpty(id) && id != "macready" && !crew.Contains(id)) crew.Add(id);
        }

        public void ReplaceFrom(Frame next, string target = null, Perception response = null, bool includeSpeakers = false)
        {
            string preferred = target ?? Subject;
            frame = next;
            crew.Clear();
            // Put actionable names first. A name in spoken text alone is never a link.
            foreach (string action in frame.Actions)
                if (action.StartsWith("INTERROGATE:", StringComparison.Ordinal) ||
                    action.StartsWith("OBSERVE:", StringComparison.Ordinal))
                    Include(action.Substring(action.IndexOf(':') + 1));
            foreach (string id in frame.Objects) Include(id);
            foreach (var item in frame.Events)
            {
                foreach (string id in item.Participants) Include(id);
                if (includeSpeakers) Include(CrewRecord.Byline(item));
            }
            // Even a quiet look may end with the person walking out of sight.
            Include(target);
            Select(Math.Max(0, crew.IndexOf(preferred)), response);
        }

        void Select(int index, Perception at)
        {
            followedAnswer = null;
            Selected = index;
            reports.Clear();
            foreach (var item in frame.Events)
                if (Subject != null && item.Participants.Contains(Subject)) reports.Add(item);
            int match = reports.IndexOf(at);
            Show(match >= 0 ? match : Math.Max(0, Count - 1));
        }

        void Show(int index)
        {
            Index = index;
            Alongside = null;
            if (Current == null) return;
            // Same discovery turn, even for an older clue just found. Prefer the
            // shared account, then another report on this person, then station news.
            foreach (var item in frame.Events)
            {
                if (item == Current || item.Observed != Current.Observed) continue;
                if (Alongside == null) Alongside = item;
                if (!item.Participants.Contains(Subject)) continue;
                if (item.Participants.Count > 1) { Alongside = item; break; }
                if (!Alongside.Participants.Contains(Subject)) Alongside = item;
            }
        }

        public void Select(int index)
        {
            if (index >= 0 && index < CrewCount && index != Selected) Select(index, null);
        }

        public void Select(string id) => Select(crew.IndexOf(id));

        public void Cycle(int step)
        {
            if (CrewCount > 0) Select((Selected + step + CrewCount) % CrewCount);
        }

        public void Older() { if (Index > 0) Show(Index - 1); }
        public void Newer() { if (Index + 1 < Count) Show(Index + 1); }

        // Keep the speaker's own answer in view while reading back through the other
        // person's history. Only public attribution can identify the original speaker.
        public void Follow()
        {
            string id = Other;
            if (id == null) return;
            var link = Link;
            var answer = frame.Events.FirstOrDefault(item =>
                item.Observed == link.Observed && item.Number < link.Number &&
                item.Participants.Contains(Subject) && string.Equals(item.Source, Subject, StringComparison.OrdinalIgnoreCase));
            Select(crew.IndexOf(id), link);
            followedAnswer = answer;
        }
    }
}
