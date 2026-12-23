using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Presentation;
using Rose.Public;

namespace Rose.Shell
{
    sealed partial class NightWatch
    {
        const int Size = StationPlan.Size;
        // The first entry drives Find Norris. Inspecting another report never
        // changes that destination or starts a walk.
        static readonly string[] crew = { "norris","macready","blair","childs","copper","fuchs","garry" };
        readonly List<(string id,int tile,int turn)> positions = new List<(string,int,int)>();
        public IReadOnlyList<(string id,int tile,int turn)> Positions => positions;
        public (string id,int tile,int turn) Plotted => positions[Page == NightPage.Crew ? Index : 0];
        readonly List<(string id,int tile,int turn,int distance)> leads = new List<(string,int,int,int)>();
        readonly List<(string id,int tile)> visible = new List<(string,int)>();
        public IReadOnlyList<(string id,int tile)> Visible => visible;
        public bool Asking => search >= 0;
        public string Contact => Asking ? leads[search].id : null;
        public int ContactTurn => leads[search].turn;
        public int Contacts => leads.Count;
        Frame approved;
        int step, search = -1;
        public StationPlan Plan { get; } = new StationPlan();
        public int Here { get; private set; }
        public int Lead => positions[0].tile;
        public int LeadTurn => positions[0].turn;
        public int Room { get; private set; } = -1;
        public int ResumeRoom { get; private set; } = -1;
        public string Halt { get; private set; }
        public bool Moving => approved != null;
        public bool Hiding { get; private set; }
        public int Step => step;
        public bool InSight => Frame.Objects.Contains("norris");
        public bool InReach => Offered("TALK:norris") || Offered(Take);
        public bool CanFind => !Ended && !Reports.Taken && !InReach && Lead >= 0 && Here != Lead;

        void Locate()
        {
            Here = night.TryLocate("palmer",out int x,out int y,out _) ? y*Size+x : -1;
            if (ResumeRoom >= 0 && Here == RoomTile(ResumeRoom)) ResumeRoom = -1;
            positions.Clear();
            visible.Clear();
            foreach (string id in crew)
            {
                // A searched post is unknown, even if an old report is still in the log.
                int tile = night.TryLocate(id,out x,out y,out int turn) ? y*Size+x : -1;
                positions.Add((id,tile,turn));
                if (id != "norris" && tile >= 0 && turn == Turn && Frame.Objects.Contains(id))
                    visible.Add((id,tile));
            }
            Halt = null;
            if (!Moving) Stop();
        }

        void Stop(string reason = null)
        {
            approved = null;
            Hiding = false;
            Halt = reason;
            Room = search = -1;
            leads.Clear();
            step = 0;
            Plan.TraceTo(Here,CanFind ? Lead : -1);
        }

        // If a lead has gone cold, offer a visit to a crew member's last
        // reported position. Do not promise that anyone will still be there.
        public void AskAround(int delta)
        {
            if (Ended || Moving || Questioned || (Page != NightPage.Field && Page != NightPage.Search)) return;
            if (!Asking)
            {
                foreach (var (id,tile,turn) in positions)
                {
                    if (id == "norris" || tile < 0 || Offered("TALK:"+id)) continue;
                    Plan.TraceTo(Here,tile);
                    if (Plan.Steps > 0) leads.Add((id,tile,turn,Plan.Steps));
                }
                if (leads.Count == 0) { Stop("No leads. Choose a room."); return; }
                leads.Sort((a,b) => a.distance.CompareTo(b.distance));
                search = 0;
            }
            search = (search+leads.Count+delta)%leads.Count;
            Plan.TraceTo(Here,leads[search].tile);
            Page = NightPage.Search;
        }

        public void SelectRoom(int index)
        {
            if (Ended || Moving || Questioned || (Page != NightPage.Field && Page != NightPage.Room) ||
                index < 0 || index >= StationPlan.Rooms.Count) return;
            Room = index;
            Plan.TraceTo(Here,RoomTile(index));
            Page = NightPage.Room;
        }

        static int RoomTile(int index)
        {
            foreach (var grate in StationMap.Grates)
                if (StationPlan.RoomAt(grate.Y*Size+grate.X) == index) return grate.Y*Size+grate.X;
            var target = StationPlan.Rooms[index];
            return (target.Y+target.Height/2)*Size+target.X+target.Width/2;
        }

        public bool Begin(bool wait = false)
        {
            if (Ended || Moving || Questioned || (Page != NightPage.Room && Page != NightPage.Field && Page != NightPage.Search)) return false;
            if (wait ? !Offered("WAIT") : Plan.Steps <= 0) return false;
            // Remember a destination for another preview. Reopening it never
            // resumes movement without a new order.
            if (!wait) ResumeRoom = Room;
            Hiding = wait;
            Halt = null;
            approved = Frame;
            step = 0;
            Page = NightPage.Field;
            return true;
        }

        // A search can shadow Norris while he stays in sight. An old lead
        // never moves on its own. No vent, door or answer is ever automatic.
        public void Advance()
        {
            if (!Moving) return;
            var before = approved;
            int lead = Lead, chance = Chance;
            var witnesses = Witnesses;
            if (Frame != before || Questioned || (!Hiding && (step >= Plan.Steps || Here != Plan.Tile(step))))
            {
                Stop();
                return;
            }
            int next = Hiding ? Here : Plan.Tile(step+1);
            int delta = next-Here;
            string action = Hiding ? "WAIT" : delta == -Size ? "MOVE:N" : delta == Size ? "MOVE:S" :
                delta == 1 ? "MOVE:E" : delta == -1 ? "MOVE:W" : null;
            if (!Submit(action)) { Stop("Way blocked. Check the doors."); return; }
            if (!Hiding) step++;
            bool contact = Frame.Objects.Any(id => !before.Objects.Contains(id));
            if (Ended || Here != next || Questioned || Reports.News != null ||
                Frame.Events.Count != before.Events.Count+(Hiding ? 0 : 1)) Stop();
            else if (Turn == Dawn-1) Stop("One last move.");
            else if (chance != Chance || !witnesses.SequenceEqual(Witnesses)) Stop();
            else if (!Reports.Taken && Lead < 0 && lead >= 0) Stop("The trail ends here.");
            else if (contact && Speaker == null && !InSight) Stop("Someone is in view. Move closer to talk, or keep going.");
            else if (contact || (Hiding && Frame.Objects.Count < before.Objects.Count) ||
                Frame.Actions.Any(a => !before.Actions.Contains(a) && (a.StartsWith("TALK:",StringComparison.Ordinal) ||
                    a == Take || a == "CUT_POWER"))) Stop();
            else if (Asking && ((Lead >= 0 && LeadTurn > 0) || Offered("TALK:"+Contact))) Stop();
            else if (!Hiding && !Asking && Room < 0 && (!CanFind || (before.Objects.Contains("norris") && !InSight))) Stop();
            else
            {
                if (!Hiding && !Asking && Room < 0 && Lead != lead)
                {
                    if (!InSight || !before.Objects.Contains("norris")) { Stop(); return; }
                    Plan.TraceTo(Here,Lead);
                    step = 0;
                }
                if (!Hiding && step >= Plan.Steps) Stop("Arrived");
                else approved = Frame;
            }
        }
    }
}
