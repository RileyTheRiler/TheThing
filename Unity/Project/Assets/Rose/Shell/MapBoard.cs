using System.Linq;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        const int LocalRows = 4;
        LiveWatch heldWatch;
        int localFirst;
        string mapFeedback;

        void ResetWatchFocus()
        {
            focus = -1;
            localFirst = 0;
            mapFeedback = null;
            comparing = false;
        }

        // A drill never takes ownership of the player's slot. Its own shortcut
        // returns to the watch suspended in memory, including the open crew file.
        void SwitchDrill(bool blackout)
        {
            if (!Controls.Paused || reviewing || confirm || watch.CrewCase) return;
            if (watch.Drill)
            {
                if (heldWatch == null || blackout != watch.Blackout) return;
                watch = heldWatch;
                heldWatch = null;
            }
            else
            {
                heldWatch = watch;
                watch = blackout ? LiveWatch.BlackoutCase() : LiveWatch.RadioCase();
            }
            ResetWatchFocus();
            Toggle();
        }

        void ToggleMap()
        {
            if (!watch.Investigating) ClosePlan();
            watch.Mapping = watch.Investigating || !watch.Mapping;
            watch.Investigating = false;
            ResetWatchFocus();
        }

        void Transmit()
        {
            if (!Controls.Paused && watch.ConfirmCall()) ResetWatchFocus();
        }

        bool WalkKey(bool arrows)
        {
            string move;
            if (Input.GetKeyDown(KeyCode.W) || (arrows && Input.GetKeyDown(KeyCode.UpArrow))) move = "MOVE:N";
            else if (Input.GetKeyDown(KeyCode.A) || (arrows && Input.GetKeyDown(KeyCode.LeftArrow))) move = "MOVE:W";
            else if (Input.GetKeyDown(KeyCode.S) || (arrows && Input.GetKeyDown(KeyCode.DownArrow))) move = "MOVE:S";
            else if (Input.GetKeyDown(KeyCode.D) || (arrows && Input.GetKeyDown(KeyCode.RightArrow))) move = "MOVE:E";
            else return false;
            int index = watch.Map.Offer(move);
            if (index < 0 && arrows) mapFeedback = "Blocked";
            else ChooseWatchAction(index);
            return true;
        }

        // Transient acknowledgment only. Door operations need not publish a report.
        static string StepFeedback(string action)
        {
            int colon = action.IndexOf(':');
            switch (colon < 0 ? action : action.Substring(0,colon))
            {
                case "OPEN": return "Opened";
                case "CLOSE": return "Closed";
                case "LOCK": return "Locked";
                case "UNLOCK": return "Unlocked";
                case "WAIT": return "Waited";
                default: return null;
            }
        }

        void NextLocalPage()
        {
            localFirst = localFirst+LocalRows < watch.Map.NearbyCount ? localFirst+LocalRows : 0;
        }

        void MapKeys()
        {
            if (watch.Frame.Actions.Count == 0)
            {
                if (Input.GetKeyDown(KeyCode.R)) Restart();
                return;
            }
            if (watch.Map.Plan.Open) { PlanKeys(); return; }
            if (WalkKey(true)) return;
            if (Input.GetKeyDown(KeyCode.B)) ListenForNews();
            else if (Input.GetKeyDown(KeyCode.Period)) ChooseWatchAction(watch.Map.Offer("WAIT"));
            else if (Input.GetKeyDown(KeyCode.Tab)) NextLocalPage();
            else for (int i=0; i<LocalRows; i++)
                if (Input.GetKeyDown(KeyCode.Alpha1+i) || Input.GetKeyDown(KeyCode.Keypad1+i))
                {
                    ChooseWatchAction(watch.Map.Nearby(localFirst+i));
                    return;
                }
        }

        void ListenForNews()
        {
            if (Controls.Paused || !watch.WaitForNews()) return;
            ResetWatchFocus();
            // Give the player time to cancel before the first turn.
            walkDelay = 1;
        }

        void RadioDecision(float w,float h,bool tall)
        {
            float m = tall ? 18 : 154, width = w-2*m;
            Box(0,0,w,h,Ink);
            Box(m,h/2-184,width,368,Panel);
            Box(m,h/2-184,width,3,Gold);
            Label(new Rect(m+14,h/2-174,width-28,44),$"RADIO  /  McMURDO   T{watch.Turn:00}",18,Gold);
            Caption(new Rect(m+14,h/2-125,width-28,172),
                "Call for a helicopter? An infected survivor could get aboard. Weather can delay the flight. Sending takes one turn.");
            if (Key(new Rect(m+10,h/2+58,width-20,48),"Stay silent  [Esc]")) watch.CancelCall();
            if (Key(new Rect(m+10,h/2+116,width-20,48),"Transmit","Y",warning:true)) Transmit();
        }

        void MapBoard(float w, float h, bool tall)
        {
            var map = watch.Map;
            float span = tall ? w-36 : w-426;
            float end = tall ? 406 : h;
            Box(0,0,w,h,Panel);
            string title = watch.RadioRun ? "RADIO RUN" : watch.Blackout ? "BLACKOUT" : "STATION";
            string state = watch.Frame.Actions.Count == 0 ? "Watch ended" : watch.RadioStatus();
            if (state.Length == 0) state = map.PowerReport ?? (watch.Guest ? "Guest" : "Live");
            Label(new Rect(18,0,span-140,44),$"{title}   T{watch.Turn:00}",18,Mint);
            Box(18+span-138,8,138,28,Slate);
            Label(new Rect(18+span-138,8,138,28),state,15,Gold,true);
            Marker(26,61);
            Label(new Rect(44,44,span-128,34),map.Located ? map.Here.Place : "Position unknown",20,Copy);
            string status = watch.Frame.Actions.Count == 0 ? null : mapFeedback ?? (map.HasDrum ? "Fuel drum" : null);
            Label(new Rect(18+span-100,44,100,34),status,16,Gold,true);
            var chart = new Rect(18,82,span,end-150);
            StationChart(chart);
            if (PickRoom(chart)) return;
            bool listen = watch.CanWaitForNews || watch.WaitingForNews;
            float side = listen ? (span-188)/2 : (span-8)/2;
            if (Key(new Rect(18,end-58,side,46),listen ? "Log [J]" : $"Journal [J]  {journal.Count}")) { OpenJournal(); return; }
            if (Key(new Rect(18+span-side,end-58,side,46),listen && tall ? "Pause" : "Pause [Space]")) { Toggle(); return; }
            if (listen && Key(new Rect(26+side,end-58,172,46),watch.WaitingForNews ? "Stop [Esc]" : "Wait for news [B]",
                selected:true))
            {
                if (watch.WaitingForNews) watch.StopWalk();
                else ListenForNews();
                return;
            }
            float y = tall ? end : 0;
            if (watch.WaitingForNews)
            {
                float x = w-372, height = h-y;
                Label(new Rect(x,y+12,354,44),"WAITING FOR NEWS",20,Gold);
                Caption(new Rect(x,y+56,354,108),
                    "Time is passing. You can still be hurt. A new report or a change nearby will stop the wait.");
                Box(x,y+184,354,height-268,Ink);
                Box(x,y+184,3,height-268,Mint);
                Label(new Rect(x+14,y+192,326,32),$"YOUR CALL   /   T{map.Signal.Observed:00}",16,Mint);
                Caption(new Rect(x+14,y+224,326,height-318),map.Signal.Caption);
                Label(new Rect(x,h-72,354,48),"Press Esc to stop",16,Gold,true);
                return;
            }
            if (map.Plan.Open) { PlanBoard(w-372,y,354,h-y); return; }
            MapControls(w-372,y,354,h-y);
        }

        void MapControls(float x, float y, float width, float height)
        {
            var map = watch.Map;
            float half = (width-8)/2;
            Box(x-18,y,width+36,height,Ink);
            float tab = (width-12)/3;
            if (Key(new Rect(x,y+4,tab,44),map.Ending == null ? "Actions [M]" : "End [M]")) { ToggleMap(); return; }
            if (Key(new Rect(x+tab+6,y+4,tab,44),"Plan [P]",disabled:!map.Located || watch.Frame.Actions.Count == 0))
                { TogglePlan(); return; }
            if (Key(new Rect(x+2*tab+12,y+4,tab,44),"Crew [I]")) { ToggleInvestigation(); return; }

            float local = y+height-227;
            MapReport(x,y+54,width,local-y-59);
            if (watch.Frame.Actions.Count == 0)
            {
                string record = map.Signal == null ? "No call sent" : $"McMurdo called on turn {map.Signal.Observed}";
                if (watch.Blackout) record = map.Refuel == null ? "No drum delivered" :
                    $"Tank refuelled on turn {map.Refuel.Observed}";
                Label(new Rect(x,local,width,30),record,18,Mint);
                if (map.Located)
                    Label(new Rect(x,local+32,width,30),$"Steps   {map.Count-map.Crawls-1}     Vent trips   {map.Crawls}",16,Muted);
                Box(x,local+76,width,1,Edge);
                Label(new Rect(x,local+90,width,56),"The journal holds the final reports.",16,Muted,true);
                if (Key(new Rect(x,local+154,width,48),watch.Drill ? "Try another route" :
                    watch.Practice ? "Restart case" : "New watch","R")) Restart();
                return;
            }
            if (map.NearbyCount == 0)
                Label(new Rect(x,local,width,96),"Pick a room to plan a walk.\nWASD or arrows for one step.",16,Muted,true);
            for (int i=0; i<LocalRows && localFirst+i<map.NearbyCount; i++)
            {
                int index = map.Nearby(localFirst+i);
                string action = watch.Frame.Actions[index];
                var button = new Rect(x+(half+8)*(i%2),local+54*(i/2),half,49);
                if (Key(button,LocalLabel(action),(i+1).ToString(),warning:action == "CALL_RESCUE"))
                {
                    ChooseWatchAction(index);
                    return;
                }
            }

            float bottom = y+height-116;
            float cell = (width-12)/3;
            bool Move(int col,int row,string action,string label,string key)
            {
                var area = new Rect(x+(cell+6)*col,bottom+54*row,cell,48);
                int index = map.Offer(action);
                if (index < 0) { Label(area,"—",18,Muted,true); return false; }
                if (!Key(area,label,key)) return false;
                ChooseWatchAction(index);
                return true;
            }
            if (Move(0,0,"WAIT","Wait",".") || Move(1,0,"MOVE:N","North","W") ||
                Move(0,1,"MOVE:W","West","A") || Move(1,1,"MOVE:S","South","S") ||
                Move(2,1,"MOVE:E","East","D")) return;
            var more = new Rect(x+2*(cell+6),bottom,cell,48);
            if (map.NearbyCount <= LocalRows) Label(more,"1 turn\nper action",15,Muted,true);
            else if (Key(more,"More [Tab]")) NextLocalPage();
        }

        void MapReport(float x,float y,float width,float height)
        {
            var crew = watch.Frame.Objects.Where(id => id != "macready").Select(CrewName).ToArray();
            string names = crew.Length == 0 ? "Nobody else" : string.Join(", ",crew.Take(2));
            if (crew.Length > 2) names += $" +{crew.Length-2}";
            Label(new Rect(x,y,width,24),"Sight   /   " + names,15,Mint);
            var item = watch.Map.Notice;
            string heading = "WAYFINDING";
            string report = "You are the orange marker. Pick a room, then Walk. The dotted trail shows where you’ve been.";
            if (watch.RadioRun)
            {
                heading = "BRIEFING   /   CALL BY T10";
                report = "Pick RADIO, then Walk. Or take the vent south of the start. A snag costs a turn.";
            }
            if (watch.Blackout)
            {
                heading = "BRIEFING   /   KEEP THE HEAT ON";
                report = "Pick STORE, then Walk. Take a fuel drum to GEN. Restart it if power fails. A vent lies south of the start.";
            }
            if (item != null)
            {
                heading = $"T{item.Observed:00}   /   {item.Source}";
                report = item.Caption;
            }
            if (watch.Map.Outcome != null)
            {
                heading = $"T{watch.Turn:00}   /   END OF WATCH";
                report = watch.Map.Outcome;
            }
            Label(new Rect(x,y+26,width,24),heading,15,Gold);
            Caption(new Rect(x,y+52,width,height-52),report);
        }

        static string LocalLabel(string action)
        {
            int colon = action.IndexOf(':');
            if (colon < 0) return ActionLabel(action,true);
            string verb = action.Substring(0,colon);
            if (verb != "OPEN" && verb != "CLOSE" && verb != "LOCK" && verb != "UNLOCK")
                return ActionLabel(action,true);
            string door = action.Substring(colon+1).ToUpperInvariant().Replace("QUARTERS","BUNKS")
                .Replace("INFIRMARY","MED").Replace("GENERATOR","GEN").Replace("STORAGE","STOR")
                .Replace("KENNEL","KNL").Replace('_',' ');
            return Title(verb.ToLowerInvariant()) + "\n" + door;
        }
    }
}
