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
        public bool OnAir => Question != null &&
            Question.StartsWith("Over the intercom, MacReady asks Palmer to account for ",StringComparison.Ordinal);
        public string LastSpeaker { get; private set; }
        public bool Taken { get; private set; }
        public string Outcome { get; private set; }

        public IReadOnlyList<Perception> With(string person) =>
            person != null && replies.TryGetValue(person,out var entries) ? entries : (IReadOnlyList<Perception>)Array.Empty<Perception>();

        public void ReplaceFrom(Frame frame, long turn)
        {
            replies.Clear();
            Taken = false;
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
                bool question = item.Participants.Count == 1 && item.Participants[0] == "palmer" &&
                    (item.Source == "Palmer" || item.Source == "MacReady") && line.Contains(" asks Palmer to account for ");
                if (question) Question = line;
                bool answer = direct && item.Participants[0] == "palmer" && line.StartsWith("Palmer: \"",StringComparison.Ordinal);
                int rank = line == "MacReady draws a blood sample from Palmer." ||
                    line == "MacReady's copper wire glows cherry-red." || line == "MacReady heats a copper wire." ? 6 :
                    change || line == "Norris tears himself away from Palmer." ? 5 :
                    line.Contains("blood test") || question || answer ? 4 :
                    reply || line.Contains(" says Norris was in ") ? 3 :
                    line.StartsWith("Palmer crawls ",StringComparison.Ordinal) ? 1 : 2;
                if (rank < priority) continue;
                News = item;
                priority = rank;
            }
            if (frame.Actions.Count == 0 && frame.Events.Count > 0) Outcome = Ending(frame.Events[frame.Events.Count-1]);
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
