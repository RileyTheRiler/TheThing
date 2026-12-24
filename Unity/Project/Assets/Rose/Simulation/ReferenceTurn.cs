using System;
using System.Collections.Generic;
using System.Linq;
using static Rose.Simulation.M17.Layout;

namespace Rose.Simulation.M17
{
    public sealed class Stream32
    {
        const uint Increment = 0x6d2b79f5;
        public uint State { get; set; }
        public Stream32(uint seed) => State = seed == 0 ? Increment : seed;
        public uint Draw()
        {
            unchecked
            {
                State += Increment;
                uint t = (State ^ State >> 15) * (1 | State);
                t ^= t + (t ^ t >> 7) * (61 | t);
                return t ^ t >> 14;
            }
        }
        public int Range(int low, int high)
        {
            if (high < low) throw new ArgumentOutOfRangeException();
            return (int)(low + Math.Floor(Draw() / 4294967296.0 * (high - (double)low + 1)));
        }
        public T[] Shuffle<T>(T[] input)
        {
            var a = (T[])input.Clone();
            for (int i = a.Length - 1; i > 0; i--)
            {
                int j = Range(0, i);
                (a[i], a[j]) = (a[j], a[i]);
            }
            return a;
        }
    }

    // M17 reference subset only. No Field clock or rehearsal state.
    public sealed partial class ReferenceTurn
    {
        public const string Version = "m17-grid/1";
        public int Turn { get; private set; }
        public int Position { get; private set; } = 147;
        public int Change { get; private set; }
        public bool Storm { get; private set; }
        public uint Weather => weather.State;
        Stream32 weather;
        Stream32 main;
        public uint MainState => main.State;
        public bool InVent { get; private set; }
        static readonly string[] VentIds = {
            "v_nw","v_nc","v_ne_in","v_ne","v_cw","v_cc","v_ce_in","v_ce",
            "v_sw","v_sc","v_se_in","v_se"
        };
        readonly int limit;
        string[] doors = new string[Names.Length];
        public bool Ended => ending!=null || (!watch && Turn >= limit);
        public ReferenceTurn(uint seed, int maxTurns)
        {
            limit = maxTurns;
            main = new Stream32(seed);
            infectionOrder = main.Shuffle(new[]{1,2,3,4,5,6,7});
            weather = new Stream32(seed ^ 0x5eedb112);
            Change = weather.Range(14,24);
            for (int i=0; i<doors.Length; i++) doors[i]="CLOSED";
        }
        public ReferenceTurn(uint seed, int maxTurns, int start) : this(seed,maxTurns)
        {
            if (start<0 || start>=400) throw new ArgumentOutOfRangeException(nameof(start));
            Position=start;
        }

        public int? Eta { get; private set; }
        public bool CallRescue(bool online)
        {
            if (Room(Position)!=2 || !online || Eta.HasValue || Turn>limit-29) return false;
            Eta=Turn+20;
            return true;
        }
        public string Landing(bool looseInfection) =>
            Eta<=Turn ? (looseInfection?"RESCUE_CONTAMINATED":"RESCUED") : null;

        public (int turn,int tile,bool searched)? LastSeen { get; private set; }
        // Single living witness, normal vision. Hidden location never enters memory.
        public void Observe(int tile,bool power)
        {
            if (Visible(Position,tile,power)) LastSeen=(Turn,tile,false);
            else if (LastSeen is var memory && memory.HasValue && memory.Value.turn<Turn &&
                     Visible(Position,memory.Value.tile,power))
                LastSeen=(memory.Value.turn,memory.Value.tile,true);
        }
        public ReferenceTurn Snapshot(string version)
        {
            if (version != Version) throw new ArgumentException(nameof(version));
            var copy = (ReferenceTurn)MemberwiseClone();
            copy.weather = new Stream32(1) { State = Weather };
            copy.main = new Stream32(1) { State = MainState };
            copy.doors = (string[])doors.Clone();
            copy.CopyWatch(this);
            return copy;
        }
        static readonly int[,] edges = BuildEdges();
        static int[,] BuildEdges()
        {
            var table = new int[400,400];
            for (int i=0; i<Walls.Length; i+=2)
                table[Walls[i],Walls[i+1]]=table[Walls[i+1],Walls[i]]=-1;
            for (int i=0; i<Doors.Length; i+=2)
                table[Doors[i],Doors[i+1]]=table[Doors[i+1],Doors[i]]=1+i/2;
            return table;
        }
        static int Room(int p)
        {
            for (int i=0; i<Rooms.GetLength(0); i++)
                if (p%20>=Rooms[i,0] && p%20<=Rooms[i,2] && p/20>=Rooms[i,1] && p/20<=Rooms[i,3]) return i;
            return -1;
        }
        public static bool Reach(int a,int b) =>
            (Room(a)>=0 && Room(a)==Room(b)) ||
            (Math.Abs(a%20-b%20)+Math.Abs(a/20-b/20)<=1 && edges[a,b]!=-1);
        public static int[] Neighbors(int p)
        {
            int i=Array.IndexOf(Vents,p);
            return i<0 ? Array.Empty<int>() : (int[])Links[i].Clone();
        }
        bool Clear(int a,int b,bool sight)
        {
            int edge=edges[a,b];
            return edge==0 || (edge>0 && doors[edge-1]!="LOCKED" && (!sight || doors[edge-1]!="CLOSED"));
        }
        public bool Visible(int a,int b,bool power)
        {
            if (Room(a)>=0 && Room(a)==Room(b)) return true;
            int dx=Math.Abs(a%20-b%20), dy=Math.Abs(a/20-b/20);
            if (dx*dx+dy*dy>(power?56:12)) return false;
            int sx=b%20>a%20?1:-1, sy=b/20>a/20?20:-20, error=dx-dy;
            while (a!=b)
            {
                bool x=2*error > -dy, y=2*error < dx;
                int next=a+(x?sx:0)+(y?sy:0);
                if (x && y)
                {
                    if (!(Clear(a,a+sx,true) && Clear(a+sx,next,true)) &&
                        !(Clear(a,a+sy,true) && Clear(a+sy,next,true))) return false;
                }
                else if (!Clear(a,next,true)) return false;
                if (x) error-=dy;
                if (y) error+=dx;
                a=next;
            }
            return true;
        }
        static readonly int[] Delta={-20,20,1,-1};
        public IEnumerable<string> Moves(int p)
        {
            for (int i=0;i<4;i++)
            {
                int q=p+Delta[i];
                if (q>=0 && q<400 && Math.Abs(q%20-p%20)<=1 && Clear(p,q,false)
                    && Array.IndexOf(Furniture,q)<0) yield return "NSEW"[i].ToString();
            }
        }
        public IEnumerable<string> Offers()
        {
            if (Ended) yield break;
            foreach (var dir in Moves(Position)) yield return dir;
            foreach (int destination in Neighbors(Position))
                yield return "VENT_MOVE:"+VentIds[Array.IndexOf(Vents,destination)];
            for (int i=0;i<doors.Length;i++)
            {
                if (Doors[2*i]!=Position && Doors[2*i+1]!=Position) continue;
                string prefix=Names[i]+"/";
                if (doors[i]=="LOCKED") yield return prefix+"UNLOCK";
                else if (doors[i]!="BROKEN")
                {
                    yield return prefix+(doors[i]=="OPEN"?"CLOSE":"OPEN");
                    yield return prefix+"LOCK";
                }
            }
            yield return "WAIT";
        }
        public bool Step(string input)
        {
            if (Ended) return false;
            // Added after M17, so a reference to nothing on offer costs no turn.
            bool asks=input.StartsWith(AskAbout,StringComparison.Ordinal);
            var asked=asks?ClaimOffers().FirstOrDefault(c=>c.Action==input):null;
            if (asks && asked==null) return false;
            bool available=new List<string>(Offers()).Contains(input);
            BeginTurn();
            if (asked!=null)
            {
                AskAgain(claims.First(c=>c.number==asked.Event));
                AdvanceCrew();
                return true;
            }
            return Act(input,available);
        }
        // The clock and the weather, before anybody does anything.
        void BeginTurn()
        {
            heated=false;
            struck=tested=0;
            if (++Turn==Change)
            {
                Storm=!Storm;
                if(watch) Thermal(Storm?"A blizzard slams into Outpost 31. The walls groan in the wind.":"The blizzard blows itself out.");
                weather=new Stream32(Weather);
                Change=Turn+(Storm?weather.Range(5,9):weather.Range(14,24));
            }
            if (Storm && Eta<=Turn+1 && Eta<limit) Eta=Math.Min(limit,Math.Max(Eta.Value+1,Turn+1));
            if (watch) main=new Stream32(MainState);
        }
        // MacReady's part of the turn, then everyone else's.
        bool Act(string input,bool available)
        {
            if (watch && input=="CALL_RESCUE")
            {
                available=CallRescue(radio);
                if(available) Note("REPAIR",$"MacReady raises McMurdo. A helicopter is coming: ETA turn {Eta}, weather permitting.",0);
                if(available) CrewSee(0,0,$"MacReady raises McMurdo. A helicopter is coming: ETA turn {Eta}, weather permitting.",0);
                AdvanceCrew();
                return available;
            }
            if (watch && (input=="FETCH_FUEL" || input=="REFUEL" || input=="REPAIR_GENERATOR" || input=="REPAIR_RADIO"))
            {
                available=input=="FETCH_FUEL"?FetchFuel():input=="REFUEL"?Refuel():input=="REPAIR_RADIO"?RepairRadio():RestartGenerator();
                AdvanceCrew();
                return available;
            }
            if (Night && input.StartsWith("HAIL:",StringComparison.Ordinal))
            {
                available=QuestionCrew(Array.IndexOf(Id,input.Substring(5)),true);
                AdvanceCrew();
                return available;
            }
            if (watch && Confront(input) is bool confronted)
            {
                AdvanceCrew();
                return confronted;
            }
            if (watch && input.StartsWith("INTERROGATE:",StringComparison.Ordinal))
            {
                available=QuestionCrew(Array.IndexOf(Id,input.Substring(12)));
                AdvanceCrew();
                return available;
            }
            if (watch && input.StartsWith("OBSERVE:",StringComparison.Ordinal))
            {
                available=ObserveCrew(Array.IndexOf(Id,input.Substring(8)));
                AdvanceCrew();
                return available;
            }
            if (!available)
            {
                if (watch) AdvanceCrew();
                return false;
            }
            if (input.Length==1)
            {
                Position+=Delta["NSEW".IndexOf(input)];
                InVent=false;
                if (watch) RecordMove(0,Position,input);
            }
            else if (input.StartsWith("VENT_MOVE:",StringComparison.Ordinal))
            {
                int roll=main.Range(1,6)+main.Range(1,6)+1;
                if (roll>=7)
                {
                    Position=Vents[Array.IndexOf(VentIds,input.Substring(10))];
                    InVent=true;
                    if(watch) Mark("VENT_DISTURBED",Position,$"The vent grate in {Place(Position)} has been pushed ajar.");
                }
                if(watch) Note("VENT",roll>=7?
                    $"MacReady crawls through vents to {Place(Position)}.":
                    $"MacReady snags in the duct (roll {roll}) and stays put.");
            }
            else if (input!="WAIT")
            {
                var parts=input.Split('/');
                doors[Array.IndexOf(Names,parts[0])]=parts[1]=="LOCK"?"LOCKED":parts[1]=="OPEN"?"OPEN":"CLOSED";
            }
            if (watch) AdvanceCrew();
            return true;
        }
    }
}
