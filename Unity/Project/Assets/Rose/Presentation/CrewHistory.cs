using System;
using System.Collections.Generic;
using Rose.Public;

namespace Rose.Presentation
{
    // A personal timeline drawn only from MacReady's public receipts. An
    // overheard account is a statement, never proof that we questioned someone.
    public sealed class CrewHistory
    {
        public readonly struct Moment
        {
            public readonly Perception Report;
            public readonly int JournalIndex;
            public readonly string Heading, Portrait;
            public Moment(Perception report, int index, string heading, string portrait)
            {
                Report = report;
                JournalIndex = index;
                Heading = heading;
                Portrait = portrait;
            }
        }

        readonly List<Moment> moments = new List<Moment>();
        Frame frame;
        string subject;
        public int Count => moments.Count;
        public int Index { get; private set; }
        public Moment? Current => Count == 0 ? (Moment?)null : moments[Index];
        public Moment? Earlier => Index == 0 ? (Moment?)null : moments[Index-1];

        public void Older() { if (Index > 0) Index--; }
        public void Newer() { if (Index+1 < Count) Index++; }
        public void Latest() => Index = Math.Max(0,Count-1);

        // A public byline identifies its speaker. For actions require both the
        // attributed participant and a first-person receipt. Never search quotes
        // for names, or treat a rumour about a person as their own behaviour.
        public void Show(Frame source, string id)
        {
            if (source == frame && id == subject) return;
            frame = source;
            subject = id;
            moments.Clear();
            if (!string.IsNullOrEmpty(id))
            {
                string name = char.ToUpperInvariant(id[0])+id.Substring(1);
                for (int i=0; i<frame.Events.Count; i++)
                {
                    var item = frame.Events[i];
                    if (CrewRecord.Byline(item) == id)
                        moments.Add(new Moment(item,i,name+" spoke",id));
                    else if (Direct(item,id,name,out string heading,out bool yours))
                        moments.Add(new Moment(item,i,heading,yours ? "macready" : id));
                }
            }
            Latest();
        }

        // Bring a past interaction back before a new decision. An unrelated
        // speaker, station report or bare name in a caption cannot qualify.
        public static Perception LastContact(Frame frame, string id)
        {
            if (string.IsNullOrEmpty(id)) return null;
            string name = char.ToUpperInvariant(id[0])+id.Substring(1);
            for (int i=frame.Events.Count-1; i>=0; i--)
            {
                var item = frame.Events[i];
                if (Direct(item,id,name,out _,out _)) return item;
            }
            return null;
        }

        static bool Direct(Perception item,string id,string name,out string heading,out bool yours)
        {
            heading = null;
            yours = false;
            if (item.Source != "MacReady" || item.Participants.Count != 1 || item.Participants[0] != id) return false;
            var text = item.Caption;
            bool Starts(string prefix) => text.StartsWith(prefix,StringComparison.Ordinal);
            if (text == name+" will not stay alone with MacReady.") heading = "Kept away";
            else if (text == name+" has been looking for MacReady.") heading = "Looked for you";
            else if (text == name+" watches MacReady climb out of the vent, and says nothing.") heading = "Saw you";
            else if (Starts(name+" won't talk (2d6")) heading = "Refused";
            else if (Starts("NEGATIVE. "+name+"'s blood ") || Starts("POSITIVE! "+name+"'s blood ")) heading = "Test result";
            else
            {
                yours = true;
                if (Starts("MacReady accuses "+name+".") || Starts("MacReady accuses "+name+",") ||
                    Starts("MacReady levels the flamethrower at "+name+".")) heading = "Your accusation";
                else if (text == "MacReady cuts "+name+" loose.") heading = "You untied them";
                else if (Starts("MacReady attacks "+name+" (2d6")) heading = "Your attack";
                else if (Starts("MacReady draws a blood sample from "+name+" (")) heading = "Your test";
            }
            return heading != null;
        }
    }
}
