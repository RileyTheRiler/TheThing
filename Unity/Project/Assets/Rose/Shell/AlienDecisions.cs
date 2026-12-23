using System;
using System.Linq;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        void NightHeading(float x, float width, string title, string person)
        {
            CrewPortrait(new Rect(x,9,54,54),person);
            Label(new Rect(x+66,6,width-66,30),title,large ? 22 : 20,Gold);
            Label(new Rect(x+66,36,width-66,26),NightStamp,17,Mint);
            Box(x,71,width,1,Edge);
        }

        void NightForecast(float w, float h, bool tall)
        {
            float m = tall ? 18 : 156, width = w-2*m;
            NightHeading(m,width,"TAKE OVER NORRIS?","norris");
            float y = tall ? 110 : 78;
            Box(m,y,width,58,Ink);
            Label(new Rect(m,y,width,58),$"{alien.Chance}% takeover chance",large ? 25 : 22,Copy,true);
            string names = alien.Watchers.Count == 0 ? "None" : string.Join(", ",alien.Watchers.Select(CrewName));
            Label(new Rect(m,y+64,width,28),"WATCHERS",17,Gold);
            Caption(new Rect(m,y+92,width,tall ? 96 : 56),names);
            y += tall ? 218 : 154;
            Box(m,y,width,2,Gold);
            Caption(new Rect(m,y+6,width,tall ? 126 : 74),
                "One watcher ends the night, even if you fail. If you fail unseen, you get hurt and Norris tells the crew.");
            if (Briefing.Question != null)
                Label(new Rect(m,y+(tall ? 148 : 82),width,tall ? 102 : 66),
                    Briefing.Question+" Taking over counts as refusing.",large ? 20 : 18,Gold);
            if (Key(new Rect(m,h-116,width,48),"Hold off  [Esc]")) { alien.Cancel(); return; }
            if (Key(new Rect(m,h-60,width,48),"Take over Norris","Y",warning:true)) AttemptTakeover();
        }

        void NightEnding(float w, float h, bool tall)
        {
            float m = tall ? 18 : 88, width = w-2*m;
            NightHeading(m,width,"END OF NIGHT","palmer");
            float top = tall ? 254 : 173;
            Caption(new Rect(m,76,width,top-110),Briefing.Outcome);
            Label(new Rect(m,top-32,width,28),"MACREADY'S CASE AGAINST PALMER",large ? 18 : 16,Gold);
            var clues = alien.Case;
            float row = (h-118-top)/CaseRows;
            if (clues.Count == 0)
                Label(new Rect(m,top,width,row),"MacReady had nothing on file.",large ? 21 : 18,Muted);
            for (int i=0; i<CaseRows && caseFirst+i<clues.Count; i++)
            {
                float y = top+row*i;
                Box(m,y,width,row-6,Ink);
                Box(m,y,3,row-6,Mint);
                Caption(new Rect(m+12,y+4,width-24,row-14),clues[caseFirst+i]);
            }
            if (clues.Count > CaseRows)
            {
                if (Key(new Rect(m,h-110,102,46),"< Earlier",disabled:caseFirst == 0)) caseFirst -= CaseRows;
                int last = Math.Min(clues.Count,caseFirst+CaseRows);
                Label(new Rect(m+102,h-110,width-204,46),$"{caseFirst+1}-{last} / {clues.Count}",16,Muted,true);
                if (Key(new Rect(m+width-102,h-110,102,46),"Later >",disabled:last == clues.Count)) caseFirst += CaseRows;
            }
            float cell = (width-12)/3;
            if (Key(new Rect(m,h-58,cell,46),"Journal [J]")) { OpenJournal(); return; }
            if (Key(new Rect(m+cell+6,h-58,cell,46),"Pause [Space]")) { Toggle(); return; }
            if (Key(new Rect(m+2*cell+12,h-58,cell,46),"New night [R]")) Restart();
        }

        void NightPause(float w, float h, bool tall)
        {
            float m = tall ? 18 : 132, width = w-2*m;
            NightHeading(m,width,"PALMER  /  PAUSED","palmer");
            if (confirm)
            {
                Caption(new Rect(m,82,width,h-210),"Start a new night and replace this one? Press Esc to keep playing.");
                if (Key(new Rect(m,h-112,width,46),"Start new night","R",warning:true)) { Restart(); return; }
                if (Key(new Rect(m,h-58,width,46),"Keep this night  [Esc]")) confirm = false;
                return;
            }

            string status = alien.Guest ? "Guest night. Progress is temporary. Existing saves are protected." :
                "Autosaved. Relaunch with the same flags to resume.";
            Caption(new Rect(m,80,width,h-355),status+
                "\nOrange marks you. C cycles past reports. WASD or arrows move one step. Use numbers or Tab and Enter to choose. Talk to hear how the crew feel about you.");
            if (Key(new Rect(m,h-274,width,46),large ? "Text   Large" : "Text   Standard","L")) NightPreference(true);
            if (Key(new Rect(m,h-220,width,46),reduced ? "Motion   Reduced" : "Motion   Standard","V")) NightPreference(false);
            if (Key(new Rect(m,h-166,width,46),"Journal","J")) { OpenJournal(); return; }
            if (Key(new Rect(m,h-112,width,46),"New night","R")) { Restart(); return; }
            if (Key(new Rect(m,h-58,width,46),"Resume  [Space]")) Toggle();
        }
    }
}
