using System;
using System.Linq;
using static Rose.Simulation.M17.Layout;

namespace Rose.Simulation.M17
{
    // MacReady playing himself, by the rules of M17's strongest fair bot. It radios for rescue and has people tied up.
    // It reads only what his own view shows him: never infection, trust, unseen positions or gauges he has not read.
    public sealed partial class ReferenceTurn
    {
        // What MacReady would do now, as input for Step. Draws no dice and changes nothing. Null once the watch is over.
        public string ChooseForMacReady()
        {
            if(!watch) throw new InvalidOperationException("Nobody is on watch");
            if(Night) return ChooseForNight();
            return Ended?null:BarDoor()??Fight()??Test()??Chase()??Radio()??Restart()??Confine()??Investigate()??Look();
        }

        // Dead or alive, exposed or tied up is common knowledge. Reach and sight are his own.
        int[] Alive=>Enumerable.Range(1,7).Where(i=>hp[i]>0).ToArray();
        int[] Company=>Alive.Where(Target).ToArray();
        int Last(int i)=>minds[0].Seen[i].Value.tile;
        // Worth another test: never proved human, or not for 18 turns.
        bool Doubted(int i)=>!Cleared(i,18);
        bool Cleared(int i,int age)=>results[i] is var r && r.HasValue && !r.Value.thing && Turn-r.Value.turn<=age;
        // His own evidence, and what others have told him since the last test. Nobody reports to him in a Classic watch.
        int Worry(int i)=>EvidenceScore(0,i)+minds[0].Reports.Where(r=>r.target==i && r.turn>(results[i]?.turn??-1) && Believed(r.who))
            .Select(r=>(r.who,weight:Weight(r.kind))).Distinct().Sum(r=>r.weight)+(Night?Presence(i)+Behaviour(i):0);
        static int Weight(string kind)=>Array.IndexOf(FindingKinds,kind)<=2?25:Array.IndexOf(FindingKinds,kind)<=6?12:0;
        // Not someone he knows is a Thing, or has caught in a lie himself.
        bool Believed(int who)=>!exposed[who] && !minds[0].Contradictions.Any(c=>c.Kind!="TESTIMONY" && c.Crew[0]==who);
        static string Do(string verb,int i)=>verb+":"+Id[i];
        static int Center(int room)=>(Rooms[room,0]+Rooms[room,2])/2+20*((Rooms[room,1]+Rooms[room,3])/2);
        // Unreachable places still sort.
        int Steps(int from,int to)=>from==to?0:Math.Min(999,Costs(to)[from]);

        // One step along the shortest way, by vent if that saves more than three.
        string Toward(int target)
        {
            var dist=Costs(target);
            int best=dist[Position], vent=-1;
            foreach(int n in Neighbors(Position))
                if(dist[n]+3<best)
                {
                    best=dist[n];
                    vent=n;
                }
            if(vent>=0) return "VENT_MOVE:"+VentIds[Array.IndexOf(Vents,vent)];
            if(Position==target) return "WAIT";
            int way=-1;
            best=10000;
            for(int d=0;d<4;d++)
            {
                int b=Position+PathOrder[d], cost=Cost(Position,b);
                if(cost>=10000 || dist[b]>=10000 || Array.IndexOf(Furniture,target)>=0 || cost+dist[b]>=best) continue;
                best=cost+dist[b];
                way=d;
            }
            // Someone will unlock the only way through sooner or later.
            if(way>=0) return Cost(Position,Position+PathOrder[way])==4?"WAIT":"NESW"[way].ToString();
            int dx=target%20-Position%20, dy=target/20-Position/20;
            string dir=Math.Abs(dx)>=Math.Abs(dy)?dx>0?"E":"W":dy>0?"S":"N";
            return Moves(Position).Contains(dir)?dir:"WAIT";
        }

        // Badly hurt, with an exposed Thing in sight whose way to him runs through a door beside him: lock it.
        string BarDoor()
        {
            if(hp[0]>1) return null;
            var threats=Alive.Where(i=>exposed[i] && Sight(i) && !Target(i)).ToArray();
            if(threats.Length==0) return null;
            for(int d=0;d<doors.Length;d++)
            {
                int a=Doors[2*d], b=Doors[2*d+1];
                if((a!=Position && b!=Position) || doors[d]=="LOCKED" || doors[d]=="BROKEN") continue;
                int far=a==Position?b:a;
                foreach(int i in threats)
                {
                    int away=Costs(Position)[pos[i]];
                    if(away<=6 && (pos[i]==far?0:Costs(far)[pos[i]])+1==away) return Names[d]+"/LOCK";
                }
            }
            return null;
        }
        string Fight()=>Company.Where(i=>exposed[i]).Select(i=>Do("ATTACK",i)).FirstOrDefault();
        string Test()=>test.phase=="IDLE" || !Company.Contains(test.target)?null:
            test.phase=="READY"?"BLOOD_TEST_APPLY":"BLOOD_TEST_HEAT";
        string Chase()=>Alive.Where(i=>exposed[i] && minds[0].Seen[i].HasValue).OrderBy(i=>Steps(Position,Last(i)))
            .Select(i=>Toward(Last(i))).FirstOrDefault();

        // Calls once everyone is tied up or freshly cleared, or nearly so, and in any case from turn 70.
        string Radio()
        {
            if(Turn<25 || Eta.HasValue || Turn+1>limit-29) return null;
            int loose=Alive.Count(i=>!restrained[i].HasValue && !Cleared(i,12));
            if(loose>0 && Turn<70 && !(loose<=3 && Alive.Any(i=>restrained[i].HasValue))) return null;
            if(Room(Position)!=2) return Toward(Center(2));
            return minds[0].Radio is var set && set.HasValue && !set.Value.online?"REPAIR_RADIO":"CALL_RESCUE";
        }
        // Goes by the gauges as he last read them.
        string Restart()
        {
            if(power || temperature>-4) return null;
            int tank=minds[0].Fuel?.value??100;
            if(tank==0 && !carrying)
                return minds[0].Drums is var left && left.HasValue && left.Value.value==0?null:
                    Room(Position)==3?"FETCH_FUEL":Toward(Center(3));
            return Room(Position)!=9?Toward(Center(9)):carrying && tank<60?"REFUEL":"REPAIR_GENERATOR";
        }
        string Confine()
        {
            var cleared=Company.Where(i=>restrained[i].HasValue && Cleared(i,1)).ToArray();
            if(cleared.Length>0) return Do("RELEASE",cleared[0]);
            var free=Company.Where(i=>!restrained[i].HasValue).ToArray();
            string mood=Mood();
            // Only strong evidence convinces him without a second person there.
            int suspect=Worst(free.Where(i=>!exposed[i] && Doubted(i) && EvidenceScore(0,i)>=45));
            if(suspect>0 && (free.Length>=2 || EvidenceScore(0,suspect)>=50) && mood!="hostile" && mood!="wary")
                return Do("ACCUSE",suspect);
            // With a helicopter on its way, nobody doubtful should be loose to board it.
            if(!Eta.HasValue || free.Length<2 || mood=="hostile") return null;
            int holdout=Worst(free.Where(i=>!exposed[i] && !Cleared(i,12) && EvidenceScore(0,i)>=25));
            return holdout>0?Do("ACCUSE",holdout):null;
        }
        int Worst(System.Collections.Generic.IEnumerable<int> people)=>
            people.OrderByDescending(Worry).DefaultIfEmpty(-1).First();
        // Tests a strong suspect, or else asks, checks for breath in the cold and tests whoever is left.
        string Investigate()
        {
            var here=Company.Where(i=>!exposed[i] && Doubted(i)).ToArray();
            if(here.Length==0) return null;
            int suspect=Worst(here.Where(i=>Worry(i)>=45));
            if(suspect>0) return Do("BLOOD_TEST_START",suspect);
            foreach(int i in here) if(!questioned[i].HasValue || Turn-questioned[i].Value>8) return Do("INTERROGATE",i);
            foreach(int i in here)
                if(LocalTemperature(pos[i])<=0 && !log.Any(l=>l.type=="TELL" && l.subject==i && Turn-l.turn<=8)) return Do("OBSERVE",i);
            return Do("BLOOD_TEST_START",here.OrderByDescending(i=>results[i].HasValue?0:1).ThenByDescending(i=>Worry(i)).First());
        }
        // Goes to where he last saw someone doubtful, then to fresh traces, then to the room he has left longest.
        string Look()
        {
            var visits=minds[0].Visits;
            int here=Room(Position);
            int Visited(int room)=>visits.TryGetValue(RoomsById[room],out int turn)?turn:-1;
            bool Fresh(int i)
            {
                if(!(minds[0].Seen[i] is (int tile,int turn,bool searched)) || Turn-turn>15 || searched || Array.IndexOf(Vents,tile)>=0) return false;
                int room=Room(tile);
                return room<0 || (room!=here && Visited(room)<turn);
            }
            var leads=Alive.Where(i=>Doubted(i) && Fresh(i)).OrderBy(i=>Steps(Position,Last(i))-Worry(i)*0.15).ToArray();
            if(leads.Length>0 && !Night) return Toward(Last(leads[0]));

            var traces=marks.Where((m,n)=>(NotedOn(0,n)>=0 || Heard(n)) && Active(m.kind,m.turn) &&
                    (m.kind=="VENT_DISTURBED" || m.kind=="TAMPERING" || m.kind=="BLOOD") && Turn-m.turn<=(Night?12:6) && m.tile!=Position &&
                    (Room(m.tile)<0?!Visible(Position,m.tile,power):Room(m.tile)!=here && Visited(Room(m.tile))<m.turn))
                .OrderByDescending(m=>m.turn).ThenBy(m=>Steps(Position,m.tile)).ToArray();
            if(traces.Length>0) return Toward(traces[0].tile);
            // On the night he follows a trace before a person.
            if(leads.Length>0) return Toward(Last(leads[0]));
            return Toward(Center(Patrol.Where(r=>r!=here).OrderBy(Visited).First()));
        }
        static readonly int[] Patrol={5,9,6,2,3,1,0,4,7,8};
    }
}
