using System;
using Rose.Public;

namespace Rose.Presentation
{
    // The note identifies a speaker to question. INTERROGATE lets the crew
    // give an alibi for a different shift, so keep the two dates independent.
    public readonly struct WitnessQuestion
    {
        readonly Frame before;
        public readonly int Index, Offer;
        public readonly string Speaker;
        public Perception Statement => before.Events[Index];
        public int FirstNew => before.Events.Count;

        WitnessQuestion(Frame frame, int index, string speaker, int offer)
        {
            before = frame;
            Index = index;
            Speaker = speaker;
            Offer = offer;
        }

        public static WitnessQuestion? Read(Frame frame, int index)
        {
            if (frame.Actions.Count == 0 || index < 0 || index >= frame.Events.Count) return null;
            var item = frame.Events[index];
            if (!CrewEncounter.Quote(item)) return null;
            // Participants can identify the accused instead of the speaker.
            string speaker = CrewRecord.Byline(item);
            string action = "INTERROGATE:"+speaker;
            for (int i=0; i<frame.Actions.Count; i++)
                if (frame.Actions[i] == action) return new WitnessQuestion(frame,index,speaker,i);
            return new WitnessQuestion(frame,index,speaker,-1);
        }

        public bool CanSubmit(Frame frame, int index) =>
            before != null && frame == before && index == Index && Offer >= 0;

        public static string Date(Perception item)
        {
            if (item.Observed != item.Occurred) return $"T{item.Occurred:00}  Noted T{item.Observed:00}";
            return CrewEncounter.About(item) is long turn ?
                $"T{item.Occurred:00} about T{turn:00}" : $"T{item.Occurred:00}";
        }

        public string CompareTurns(Perception reply)
        {
            if (CrewEncounter.About(Statement) is long earlier && CrewEncounter.About(reply) is long later)
                return earlier == later ? $"Both accounts describe T{earlier:00}." : "These accounts cover different turns.";
            return null;
        }

        // Restrict the comparison to the action's own fresh response. Weather
        // can precede it and another conversation can follow it on this turn.
        public int ReplyIndex(Frame after, Perception response)
        {
            if (response == null || response.Participants.Count != 1 || response.Participants[0] != Speaker ||
                response.Occurred != response.Observed || after.Events.Count <= FirstNew ||
                after.Events[Index] != Statement) return -1;
            string who = Statement.Source;
            bool spoke = CrewRecord.Byline(response) == Speaker && CrewEncounter.Quote(response);
            bool declined = response.Source == "MacReady" &&
                (response.Caption.StartsWith(who+" won't talk (2d6",StringComparison.Ordinal) ||
                    response.Caption == who+" shrugs. Nothing has happened yet worth accounting for.");
            if (!spoke && !declined) return -1;
            for (int i=FirstNew; i<after.Events.Count; i++)
                if (after.Events[i] == response) return i;
            return -1;
        }
    }
}
