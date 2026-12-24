using System;
using System.Linq;
using Rose.Public;

namespace Rose.Presentation
{
    // One observer's closing station report and two links into the same notebook.
    // The links are selected for review. They never assign a cause or a suspect.
    public sealed class WatchEnding
    {
        public enum Picture { Dawn, Flight, Ice, Glove }

        public string Title { get; }
        public string Outcome { get; }
        public string Next { get; }
        public Picture Still { get; }
        public Perception First { get; }
        public Perception Second { get; }

        WatchEnding(string title, string outcome, string next, Picture still, Frame frame, int a, int b)
        {
            Title = title;
            Outcome = outcome;
            Next = next;
            Still = still;
            if (a >= 0) First = frame.Events[b < 0 ? a : Math.Min(a,b)];
            if (b >= 0) Second = frame.Events[Math.Max(a,b)];
        }

        public static WatchEnding Read(Frame frame, bool palmer)
        {
            var events = frame.Events;
            if (frame.Actions.Count != 0 || events.Count == 0) return null;
            var close = events[events.Count-1];
            string prefix = $"Simulation ended on turn {close.Observed}: ";
            if (close.Source != "Station" || !close.Caption.StartsWith(prefix,StringComparison.Ordinal)) return null;
            string result = close.Caption.Substring(prefix.Length);

            // Match first-hand actions by source as well as wording. Keep the
            // original discovery order, even when a witness reports an old event.
            int Find(Func<Perception,bool> matches, int skip = -1)
            {
                for (int i=events.Count-2; i>=0; i--)
                    if (i != skip && (skip < 0 || events[i].Caption != events[skip].Caption) && matches(events[i]))
                        return i;
                return -1;
            }

            WatchEnding Report(string title, string outcome, string next, Picture still,
                Func<Perception,bool> focus, Func<Perception,bool> context)
            {
                int a = Find(focus);
                int b = Find(context,a);
                if (a < 0) { a = b; b = -1; }
                if (a < 0) a = Find(News);
                if (b < 0) b = Find(News,a);
                return new WatchEnding(title,outcome,next,still,frame,a,b);
            }

            if (result == "FROZEN_OUTPOST.")
                return Report("Frozen outpost",
                    palmer ? "The cold took the station before dawn." :
                        "The heat failed. The cold took the station before the infection was contained.",
                    palmer ? "Leave the power on. You both need to survive until dawn." :
                        "Pick up a drum in Storage. Bring it to the Generator before the tank runs dry.",
                    Picture.Ice,StationMap.Thermal,Power);

            if (palmer)
            {
                switch (result)
                {
                    case "NORRIS_TAKEN.":
                        return Report("Two at dawn","You and the new Norris made it through the night undetected.",
                            "Check the case file. Could you leave MacReady even less to go on?",Picture.Dawn,
                            NightReports.Takeover,p => PalmerAction(p) && p.Caption.StartsWith("Palmer asks Norris",StringComparison.Ordinal));
                    case "DAWN.":
                        return Report("Daybreak","First light. You ran out of night before you could take Norris.",
                            "Look for Norris early. Talk to him before you ask him to follow.",Picture.Dawn,Norris,PalmerAction);
                    case "PALMER_EXPOSED.":
                        return Report("Found out","They saw what you are. Your cover is gone.",
                            "Check who can see you before you try to take Norris.",Picture.Glove,Test,Norris);
                    case "PALMER_RESTRAINED.":
                        return Report("Tied down","The crew tied you down before dawn.",
                            "Open the case and compare what MacReady heard with your answers.",Picture.Glove,Restraint,PalmerAction);
                    case "PALMER_DEAD.":
                        return Report("No way back","Palmer is dead. You did not survive the night.",
                            "Check your chances and the witnesses before you act.",Picture.Glove,Conflict,Norris);
                    case "NORRIS_DEAD.":
                        return Report("Norris is dead","You needed him alive at dawn. The night is lost.",
                            "Ask the crew where they last saw Norris. Follow the newest lead.",Picture.Glove,Norris,PalmerAction);
                    default: return null;
                }
            }

            switch (result)
            {
                case "HUMANS_WIN.":
                    return Report("Contained","The crew held the station. The infection is contained.",
                        "Try a different route to safety. Compare the accounts before you choose who to trust.",
                        Picture.Dawn,p => Conflict(p) || Restraint(p),p => Call(p) || Test(p));
                case "THINGS_WIN.":
                    return Report("Still loose","The helicopter landed with the infection still loose. Containment failed.",
                        "Who was still free at landing? Try a blood test while you wait for the flight.",
                        Picture.Flight,Call,p => Restraint(p) || Test(p) || Power(p));
                case "MACREADY_DEAD.":
                    bool frozen = Find(p => p.Source == "MacReady" && p.Observed == close.Observed &&
                        p.Caption == "MacReady was killed by hypothermia.") >= 0;
                    return Report(frozen ? "Lost to the cold" : "End of the line","You died before the watch was over.",
                        frozen ? "Go for the Generator as soon as the lights fail. A restart can take several tries." :
                            "Check the map for another way out when someone turns on you.",
                        frozen ? Picture.Ice : Picture.Glove,
                        p => p.Source == "MacReady" && p.Caption.StartsWith("MacReady was killed by ",StringComparison.Ordinal),
                        frozen ? (Func<Perception,bool>)StationMap.Thermal : Conflict);
                case "MACREADY_ASSIMILATED.":
                    return Report("Taken over","You were assimilated. Someone else wears your face.",
                        "Check a person's story with someone else before you stay alone with them.",
                        Picture.Glove,Conflict,Test);
                case "MACREADY_RESTRAINED.":
                    return Report("Tied down","The crew restrained you. Your watch is over.",
                        "A failed accusation costs trust. Look for a witness and evidence before accusing.",
                        Picture.Glove,Restraint,CrewRecord.IsWarning);
                case "TURN_LIMIT.":
                    return Report("Out of time","Your watch ran out of time. The infection is still at large.",
                        "Pick a room on the map and choose Walk. You can stop when a new lead comes in.",
                        Picture.Dawn,Call,p => Test(p) || Restraint(p));
                default: return null;
            }
        }

        static bool Call(Perception p) => p.Source == "MacReady" &&
            p.Caption.StartsWith("MacReady raises McMurdo.",StringComparison.Ordinal);

        static bool Power(Perception p) => (p.Source == "Station" || p.Source == "MacReady" || p.Source == "Palmer") &&
            (p.Caption.StartsWith("Power cuts out",StringComparison.Ordinal) || p.Caption.Contains("generator") ||
             p.Caption.Contains("fuel drum"));

        static bool Test(Perception p) => p.Caption.Contains("blood test") || p.Caption.Contains("blood sample") ||
            p.Caption.StartsWith("POSITIVE! ",StringComparison.Ordinal) || p.Caption.StartsWith("NEGATIVE. ",StringComparison.Ordinal);
        static bool Restraint(Perception p) => p.Caption.Contains("chair") || p.Caption.Contains("accuses ") ||
            p.Caption.Contains(" cuts ") && p.Caption.EndsWith(" loose.",StringComparison.Ordinal);
        static bool Conflict(Perception p) => p.Caption.Contains(" was killed by ") || p.Caption.Contains(" attacks ") ||
            p.Caption.Contains("ambush");
        static bool Norris(Perception p) => p.Source == "Norris" || p.Participants.Contains("norris");
        static bool PalmerAction(Perception p) => p.Source == "Palmer" &&
            (p.Caption.StartsWith("Palmer: \"",StringComparison.Ordinal) || p.Caption.StartsWith("Palmer asks ",StringComparison.Ordinal));

        static bool News(Perception p) => !p.Caption.StartsWith(p.Source+" moves ",StringComparison.Ordinal) &&
            !p.Caption.Contains(" trade a few quiet words ") && !p.Caption.StartsWith(p.Source+" crawls through vents ",StringComparison.Ordinal);
    }
}
