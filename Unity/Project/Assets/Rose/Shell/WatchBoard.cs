using System;
using System.Linq;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        const int Rows = 7;
        int FirstAction => Math.Max(focus, 0) / Rows * Rows;

        static uint WatchSeed() => BitConverter.ToUInt32(Guid.NewGuid().ToByteArray(), 0);

        bool ChooseWatchAction(int index)
        {
            if (Controls.Paused || !watch.Submit(index)) return false;
            focus = -1;
            return true;
        }

        void WatchKeys()
        {
            if (Controls.Paused)
            {
                if (Input.GetKeyDown(KeyCode.R)) Restart();
                else if (!confirm && Input.GetKeyDown(KeyCode.L)) large = !large;
                return;
            }
            int count = watch.Frame.Actions.Count;
            if (count == 0) return;
            if (Input.GetKeyDown(KeyCode.Tab) || Input.GetKeyDown(KeyCode.DownArrow)) focus = (focus+1) % count;
            else if (Input.GetKeyDown(KeyCode.UpArrow)) focus = focus <= 0 ? count-1 : focus-1;
            else if (Input.GetKeyDown(KeyCode.LeftArrow) && FirstAction > 0) focus = FirstAction-Rows;
            else if (Input.GetKeyDown(KeyCode.RightArrow) && FirstAction+Rows < count) focus = FirstAction+Rows;
            else if (Input.GetKeyDown(KeyCode.Return) || Input.GetKeyDown(KeyCode.E)) ChooseWatchAction(focus);
            else for (int i=0; i<Rows && FirstAction+i<count; i++)
                if (Input.GetKeyDown(KeyCode.Alpha1+i) || Input.GetKeyDown(KeyCode.Keypad1+i))
                {
                    ChooseWatchAction(FirstAction+i);
                    return;
                }
        }

        static string Title(string word) => char.ToUpperInvariant(word[0])+word.Substring(1);
        static string CrewName(string id) => id == "macready" ? "MacReady" : Title(id);

        // Labels are for display only. The original offer at this index goes to Prepare.
        static string ActionLabel(string action)
        {
            int colon = action.IndexOf(':');
            string verb = colon < 0 ? action : action.Substring(0,colon);
            string target = colon < 0 ? "" : action.Substring(colon+1);
            switch (verb)
            {
                case "OBSERVE": return "Observe " + CrewName(target);
                case "INTERROGATE": return "Question " + CrewName(target);
                case "VENT_MOVE": return "Crawl to vent " + target.ToUpperInvariant();
                case "MOVE": return "Move " + (target == "N" ? "north" : target == "S" ? "south" :
                    target == "E" ? "east" : target == "W" ? "west" : target);
                default: return Title(verb.ToLowerInvariant().Replace('_',' ')) +
                    (target.Length == 0 ? "" : " " + target.ToUpperInvariant().Replace('_',' '));
            }
        }

        void WatchBoard(float w, float h, bool tall)
        {
            bool paused = Controls.Paused;
            float m = paused && !tall ? 132 : 18;
            float span = w - 2*m - (tall || paused ? 0 : 390);
            float bottom = tall && !paused ? 390 : h;
            Box(0,0,w,h,Panel);
            Label(new Rect(m,0,span-122,52),"31   /   CLASSIC WATCH",18,Mint);
            bool ended = watch.Frame.Actions.Count == 0;
            string state = paused ? "PAUSED" : ended ? "END" : watch.Guest ? "GUEST" : "LIVE";
            Box(m+span-118,12,118,28,Slate);
            Label(new Rect(m+span-118,12,118,28),$"T{watch.Turn:00}  {state}",15,Gold,true);
            Box(m,52,span,1,Edge);
            if (paused)
            {
                if (reviewing) JournalBoard(h,52,m,span);
                else WatchPause(h,m,span);
                return;
            }

            var frame = watch.Frame;
            Label(new Rect(m,58,span,27),"IN SIGHT",15,Muted);
            Caption(new Rect(m,85,span,52),string.Join(", ",frame.Objects.Select(CrewName)));
            Box(m,145,span,bottom-251,Ink);
            if (frame.Events.Count == 0)
                Label(new Rect(m+14,145,span-28,bottom-251),"No reports yet.",18,Muted);
            else
            {
                var latest = frame.Events[frame.Events.Count-1];
                Label(new Rect(m+14,147,span-28,32),$"Latest   /   {latest.Source}   T{latest.Observed:00}",16,Gold);
                Caption(new Rect(m+14,180,span-28,bottom-294),latest.Caption);
            }
            string feedback = watch.Feedback ?? (ended ? "Watch ended." : "Each action takes one turn.");
            if (watch.QuietTarget != null) feedback = CrewName(watch.QuietTarget) + "   /   " + feedback;
            Label(new Rect(m,bottom-103,span,40),feedback,17,Copy,true);
            float half = (span-10)/2;
            if (Key(new Rect(m,bottom-58,half,45),$"Journal [J]  {journal.Count}")) OpenJournal();
            if (Key(new Rect(m+half+10,bottom-58,half,45),"Pause [Space]")) Toggle();
            float y = tall ? bottom : 0;
            WatchChoices(w-372,y,354,h-y);
        }

        void WatchChoices(float x,float y,float width,float height)
        {
            var choices = watch.Frame.Actions;
            int first = FirstAction;
            Box(x-18,y,width+36,height,Ink);
            if (choices.Count == 0)
            {
                Caption(new Rect(x,y+30,width,140),"Review the journal or pause to start a new watch.");
                return;
            }
            Label(new Rect(x,y,width,44),"ACTIONS",17,Mint);
            Label(new Rect(x+width-210,y,210,44),"Tab to focus / Enter",15,Muted,true);
            float step = (height-104)/Rows;
            for (int row=0; row<Rows && first+row<choices.Count; row++)
            {
                int index = first+row;
                if (Key(new Rect(x,y+44+step*row,width,step-5),ActionLabel(choices[index]),(row+1).ToString(),focus == index))
                {
                    ChooseWatchAction(index);
                    return;
                }
            }
            if (choices.Count <= Rows) return;
            float foot = y+height-54;
            if (Key(new Rect(x,foot,118,44),"< Prev",disabled:first == 0)) focus = first-Rows;
            Label(new Rect(x+118,foot,width-236,44),$"{first/Rows+1} / {(choices.Count+Rows-1)/Rows}",16,Muted,true);
            if (Key(new Rect(x+width-118,foot,118,44),"Next >",disabled:first+Rows >= choices.Count)) focus = first+Rows;
        }

        void WatchPause(float h,float m,float span)
        {
            string instructions = watch.Guest ? "Guest watch. Your previous save is protected. Progress here is temporary." :
                "The watch saves after each action. Use J to review reports and the arrow keys to browse. Reading costs no turns.";
            if (confirm) instructions = "Replace this watch and its journal? Press Esc to keep it.";
            Caption(new Rect(m,60,span,h-290),instructions);
            if (confirm)
            {
                if (Key(new Rect(m,h-112,span,46),"Replace watch","R",warning:true)) Restart();
                if (Key(new Rect(m,h-58,span,45),"Keep watch  [Esc]")) confirm = false;
                return;
            }
            if (Key(new Rect(m,h-218,span,46),large ? "Text   Large" : "Text   Standard","L")) large = !large;
            if (Key(new Rect(m,h-165,span,46),"Journal","J")) OpenJournal();
            if (Key(new Rect(m,h-112,span,46),"New watch","R")) Restart();
            if (Key(new Rect(m,h-58,span,45),"Resume [Space]")) Toggle();
        }
    }
}
