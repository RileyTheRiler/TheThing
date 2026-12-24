using Rose.Presentation;
using Rose.Public;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        void CrewBoard(float width, float height, bool tall)
        {
            float span = tall ? width-36 : width-426, bottom = tall ? 414 : height;
            var record = watch.Record;
            Box(0,0,width,height,Panel);
            string who = watch.Investigation.Subject;
            bool past = watch.ReadingHistory;
            string title = past ? (who == null ? "HISTORY" : CrewName(who).ToUpperInvariant()+" + YOU") :
                tall ? CrewTitle.Replace("   /   "," ") : CrewTitle;
            Label(new Rect(18,0,span-210,44),title,17,Mint);
            Box(18+span-204,8,62,28,Slate);
            Label(new Rect(18+span-204,8,62,28),$"T{watch.Turn:00}",15,Gold,true);
            if (Key(new Rect(18+span-134,1,134,44),past ? "Accounts [H]" : "History [H]",selected:past))
            { ToggleHistory(); return; }

            if (past) HistoryCards(span,bottom);
            else if (AccountCards(record,span,bottom)) return;
            bool pair = !past && journal.CanPair(record.Current,record.Alongside);
            float notes = pair ? (span-16)*.27f : (span-8)/2;
            float pause = pair ? (span-16)*.39f : notes;
            float row = bottom-54;
            if (Key(new Rect(18,row,notes,44),pair ? "Notes [J]" : $"Journal [J]  {journal.Count}"))
            { OpenJournal(); return; }
            if (pair && Key(new Rect(26+notes,row,span-notes-pause-16,44),"Compare [T]"))
            { CompareAccounts(); return; }
            if (Key(new Rect(18+span-pause,row,pause,44),"Pause [Space]")) { Toggle(); return; }

            float top = tall ? bottom : 0;
            CrewPanel(width-372,top,354,height-top,tall);
        }

        bool AccountCards(CrewRecord record, float span, float bottom)
        {
            float card = (bottom-162)/2;
            if (CrewCard(18,46,span,card,record.Current,true,record.Quiet))
            { EncounterNote(record.Current); return true; }
            if (CrewCard(18,52+card,span,card,record.Alongside,false,false))
            { EncounterNote(record.Alongside); return true; }
            float row = bottom-104;
            if (Key(new Rect(18,row,84,44),"< Older",disabled:record.Index == 0)) record.Older();
            if (Key(new Rect(18+span-84,row,84,44),"Newer >",disabled:!record.CanAdvance)) record.Newer();
            var middle = new Rect(108,row,span-180,44);
            string other = OtherSpeaker();
            if (other != null)
            {
                if (Key(middle,$"{CrewName(other)} [F]")) { FollowSpeaker(); return true; }
            }
            else Label(middle,record.Current == null ? "Crew file" : $"{record.Index+1} / {record.Count}",16,Muted,true);
            return false;
        }

        void HistoryCards(float span, float bottom)
        {
            var history = watch.History;
            float card = (bottom-162)/2;
            CrewCard(18,46,span,card,history.Current?.Report,true,false,history.Current);
            CrewCard(18,52+card,span,card,history.Earlier?.Report,false,false,history.Earlier);
            float row = bottom-104;
            if (Key(new Rect(18,row,84,44),"< Older",disabled:history.Index == 0)) history.Older();
            if (Key(new Rect(18+span-84,row,84,44),"Newer >",disabled:history.Index+1 >= history.Count)) history.Newer();
            if (Key(new Rect(108,row,span-180,44),"Field Notes [E]",disabled:history.Count == 0)) HistoryNote();
        }

        bool CrewCard(float x, float y, float width, float height, Perception item, bool first, bool quiet,
            CrewHistory.Moment? moment = null)
        {
            var area = new Rect(x,y,width,height);
            bool link = item != null && !watch.ReadingHistory;
            Box(x,y,width,height,link && !smoke && area.Contains(Event.current.mousePosition) ? Slate : Ink);
            Box(x,y,3,height,first ? Gold : Edge);
            if (item == null)
            {
                string heading = first ? (quiet ? "OBSERVATION" : "CREW FILE") : "ON WATCH";
                string text = first ? (quiet ? "Nothing stands out." : "No reports on file yet.") :
                    "The crew investigate too. They can challenge a story or tie someone up while you act.";
                if (!first && watch.Frame.Actions.Count == 0) text = "The watch has ended. Review the journal for the final reports.";
                if (watch.ReadingHistory)
                {
                    heading = first ? "BETWEEN YOU" : "EARLIER";
                    text = first ? "No encounters recorded yet." : watch.History.Count == 0 ?
                        "Look here for their words, your decisions and how they acted around you." :
                        "This is the first encounter in your notes.";
                }
                Label(new Rect(x+12,y+4,width-24,24),heading,15,Muted);
                Caption(new Rect(x+12,y+29,width-24,height-33),text);
                return false;
            }

            // The speaker is already in the byline. Keep the quote and journal verbatim.
            string caption = item.Caption;
            if (caption.StartsWith(item.Source+": \"", System.StringComparison.Ordinal))
                caption = caption.Substring(item.Source.Length+2);
            var claim = first ? watch.Record.CurrentClaim : watch.Record.AlongsideClaim;
            string stamp = item.Occurred != item.Observed ? $"T{item.Occurred:00}  Noted T{item.Observed:00}" :
                link && claim.HasValue ? $"T{item.Occurred:00} about T{claim.Value:00}" : $"T{item.Observed:00}";
            string byline = (moment?.Heading ?? item.Source)+"  /  "+stamp;
            float hint = link ? 78 : 0;
            float face = width > 400 ? 90 : 62;
            line.text = byline;
            bool portrait = item.Source != "Station" && caption.Length <= (width > 400 ? 140 : 78) &&
                Style(15,false).CalcSize(line).x <= width-face-28-hint;
            if (portrait) CrewPortrait(new Rect(x+10,y+10,face,face),moment?.Portrait ?? item.Source);
            float inset = portrait ? face+20 : 12;
            Label(new Rect(x+inset,y+3,width-inset-8-hint,26),byline,15,first ? Gold : Mint);
            if (link) Label(new Rect(x+width-hint-4,y+3,hint,26),first ? "Note [E]" : "Note [R]",14,Muted,true);
            Caption(new Rect(x+inset,y+30,width-inset-8,height-34),caption);
            return link && PortraitButton(area);
        }

        void CrewPanel(float x, float y, float width, float height, bool tall)
        {
            var file = watch.Investigation;
            var map = watch.Map;
            Box(x-18,y,width+36,height,Ink);
            float half = (width-8)/2;
            int first = file.Selected/4*4;
            bool tied = map.Offer("RELEASE:"+file.Subject) >= 0;
            bool crowded = tied && file.CrewCount > 4;
            float tab = crowded ? (width-16)/3 : half;
            if (file.CrewCount > 4)
            {
                string page = first == 0 ? (crowded ? "Crew >" : "More crew >") : (crowded ? "< Crew" : "< First crew");
                if (Key(new Rect(x,y+4,tab,44),page))
                { file.Select(first == 0 ? 4 : 0); return; }
            }
            else if (!tied) Label(new Rect(x,y+4,half,44),"CREW   /   Tab",16,Mint);
            if (tied)
            {
                if (Key(new Rect(crowded ? x+tab+8 : x,y+4,tab,44),crowded ? "Ropes [K]" : "Cut Loose [K]"))
                { FaceSelected(); return; }
            }
            string back = watch.Mapping ? "Return" : "Actions";
            if (Key(new Rect(x+width-tab,y+4,tab,44),crowded ? back+" [I]" : back,crowded ? "" : "I"))
            { ToggleInvestigation(); return; }

            // Reserve five lines for a reaction even at the narrowest aspect.
            float face = tall ? 58 : 76;
            for (int i=first; i<first+4 && i<file.CrewCount; i++)
            {
                string id = file.NameAt(i);
                float left = x+(i-first)*90;
                bool selected = file.Subject == id;
                Box(left,y+55,84,face+28,selected ? Gold : Edge);
                Box(left+2,y+57,80,face+24,Panel);
                CrewPortrait(new Rect(left+42-face/2,y+59,face,face),id);
                Box(left+4,y+59,20,20,Ink);
                Label(new Rect(left+4,y+59,20,20),(i+1).ToString(),15,Mint,true);
                Label(new Rect(left,y+58+face,84,24),CrewName(id),15,selected ? Gold : Copy,true);
                if (PortraitButton(new Rect(left,y+55,84,face+28))) { file.Select(i); return; }
            }

            string who = file.Subject;
            int untie = map.Offer("RELEASE:"+who);
            string state = watch.Frame.Actions.Count == 0 ? "Watch ended" : untie >= 0 ? "Tied here" :
                file.InReach(who) ? "In reach" : file.InSight(who) ? "In sight" : "On file";
            string person = who == null ? "No crew in view" : CrewName(who)+"   /   "+state;
            Label(new Rect(x,y+85+face,width,30),person,18,untie >= 0 ? Gold : Mint);

            float foot = y+height-164;
            var record = watch.Record;
            var news = record.News;
            var history = watch.History;
            if (watch.ReadingHistory && (news == history.Current?.Report || news == history.Earlier?.Report))
                news = null;
            // On meeting again, bring back the last encounter if there is no
            // new development. A date says when it happened, not how they feel now.
            if (!watch.ReadingHistory && news?.Observed != watch.Turn &&
                history.Current?.Report is Perception last && last != record.Current && last != record.Alongside)
                news = last;
            string update = news != null ? $"T{news.Observed:00}   {news.Caption}" :
                watch.ReadingHistory && history.Count > 0 ?
                $"Encounter {history.Index+1} of {history.Count}. Open Field Notes to pin it for comparison." :
                "Choose a crew member. Reading is free. Acting costs a turn.";
            string sample = CrewRecord.Sample(watch.Frame);
            if (sample != null && sample != who && record.Warning?.Observed != watch.Turn)
                update = $"A test is in progress. Select {CrewName(sample)} to continue it.";
            Caption(new Rect(x,y+115+face,width,foot-y-120-face),update);
            CrewActions(x,foot,width);
        }

        // The same subject, offers and confirmation gates apply whether the
        // player opened a file or a witness interrupted the watch.
        void CrewActions(float x, float foot, float width)
        {
            var file = watch.Investigation;
            var map = watch.Map;
            var scene = watch.Encounter;
            string who = file.Subject;
            int untie = map.Offer("RELEASE:"+who);
            int accuse = map.Offer("ACCUSE:"+who);
            float half = (width-8)/2;

            bool Do(int col,int row,int action,string text,string key,bool warning = false)
            {
                if (action < 0) return false;
                if (!Key(new Rect(x+col*(half+8),foot+row*53,half,47),text,key,warning:warning)) return false;
                ChooseWatchAction(action);
                return true;
            }

            int confront = Confrontation();
            int test = SampleAction();
            if (file.Question < 0 && file.Observe < 0 && confront < 0)
            {
                if (scene == null) Label(new Rect(x,foot,width,47),"Review only",16,Muted,true);
                else if (test < 0 && untie < 0 && accuse < 0 && OutOfReach(x,foot,width)) return;
            }
            if (Do(0,0,file.Question,"Question","Q") || Do(1,0,file.Observe,"Observe","O") ||
                Do(1,0,confront,"Attack","X",true)) return;
            if (test >= 0 && Do(0,1,test,watch.SampleInProgress ? ActionLabel(watch.Frame.Actions[test]) : "Test","B")) return;
            if (untie >= 0 ? Do(1,1,untie,"Untie","U",true) : Do(1,1,accuse,"Accuse","C",true)) return;
            if (Do(0,2,map.Offer("WAIT"),scene == null ? "Wait" : "Listen",".")) return;
            var last = new Rect(x+half+8,foot+106,half,47);
            if (scene == null)
            {
                if (Key(last,"Map","M")) ToggleMap();
            }
            else if (Key(last,"Crew file","I")) EncounterFile();
        }
    }
}
