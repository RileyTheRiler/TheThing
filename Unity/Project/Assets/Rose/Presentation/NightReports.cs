using System;
using System.Collections.Generic;
using Rose.Public;

namespace Rose.Presentation
{
    // One observer only. Reconstruct the same conversations on resume, without
    // a trust meter or a second saved copy of the crew's reactions.
    public sealed class NightReports
    {
        readonly Dictionary<string, List<Perception>> replies = new Dictionary<string, List<Perception>>();
        public Perception News { get; private set; }
        public string Question { get; private set; }
        public bool OnAir { get; private set; }
        public bool RefusedOnAir { get; private set; }
        public const string Refusal = "Palmer won't answer MacReady.";
        public string LastSpeaker { get; private set; }
        public bool Taken { get; private set; }
        public string Outcome { get; private set; }

        public IReadOnlyList<Perception> With(string person) =>
            person != null && replies.TryGetValue(person,out var entries) ? entries : (IReadOnlyList<Perception>)Array.Empty<Perception>();

        public void ReplaceFrom(Frame frame, long turn)
        {
            replies.Clear();
            Taken = OnAir = RefusedOnAir = false;
            Question = Outcome = LastSpeaker = null;
            News = null;
            int priority = 0;
            foreach (var item in frame.Events)
            {
                string line = item.Caption;
                bool direct = item.Source == "Palmer" && item.Participants.Count == 1;
                bool change = direct && item.Participants[0] == "norris" &&
                    line == "Palmer takes Norris over. The new Norris straightens his collar.";
                Taken |= change;
                bool reply = direct && IsReply(line,item.Participants[0]);
                if (reply)
                {
                    string id = item.Participants[0];
                    LastSpeaker = id;
                    if (!replies.TryGetValue(id,out var list)) replies[id] = list = new List<Perception>();
                    list.Add(item);
                }

                if (item.Observed != turn || turn == 0) continue;
                if (item.Source == "Palmer" && item.Participants.Count == 0 &&
                    line.StartsWith("Palmer moves ",StringComparison.Ordinal)) continue;
                bool question = ReadQuestion(item);
                bool alarm = line.Contains(" reports over the intercom: ");
                // A crew member can repair the generator on the very turn Palmer
                // cuts power. Keep the latest report ahead of the torn-wire clue.
                bool power = line == "Palmer tears out the generator's wiring. The station goes dark." ||
                    line == "The generator coughs back to life. Power is restored." ||
                    line.EndsWith(" restores generator power.",StringComparison.Ordinal);
                bool refusal = item.Source == "Station" && line == Refusal;
                RefusedOnAir |= refusal;
                bool answer = direct && item.Participants[0] == "palmer" && line.StartsWith("Palmer: \"",StringComparison.Ordinal);
                // A question needs an answer this turn. Otherwise keep a crew
                // alarm in front of same-turn chatter and local discoveries.
                int rank = question ? 8 : alarm ? 7 :
                    line == "MacReady draws a blood sample from Palmer." ||
                    line == "MacReady's copper wire glows cherry-red." || line == "MacReady heats a copper wire." ? 6 :
                    change || line == "Norris tears himself away from Palmer." ? 5 :
                    line.Contains("blood test") || refusal || answer || power ? 4 :
                    reply || line.Contains(" says Norris was in ") ? 3 :
                    line.StartsWith("Palmer crawls ",StringComparison.Ordinal) ? 1 : 2;
                if (rank < priority) continue;
                News = item;
                priority = rank;
            }
            if (frame.Actions.Count == 0 && frame.Events.Count > 0) Outcome = Ending(frame.Events[frame.Events.Count-1]);
        }

        // The byline can be Palmer himself. Read the asker and relative time
        // from the public wording, leaving the notebook entry verbatim.
        bool ReadQuestion(Perception item)
        {
            const string broadcast = "Over the intercom, ";
            const string phrase = " asks Palmer to account for ";
            if (item.Participants.Count != 1 || item.Participants[0] != "palmer") return false;
            string line = item.Caption;
            int at = line.IndexOf(phrase,StringComparison.Ordinal);
            if (at <= 0) return false;
            OnAir = line.StartsWith(broadcast,StringComparison.Ordinal);
            int start = OnAir ? broadcast.Length : 0;
            string when = line.Substring(at+phrase.Length);
            int ago;
            if (when == "just now.") ago = 0;
            else if (when == "last shift.") ago = 1;
            else if (!when.EndsWith(" shifts back.",StringComparison.Ordinal) ||
                !int.TryParse(when.Split(' ')[0],out ago) || ago < 0 || ago > item.Observed)
            {
                Question = line;
                return true;
            }
            Question = $"{line.Substring(start,at-start)} asks about turn {item.Observed-ago}.";
            return true;
        }

        // A tip about Norris names him as a participant too. Only put a direct
        // reply from this person in their file. Keep the actual words and date.
        static bool IsReply(string line, string id)
        {
            if (id == "norris" && line.StartsWith("Palmer asks Norris to come along",StringComparison.Ordinal)) return true;
            if (!line.StartsWith(id+" ",StringComparison.OrdinalIgnoreCase)) return false;
            return line.EndsWith(" makes small talk with Palmer.",StringComparison.Ordinal) ||
                line.EndsWith(" seems glad of Palmer's company.",StringComparison.Ordinal) ||
                line.EndsWith(" talks with Palmer like an old friend.",StringComparison.Ordinal) ||
                line.EndsWith(" will not look Palmer in the eye.",StringComparison.Ordinal) ||
                line.EndsWith(" and Palmer say nothing that matters. They understand each other.",StringComparison.Ordinal) ||
                line == "MacReady watches Palmer's hands and hardly says a word." ||
                line == "MacReady hears Palmer out, but he keeps his distance." ||
                line == "MacReady nods along. His mind is on somebody else.";
        }

        static string Ending(Perception item)
        {
            string prefix = $"Simulation ended on turn {item.Observed}: ";
            if (item.Source != "Station" || !item.Caption.StartsWith(prefix,StringComparison.Ordinal)) return null;
            switch (item.Caption.Substring(prefix.Length))
            {
                case "NORRIS_TAKEN.": return "Dawn. Two of you now. The crew never found you out.";
                case "DAWN.": return "First light. You ran out of night before you could take Norris.";
                case "PALMER_EXPOSED.": return "They saw what you are. Your cover is gone.";
                case "PALMER_RESTRAINED.": return "The crew tied you down before dawn.";
                case "PALMER_DEAD.": return "Palmer is dead. You did not survive the night.";
                case "NORRIS_DEAD.": return "Norris is dead. The night is lost.";
                case "FROZEN_OUTPOST.": return "The cold took the station before dawn.";
                default: return null;
            }
        }
    }
}
