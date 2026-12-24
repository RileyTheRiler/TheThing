using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;
using static Rose.Simulation.M17.Layout;

namespace Rose.Simulation.M17
{
    // Short, classic watches. The component probes run without crew.
    public sealed partial class ReferenceTurn
    {
        bool watch;
        readonly int[] infectionOrder;
        static readonly string[] Id={"macready","childs","blair","garry","copper","palmer","norris","fuchs"};
        static readonly string[] Role={"Pilot","Mechanic","Biologist","Commander","Doctor","Assistant Mechanic","Geologist","Biologist"};
        static readonly int[] MaxHp={6,5,4,4,4,4,3,4};
        static readonly string[] RoomsById={"infirmary","mess_hall","radio_room","storage","sleeping_quarters","rec_room","lab","kennel","hangar","generator"};
        static readonly int[] Offset={1,2,0,-3,1,3,0,-10,-8,6};
        int[] pos={147,357,252,148,42,347,57,52};
        int[] hp=(int[])MaxHp.Clone();
        bool[] infected=new bool[8];
        // subject and source are crew numbers, or -1 for nobody named and for the station itself.
        // other is a second person the entry is about. The M17 log names only the first.
        List<(int turn,string type,string message,int subject,int source,int other,int? claimed,Claim claim)> log=
            new List<(int,string,string,int,int,int,int?,Claim)>();
        void Note(string type,string message,int subject=-1,int source=0,int other=-1,int? claimed=null,Claim claim=null)=>
            log.Add((Turn,type,message,subject,source,other,claimed,claim));
        List<(int p,int date,string dir,bool mine,string tread)> tracks=new List<(int,int,string,bool,string)>();
        double temperature=12;
        int paranoia=10;
        bool radio=true, power=true, damaged;
        int[] snow=new int[8];
        int fuel=70, drums=3;
        bool carrying;

        public static ReferenceTurn Classic(uint seed,int limit)
        {
            var game=new ReferenceTurn(seed,limit){watch=true};
            foreach(int i in game.infectionOrder.Take(2)) game.infected[i]=true;
            game.RecordWhereabouts();
            game.Remember(0);
            return game;
        }
        void CopyWatch(ReferenceTurn source)
        {
            if (!watch) return;
            pos=(int[])source.pos.Clone();
            hp=(int[])source.hp.Clone();
            infected=(bool[])source.infected.Clone();
            minds=source.minds.Select(m=>m.Copy()).ToArray();
            exposed=source.exposed.ToArray();
            venting=source.venting.ToArray();
            checkIns=(int[,])source.checkIns.Clone();
            warnings=source.warnings.ToArray();
            deaths=source.deaths.ToList();
            reports=source.reports.ToList();
            marks=source.marks.ToList();
            snow=source.snow.ToArray();
            CopyTestimony(source);
            CopySocial(source);
            CopyInquiries(source);
            CopyNight(source);
            log=source.log.ToList();
            published=source.published;
            tracks=source.tracks.ToList();
        }
        static int Distance(int a,int b)=>Math.Abs(a%20-b%20)+Math.Abs(a/20-b/20);
        static readonly int[] PathOrder={-20,1,20,-1};
        int Cost(int a,int b)
        {
            if (b<0 || b>=400 || Distance(a,b)!=1 || edges[a,b]<0 || Array.IndexOf(Furniture,b)>=0) return 10000;
            return Clear(a,b,false)?1:4;
        }
        // Walking cost to the target from every tile. 10000 means there is no way.
        int[] Costs(int target)
        {
            var dist=Enumerable.Repeat(10000,400).ToArray();
            var queue=new Queue<int>();
            dist[target]=0;
            queue.Enqueue(target);
            while(queue.Count>0)
            {
                int a=queue.Dequeue();
                foreach(int d in PathOrder)
                {
                    int b=a+d, cost=Cost(a,b);
                    if (cost>=10000 || dist[b]<=dist[a]+cost) continue;
                    dist[b]=dist[a]+cost;
                    queue.Enqueue(b);
                }
            }
            return dist;
        }
        void Walk(int i,int target,bool vents=true)
        {
            int p=pos[i];
            var dist=Costs(target);
            if(infected[i] && vents && !Posing(i))
            {
                int best=p;
                foreach(int n in Neighbors(p)) if(dist[n]+2<dist[best]) best=n;
                if(best!=p)
                {
                    venting[i]=true;
                    pos[i]=best;
                    VentExit(i);
                    CrewDo(i,$"{Name(i)} crawls through vents to {Place(best)}.");
                    return;
                }
            }
            if(p==target) return;
            foreach(int d in PathOrder)
            {
                int b=p+d, cost=Cost(p,b);
                if(cost>=10000 || cost+dist[b]!=dist[p]) continue;
                if(cost==4) Force(i,edges[p,b]-1);
                else RecordMove(i,b,"NESW"[Array.IndexOf(PathOrder,d)].ToString());
                return;
            }
        }
        IEnumerable<int> Others(int i)
        {
            int room=Room(pos[i]);
            for(int j=0;j<8;j++)
                if(i!=j && hp[j]>0 && (room<0?Reach(pos[i],pos[j]):Room(pos[j])==room)) yield return j;
        }
        void Hunt(int i)
        {
            if(!exposed[i] && Held(i)) return;
            var others=Others(i).ToArray();
            if(exposed[i] && others.Any(j=>!infected[j]))
            {
                Fight(i,others.First(j=>!infected[j]));
                return;
            }
            if(exposed[i])
            {
                // Nothing left to hide, so it goes straight for the nearest human.
                var humans=Enumerable.Range(0,8).Where(j=>hp[j]>0 && !infected[j]).OrderBy(j=>Distance(pos[i],pos[j])).ToArray();
                if(humans.Length>0) Walk(i,pos[humans[0]]);
                return;
            }
            if(others.Length==1 && !infected[others[0]])
            {
                int j=others[0];
                int roll=main.Range(1,6)+main.Range(1,6)+(power?0:j==0?1:2)+(hp[j]<MaxHp[j]?1:0)-(j==0||j==1?1:0);
                if(roll>=7) acts.Add((Turn,i));
                if(roll>=10) infected[j]=true;
                else if(roll>=7) Damage(j,1,Name(i)+"'s covert attack");
                else
                {
                    Damage(i,1,Name(j)+"'s defense");
                    if(hp[i]>0 && j!=0) Walk(i,Vents.OrderBy(v=>Distance(pos[i],v)).First());
                }
                if(roll<10) Survived(j,i);
                // The two of them know what happened, even if nobody else could tell.
                if(roll<7) foreach(int o in new[]{i,j}) CrewDo(o,$"{Name(j)} fights off an ambush by {Name(i)}.",i);
                if(j==0 && roll<10)
                {
                    exposed[i]=true;
                    if(roll>=7) paranoia=Math.Min(100,paranoia+15);
                }
                if(roll>=7 && roll<10)
                    Witnessed(i,j,"ASSIMILATION",$"{Name(j)} fights off an ambush by {Name(i)} (-1 HP).",i);
                return;
            }
            if(Room(pos[i])==9 && power && others.Length==0)
            {
                acts.Add((Turn,i));
                sabotage.Add(pos[i]);
                power=false;
                paranoia=Math.Min(100,paranoia+10);
                damaged=main.Draw()/4294967296.0<0.35;
                Witnessed(i,i,"SABOTAGE","Power cuts out across Outpost 31! The generator has been sabotaged.",i,
                    "Power cuts out across Outpost 31! Someone has been at the generator.");
                return;
            }
            if(Room(pos[i])==2 && radio && others.Length==0)
            {
                radio=false;
                acts.Add((Turn,i));
                sabotage.Add(pos[i]);
                Witnessed(i,i,"SABOTAGE","The radio set has been smashed and its wiring torn out.",i);
                return;
            }
            if(Pretend(i)) return;
            var prey=Enumerable.Range(0,8).Where(j=>hp[j]>0 && !infected[j] && !Others(j).Any())
                .OrderBy(j=>Distance(pos[i],pos[j])).ToArray();
            if(prey.Length==0 && !power)
                prey=Enumerable.Range(0,8).Where(j=>hp[j]>0 && !infected[j]).OrderBy(j=>Distance(pos[i],pos[j])).ToArray();
            Walk(i,prey.Length==0?357:pos[prey[0]]);
        }
        // Tiles tampered with this turn.
        List<int> sabotage;
        void AdvanceCrew()
        {
            ResolveCrew();
            foreach(int o in Everyone) Discover(o);
            if(Night && hp[Alien]==0) Discover(Alien);
        }
        void ResolveCrew()
        {
            // New lists each turn, so snapshots never share them.
            sabotage=new List<int>();
            doubtful=new List<(int,int,int,string)>();
            pos[0]=Position;
            CoolWire();
            if(!Finish())
            {
                for(int i=1;i<8;i++)
                {
                    if(hp[i]<=0 || (restrained[i].HasValue && !exposed[i]) || (Night && i==Alien)) continue;
                    if(infected[i] && !Posing(i)) Hunt(i);
                    else if(Held(i)) {}
                    else if(Others(i).Any(j=>exposed[j])) Fight(i,Others(i).First(j=>exposed[j]));
                    else if(!power && (i==1 || i==5 || temperature<=-10)) Repair(i);
                    else if((i==1 || i==5) && TopUp(i)) {}
                    else if(Prowess[i]>=3 && Enumerable.Range(1,7).Any(j=>hp[j]>0 && exposed[j]))
                        Walk(i,pos[Enumerable.Range(1,7).First(j=>hp[j]>0 && exposed[j])]);
                    else if(Accompany(i)) {}
                    else if(Pursue(i)) {}
                    else if(paranoia>=35 && main.Draw()/4294967296.0<0.65) Walk(i,147);
                    else if(main.Draw()<0x80000000u)
                    {
                        int r=Night && i==Quarry?Rounds[main.Range(0,Rounds.Length-1)]:main.Range(0,9);
                        Walk(i,(Rooms[r,0]+Rooms[r,2])/2+20*((Rooms[r,1]+Rooms[r,3])/2));
                    }
                    if(Finish()) break;
                }
                if(!Ended)
                {
                    Cold();
                    Finish();
                    RecordWhereabouts();
                }
            }
            foreach(int p in sabotage) Mark("TAMPERING",p,$"Fresh tool marks and torn wiring in {Place(p)}.");
            SettleReports();
            if(hp[0]==0 && !Night) return;
            foreach(int o in Everyone) if(hp[o]>0) RecordClues(o);
            if(!Ended)
            {
                if(living)
                {
                    Notice();
                    Confer();
                }
                SettleTrust();
                Finish();
            }
            foreach(int o in Everyone) Remember(o);
        }
        double LocalTemperature(int p)=>temperature+(Room(p)<0?-4:Offset[Room(p)]);
        static object Coord(int p)=>new {x=p%20,y=p/20};
        static object Reading((int value,int turn)? gauge)=>gauge.HasValue?new {gauge.Value.value,gauge.Value.turn}:null;
        static string RoomId(int p)=>Room(p)<0?null:RoomsById[Room(p)];
        bool Sight(int i)=>Sight(0,i);
        void Remember(int o)
        {
            var mind=minds[o];
            var seen=mind.Seen;
            int here=At(o);
            if(RoomId(here) is string id) mind.Visits[id]=Turn;
            if(Room(here)==9) mind.Fuel=(fuel,Turn);
            if(Room(here)==3) mind.Drums=(drums,Turn);
            if(Room(here)==2) mind.Radio=(radio,Turn);
            for(int i=0;i<8;i++)
                if(i==o) continue;
                else if(Sight(o,i)) seen[i]=(At(i),Turn,false);
                else if(seen[i] is var old && old.HasValue && old.Value.turn<Turn && Visible(here,old.Value.tile,power))
                    seen[i]=(old.Value.tile,old.Value.turn,true);
                // On the night everyone starts from where the others work, and can find them gone from there too.
                else if(Night && Turn>0 && !seen[i].HasValue && Visible(here,Start(i),power)) seen[i]=(Start(i),0,true);
        }
        // Boots carry snow out of the Kennel and Hangar for a few steps.
        static bool Snowy(int room)=>room==7 || room==8;
        void RecordMove(int i,int p,string dir)
        {
            venting[i]=false;
            pos[i]=p;
            bool inSnow=Snowy(Room(p));
            tracks.Add((p,Turn,dir,i==0,hp[i]<MaxHp[i]?"BLOOD":inSnow || snow[i]>0?"SNOW":"BOOT"));
            snow[i]=inSnow?3:Math.Max(0,snow[i]-1);
            string moved=$"{Name(i)} moves {dir} to {Place(p)}.";
            if(i==0) Note("MOVE",moved);
            else CrewDo(i,moved);
        }
        static readonly string[] RoomTitles={"Infirmary","Mess Hall","Radio Room","Storage","Sleeping Quarters","Rec Room","Lab","Kennel","Hangar","Generator"};
        static readonly string[] DoorTitles={"Infirmary south door","Infirmary / Mess Hall door","Mess Hall / Rec Room door","Mess Hall east door","Radio Room west door","Radio Room south door","Radio Room / Storage door","Storage south door","Sleeping Quarters north door","Sleeping Quarters / Rec Room door","Sleeping Quarters south door","Rec Room south door","Rec Room east door","Lab west door","Lab east door","Lab south door","Kennel / Hangar door","Hangar east door","Generator west door","Generator north door"};
        static string Title(string id)=>char.ToUpperInvariant(id[0])+id.Substring(1).ToLowerInvariant();
        static string Name(int i)=>i==0?"MacReady":Title(Id[i]);
        bool Target(int i)=>i!=0 && Sight(i) && Reach(Position,pos[i]);
        IEnumerable<object> Commands()
        {
            if(Ended) yield break;
            foreach(string dir in Moves(Position))
                yield return new {action=new {type="MOVE",dir},label="Move "+dir};
            foreach(int tile in Neighbors(Position))
            {
                string destVentId=VentIds[Array.IndexOf(Vents,tile)];
                yield return new {action=new {type="VENT_MOVE",destVentId},label="Crawl to vent "+destVentId};
            }
            for(int i=1;i<8;i++)
            {
                if(!Target(i)) continue;
                if(exposed[i])
                {
                    yield return new {action=new {type="ATTACK",targetId=Id[i]},label="Attack "+Name(i)};
                    yield return new {action=new {type="INTERROGATE",targetId=Id[i]},label="Question "+Name(i)};
                    continue;
                }
                foreach(var pair in new[]{("OBSERVE","Observe"),("INTERROGATE","Question"),
                    ("BLOOD_TEST_START","Blood test"),restrained[i].HasValue?("RELEASE","Untie"):("ACCUSE","Accuse"),("ATTACK","Attack")})
                    if(pair.Item1!="BLOOD_TEST_START" || test.phase=="IDLE") yield return new {action=new {type=pair.Item1,targetId=Id[i]},label=pair.Item2+" "+Name(i)};
            }
            if(test.phase=="HEATING") yield return new {action=new {type="BLOOD_TEST_HEAT"},label="Heat the wire"};
            if(test.phase=="READY") yield return new {action=new {type="BLOOD_TEST_APPLY"},label="Apply the wire"};
            if(CanRestart) yield return new {action=new {type="REPAIR_GENERATOR"},label="Restart the generator"};
            if(CanRefuel) yield return new {action=new {type="REFUEL"},label="Pour fuel into the generator"};
            if(CanFetch) yield return new {action=new {type="FETCH_FUEL"},label="Pick up a fuel drum"};
            if(CanFixRadio) yield return new {action=new {type="REPAIR_RADIO"},label="Repair the radio"};
            if(CanCall)
                yield return new {action=new {type="CALL_RESCUE"},label="Call McMurdo for rescue"};
            yield return new {action=new {type="WAIT"},label="Wait"};
        }
        IEnumerable<object> DoorCommands()
        {
            foreach(string cmd in Offers())
            {
                if(!cmd.Contains("/")) continue;
                var parts=cmd.Split('/');
                yield return new {action=new {type="DOOR",doorId=parts[0],op=parts[1]},
                    label=Title(parts[1])+" "+DoorTitles[Array.IndexOf(Names,parts[0])]};
            }
        }
        // Public choices that already have a complete handler, as (command, target, reference input).
        internal IEnumerable<(string id,string target,string input)> Choices()
        {
            if(Ended) yield break;
            foreach(string dir in Moves(Position)) yield return ("MOVE",dir,dir);
            foreach(int tile in Neighbors(Position))
            {
                string vent=VentIds[Array.IndexOf(Vents,tile)];
                yield return ("VENT_MOVE",vent,"VENT_MOVE:"+vent);
            }
            for(int i=1;i<8;i++)
            {
                if(!Target(i)) continue;
                if(!exposed[i]) yield return ("OBSERVE",Id[i],"OBSERVE:"+Id[i]);
                yield return ("INTERROGATE",Id[i],"INTERROGATE:"+Id[i]);
                if(!exposed[i])
                {
                    if(test.phase=="IDLE") yield return ("BLOOD_TEST_START",Id[i],"BLOOD_TEST_START:"+Id[i]);
                    string bind=restrained[i].HasValue?"RELEASE":"ACCUSE";
                    yield return (bind,Id[i],bind+":"+Id[i]);
                }
                yield return ("ATTACK",Id[i],"ATTACK:"+Id[i]);
            }
            // M17 still offers the wire on the turn its subject dies. There is nobody left to test.
            if(CanWork)
            {
                string wire=test.phase=="READY"?"BLOOD_TEST_APPLY":"BLOOD_TEST_HEAT";
                yield return (wire,null,wire);
            }
            if(CanRestart) yield return ("REPAIR_GENERATOR",null,"REPAIR_GENERATOR");
            if(CanRefuel) yield return ("REFUEL",null,"REFUEL");
            if(CanFetch) yield return ("FETCH_FUEL",null,"FETCH_FUEL");
            if(CanFixRadio) yield return ("REPAIR_RADIO",null,"REPAIR_RADIO");
            if(CanCall) yield return ("CALL_RESCUE",null,"CALL_RESCUE");
            yield return ("WAIT",null,"WAIT");
            foreach(string door in Offers())
            {
                int slash=door.IndexOf('/');
                if(slash>0) yield return (door.Substring(slash+1),door.Substring(0,slash),door);
            }
        }
        // Radio condition is only consulted inside the Radio Room, where MacReady can read it.
        bool CanFixRadio=>Room(Position)==2 && !radio;
        bool CanCall=>Room(Position)==2 && radio && !Eta.HasValue && Turn+1<=limit-29;
        // The same goes for the tank and the drums. He can read a dry gauge, so a restart is not offered on one.
        bool CanRestart=>Room(Position)==9 && !power && fuel>0;
        bool CanRefuel=>Room(Position)==9 && carrying;
        bool CanFetch=>Room(Position)==3 && !carrying && drums>0;
        internal Frame Observe()=>new Frame(Enumerable.Range(0,8).Where(i=>Sight(i)).Select(i=>Id[i]).ToArray(),
            Choices().Select(c=>c.target==null?c.id:c.id+":"+c.target).ToArray(),Array.Empty<string>(),minds[0].History.ToArray(),ClaimOffers().ToArray());
        // Opening watch only. No private actor references in the exported snapshot.
        public object PublicFrame()
        {
            object none=null;
            int p=Position;
            var mind=minds[0];
            var crew=Enumerable.Range(0,8).Select(i=>new {
                id=Id[i],name=Name(i),role=Role[i],isPlayer=i==0,alive=hp[i]>0,
                inSight=Sight(i),inReach=Target(i),pos=Sight(i)?Coord(pos[i]):null,
                hp=Sight(i)?(int?)hp[i]:null,maxHp=MaxHp[i],lastSeen=Sighting(0,i),exposed=exposed[i],
                bloodTest=results[i] is var r && r.HasValue?new {r.Value.turn,verdict=r.Value.thing?"THING":"HUMAN"}:none,tells=mind.Tells.Where(t=>t.target==i).Select(t=>new {t.turn,targetId=Id[i],t.kind,t.detail}).ToArray(),statements=StatementsBy(0,i),
                contradictionCount=mind.Contradictions.Count(c=>c.Crew.Contains(i)),contradictions=ContradictionsOf(0,i),
                vaporClears=mind.Breaths.Where(b=>b.target==i).Select(b=>b.turn).ToArray(),physicalClues=CluesOf(0,i),lastInterrogatedTurn=questioned[i],restrained=restrained[i].HasValue,evidenceScore=EvidenceScore(0,i)
            }).ToArray();
            var view=new {
                turn=Turn,maxTurns=limit,powerOn=power,stationTemp=temperature,
                localTemp=LocalTemperature(p),paranoia,
                player=new {pos=Coord(p),room=RoomId(p),hp=hp[0],maxHp=6,
                    stats=new {prowess=3,logic=3,influence=3},inVent=InVent},
                crew,roomVisits=new Dictionary<string,int>(mind.Visits),crewMood=Mood(),mutiny,
                station=new {stormActive=Storm,carryingFuel=carrying,rescueEta=Eta,
                    readings=Readings(0)},
                bloodTest=new {test.phase,targetId=test.target<0?null:Id[test.target],wireTemp=test.wire,
                    startedTurn=test.started<0?(int?)null:test.started},
                log=log.Select(l=>l.subject<0?(object)new {l.turn,l.type,l.message}:
                    new {l.turn,l.type,l.message,subjectId=Id[l.subject]}).ToArray(),deathReports=reports.ToArray(),
                hypothermia=new {active=temperature<=-30,nextStrikeTurn=temperature<=-30?(int?)(Turn/4*4+4):null,lethalForPlayer=temperature<=-30 && hp[0]==1},
                doors=Enumerable.Range(0,Names.Length).ToDictionary(i=>Names[i],i=>doors[i]),
                evidence=Evidence(0),tracks=tracks.Where(t=>hp[0]>0 && Turn-t.date<8 && Visible(p,t.p,power))
                    .Select(t=>new {x=t.p%20,y=t.p/20,t.dir,t.tread,age=Turn-t.date,t.mine}).ToArray(),
                ended=Ended,endReason=ending,endDetail
            };
            return new {view,offers=Commands().ToArray(),doors=DoorCommands().ToArray()};
        }
    }
}
