using System;
using System.Linq;
using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly string[] compass = { "West","North","South","East" };

        void NightField(Rect area)
        {
            string person = night.Speaker;
            bool history = night.History.Count > 0;
            bool near = night.Offered(NightWatch.Take) && (person == "norris" || person == null);
            bool seen = near && night.Witnesses.Count > 0;
            string title = person != null ? CrewName(person) : night.Reports.Taken ? "Stay hidden" :
                night.Turn == 0 ? "You're the Thing" : night.InSight ? "Norris in sight" : night.Lead < 0 ? "Trail gone cold" : "On the trail";
            string sub = night.Questioned ? "Acting refuses" : seen ? "Witnesses!" : near ? $"Takeover  {night.Chance}%" :
                person != null ? "Within reach" : night.Turn == 0 ? (night.Guest ? "You are Palmer  /  Guest" : "You are Palmer") :
                "Palmer  /  "+NightPlace(night.Here);
            NightHead(area,person ?? "palmer",title,sub);
            if (night.Speakers > 1 && Key(new Rect(area.x+area.width-100,area.y,100,44),$"Tab  {night.SpeakerNumber}/{night.Speakers}"))
            {
                night.NextSpeaker();
                return;
            }

            var news = night.Reports.News;
            string line = night.Questioned ? "Your next action refuses the question. Press Esc to go back and answer." :
                news != null ? news.Caption : night.Halt ??
                (night.Turn == 0 ? "Norris works in Storage. Get him talking, invite him away from the others, then check who can see you." :
                night.Reports.Taken ? "Norris is one of you. Blood and torn clothes mark the spot. Keep your distance from the investigation." :
                night.InReach ? "Talk to Norris to win him over. Invite him along to get him away from the others." :
                person != null ? "Someone on good terms with you may say where they saw Norris." :
                night.InSight ? "You can see Norris. Get closer to talk to him." :
                night.Lead < 0 ? "Norris has moved on. Find a crew member and talk to them for a fresh lead." :
                "Follow the last lead on foot, or pick a room on the map.");
            // Pair a reply with the last distinct one. Never present an old
            // report as the current speaker's response to a different action.
            if (!night.Questioned && history && news == night.History.Last())
            {
                var before = night.History.LastOrDefault(item => item.Caption != news.Caption);
                if (before != null) line = $"T{before.Observed:00}  {before.Caption}\nT{news.Observed:00}  {news.Caption}";
            }
            if (night.Reports.RefusedOnAir && !night.Questioned)
                line = news?.Caption == NightReports.Refusal ? line+"\nThe whole station heard your refusal." :
                    line+"\n"+NightReports.Refusal;
            NightText(area,line,4);

            bool find = !night.Questioned && (night.CanFind || (night.Lead < 0 && !night.Reports.Taken));
            if (person != null)
            {
                if (Key(NightRow(area,4),"Talk to "+CrewName(person),"T",true)) { night.Choose("TALK:"+person); return; }
            }
            else if (!find && night.Questioned)
            {
                if (Key(NightRow(area,4),"Return to question  [Esc]",selected:true)) { night.Cancel(); return; }
            }
            else if (!find && Key(NightRow(area,4),"Wait until something changes","B",true))
            {
                StartNightWalk(true);
                return;
            }
            if (find)
            {
                bool late = night.Turn+night.Plan.Steps >= NightWatch.Dawn;
                string label = !night.CanFind ? "Ask around" : late ? "Find Norris  /  dawn close" : "Find Norris  /  on foot";
                if (Key(NightRow(area,person == null ? 4 : 3),label,"F",person == null,late))
                {
                    if (night.CanFind) StartNightWalk();
                    else night.AskAround(0);
                    return;
                }
            }

            bool vents = night.Nearby.Any(a => a.StartsWith("VENT_MOVE:",StringComparison.Ordinal));
            if (near)
            {
                if (Key(NightRow(area,3,0,2),"Invite","I",disabled:!night.Offered("INVITE:norris")))
                {
                    night.Choose("INVITE:norris");
                    return;
                }
                if (Key(NightRow(area,3,1,2),"Take over","X",warning:true,disabled:night.Chance < 0))
                {
                    night.Choose(NightWatch.Take);
                    return;
                }
            }
            else if (person == null || !find)
            {
                string[] others = night.Frame.Objects.Where(id => id != "palmer").Select(CrewName).ToArray();
                string hint = others.Length > 0 ? "In view   "+string.Join(", ",others) :
                    vents ? "Vents are fast but leave a trace." : "WASD to move one step";
                Label(NightRow(area,3),hint,15,Muted,true);
            }
            string local = night.Offered("CUT_POWER") ? "Generator" : vents ? "Vents" : night.Nearby.Count > 0 ? "Doors" : "Move";
            if (Key(NightRow(area,2,0,2),local,"V")) { night.Show(NightPage.Nearby); return; }
            string route = night.ResumeRoom < 0 ? "Walk to" : "To "+StationPlan.Rooms[night.ResumeRoom].Sign;
            if (Key(NightRow(area,2,1,2),night.Questioned ? "Answer" : route,night.Questioned ? "" : "M"))
            {
                if (night.Questioned) night.Cancel();
                else NightRoom(0);
                return;
            }

            bool fastWait = !night.Questioned && (find || person != null);
            int columns = 1+(fastWait ? 1 : 0)+(history ? 1 : 0);
            if (Key(NightRow(area,1,0,columns),"Wait",".",disabled:!night.Offered("WAIT"))) { night.Choose("WAIT"); return; }
            if (fastWait && Key(NightRow(area,1,1,columns),columns == 3 ? "B Lie low" : "Lie low",columns == 3 ? "" : "B"))
                StartNightWalk(true);
            if (history && Key(NightRow(area,1,columns-1,columns),"Past","H")) night.Show(NightPage.History);
        }

        void NightChoices(Rect area)
        {
            switch (night.Page)
            {
                case NightPage.Crew:
                    NightCrew(area);
                    break;
                case NightPage.Risk:
                    bool take = night.Pending == NightWatch.Take;
                    bool seen = night.Witnesses.Count > 0;
                    NightHead(area,take ? "norris" : "palmer",take ? "Take over Norris?" : "Cut the power?",
                        take ? $"Chance  {night.Chance}%  /  "+(seen ? "Witnessed" : "Unseen") : "Generator  /  Sabotage");
                    string risk = !take ? "Cutting power silences the intercom until the generator restarts. Darkness helps, but torn wiring and the cold can give you away." :
                        seen ? "Witnesses   "+string.Join(", ",night.Witnesses.Select(CrewName))+"\nOne witness ends the night, even if you fail." :
                        "Nobody can see you now. Fail and you get hurt. Norris can tell the others. Succeed and you must still survive until dawn.";
                    if (night.Questioned) risk += " This also refuses the question.";
                    NightText(area,risk,2);
                    if (Key(NightRow(area,2),"Back away  [Esc]",selected:true)) night.Cancel();
                    else if (Key(NightRow(area,1),take ? "Take over Norris" : "Cut power","Y",warning:true)) night.Confirm();
                    break;
                case NightPage.Search:
                case NightPage.Room:
                    string destination = night.Asking ? NightPlace(night.Plan.Tile(night.Plan.Steps)) :
                        StationPlan.Rooms[night.Room].Name;
                    if (night.Asking)
                        NightHead(area,night.Contact,CrewName(night.Contact),$"T{night.ContactTurn:00}  /  {destination}");
                    else NightHead(area,"palmer",destination,"Route  /  On foot");
                    string walk = night.Plan.Steps < 0 ? "No route here." : night.Plan.Arrived ? "You are already here." :
                        night.Turn+night.Plan.Steps >= NightWatch.Dawn ? "Dawn could catch you on the way. A vent is faster but leaves a trace." :
                        night.Asking ? (night.ContactTurn == 0 ? "This is their usual post." : "This was their last reported position.") +
                            " They may have moved. If you find them, talk to them about Norris." :
                        "Pick a room on the map or use the arrows. Walking stops for a new report, a blocked door or someone coming into view.";
                    NightText(area,walk,3);
                    if (Key(NightRow(area,3,0,2),"< Previous",disabled:night.Asking && night.Contacts < 2)) CycleDestination(-1);
                    if (Key(NightRow(area,3,1,2),"Next >",disabled:night.Asking && night.Contacts < 2)) CycleDestination(1);
                    if (Key(NightRow(area,2),"Walk there","G",true,disabled:night.Plan.Steps <= 0)) StartNightWalk();
                    if (Key(NightRow(area,1),"Back  [Esc]")) night.Cancel();
                    break;
                case NightPage.Question: NightQuestion(area); break;
                case NightPage.Nearby: NightNearby(area); break;
                case NightPage.Case:
                case NightPage.History:
                    bool file = night.Page == NightPage.Case;
                    int count = file ? night.Case.Count : night.History.Count;
                    string person = file ? "macready" : night.Subject;
                    NightHead(area,person,file ? "MacReady's case" : CrewName(person),
                        count == 0 ? "No entries" : $"Report  {night.Index+1} / {count}");
                    var record = file ? null : night.History[night.Index];
                    NightText(area,count == 0 ? "MacReady had nothing on file against you." :
                        file ? night.Case[night.Index] : $"T{record.Observed:00}   {record.Caption}",file ? 2 : 3);
                    if (!file && Key(NightRow(area,3),"Read in Field Notes","E")) { NightNote(); return; }
                    if (Key(NightRow(area,2,0,2),"< Earlier",disabled:count < 2)) night.Cycle(-1,count);
                    if (Key(NightRow(area,2,1,2),"Later >",disabled:count < 2)) night.Cycle(1,count);
                    if (Key(NightRow(area,1),"Back  [Esc]")) night.Cancel();
                    break;
            }
        }

        void NightCrew(Rect area)
        {
            Label(new Rect(area.x,area.y,area.width,area.height-400),
                "LAST KNOWN   /   T00 = starting post",16,Gold,true);
            for (int i=0; i<night.Positions.Count; i++)
            {
                var (id,tile,turn) = night.Positions[i];
                string place = tile < 0 ? "Unknown" : $"T{turn:00}   {NightPlace(tile)}";
                if (Key(NightRow(area,8-i),$"{CrewName(id),-8}  {place}",(i+1).ToString(),i == night.Index))
                {
                    night.Cycle(i-night.Index,night.Positions.Count);
                    return;
                }
            }
            if (Key(NightRow(area,1),"Back  [Esc]")) night.Cancel();
        }

        void NightQuestion(Rect area)
        {
            bool onAir = night.Reports.OnAir;
            NightHead(area,onAir ? "macready" : "palmer",onAir ? "On the intercom" : "Your alibi","Answer now  /  one turn");
            string question = night.Reports.Question ?? "Someone wants to know where you were.";
            NightText(area,question+(onAir ? "\nThe whole station hears your answer." : ""),5);
            if (Key(NightRow(area,5,0,2),"Truth","1")) { night.Choose("ANSWER:truth"); return; }
            if (Key(NightRow(area,5,1,2),"Refuse","3",warning:true)) { night.Choose("REFUSE"); return; }
            if (night.Story != null)
            {
                string[] parts = night.Story.Substring(7).Split('+');
                string place = Title(parts[0].Replace('_',' '));
                string who = parts.Length == 1 ? "Alone" : "With "+CrewName(parts[1]);
                Change(4,place,false);
                Change(3,who,true);
                if (Key(NightRow(area,2),"Tell this story","2")) { night.Choose(night.Story); return; }
            }
            if (Key(NightRow(area,1),"Act instead  /  refuses","O")) night.Show(NightPage.Field);

            void Change(int row, string label, bool person)
            {
                var r = NightRow(area,row);
                bool fixedValue = person && night.Companions < 2;
                if (Key(new Rect(r.x,r.y,50,44),person ? "Up" : "<",disabled:fixedValue)) night.ChangeStory(-1,person);
                Label(new Rect(r.x+52,r.y,r.width-104,44),label,17,Gold,true);
                if (Key(new Rect(r.x+r.width-50,r.y,50,44),person ? "Down" : ">",disabled:fixedValue)) night.ChangeStory(1,person);
            }
        }

        void NightNearby(Rect area)
        {
            NightHead(area,"palmer","Nearby",night.Questioned ? "Acting means refusing" :
                night.Nearby.Any(a => a.StartsWith("VENT_MOVE:",StringComparison.Ordinal)) ? "Vents leave a trace." : "WASD  /  Single step");
            if (night.Nearby.Count == 0)
                NightText(area,"No grates or doors here. Move one step or choose a room on the map.",2);
            for (int i=0; i<NearRows && night.Index*NearRows+i<night.Nearby.Count; i++)
            {
                string action = night.Nearby[night.Index*NearRows+i];
                if (Key(NightRow(area,6-i),ActionLabel(action),(i+1).ToString()))
                {
                    night.Choose(action);
                    return;
                }
            }
            for (int i=0; i<4; i++)
            {
                string action = "MOVE:"+"WNSE"[i];
                if (Key(NightRow(area,2,i,4),compass[i],disabled:!night.Offered(action))) { night.Choose(action); return; }
            }
            if (NearPages > 1)
            {
                if (Key(NightRow(area,1,0,3),"< Prev")) night.Cycle(-1,NearPages);
                if (Key(NightRow(area,1,2,3),"Next >")) night.Cycle(1,NearPages);
                if (Key(NightRow(area,1,1,3),"Back")) night.Cancel();
            }
            else if (Key(NightRow(area,1),"Back  [Esc]")) night.Cancel();
        }
    }
}
