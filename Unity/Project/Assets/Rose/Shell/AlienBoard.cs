using System;
using System.Linq;
using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        string NightStamp => $"TURN {alien.Turn:00} / 40";

        void NightBoard(float w, float h, bool tall)
        {
            Box(0,0,w,h,Panel);
            if (Controls.Paused) { NightPause(w,h,tall); return; }
            if (alien.Ended) { NightEnding(w,h,tall); return; }
            if (alien.Forecasting) { NightForecast(w,h,tall); return; }

            float top = tall ? 408 : 0, x = w-372, height = h-top;
            NightMap(18,tall ? w-36 : w-426,tall ? top : h);
            Box(x-18,top,390,height,Ink);
            if (Key(new Rect(x,top+7,173,46),$"Journal [J]  {journal.Count}")) { OpenJournal(); return; }
            if (Key(new Rect(x+181,top+7,173,46),"Pause [Space]")) { Toggle(); return; }
            float grid = h-214;
            if (NightReport(x,top+59,grid-top-65)) return;
            NightButtons(x,grid);
        }

        void NightMap(float x, float width, float end)
        {
            bool here = alien.TryLocate("palmer",out int px,out int py,out _);
            string id = Roster[sighting];
            bool known = alien.TryLocate(id,out int sx,out int sy,out int seen);
            CrewPortrait(new Rect(x,5,44,44),"palmer");
            Label(new Rect(x+54,2,width-190,24),alien.Guest ? "PALMER / GUEST" : "PALMER",17,Mint);
            Marker(x+62,38);
            string place = here ? $"{StationPlan.SignAt(px,py)}  {px:00},{py:00}" : "Unknown";
            Label(new Rect(x+78,26,width-214,24),place,16,Copy);
            Box(x+width-132,9,132,34,Slate);
            Label(new Rect(x+width-132,9,132,34),NightStamp,17,Gold,true);
            string goal = Briefing.Taken ? "Norris is a copy. Stay hidden." : "Take over Norris unseen.";
            Label(new Rect(x,52,width,48),goal+"\nYou must both survive to dawn.",large ? 19 : 17,Copy,true);

            // The orange marker is Palmer. A hollow box is a dated report, even
            // when he heard it this turn. Never carry it forward after a miss.
            var area = new Rect(x,104,width,end-174);
            if (Event.current.type == EventType.Repaint)
            {
                StationFloor(area,here ? px : -1,py);
                float X(int col) => area.x+(col+.5f)*area.width/StationPlan.Size;
                float Y(int row) => area.y+(row+.5f)*area.height/StationPlan.Size;
                if (OnMap)
                    for (int i=0; i<NightRows && NightFirst+i<NightCount; i++)
                        if (StationMap.Destination(NightItems[NightFirst+i],out var stop))
                            VentNumber(X(stop.X),Y(stop.Y),i+1);
                if (known) ReportMark(X(sx),Y(sy),11,Gold);
                if (here)
                {
                    float age = Time.unscaledTime-movedAt;
                    if (!reduced && age < .3f) ReportMark(X(px),Y(py),8+age*28,Parka);
                    Marker(X(px),Y(py));
                }
            }

            float y = end-61;
            if (Key(new Rect(x,y,46,52),"<")) NextSighting(-1);
            if (Key(new Rect(x+width-52,y,52,52),"C >")) NextSighting(1);
            long ago = alien.Turn-seen;
            string ageText = alien.Turn == 0 ? "at start" :
                ago == 0 ? "this turn" : ago == 1 ? "1 turn ago" : $"{ago} turns ago";
            string person = CrewName(id)+(known ? "  /  "+ageText : "");
            string report = known ? $"{(seen == 0 ? "Post" : "Report")} T{seen:00}  {StationPlan.SignAt(sx,sy)} {sx},{sy}" :
                "No known position";
            if (known) ReportMark(x+62,y+38,6,Gold);
            Label(new Rect(x+49,y,width-104,25),person,large ? 18 : 16,Gold,true);
            Label(new Rect(x+70,y+25,width-124,26),report,large ? 17 : 15,Copy,true);
        }

        static void ReportMark(float x, float y, float radius, Color color)
        {
            Box(x-radius,y-radius,2*radius,2,color);
            Box(x-radius,y+radius-2,2*radius,2,color);
            Box(x-radius,y-radius,2,2*radius,color);
            Box(x+radius-2,y-radius,2,2*radius,color);
        }

        bool NightReport(float x, float y, float height)
        {
            var item = Briefing.Report;
            if (Briefing.Question != null)
            {
                Label(new Rect(x,y,354,32),Briefing.Question,large ? 20 : 18,Gold,true);
                Label(new Rect(x,y+32,354,50),"Any other command counts as refusing.",large ? 19 : 17,Copy,true);
                var remaining = new Rect(x,y+84,354,height-84);
                if (OnMap)
                {
                    if (!Key(remaining,"Answer question","Q",warning:true)) return false;
                    NightPage(NightPanel.Answer);
                    return true;
                }
                string prompt = nightPanel == NightPanel.Room ? "Which room?" :
                    nightPanel == NightPanel.Companion ? RoomLabel(alibi)+"   /   With whom?" :
                    Briefing.Reply ?? "Where were you?";
                Caption(remaining,prompt);
                return false;
            }

            string names = string.Join(", ",alien.Frame.Objects.Where(id => id != "palmer").Select(CrewName));
            string sight = names.Length == 0 ? "Nobody else" : names;
            Label(new Rect(x,y,354,42),"In sight   /   "+sight,16,Mint);
            Box(x,y+46,354,height-46,Panel);
            Box(x,y+46,3,height-46,Gold);
            string heading = alien.Turn == 0 ? "ONE NIGHT   /   YOU ARE THE THING" :
                mapFeedback ?? (item == null ? "NO NEW REPORTS" : $"T{item.Observed:00}   /   {item.Source}");
            Label(new Rect(x+12,y+48,334,24),heading,15,Gold);
            string line = alien.Turn == 0 ? "Vents are fast but leave a trace. Talk to the crew for leads on Norris." :
                item?.Caption ?? "Use C to check the crew’s last reports. Each action costs one turn.";
            Caption(new Rect(x+12,y+73,334,height-75),line);
            return false;
        }

        static string RoomLabel(string id) => string.Join(" ",id.Split('_').Select(Title));

        string NightLabel(int index)
        {
            if (CanNameRoom && index == NightItems.Count) return "Name a room";
            string action = NightItems[index];
            if (nightPanel == NightPanel.Room) return RoomLabel(action);
            if (nightPanel == NightPanel.Companion)
            {
                int plus = action.IndexOf('+');
                return plus < 0 ? "Alone" : "With "+CrewName(action.Substring(plus+1));
            }
            switch (action)
            {
                case "ANSWER:truth": return "Tell the truth";
                case "ANSWER:corridor": return "Corridor";
                case "REFUSE": return "Refuse";
                case "INVITE:norris": return "Invite Norris";
                case NightBriefing.TakeOver: return "Take over\nNorris...";
                case "CUT_POWER": return "Cut power";
                default: return action.StartsWith("TALK:",StringComparison.Ordinal) ?
                    "Talk to\n"+CrewName(action.Substring(5)) : LocalLabel(action);
            }
        }

        void NightButtons(float x, float y)
        {
            int first = NightFirst;
            for (int i=0; i<NightRows && first+i<NightCount; i++)
            {
                int index = first+i;
                var r = new Rect(x+180*(i%2),y+52*(i/2),174,46);
                bool warn = index < NightItems.Count && (NightItems[index] == "REFUSE" || NightItems[index] == NightBriefing.TakeOver);
                if (Key(r,NightLabel(index),(i+1).ToString(),index == focus,warn))
                {
                    ChooseNightItem(index);
                    return;
                }
            }
            bool pages = NightCount > NightRows;
            if (!OnMap)
            {
                string back = nightPanel == NightPanel.Answer ? "Other actions  [Esc]" : "Back  [Esc]";
                if (Key(new Rect(x,y+156,pages ? 174 : 354,46),back)) { NightBack(); return; }
                if (pages && Key(new Rect(x+180,y+156,174,46),"More  [PgDn]")) NextNightPage();
                return;
            }
            if (NightCount == 0)
                Label(new Rect(x,y,354,98),"WASD or arrows to walk.\nUse the dots to count steps.",16,Muted,true);
            bool Step(int col,int row,string offer,string label,string key)
            {
                var r = new Rect(x+120*col,y+104+52*row,114,46);
                if (!alien.Frame.Actions.Contains(offer)) { Label(r,"—",18,Muted,true); return false; }
                if (!Key(r,label,key)) return false;
                NightChoose(offer);
                return true;
            }
            if (Step(0,0,"WAIT","Wait",".") || Step(1,0,"MOVE:N","North","W") ||
                Step(0,1,"MOVE:W","West","A") || Step(1,1,"MOVE:S","South","S") ||
                Step(2,1,"MOVE:E","East","D")) return;
            var more = new Rect(x+240,y+104,114,46);
            if (!pages) Label(more,"1 turn\nper action",15,Muted,true);
            else if (Key(more,"More [PgDn]")) NextNightPage();
        }
    }
}
