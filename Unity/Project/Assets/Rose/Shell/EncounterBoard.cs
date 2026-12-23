using System;
using Rose.Presentation;
using Rose.Public;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        void EncounterBoard(float w, float h, bool tall)
        {
            var scene = watch.Encounter;
            float bottom = tall ? 398 : h, span = tall ? w-36 : w-426;
            Box(0,0,w,h,Ink);
            Box(0,0,span+36,bottom,Panel);
            Box(18,9,4,50,Gold);
            string title = watch.ThinIce ? (watch.SecondCase ? "THIN ICE 2" : "THIN ICE 1") : CrewTitle;
            Label(new Rect(33,6,span-160,22),$"{title}  /  T{watch.Turn:00}",15,Mint);
            bool plotting = watch.Map.Preview != null;
            Label(new Rect(33,26,span-160,36),plotting ? "Reported place" : scene.Heading,tall ? 18 : 23,Copy);
            if (Key(new Rect(18+span-134,11,64,44),"J Log")) { OpenJournal(); return; }
            if (Key(new Rect(18+span-64,11,64,44),"Pause")) { Pause(); return; }

            if (plotting)
            {
                var plan = watch.Map.Preview;
                StationChart(new Rect(18,68,span,bottom-174));
                string room = StationPlan.Rooms[plan.Destination].Name;
                string estimate = watch.SampleInProgress ? "Test in progress" : watch.WalkingEstimate();
                Label(new Rect(18,bottom-104,span,42),room+" / "+estimate,14,Gold,true);
            }
            else
            {
                float card = (bottom-132)/2;
                if (Account(new Rect(18,68,span,card),scene.Lead,true)) return;
                if (Account(new Rect(18,74+card,span,card),scene.Alongside,false)) return;
            }
            if (EncounterLinks(span,bottom-54)) return;
            EncounterOptions(new Rect(w-372,tall ? bottom : 0,354,tall ? h-bottom : h),tall);
        }

        bool EncounterLinks(float span, float y)
        {
            bool plotting = watch.Map.Preview != null;
            float left = watch.CanPlotReport ? (span-200)/2 : (span-8)/2;
            if (Key(new Rect(18,y,left,44),"Map [M]")) { EncounterMap(); return true; }
            if (watch.CanPlotReport)
            {
                string sign = StationPlan.Rooms[watch.Encounter.ReportedRoom].Sign;
                if (Key(new Rect(26+left,y,156,44),plotting ? "Accounts [P]" : "Plan "+sign+" [P]"))
                { EncounterPlan(); return true; }
            }
            float right = watch.CanPlotReport ? left+28 : left;
            var last = new Rect(18+span-right,y,right,44);
            if (plotting)
            {
                if (!Key(last,"Walk [G]",warning:true,disabled:!watch.CanWalkToReport)) return false;
                WalkToReport();
            }
            else
            {
                if (!Key(last,"Back [Esc]")) return false;
                watch.LeaveEncounter();
            }
            return true;
        }

        // Keep the dice breakdown in Field Notes. Here the crew's response
        // matters first. Never edit a quoted statement or its original note.
        static string Spoken(Perception item)
        {
            string text = item.Caption;
            if (item.Source != "MacReady") return text;
            int dice = text.IndexOf(" (2d6",StringComparison.Ordinal);
            return dice > 0 && text.EndsWith(").",StringComparison.Ordinal) ? text.Substring(0,dice)+"." : text;
        }

        bool Account(Rect area, Perception item, bool first)
        {
            float x = area.x, y = area.y, width = area.width;
            Box(x,y,width,area.height,Ink);
            Box(x,y,3,area.height,first ? Gold : Edge);
            if (item == null)
            {
                Label(new Rect(x+14,y+3,width-28,28),"YOUR MOVE",15,Muted);
                string hint = watch.ThinIce && watch.SecondCase && watch.Turn == 4 ?
                    "You're MacReady. Ask Garry where he was or put your own word on the line and accuse him." :
                    "Check the crew file for past encounters. If they're still close, you can question them here.";
                Caption(new Rect(x+14,y+31,width-28,area.height-38),hint);
                return false;
            }
            string byline = item.Occurred == item.Observed ? $"{item.Source}   /   T{item.Observed:00}" :
                $"{item.Source} / T{item.Occurred:00} Noted T{item.Observed:00}";
            Label(new Rect(x+14,y+3,width-112,28),byline,15,first ? Gold : Mint);
            Label(new Rect(x+width-96,y+3,90,28),first ? "Note [E]" : "Note [R]",14,Muted,true);
            string text = Spoken(item);
            if (text.StartsWith(item.Source+": \"",StringComparison.Ordinal)) text = text.Substring(item.Source.Length+2);
            Caption(new Rect(x+14,y+32,width-28,area.height-39),text);
            if (!PortraitButton(area)) return false;
            EncounterNote(item);
            return true;
        }

        bool Face(Rect area, string who, bool pair)
        {
            var file = watch.Investigation;
            bool selected = file.Subject == who;
            float x = area.x, y = area.y, w = area.width, h = area.height;
            string reach = watch.Map.Offer("RELEASE:"+who) >= 0 ? "Tied here" :
                file.InReach(who) ? "In reach" : file.InSight(who) ? "In sight" : "Out of sight";
            Box(x,y,w,h,selected && pair ? Gold : Edge);
            Box(x+2,y+2,w-4,h-4,selected && pair ? Slate : Panel);
            float face = h-8;
            if (!pair)
            {
                CrewPortrait(new Rect(x+4,y+4,face,face),who);
                Label(new Rect(x+h,y+h/2-39,w-h,44),CrewName(who),25,Copy,true);
                Label(new Rect(x+h,y+h/2+5,w-h,32),reach,17,file.InReach(who) ? Mint : Gold,true);
                return false;
            }
            CrewPortrait(new Rect(x+(w-face)/2,y+4,face,face),who);
            Box(x+2,y+h-49,w-4,47,selected ? Slate : Panel);
            Label(new Rect(x,y+h-50,w,26),CrewName(who),19,selected ? Gold : Copy,true);
            Label(new Rect(x,y+h-25,w,22),reach,15,Muted,true);
            if (!PortraitButton(area)) return false;
            file.Select(who);
            return true;
        }

        void EncounterOptions(Rect area, bool tall)
        {
            var scene = watch.Encounter;
            var file = watch.Investigation;
            float x = area.x, y = area.y, span = area.width, half = (span-8)/2;
            float face = tall ? 124 : 166, foot = y+area.height-164;
            bool pair = scene.Second != null;
            string title = pair ? "Selected "+CrewName(file.Subject)+"   /   Tab to switch" :
                watch.Map.Located ? "Your position   /   "+watch.Map.Here.Place : "CREW";
            Label(new Rect(x,y,span,28),title,15,Mint,true);
            if (Face(new Rect(x,y+30,pair ? half : span,face),scene.First,pair)) return;
            if (pair && Face(new Rect(x+half+8,y+30,half,face),scene.Second,true)) return;

            var reaction = scene.Reaction;
            string line = watch.QuietTarget != null ? CrewName(watch.QuietTarget)+"   /   Nothing stands out." :
                scene.BothWatched ? (watch.ThinIce ? "You're MacReady. " : "")+
                    CrewName(scene.First)+" and "+CrewName(scene.Second)+" both saw you climb out of the vent." :
                reaction != null ? Spoken(reaction) :
                scene.Ambushed && watch.Map.Plan.Open && !watch.Investigating ?
                    "Your route is paused. Esc takes you back to the map." :
                scene.NoNews ? "No new reports." :
                "They can move or speak up while you act.";
            Caption(new Rect(x,y+face+35,span,foot-y-face-64),line);
            Label(new Rect(x,foot-28,span,25),"Acting costs a turn. Reading is free.",14,Muted,true);

            CrewActions(x,foot,span);
        }

        bool OutOfReach(float x, float foot, float span)
        {
            var scene = watch.Encounter;
            var file = watch.Investigation;
            string other = file.Subject == scene.First ? scene.Second : scene.First;
            Label(new Rect(x,foot,span,47),CrewName(file.Subject)+" is out of reach.",17,Gold,true);
            var option = new Rect(x,foot+53,span,47);
            if (other != null && file.InReach(other))
            {
                if (!Key(option,"Turn to "+CrewName(other)+"  [Tab]")) return false;
                file.Select(other);
                return true;
            }
            if (watch.CanPlotReport)
            {
                Label(option,"A report can be out of date.",16,Muted,true);
                return false;
            }
            if (!Key(option,watch.Map.Plan.Open ? "View route" : "Choose a room","P")) return false;
            EncounterPlan();
            return true;
        }
    }
}
