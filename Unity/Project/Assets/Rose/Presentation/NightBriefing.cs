using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;

namespace Rose.Presentation
{
    // This turn's card is rebuilt from the same public history on play and on resume.
    public sealed class NightBriefing
    {
        public const string TakeOver = "TAKE_OVER:norris";
        public IReadOnlyList<string> Actions { get; }
        public IReadOnlyList<string> Answers { get; }
        public IReadOnlyList<string> Rooms { get; }
        public string Question { get; }
        public string Reply { get; }
        public string Outcome { get; }
        public bool Taken { get; }
        public Perception Report { get; }
        readonly Dictionary<string,List<string>> claims = new Dictionary<string,List<string>>();

        public IReadOnlyList<string> Claims(string room) => claims[room];

        public NightBriefing(Frame frame, long turn)
        {
            var actions = new List<string>();
            var answers = new List<string>();
            var rooms = new List<string>();
            foreach (string offer in frame.Actions)
            {
                if (offer == "WAIT" || offer.StartsWith("MOVE:",StringComparison.Ordinal)) continue;
                if (offer == "ANSWER:truth" || offer == "ANSWER:corridor" || offer == "REFUSE")
                    answers.Add(offer);
                else if (offer.StartsWith("ANSWER:",StringComparison.Ordinal))
                {
                    // A room is just a heading. Keep the exact offers, including a
                    // solo account only if one was offered, under that heading.
                    string room = offer.Substring("ANSWER:".Length).Split('+')[0];
                    if (!claims.TryGetValue(room,out var options))
                    {
                        rooms.Add(room);
                        claims.Add(room,options = new List<string>());
                    }
                    options.Add(offer);
                }
                else actions.Add(offer);
            }
            // Keep the chance to act on Norris in view even at a busy grate.
            Actions = actions.OrderByDescending(a => a == TakeOver || a == "INVITE:norris" || a == "TALK:norris").ToArray();
            Answers = answers;
            Rooms = rooms;
            if (answers.Count > 0 || rooms.Count > 0) Question = ReadQuestion(frame,turn);
            Taken = frame.Events.Any(e => e.Source == "Palmer" &&
                e.Caption.StartsWith("Palmer takes Norris over.",StringComparison.Ordinal));
            // Weather and an automatic refusal can precede a TALK reply. Keep the
            // first personal report ahead of them and any later crew news.
            var news = frame.Events.Where(e => e.Observed == turn);
            var personal = news.FirstOrDefault(e => e.Source == "Palmer" && e.Participants.Count == 1 &&
                e.Participants[0] != "palmer");
            Reply = personal?.Caption;
            Report = personal ?? news.FirstOrDefault();
            if (frame.Actions.Count == 0) Outcome = Closing(frame.Events.LastOrDefault(),turn);
        }

        // The asker is named in the caption. The byline belongs to the observer.
        static string ReadQuestion(Frame frame, long turn)
        {
            const string phrase = " asks Palmer to account for ";
            for (int i=frame.Events.Count-1; i>=0; i--)
            {
                var item = frame.Events[i];
                if (item.Observed != turn) break;
                int at = item.Caption.IndexOf(phrase,StringComparison.Ordinal);
                if (at <= 0) continue;
                string when = item.Caption.Substring(at+phrase.Length);
                int ago;
                if (when == "just now.") ago = 0;
                else if (when == "last shift.") ago = 1;
                else if (!when.EndsWith(" shifts back.",StringComparison.Ordinal) ||
                    !int.TryParse(when.Split(' ')[0],out ago)) return item.Caption;
                return $"{item.Caption.Substring(0,at)} asks about turn {item.Observed-ago}.";
            }
            return "Where were you?";
        }

        static string Closing(Perception last, long turn)
        {
            string prefix = $"Simulation ended on turn {turn}: ";
            if (last?.Source == "Station" && last.Caption.StartsWith(prefix,StringComparison.Ordinal))
                switch (last.Caption.Substring(prefix.Length))
                {
                    case "NORRIS_TAKEN.": return "You won. You took over Norris in secret and both of you survived until dawn.";
                    case "DAWN.": return "Dawn broke before you could take over Norris. You lost.";
                    case "PALMER_EXPOSED.": return "The crew found out what you are. You lost.";
                    case "PALMER_RESTRAINED.": return "The crew tied you up. You lost.";
                    case "PALMER_DEAD.": return "You died before dawn. You lost.";
                    case "NORRIS_DEAD.": return "Norris died before dawn. You lost.";
                    case "FROZEN_OUTPOST.": return "The station froze over. You lost.";
                }
            return "The night is over. Check the last entry in your journal.";
        }
    }
}
