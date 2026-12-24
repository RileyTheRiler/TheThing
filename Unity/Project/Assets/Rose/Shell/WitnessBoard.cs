using Rose.Presentation;
using Rose.Public;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        WitnessQuestion? interview;
        int replyNote;

        WitnessQuestion? SelectedQuestion()
        {
            if (!reviewing || !Controls.Paused || watch == null || night != null ||
                watch.Facing || watch.Walking || watch.Calling || watch.Deciding) return null;
            return WitnessQuestion.Read(watch.Frame,journal.Index);
        }

        void ReviewQuestion()
        {
            var question = SelectedQuestion();
            if (!question.HasValue || question.Value.Offer < 0) return;
            interview = question;
            replyNote = -1;
        }

        void AskWitness()
        {
            if (!interview.HasValue || replyNote >= 0) return;
            var question = interview.Value;
            interview = null;
            if (!SelectedQuestion().HasValue || !question.CanSubmit(watch.Frame,journal.Index)) return;

            // Only explicit confirmation resumes the watch to submit one live
            // offer. Keep the usual save, encounter and end-of-watch handling.
            Toggle();
            if (!ChooseWatchAction(question.Offer)) { OpenJournal(); return; }
            if (watch.Frame.Actions.Count == 0) return;
            int reply = question.ReplyIndex(watch.Frame,watch.Response);
            if (reply < 0) return;
            OpenJournal();
            journal.Select(reply);
            // This temporary comparison doesn't consume the player's pin.
            interview = question;
            replyNote = reply;
        }

        void ReturnToNote(int index)
        {
            interview = null;
            journal.Select(index);
        }

        int OtherReport(WitnessQuestion question)
        {
            int first = question.FirstNew == replyNote ? replyNote+1 : question.FirstNew;
            return first < journal.Count ? first : -1;
        }

        void InterviewKeys(WitnessQuestion question)
        {
            if (Input.GetKeyDown(KeyCode.Escape) || Input.GetKeyDown(KeyCode.J)) interview = null;
            else if (Input.GetKeyDown(KeyCode.Space)) Toggle();
            else if (replyNote < 0)
            {
                if (Input.GetKeyDown(KeyCode.Y)) AskWitness();
            }
            else if (Input.GetKeyDown(KeyCode.E)) ReturnToNote(question.Index);
            else if (Input.GetKeyDown(KeyCode.R)) ReturnToNote(replyNote);
            else if (Input.GetKeyDown(KeyCode.N) && OtherReport(question) >= 0) ReturnToNote(OtherReport(question));
        }

        void InterviewBoard(WitnessQuestion question, float width, float height)
        {
            bool answered = replyNote >= 0;
            string name = CrewName(question.Speaker);
            float span = width-32, half = (span-10)/2;
            Box(0,0,width,height,Binding);
            CrewPortrait(new Rect(16,8,62,62),question.Speaker);
            NoteText(new Rect(92,7,width-108,24),$"FIELD NOTES   /   T{watch.Turn:00}",15,Mint,true);
            NoteText(new Rect(92,29,width-108,42),answered ? "Follow-up with "+name : "Question "+name+"?",
                large ? 26 : 23,Copy,true);

            float space = height-210;
            var first = new Rect(16,82,PortraitNotes ? span : half,PortraitNotes ? (space-10)/2 : space);
            var next = new Rect(16,82,first.width,first.height);
            if (PortraitNotes) next.y += first.height+10;
            else next.x += first.width+10;
            if (InterviewCard(first,question.Statement,answered ? "Earlier [E]" : "Earlier",answered))
            { ReturnToNote(question.Index); return; }

            var notice = new Rect(16,height-118,span,48);
            var left = new Rect(16,height-59,half,46);
            var right = new Rect(26+half,height-59,half,46);
            if (!answered)
            {
                Box(next.x,next.y,next.width,next.height,Panel);
                NoteText(new Rect(next.x+14,next.y+6,next.width-28,34),"ASK FOR AN ALIBI",17,Gold,true);
                Caption(new Rect(next.x+14,next.y+44,next.width-28,next.height-56),
                    $"You can't choose the shift. {name} may describe another turn or refuse to talk.");
                // Keep confirmation clear of the notes footer. A second tap
                // on the preview button must never spend a turn.
                left.y = right.y = notice.y;
                notice.y = height-59;
                string cost = watch.SampleInProgress ? "One turn. The test wire may cool." : "One turn. The crew will act too.";
                NoteText(notice,cost,large ? 19 : 17,Gold,true,true,NoteFormat.Key);
                if (NoteKey(left,"Cancel [Esc]",true)) { interview = null; return; }
                if (NoteKey(right,"Ask "+name+" [Y]",true,true)) AskWitness();
                return;
            }

            var reply = watch.Frame.Events[replyNote];
            if (InterviewCard(next,reply,reply.Source == "MacReady" ? "No alibi [R]" : "Reply [R]",true))
            { ReturnToNote(replyNote); return; }
            int extra = OtherReport(question);
            if (extra >= 0)
            {
                int count = journal.Count-question.FirstNew-1;
                string more = count == 1 ? "1 other report" : count+" other reports";
                if (NoteKey(notice,more+" this turn [N]",true)) { ReturnToNote(extra); return; }
            }
            else NoteText(notice,question.CompareTurns(reply) ?? "No other reports this turn.",
                large ? 19 : 17,Muted,false,true,NoteFormat.Key);
            if (NoteKey(left,"Notes [Esc]",true)) { interview = null; return; }
            if (NoteKey(right,"Resume [Space]",true)) Toggle();
        }

        bool InterviewCard(Rect area, Perception item, string title, bool link)
        {
            Box(area.x,area.y,area.width,area.height,Ink);
            Box(area.x,area.y,area.width,3,link && area.Contains(Event.current.mousePosition) ? Gold : Edge);
            NoteText(new Rect(area.x+12,area.y+6,137,32),title,16,Mint,true);
            NoteText(new Rect(area.x+149,area.y+6,area.width-157,32),WitnessQuestion.Date(item),16,Gold,true,true);
            Caption(new Rect(area.x+14,area.y+42,area.width-28,area.height-56),item.Caption);
            return link && PortraitButton(area);
        }
    }
}
