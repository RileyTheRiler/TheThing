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
            Label(new Rect(18,0,span-113,44),CrewTitle,18,Mint);
            Box(18+span-108,8,108,28,Slate);
            Label(new Rect(18+span-108,8,108,28),$"TURN {watch.Turn:00}",15,Gold,true);

            float card = (bottom-162)/2;
            CrewCard(18,46,span,card,record.Current,true,record.Quiet);
            CrewCard(18,52+card,span,card,record.Alongside,false,false);

            float row = bottom-104;
            if (Key(new Rect(18,row,84,44),"< Older",disabled:record.Index == 0)) record.Older();
            if (Key(new Rect(18+span-84,row,84,44),"Newer >",disabled:!record.CanAdvance)) record.Newer();
            var middle = new Rect(108,row,span-180,44);
            string other = OtherSpeaker();
            if (other != null)
            {
                if (Key(middle,$"{CrewName(other)} [F]")) { FollowSpeaker(); return; }
            }
            else Label(middle,record.Current == null ? "Crew file" : $"{record.Index+1} / {record.Count}",16,Muted,true);
            float half = (span-8)/2;
            if (Key(new Rect(18,bottom-54,half,44),$"Journal [J]  {journal.Count}")) { OpenJournal(); return; }
            if (Key(new Rect(26+half,bottom-54,half,44),"Pause [Space]")) { Toggle(); return; }

            float top = tall ? bottom : 0;
            CrewPanel(width-372,top,354,height-top,tall);
        }

        void CrewCard(float x, float y, float width, float height, Perception item, bool first, bool quiet)
        {
            Box(x,y,width,height,Ink);
            Box(x,y,3,height,first ? Gold : Edge);
            if (item == null)
            {
                string heading = first ? (quiet ? "OBSERVATION" : "CREW FILE") : "ON WATCH";
                string text = first ? (quiet ? "Nothing stands out." : "No reports on file yet.") :
                    "The crew investigate too. They can challenge a story or tie someone up while you act.";
                if (!first && watch.Frame.Actions.Count == 0) text = "The watch has ended. Review the journal for the final reports.";
                Label(new Rect(x+12,y+4,width-24,24),heading,15,Muted);
                Caption(new Rect(x+12,y+29,width-24,height-33),text);
                return;
            }

            // The speaker is already in the byline. Keep the quote and journal verbatim.
            string caption = item.Caption;
            if (caption.StartsWith(item.Source+": \"", System.StringComparison.Ordinal))
                caption = caption.Substring(item.Source.Length+2);
            bool portrait = item.Source != "Station" && caption.Length <= (width > 400 ? 140 : 78);
            float face = width > 400 ? 90 : 62;
            if (portrait) CrewPortrait(new Rect(x+10,y+10,face,face),item.Source);
            float inset = portrait ? face+20 : 12;
            string stamp = item.Occurred == item.Observed ? $"T{item.Observed:00}" :
                $"T{item.Occurred:00}  Noted T{item.Observed:00}";
            Label(new Rect(x+inset,y+3,width-inset-8,26),item.Source+"   /   "+stamp,15,first ? Gold : Mint);
            Caption(new Rect(x+inset,y+30,width-inset-8,height-34),caption);
        }

        void CrewPanel(float x, float y, float width, float height, bool tall)
        {
            var file = watch.Investigation;
            var map = watch.Map;
            Box(x-18,y,width+36,height,Ink);
            float half = (width-8)/2;
            int first = file.Selected/4*4;
            if (file.CrewCount > 4)
            {
                if (Key(new Rect(x,y+4,half,44),first == 0 ? "More crew >" : "< First crew"))
                { file.Select(first == 0 ? 4 : 0); return; }
            }
            else Label(new Rect(x,y+4,half,44),"CREW   /   Tab",16,Mint);
            if (Key(new Rect(x+half+8,y+4,half,44),watch.Mapping ? "Return" : "Actions","I"))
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
            var news = watch.Record.News;
            string update = news != null ? $"T{news.Observed:00}   {news.Caption}" :
                "Choose a crew member. Reading is free. Acting costs a turn.";
            string sample = CrewRecord.Sample(watch.Frame);
            if (sample != null && sample != who)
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
