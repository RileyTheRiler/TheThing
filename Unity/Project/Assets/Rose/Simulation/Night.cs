using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;
using static Rose.Simulation.M17.Layout;

namespace Rose.Simulation.M17
{
    // One night played as Palmer, the only Thing on the station, who must take over Norris before dawn.
    // MacReady plays himself and the crew are a living crew. Nothing here runs in any other watch.
    public sealed partial class ReferenceTurn
    {
        const int Alien=5, Quarry=6, NightLength=40, Table=67;
        internal static string AlienId=>Id[Alien];
        bool Night;
        // Norris keeps to his end of the station: Storage, the Radio Room, the Mess Hall and the Rec Room.
        static readonly int[] Rounds={3,2,1,5};
        // MacReady has one blood test for the whole night. It is spent when the wire touches the blood.
        int kits;
        // A question put to Palmer. The next command answers it, or leaves it unanswered.
        (int asker,int about,bool hailed)? demand;
        // What MacReady holds against someone for how they behaved towards him.
        List<(int turn,int who,int weight)> slights=new List<(int,int,int)>();
        // Traces MacReady has only been told about, by position in marks and date.
        List<(int mark,int turn)> tips=new List<(int,int)>();
        // The turn each person last had a talk with Palmer.
        int?[] talked=new int?[8];
        // Norris keeps Palmer company up to this turn.
        int companyUntil;
        // Something happened that rose-night/2 played differently.
        bool revised;
        internal bool Revised=>revised;

        public static ReferenceTurn OneNight(uint seed)
        {
            var game=Living(seed,NightLength);
            game.Night=true;
            game.kits=1;
            for(int i=0;i<8;i++) game.infected[i]=i==Alien;
            // Palmer starts at supper in the Mess Hall, in the middle of things. Everyone else is at work.
            game.pos[Alien]=Table;
            for(int i=0;i<8;i++) game.met[i,Alien]=(Table,0);
            game.whereabouts.Clear();
            game.RecordWhereabouts();
            game.minds[0].Seen[Alien]=null;
            game.Remember(0);
            game.RecordEveryone();
            game.Publish(Alien,0,-1,$"Palmer is the Thing. Norris must become one before dawn, on turn {NightLength}, and nobody may find Palmer out.",Alien,Quarry);
            return game;
        }
        void CopyNight(ReferenceTurn source)
        {
            slights=source.slights.ToList();
            tips=source.tips.ToList();
            talked=source.talked.ToArray();
        }
        // Norris, once taken, goes on living his life. Only an exposed Thing hunts.
        bool Posing(int i)=>Night && infected[i] && !exposed[i];

        // Null while the night goes on.
        string Dawn()=>
            hp[Alien]==0?"PALMER_DEAD":
            exposed[Alien]?"PALMER_EXPOSED":
            restrained[Alien].HasValue?"PALMER_RESTRAINED":
            hp[Quarry]==0?"NORRIS_DEAD":
            temperature<=-45?"FROZEN_OUTPOST":
            Turn<limit?null:infected[Quarry]?"NORRIS_TAKEN":"DAWN";

        // What Palmer can do now, as (command, target). Uses only what he can see.
        internal IEnumerable<(string id,string target)> NightChoices()
        {
            if(Ended) yield break;
            int p=pos[Alien];
            if(demand.HasValue)
            {
                yield return ("ANSWER","truth");
                yield return ("ANSWER","corridor");
                foreach(string room in RoomsById)
                {
                    yield return ("ANSWER",room);
                    for(int i=0;i<8;i++) if(i!=Alien && hp[i]>0) yield return ("ANSWER",room+"+"+Id[i]);
                }
                yield return ("REFUSE",null);
            }
            foreach(string dir in Moves(p)) yield return ("MOVE",dir);
            foreach(int tile in Neighbors(p)) yield return ("VENT_MOVE",VentIds[Array.IndexOf(Vents,tile)]);
            for(int i=0;i<8;i++) if(i!=Alien && hp[i]>0 && !exposed[i] && Reach(p,pos[i])) yield return ("TALK",Id[i]);
            if(CanTake)
            {
                yield return ("INVITE",Id[Quarry]);
                yield return ("TAKE_OVER",Id[Quarry]);
            }
            if(Room(p)==9 && power) yield return ("CUT_POWER",null);
            for(int d=0;d<doors.Length;d++)
            {
                if((Doors[2*d]!=p && Doors[2*d+1]!=p) || doors[d]=="BROKEN") continue;
                if(doors[d]=="LOCKED") yield return ("UNLOCK",Names[d]);
                else
                {
                    yield return (doors[d]=="OPEN"?"CLOSE":"OPEN",Names[d]);
                    yield return ("LOCK",Names[d]);
                }
            }
            yield return ("WAIT",null);
        }
        // Palmer first, then MacReady, then the crew. Only for a choice that is on offer.
        internal void StepNight(string id,string target)
        {
            BeginTurn();
            Play(id,target);
            Forget();
            bool over=Dawn()!=null && Turn<limit;
            string reply=over?"WAIT":ChooseForMacReady()??"WAIT";
            Act(reply,Offers().Contains(reply));
        }
        void Play(string id,string target)
        {
            venting[Alien]=false;
            var question=demand;
            demand=null;
            // MacReady had him sitting for a blood test. Moving out of reach ends it, and he takes note.
            bool sitting=Held(Alien);
            if(question is (int asker,int about,bool hailed) && hp[asker]>0 && (hailed?power:Reach(pos[asker],pos[Alien])))
            {
                if(id=="ANSWER")
                {
                    Reply(asker,about,target,hailed);
                    return;
                }
                Silence(asker,about,hailed);
            }
            int door=Array.IndexOf(Names,target);
            switch(id)
            {
                case "MOVE": RecordMove(Alien,pos[Alien]+Delta["NSEW".IndexOf(target,StringComparison.Ordinal)],target); break;
                case "VENT_MOVE":
                    pos[Alien]=Vents[Array.IndexOf(VentIds,target)];
                    venting[Alien]=true;
                    VentExit(Alien);
                    Overheard(marks.FindLastIndex(m=>m.kind=="VENT_DISTURBED" && m.tile==pos[Alien]),6);
                    CrewDo(Alien,$"Palmer crawls through vents to {Place(pos[Alien])}.");
                    break;
                case "TALK": Talk(Array.IndexOf(Id,target)); break;
                case "INVITE": Invite(); break;
                case "TAKE_OVER": TakeOver(); break;
                case "CUT_POWER": CutPower(); break;
                case "OPEN": case "UNLOCK": case "CLOSE": case "LOCK":
                    doors[door]=id=="LOCK"?"LOCKED":id=="OPEN"?"OPEN":"CLOSED";
                    break;
            }
            if(!sitting || Reach(Position,pos[Alien])) return;
            Hold(Alien,20);
            Show("OBSERVE","Palmer walks out before the blood test is done.",0,Alien,Alien);
        }

        // Being alone together, the dark and trust all help. Nobody else may see it.
        bool CanTake=>hp[Quarry]>0 && !infected[Quarry] && Reach(pos[Alien],pos[Quarry]);
        // Sight can differ at the edge of the dark, so only someone he can see himself counts.
        int[] Watchers=>Enumerable.Range(0,8).Where(i=>i!=Alien && i!=Quarry && !infected[i] && Sight(Alien,i) &&
            (Sight(i,Alien) || Sight(i,Quarry))).ToArray();
        // The least 2d6 that succeeds.
        int Needed=>9-(power?0:2)-(trust[Quarry,Alien]>=70?2:trust[Quarry,Alien]>=60?1:trust[Quarry,Alien]<=35?-2:0)-
            (hp[Quarry]<MaxHp[Quarry]?1:0);
        // Percent chance and who would see it, or null when it is not on offer.
        internal (int percent,string[] watchers)? Forecast()
        {
            if(Ended || !CanTake) return null;
            int ways=0;
            for(int a=1;a<=6;a++) for(int b=1;b<=6;b++) if(a+b>=Needed) ways++;
            return ((int)Math.Round(ways*100/36.0),Watchers.Select(i=>Id[i]).ToArray());
        }
        void TakeOver()
        {
            var seen=Watchers;
            bool taken=main.Range(1,6)+main.Range(1,6)>=Needed;
            acts.Add((Turn,Alien));
            if(taken)
            {
                infected[Quarry]=true;
                acts.Add((Turn,Quarry));
                int p=pos[Quarry];
                CrewDo(Alien,"Palmer takes Norris over. The new Norris straightens his collar.",Quarry);
                // An older bloodstain there is renewed in place, so it need not be the last mark.
                int mark=Mark("BLOOD",p,$"Shredded clothing lies in a smear of blood in {Place(p)}.")-1;
                if(mark!=marks.Count-1) revised=true;
                Overheard(mark,8);
            }
            else
            {
                foreach(int o in new[]{Alien,Quarry}) CrewDo(o,"Norris tears himself away from Palmer.",Alien);
                Damage(Alien,1,"Norris's defense");
                Survived(Quarry,Alien);
            }
            if(seen.Length==0) return;
            exposed[Alien]=true;
            string names=string.Join(" and ",seen.Select(Name));
            CrewAll($"{names} {(seen.Length==1?"sees":"see")} Palmer change. Everyone knows what he is now.");
            Note("ASSIMILATION","Palmer is one of them.",Alien);
        }
        void CutPower()
        {
            power=false;
            acts.Add((Turn,Alien));
            paranoia=Math.Min(100,paranoia+10);
            damaged=main.Draw()/4294967296.0<0.35;
            Mark("TAMPERING",pos[Alien],$"Fresh tool marks and torn wiring in {Place(pos[Alien])}.");
            // Everybody knows when it went dark, and where that is done.
            tips.Add((marks.FindLastIndex(m=>m.kind=="TAMPERING"),Turn));
            Note("SABOTAGE","Power cuts out across Outpost 31! Someone has been at the generator.",source:-1);
            foreach(int o in Crew) if(o!=Alien) Put(o,null,"Power cuts out across Outpost 31! Someone has been at the generator.",source:-1);
            CrewDo(Alien,"Palmer tears out the generator's wiring. The station goes dark.");
        }
        // Company builds trust, a little at a time. How they take it is the only sign of what they think.
        void Talk(int i)
        {
            bool fresh=!talked[i].HasValue || Turn-talked[i].Value>=3;
            string mood;
            if(i==0)
            {
                int worry=Worry(Alien);
                mood=worry>=45?"MacReady watches Palmer's hands and hardly says a word.":
                    worry>=30?"MacReady hears Palmer out, but he keeps his distance.":"MacReady nods along. His mind is on somebody else.";
            }
            else
            {
                if(fresh && !infected[i] && trust[i,Alien]>25) Sway(i,Alien,10);
                int regard=trust[i,Alien];
                mood=infected[i]?$"{Name(i)} and Palmer say nothing that matters. They understand each other.":
                    regard>=70?$"{Name(i)} talks with Palmer like an old friend.":
                    regard>=60?$"{Name(i)} seems glad of Palmer's company.":
                    regard>35?$"{Name(i)} makes small talk with Palmer.":
                    $"{Name(i)} will not look Palmer in the eye.";
            }
            if(fresh) talked[i]=Turn;
            foreach(int o in Everyone) if(Near(o,i) || Near(o,Alien)) Put(o,"OBSERVE",o==Alien?mood:$"{Name(i)} and Palmer are talking.",i);
            // Someone on speaking terms says where they last saw Norris, if Palmer has nothing newer.
            if(i==0 || i==Quarry || trust[i,Alien]<=35 || hp[Quarry]==0) return;
            var (tile,turn)=met[i,Quarry];
            if(turn==0 || turn<=(minds[Alien].Seen[Quarry]?.turn??0)) return;
            minds[Alien].Seen[Quarry]=(tile,turn,false);
            CrewDo(Alien,$"{Name(i)} says Norris was in {The(Room(tile))} {When(turn)}.",Quarry);
        }

        // Someone who trusts Palmer will go for a walk with him.
        void Invite()
        {
            bool willing=trust[Quarry,Alien]>=60 && !Held(Quarry) && !restrained[Quarry].HasValue;
            companyUntil=willing?Turn+10:0;
            foreach(int o in Everyone)
                if(Near(o,Quarry) || Near(o,Alien)) Put(o,"OBSERVE",willing?"Palmer asks Norris to come along, and Norris goes with him.":"Palmer asks Norris to come along. Norris would rather not.",Quarry);
        }
        bool Accompany(int i)
        {
            if(!Night || i!=Quarry || infected[i] || Turn>companyUntil || trust[i,Alien]<60) return false;
            Walk(i,pos[Alien]);
            return true;
        }

        // Somebody asks Palmer where he was. He answers with his next command.
        bool Demand(int asker,int about,bool hailed)
        {
            demand=(asker,about,hailed);
            if(hailed) Hail(Alien,about);
            else
            {
                Note("OBSERVE",$"MacReady asks Palmer to account for {When(about)}.",Alien);
                CrewSeeQuestion(asker,Alien,about);
            }
            return true;
        }
        // The intercom reaches the whole station and dies with the power.
        bool CanHail(int i)=>i>0 && power && hp[i]>0 && !exposed[i];
        void Hail(int i,int about)
        {
            string call=$"Over the intercom, MacReady asks {Name(i)} to account for {When(about)}.";
            Note("OBSERVE",call,i);
            foreach(int o in Crew) Put(o,null,call,i,0);
        }
        void Reply(int asker,int about,string story,bool hailed)
        {
            var rooms=RoomsOn(about);
            int room=Corridor;
            int[] companions=Array.Empty<int>();
            if(story=="truth")
            {
                room=rooms[Alien];
                companions=Enumerable.Range(0,8).Where(j=>j!=Alien && room!=Corridor && rooms[j]==room).ToArray();
            }
            else if(story!="corridor")
            {
                var parts=story.Split('+');
                room=Array.IndexOf(RoomsById,parts[0]);
                if(parts.Length>1) companions=new[]{Array.IndexOf(Id,parts[1])};
            }
            var said=Tale(Alien,about,room,companions);
            if(hp[0]>0 && (asker==0 || Near(0,asker) || Near(0,Alien))) Hear(0,said);
            CrewHearAccount(asker,said,hailed);
            if(asker>0 && leads[asker] is Lead lead) leads[asker]=FollowUp(asker,lead,said);
            else Overhear(said,asker,hailed);
        }
        void Silence(int asker,int about,bool hailed)
        {
            if(asker==0)
            {
                Hold(Alien,12);
                Note("INTERROGATE","Palmer won't talk.",Alien);
            }
            else
            {
                Sway(asker,Alien,-5);
                Learn(asker,"SILENT",Alien,about,Corridor);
                if(Near(0,asker) || Near(0,Alien)) Note("INTERROGATE",$"Palmer won't answer {Name(asker)}.",Alien);
            }
            if(hailed) CrewAll("Palmer won't answer MacReady.");
            else CrewHear(Alien,$"Palmer won't answer {Name(asker)}.",Alien);
        }
        Statement Tale(int i,int about,int room,int[] companions)
        {
            string when=Turn-about<=1?"Last shift":$"{Turn-about} shifts back";
            string where=room==Corridor?"I was walking the corridors":"I was in the "+RoomTitles[room];
            string who=companions.Length==0?"by myself":"with "+string.Join(" and ",companions.Select(Name));
            return new Statement{Turn=Turn,Speaker=i,About=about,Room=room,Companions=companions,Text=$"\"{when} {where}, {who}.\""};
        }
        // A taken Norris tells the truth, except about the moment it happened.
        Statement Cover(int i,int about,int[] rooms)
        {
            int room=acts.Contains((about,i))?Corridor:rooms[i];
            return Tale(i,about,room,Enumerable.Range(0,8).Where(j=>j!=i && room!=Corridor && rooms[j]==room).ToArray());
        }

        // MacReady's side of the night.
        void Hold(int i,int weight)
        {
            if(Night) slights.Add((Turn,i,weight));
        }
        string ChooseForNight()=>Ended?null:hp[0]==0 || mutiny=="MUTINY"?"WAIT":
            BarDoor()??Fight()??Test()??Chase()??Restart()??Corner()??Press()??Canvass()??Look();
        // Looking tells him only things that have a cause.
        bool Examine(int i)
        {
            CrewSee(0,i,$"MacReady watches {Name(i)} closely.",i);
            double air=LocalTemperature(pos[i]);
            if(air<=0)
            {
                string degrees=air.ToString("0.0",System.Globalization.CultureInfo.InvariantCulture);
                if(infected[i]) Tell(i,"BREATH_VAPOR",$"No vapor from {Name(i)}'s breath at {degrees}°C.");
                else
                {
                    minds[0].Breaths.Add((Turn,i));
                    Note("TELL",$"{Name(i)}'s breath fogs in the {degrees}°C air.",i);
                }
            }
            if(hp[i]<MaxHp[i]) Tell(i,"WOUND",$"{Name(i)} is hurt and trying to hide it.");
            return true;
        }
        // The turn he asks about: the latest trace he has found and not yet asked this person about.
        int Topic(int i)
        {
            var asked=minds[0].Statements.Where(s=>s.Speaker==i).Select(s=>s.About).ToArray();
            var open=whereabouts.Where(w=>w.turn<Turn && Turn-w.turn<=10 && w.rooms[i]!=Dead).Select(w=>w.turn).ToArray();
            var pressing=Incidents().Select(m=>m.turn).Where(t=>open.Contains(t) && !asked.Contains(t)).ToArray();
            return pressing.Length>0?pressing.Max():open[main.Range(Math.Max(0,open.Length-5),open.Length-1)];
        }
        // Found himself, or reported to him.
        bool Heard(int n)=>NotedOn(0,n)>=marks[n].turn || (Night && tips.Contains((n,marks[n].turn)));
        IEnumerable<(int turn,int room)> Incidents()=>marks.Where((m,n)=>Heard(n) &&
            (m.kind=="VENT_DISTURBED" || m.kind=="TAMPERING" || m.kind=="BLOOD")).Select(m=>(m.turn,Room(m.tile))).Distinct();
        // Anyone placed at the scene, by their own words or somebody else's. Having nobody to vouch for them counts for half.
        int Presence(int i)=>Incidents().Where(m=>m.turn>(results[i]?.turn??-1)).Sum(m=>AtScene(i,m)?12:
            minds[0].Statements.Any(s=>s.About==m.turn && s.Speaker==i && s.Companions.Length==0)?6:0);
        bool AtScene(int i,(int turn,int room) m)=>m.room>=0 && minds[0].Statements.Any(s=>
            s.About==m.turn && s.Room==m.room && (s.Speaker==i || s.Companions.Contains(i)));
        int Behaviour(int i)=>slights.Where(s=>s.who==i && s.turn>(results[i]?.turn??-1)).Sum(s=>s.weight);
        // Two people in one room who fail to mention each other.
        void Omissions(int o,Statement said,List<Contradiction> found)
        {
            if(said.Room==Corridor) return;
            foreach(var s in minds[o].Statements.Where(s=>s.Speaker!=said.Speaker && s.About==said.About && s.Room==said.Room &&
                !(s.Companions.Contains(said.Speaker) && said.Companions.Contains(s.Speaker))).GroupBy(s=>s.Speaker).Select(g=>g.First()))
                found.Add(new Contradiction{Turn=Turn,Kind="TESTIMONY",About=said.About,Crew=new[]{said.Speaker,s.Speaker},
                    Message=$"{Name(said.Speaker)} and {Name(s.Speaker)} both claim {The(said.Room)} on turn {said.About}, but not with each other."});
        }
        // With the test spent, he turns the room against his strongest suspect.
        string Corner()
        {
            var cleared=Company.Where(i=>restrained[i].HasValue && Cleared(i,1)).ToArray();
            if(cleared.Length>0) return Do("RELEASE",cleared[0]);
            var free=Company.Where(i=>!restrained[i].HasValue).ToArray();
            string mood=Mood();
            int suspect=Worst(free.Where(i=>!exposed[i] && Doubted(i) && Worry(i)>=45));
            return kits==0 && suspect>0 && (free.Length>=2 || Worry(suspect)>=50) && mood!="hostile" && mood!="wary"?Do("ACCUSE",suspect):null;
        }
        // Spends the test only on a strong suspect. Otherwise he asks questions and watches for breath in the cold.
        string Press()
        {
            var here=Company.Where(i=>!exposed[i] && Doubted(i)).ToArray();
            int suspect=Worst(here.Where(i=>Worry(i)>=45));
            if(suspect>0 && kits>0) return Do("BLOOD_TEST_START",suspect);
            foreach(int i in here) if(Unasked(i) || !questioned[i].HasValue || Turn-questioned[i].Value>8) return Do("INTERROGATE",i);
            foreach(int i in here)
                if(LocalTemperature(pos[i])<=0 && !log.Any(l=>l.type=="TELL" && l.subject==i && Turn-l.turn<=8)) return Do("OBSERVE",i);
            return null;
        }

        // Whoever is nearest within earshot, and did not see it, goes to find out what the noise was.
        void Overheard(int mark,int range)
        {
            var (_,tile,turn,_)=marks[mark];
            int i=Enumerable.Range(0,8).Where(j=>!infected[j] && hp[j]>0 && Distance(At(j),tile)<=range && !Sees(j,tile) &&
                (j==0 || (Voter(j) && !leads[j].HasValue))).OrderBy(j=>Distance(At(j),tile)).DefaultIfEmpty(-1).First();
            if(i<0) return;
            Put(i,"OBSERVE",$"{Name(i)} hears something from {The(Room(tile))}.",-1);
            if(i==0) tips.Add((mark,turn));
            else
            {
                noticed.Add((i,mark,turn));
                leads[i]=new Lead{Mark=mark,Tile=tile,About=turn,Until=turn+16,Suspect=-1};
            }
        }
        // Whoever finds a trace calls it in, if the intercom has power and they trust MacReady. The whole station hears.
        void RaiseAlarm(int i,Lead lead)
        {
            if(!Night || !power || infected[i] || !Voter(i) || trust[i,0]<30 || hp[0]==0) return;
            int mark=lead.Mark;
            if(tips.Contains((mark,lead.About))) return;
            tips.Add((mark,lead.About));
            for(int f=0;f<findings.Count;f++) if(findings[f].Kind=="SCENE" && findings[f].Mark==mark) told.Add(f);
            string news=$"{Name(i)} reports over the intercom: {Words(new Finding{Who=i,Kind="SCENE",Target=-1,About=lead.About,Room=Room(lead.Tile),Mark=mark})}";
            foreach(int o in Everyone) Put(o,"REPORT",news,i,i);
        }
        // He still wants this person's account of a trace he knows of. He waits three turns before asking the same person again.
        bool Unasked(int i)=>(!questioned[i].HasValue || Turn-questioned[i].Value>=3) && Incidents().Any(m=>m.turn<Turn && Turn-m.turn<=10 &&
            !minds[0].Statements.Any(s=>s.Speaker==i && s.About==m.turn));
        // With a trace unexplained, he wants an account of that turn from everyone, starting with whoever worries him most.
        // He calls them over the intercom, or goes to find them when it is dead.
        string Canvass()
        {
            var open=Alive.Where(i=>!exposed[i] && Unasked(i) && !Target(i)).OrderByDescending(Worry).ToArray();
            if(power)
            {
                if(open.Length>0) return Do("HAIL",open[0]);
                // On a quiet night he still checks on whoever he has not heard from for longest.
                int quiet=Alive.Where(i=>!exposed[i] && !Target(i)).OrderBy(i=>questioned[i]??0).DefaultIfEmpty(-1).First();
                return quiet>0 && Turn-(questioned.Max()??0)>=3 && Turn-(questioned[quiet]??0)>=6?Do("HAIL",quiet):null;
            }
            if(open.Length==0) return null;
            var near=open.Select(i=>LastSeenBy(0,i)).Where(at=>at.HasValue).OrderBy(at=>Steps(Position,at.Value.tile)).ToArray();
            return near.Length>0?Toward(near[0].Value.tile):null;
        }

        // What Palmer sees and may do.
        internal Frame ObserveNight()
        {
            var seen=Through(Id[Alien]);
            return new Frame(seen.Objects.ToArray(),NightChoices().Select(c=>c.target==null?c.id:c.id+":"+c.target).ToArray(),
                Array.Empty<string>(),seen.Events.ToArray());
        }
        // Where Palmer is, or last saw somebody or heard they were. Null when he has found them gone.
        internal (int tile,int turn)? LastSeenByPalmer(string crew)
        {
            int i=Array.IndexOf(Id,crew);
            if(i<0) throw new ArgumentException("Unknown crew",nameof(crew));
            return i==Alien?(pos[Alien],Turn):LastSeenBy(Alien,i);
        }
        // Everyone knows where the others are when the night begins: at work, except Palmer.
        static int Start(int i)=>i==Alien?Table:Posts[i];
        (int tile,int turn)? LastSeenBy(int o,int i)
        {
            if(!(minds[o].Seen[i] is (int tile,int turn,bool searched))) return (Start(i),0);
            return searched?((int,int)?)null:(tile,turn);
        }
        // Everything MacReady held against Palmer, in order. Only once the night is over.
        internal string[] Verdict()
        {
            if(!Ended) return Array.Empty<string>();
            var mind=minds[0];
            return mind.Clues.Where(c=>c.Crew==Alien && (c.Kind=="VENT_EXIT" || c.Kind=="TAMPERING_SCENE")).Select(c=>(c.Turn,c.Detail))
                .Concat(mind.Contradictions.Where(c=>c.Crew.Contains(Alien)).Select(c=>(c.Turn,c.Message)))
                .Concat(mind.Tells.Where(t=>t.target==Alien).Select(t=>(t.turn,t.detail)))
                .Concat(log.Where(l=>l.type=="REPORT" && l.subject==Alien && mind.Reports.Any(r=>r.turn==l.turn && r.who==l.source &&
                    r.target==Alien && Weight(r.kind)>0 && Believed(r.who))).Select(l=>(l.turn,l.message)))
                .Concat(slights.Where(s=>s.who==Alien).Select(s=>(s.turn,s.weight==12?"Palmer would not answer MacReady.":"Palmer walked out on a blood test.")))
                .Concat(Incidents().Where(m=>AtScene(Alien,m)).Select(m=>(m.turn,$"Palmer was placed in {The(m.room)} on turn {m.turn}, where MacReady found a trace.")))
                .OrderBy(x=>x.Item1).Select(x=>$"Turn {x.Item1}: {x.Item2}").ToArray();
        }
    }
}
