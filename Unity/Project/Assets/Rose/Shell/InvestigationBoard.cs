using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        void ToggleInvestigation()
        {
            if (Controls.Paused) return;
            watch.Investigating = !watch.Investigating;
            if (watch.Investigating && watch.WalkContact != null)
            {
                var file = watch.Investigation;
                for (int i=0; i<file.CrewCount; i++)
                    if (file.NameAt(i) == watch.WalkContact) file.Select(i);
            }
            focus = -1;
        }

        void InvestigationKeys()
        {
            var file = watch.Investigation;
            if (Input.GetKeyDown(KeyCode.LeftArrow)) file.Older();
            else if (Input.GetKeyDown(KeyCode.RightArrow)) file.Newer();
            else if (Input.GetKeyDown(KeyCode.Tab) || Input.GetKeyDown(KeyCode.DownArrow)) file.Cycle(1);
            else if (Input.GetKeyDown(KeyCode.UpArrow)) file.Cycle(-1);
            else if (Input.GetKeyDown(KeyCode.F)) file.Follow();
            else if (Input.GetKeyDown(KeyCode.Q)) ChooseWatchAction(file.Question);
            else if (Input.GetKeyDown(KeyCode.O)) ChooseWatchAction(file.Observe);
            else for (int i = 0; i < file.CrewCount; i++)
                if (Input.GetKeyDown(KeyCode.Alpha1+i) || Input.GetKeyDown(KeyCode.Keypad1+i))
                {
                    file.Select(i);
                    return;
                }
        }

        void InvestigationReport(float m, float span, float bottom)
        {
            var file = watch.Investigation;
            var item = file.Current;
            string name = file.Subject == null ? "Crew" : CrewName(file.Subject);
            Label(new Rect(m,54,span-160,40),name,22,Mint);
            Label(new Rect(m+span-160,54,160,40),item == null ? "No reports" :
                $"Report {file.Index+1} / {file.Count}",15,Muted,true);
            Box(m,94,span,bottom-254,Ink);
            if (item != null)
            {
                Label(new Rect(m+12,96,span-24,32),
                    $"{item.Source}   T{item.Occurred:00}   Noted T{item.Observed:00}",16,Gold);
                Caption(new Rect(m+12,128,span-24,bottom-298),item.Caption);
            }
            else
            {
                string text = file.Subject == null ? "No crew in view or on file." :
                    $"No reports about {name} yet.";
                Caption(new Rect(m+12,98,span-24,bottom-262),text);
            }
            float row = bottom-152;
            if (Key(new Rect(m,row,80,44),"< Older",disabled:file.Index == 0)) file.Older();
            if (Key(new Rect(m+span-80,row,80,44),"Newer >",disabled:file.Index+1 >= file.Count))
                file.Newer();
            var other = file.Other;
            var link = new Rect(m+86,row,span-172,44);
            if (other != null)
            {
                if (Key(link,$"Follow {CrewName(other)} [F]")) file.Follow();
            }
            else if (file.Count > 1) Label(link,"Left / Right",15,Muted,true);
        }

        void InvestigationChoices(float x, float y, float width, float height)
        {
            var file = watch.Investigation;
            Box(x-18,y,width+36,height,Ink);
            int first = file.Selected / 4 * 4;
            if (file.CrewCount > 4)
            {
                if (Key(new Rect(x,y+4,184,44),first+4 < file.CrewCount ? "More crew >" : "< First crew"))
                {
                    file.Select(first+4 < file.CrewCount ? first+4 : 0);
                    return;
                }
            }
            else Label(new Rect(x,y+4,width-162,44),"CREW   /   Tab",17,Mint);
            string back = watch.Mapping ? "Map" : watch.Map.Ending != null ? "Report" : "Actions";
            if (Key(new Rect(x+width-158,y+4,158,44),back,"I")) { ToggleInvestigation(); return; }
            float half = (width-8)/2;
            float step = (height-298)/2;
            int rows = 0;
            for (int i = first; i < first+4 && i < file.CrewCount; i++)
            {
                string id = file.NameAt(i);
                string state = file.InReach(id) ? "In reach" : file.InSight(id) ? "In sight" : "On file";
                int row = (i-first)/2;
                rows = row+1;
                var button = new Rect(x+(half+8)*(i%2),y+52+step*row,half,step-6);
                if (Key(button,CrewName(id)+"\n"+state,(i+1).ToString(),file.Subject == id))
                {
                    file.Select(i);
                    return;
                }
            }
            float foot = y+height-98;
            InvestigationContext(x,y+52+step*rows,width,foot);
            if (file.Question < 0 && file.Observe < 0)
            {
                Label(new Rect(x,foot,width,80),"Review only",16,Muted,true);
                return;
            }
            Label(new Rect(x,foot,width,36),"Each action takes one turn",16,Gold,true);
            if (file.Question >= 0 && Key(new Rect(x,foot+38,half,48),"Question","Q"))
            {
                ChooseWatchAction(file.Question);
                return;
            }
            if (file.Observe >= 0 && Key(new Rect(x+half+8,foot+38,half,48),"Observe","O"))
                ChooseWatchAction(file.Observe);
        }

        void InvestigationContext(float x, float y, float width, float bottom)
        {
            var file = watch.Investigation;
            var item = file.Comparison ?? file.Alongside;
            var history = watch.Frame.Events;
            if (item == null && file.Current == null && watch.QuietTarget != null &&
                watch.QuietTarget == file.Subject && history.Count > 0 && history[history.Count-1].Observed == watch.Turn)
                item = history[history.Count-1];
            if (item != null)
            {
                string stamp = item.Occurred == item.Observed ? $"T{item.Observed:00}" :
                    $"T{item.Occurred:00}  Noted T{item.Observed:00}";
                string kind = file.Comparison != null ? "COMPARE" : "ALSO";
                Label(new Rect(x,y,width,28),$"{kind}  /  {item.Source}  {stamp}",15,Gold);
                Caption(new Rect(x,y+28,width,bottom-y-30),item.Caption);
                return;
            }
            string hint = "Ask about a past shift. Compare the reply with what you saw.";
            if (watch.Frame.Actions.Count == 0) hint = "Review reports from the watch.";
            else if (file.Question < 0 && file.Observe < 0) hint = "Return to Actions to move or review the journal.";
            else if (file.Question < 0) hint = "Observe the crew member for unusual behavior.";
            else if (file.Count > 1) hint = "Read older reports to see if the story holds up.";
            Caption(new Rect(x,y,width,bottom-y),hint);
        }
    }
}
