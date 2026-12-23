using System;
using System.Linq;
using Rose.Public;

namespace Rose.Presentation
{
    // One person at the ropes. All links point back to original entries in
    // this watch. Even a conclusive test is dated, never a permanent badge.
    public sealed class CutLooseScene
    {
        public string Subject { get; }
        public string Threat { get; private set; }
        public bool Tied { get; private set; }
        public bool Quiet { get; private set; }
        public bool Cold { get; private set; }
        public Perception LastBreath { get; private set; }
        public bool BreathChanged => First != null && Second != null && Breath(First) && Breath(Second) &&
            First.Caption.StartsWith("No vapor",StringComparison.Ordinal) != Second.Caption.StartsWith("No vapor",StringComparison.Ordinal);
        public Perception First { get; private set; }
        public Perception Second { get; private set; }
        public string LastAction { get; private set; }

        readonly string name;
        Perception beforeFirst, beforeSecond;
        public bool CanReview => beforeFirst != null && (beforeFirst != First || beforeSecond != Second);
        public bool Reviewing { get; private set; }
        public Perception Top => Reviewing ? beforeFirst : First;
        public Perception Bottom => Reviewing ? beforeSecond : Second;

        public void ToggleReview()
        {
            if (CanReview) Reviewing = !Reviewing;
        }

        // Only a current offer can open a new decision. An old accusation or
        // a remote report of a restraint says nothing about reach.
        public static CutLooseScene Open(Frame frame, string id)
        {
            if (string.IsNullOrEmpty(id) || !frame.Actions.Contains("RELEASE:"+id)) return null;
            return new CutLooseScene(frame,id);
        }

        CutLooseScene(Frame frame, string id)
        {
            Subject = id;
            name = char.ToUpperInvariant(id[0])+id.Substring(1);
            Read(frame);
            var events = frame.Events;
            var bound = events.LastOrDefault(e => Named(e) &&
                (e.Caption.StartsWith(name+" is tied ",StringComparison.Ordinal) ||
                 e.Caption.Contains(" ties "+name+" to a chair ")));
            var words = events.LastOrDefault(e => CrewRecord.Byline(e) == id);
            var evidence = Later(LastBreath,events.LastOrDefault(Test));
            var danger = events.LastOrDefault(e => (Threat != null && Danger(e)) || (Cold && Thermal(e)));
            // Pair an injury with the person's account of it, or a more recent
            // claim with the restraint. Neither is a verdict about the speaker.
            var wound = events.LastOrDefault(e => Named(e) && e.Source == "MacReady" &&
                e.Caption.StartsWith(name+" is bleeding,",StringComparison.Ordinal));
            var account = wound == null ? null : events.LastOrDefault(e => e.Observed == wound.Observed &&
                CrewRecord.Byline(e) == id && e.Participants.Any(other => other != id));
            if (account != null && evidence == null && danger == null && words?.Observed <= bound?.Observed)
            {
                First = account;
                Second = wound;
                return;
            }
            First = Later(words,evidence) ?? danger ?? bound ?? events.LastOrDefault(Named);
            if (First != null && First == LastBreath)
            {
                Second = events.LastOrDefault(e => e != First && Breath(e));
                if (Second != null) return;
            }
            Second = First == words && words?.Observed > bound?.Observed ? bound :
                danger != First && danger != null ? danger :
                events.LastOrDefault(e => e != First && (Named(e) || CrewRecord.Byline(e) == id));
        }

        bool Named(Perception e) => e.Participants.Count == 1 && e.Participants[0] == Subject;

        static Perception Later(Perception a, Perception b) =>
            b == null || (a != null && a.Number > b.Number) ? a : b;

        bool Breath(Perception e) => Investigation.IsLook(e,Subject,breathOnly:true);

        bool Test(Perception e) => Named(e) && e.Source == "MacReady" &&
            (e.Caption.StartsWith("NEGATIVE. ",StringComparison.Ordinal) ||
             e.Caption.StartsWith("POSITIVE! ",StringComparison.Ordinal));

        bool Look(Perception e) => Investigation.IsLook(e,Subject);

        static bool Thermal(Perception e) => (e.Source == "Station" || e.Source == "MacReady") &&
            (e.Caption.StartsWith("CRITICAL COLD:",StringComparison.Ordinal) ||
             e.Caption.StartsWith("HYPOTHERMIA ",StringComparison.Ordinal));

        static bool Repair(Perception e) => (e.Source == "MacReady" || e.Source == "Station") &&
            (e.Caption.Contains(" restores generator power") ||
             e.Caption == "The generator coughs back to life. Power is restored.");

        static bool Danger(Perception e) => e.Source == "MacReady" &&
            (e.Caption.Contains(" attacks MacReady (") || e.Caption.Contains(" fights off an ambush by ") ||
             e.Caption.Contains(" was killed by ") || e.Caption.Contains(" lashes out during the test "));

        // As on the crew board, a fight has a separate input and a named
        // confirmation. Never offer an attack in place of a failed look.
        void Read(Frame frame)
        {
            Tied = frame.Actions.Contains("RELEASE:"+Subject);
            var target = frame.Actions.FirstOrDefault(a => a.StartsWith("ATTACK:",StringComparison.Ordinal) &&
                !frame.Actions.Contains("OBSERVE:"+a.Substring(7)));
            Threat = target?.Substring(7);
            LastBreath = frame.Events.LastOrDefault(Breath);
            var temperature = frame.Events.LastOrDefault(e => Thermal(e) || Repair(e));
            Cold = temperature != null && Thermal(temperature);
        }

        public void Advance(Frame frame, int start, string action)
        {
            // After the last turn, let the player revisit exactly what they
            // were weighing. Never swap in a different watch or move a pin.
            if (frame.Actions.Count == 0)
            {
                beforeFirst = First;
                beforeSecond = Second;
            }
            Read(frame);
            LastAction = action;
            var fresh = frame.Events.Skip(start).ToArray();
            var before = frame.Events.Take(start);
            bool observe = action == "OBSERVE:"+Subject;
            Quiet = observe && !fresh.Any(Look);
            var prior = First;
            var previous = Second;
            var breath = fresh.FirstOrDefault(Breath);
            // Keep the two looks side by side even if somebody speaks or
            // the weather changes on the second turn.
            if (frame.Actions.Count != 0 && observe && breath != null)
            {
                First = breath;
                Second = before.LastOrDefault(Breath) ?? fresh.LastOrDefault(e => e != breath && Look(e)) ??
                    fresh.LastOrDefault(Danger) ?? prior;
                return;
            }

            var released = fresh.FirstOrDefault(e => Named(e) && e.Source == "MacReady" &&
                e.Caption == "MacReady cuts "+name+" loose.");
            var reply = observe ? breath ?? fresh.FirstOrDefault(Look) :
                action == "INTERROGATE:"+Subject ? fresh.FirstOrDefault(e => CrewRecord.Byline(e) == Subject) :
                action.StartsWith("BLOOD_TEST_",StringComparison.Ordinal) ? fresh.FirstOrDefault(e =>
                    Named(e) && e.Source == "MacReady") : null;
            var repair = fresh.FirstOrDefault(e => Repair(e) || (e.Source == "MacReady" &&
                e.Caption.StartsWith("MacReady fails to restart the generator ",StringComparison.Ordinal)));
            var danger = fresh.LastOrDefault(Danger);
            var direct = fresh.FirstOrDefault(e => e.Source == "MacReady" &&
                (e.Caption.StartsWith("MacReady attacks ",StringComparison.Ordinal) ||
                 Named(e) && e.Caption.StartsWith(name+" attacks ",StringComparison.Ordinal)));
            var news = fresh.LastOrDefault(e => e != released && e != reply &&
                (Named(e) || CrewRecord.Byline(e) == Subject || Thermal(e)));
            if (frame.Actions.Count == 0)
            {
                // The outcome has its own headline. Keep the last blow and
                // the decision visible, including actions on the final turn.
                First = danger ?? repair ?? news ?? direct ?? released ?? reply ?? prior;
                Second = new[] { released,direct,reply,news,prior,previous }.FirstOrDefault(e => e != null && e != First);
                return;
            }

            First = reply ?? repair ?? danger ?? direct ?? news ?? released ?? fresh.LastOrDefault() ?? prior;
            Second = new[] { released,danger,repair,direct,news,prior,previous }.FirstOrDefault(e => e != null && e != First);
        }
    }
}
