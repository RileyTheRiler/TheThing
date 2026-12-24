using System;
using System.Collections.Generic;
using System.Linq;
using static Rose.Simulation.M17.Layout;

namespace Rose.Simulation.M17
{
    // Crew who notice things, check them, question one another and bring what they learn to MacReady.
    // Not part of M17. Nothing here runs unless the watch was started with Living.
    public sealed partial class ReferenceTurn
    {
        bool living;

        // Something one person means to look into. Copied by value, so snapshots never share one.
        struct Lead
        {
            public int Mark, Tile, About, Until, Suspect, Asked, Questions;
            public bool Looked;
        }
        // What one person can tell MacReady. Never changes once made. A Thing may have made it up.
        sealed class Finding
        {
            public int Who, Target, Other, About, Room, Turn, Mark;
            // For someone missing: who told them where that person was, and who had seen it.
            public int Teller, Origin;
            public string Kind;
        }
        // Worst first. People lead with what matters most.
        static readonly string[] FindingKinds={"AMBUSH","SAW_VENT","SAW_WIRES","NOT_THERE","ELSEWHERE","NOT_WITH_ME",
            "TWO_STORIES","DISPUTE","SILENT","MISSING","SCENE"};
        // Where each person last saw each other person. Nobody looks up a true position they could not see.
        (int tile,int turn)?[,] glimpses=new (int,int)?[8,8];
        Lead?[] leads=new Lead?[8];
        HashSet<(int who,int mark,int turn)> noticed=new HashSet<(int,int,int)>();
        List<Finding> findings=new List<Finding>();
        HashSet<int> told=new HashSet<int>();
        // Every account given aloud, and who was close enough to hear it, one bit each.
        List<(Statement said,int ears)> heard=new List<(Statement,int)>();

        // A classic watch whose crew also investigate.
        public static ReferenceTurn Living(uint seed,int limit)
        {
            var game=Classic(seed,limit);
            game.living=true;
            game.MeetEveryone();
            game.Notice();
            return game;
        }
        void CopyInquiries(ReferenceTurn source)
        {
            glimpses=((int,int)?[,])source.glimpses.Clone();
            leads=source.leads.ToArray();
            noticed=new HashSet<(int,int,int)>(source.noticed);
            findings=source.findings.ToList();
            told=new HashSet<int>(source.told);
            heard=source.heard.ToList();
            charged=(int[,])source.charged.Clone();
            CopySearches(source);
            claims=source.claims.ToList();
        }

        bool Sees(int i,int tile)=>Reach(pos[i],tile) || Visible(pos[i],tile,power);
        int[] RoomsOn(int turn)=>whereabouts.FirstOrDefault(w=>w.turn==turn).rooms;
        string When(int turn)=>turn==Turn?"just now":Turn-turn==1?"last shift":$"{Turn-turn} shifts back";

        // End of turn. Uses only what each person can see from where they stand.
        void Notice()
        {
            for(int i=1;i<8;i++)
            {
                if(hp[i]<=0 || exposed[i]) continue;
                for(int j=0;j<8;j++)
                {
                    if(j==i) continue;
                    if(hp[j]>0 && Sees(i,pos[j]))
                    {
                        glimpses[i,j]=(pos[j],Turn);
                        Met(i,j);
                    }
                    else if(glimpses[i,j] is var old && old.HasValue && Sees(i,old.Value.tile)) glimpses[i,j]=null;
                }
                // The player decides what Palmer makes of it.
                if(Night && i==Alien) continue;
                for(int m=0;m<marks.Count;m++)
                {
                    var mark=marks[m];
                    // Only an exposed Thing smashes doors, so there is nobody to ask about it.
                    if(mark.kind=="BROKEN_DOOR") continue;
                    if(Turn-mark.turn>8 || !Sees(i,mark.tile) || !noticed.Add((i,m,mark.turn))) continue;
                    int culprit=CaughtAt(mark.kind,mark.tile,mark.turn);
                    if(culprit==i) continue;
                    if(culprit==0)
                    {
                        // MacReady is not above suspicion, and he can tell when someone has seen him.
                        Sway(i,0,-12);
                        if(Sight(i)) Note("OBSERVE",$"{Name(i)} watches MacReady climb out of the vent, and says nothing.",i);
                        continue;
                    }
                    if(culprit>0 && !infected[i])
                    {
                        Sway(i,culprit,-35);
                        Learn(i,mark.kind=="TAMPERING"?"SAW_WIRES":"SAW_VENT",culprit,Turn,Room(mark.tile),m);
                    }
                    // A fight in front of them is no mystery, and one person at the scene is enough.
                    if(leads[i].HasValue || !Voter(i) || (mark.turn==Turn && mark.kind!="VENT_DISTURBED" && mark.kind!="TAMPERING" &&
                        Room(pos[i])==Room(mark.tile)) || Enumerable.Range(1,7).Any(j=>j!=i && hp[j]>0 && Sees(i,pos[j]) &&
                        (exposed[j] || (leads[j].HasValue && leads[j].Value.Mark==m)))) continue;
                    leads[i]=new Lead{Mark=m,Tile=mark.tile,About=mark.turn,Until=Turn+16,
                        Suspect=culprit>0 && !infected[i]?culprit:-1};
                }
            }
        }
        // Whoever stands alone over a mark made this turn without having walked there. The rule MacReady's own clues use.
        int CaughtAt(string kind,int tile,int turn)
        {
            if(turn!=Turn || (kind!="VENT_DISTURBED" && kind!="TAMPERING") || tracks.Any(t=>t.date==Turn && t.p==tile)) return -1;
            var there=Enumerable.Range(0,8).Where(j=>pos[j]==tile).ToArray();
            return there.Length==1 && hp[there[0]]>0 && !exposed[there[0]]?there[0]:-1;
        }
        void Learn(int who,string kind,int target,int about,int room,int mark=-1,int other=-1)
        {
            if(!findings.Any(f=>f.Who==who && f.Kind==kind && f.Target==target && f.Other==other && f.About==about))
                findings.Add(new Finding{Who=who,Kind=kind,Target=target,Other=other,About=about,Room=room,Turn=Turn,Mark=mark,
                    Teller=kind=="MISSING"?metFrom[who,target].teller:Self,Origin=kind=="MISSING"?metFrom[who,target].origin:Self});
        }
        // A crew member who lives through an ambush knows exactly who it was. The Thing tells the same story the other
        // way round, so one voice alone proves nothing.
        void Survived(int victim,int attacker)
        {
            if(!living || victim==0 || hp[victim]<=0) return;
            trust[victim,attacker]=0;
            Learn(victim,"AMBUSH",attacker,Turn,Room(pos[victim]));
            Learn(attacker,"AMBUSH",victim,Turn,Room(pos[victim]));
        }

        // What someone does instead of a patrol. False leaves the ordinary rules to decide.
        bool Pursue(int i)=>living && (Untie(i) || Charge(i) || Shun(i) || Seek(i) || Inquire(i) || Search(i));
        // A Thing goes through the same motions, but only while a human can see it.
        bool Pretend(int i)=>living && Enumerable.Range(0,8).Any(j=>j!=i && hp[j]>0 && !infected[j] && Sees(j,pos[i]))
            && !Others(i).Any(j=>exposed[j]) && (Untie(i) || Charge(i) || Seek(i) || Inquire(i) || Search(i));

        // Nobody stays alone with someone they have good reason to fear.
        bool Shun(int i)
        {
            var near=Others(i).ToArray();
            if(near.Length!=1) return false;
            int j=near[0];
            if(trust[i,j]>25 || restrained[j].HasValue) return false;
            int here=Room(pos[i]);
            int refuge=Enumerable.Range(0,8).Where(k=>k!=i && k!=j && glimpses[i,k].HasValue && trust[i,k]>25 &&
                    (here<0 || Room(glimpses[i,k].Value.tile)!=here))
                .OrderBy(k=>Distance(pos[i],glimpses[i,k].Value.tile)).Select(k=>glimpses[i,k].Value.tile)
                .DefaultIfEmpty(here==5?67:147).First();
            foreach(int o in Everyone)
            {
                var last=minds[o].Shunned;
                if(!Sight(o,i) || (last[i]>0 && Turn-last[i]<=6)) continue;
                Put(o,"OBSERVE",$"{Name(i)} will not stay alone with {Name(j)}.",i);
                last[i]=Turn;
            }
            Walk(i,refuge,false);
            return true;
        }
        // Bad news is carried to where MacReady was last seen, by anyone who still trusts him.
        bool Seek(int i)
        {
            if(!glimpses[i,0].HasValue || Reach(pos[i],glimpses[i,0].Value.tile)) return false;
            int f=Untold(i);
            if(f<0 || Array.IndexOf(FindingKinds,findings[f].Kind)>5) return false;
            Walk(i,glimpses[i,0].Value.tile,false);
            return true;
        }
        bool Inquire(int i)
        {
            if(!leads[i].HasValue) return false;
            var lead=leads[i].Value;
            if(Turn>lead.Until)
            {
                leads[i]=null;
                return false;
            }
            if(!lead.Looked)
            {
                if(Distance(pos[i],lead.Tile)>1 || !Reach(pos[i],lead.Tile))
                {
                    Walk(i,lead.Tile,false);
                    return true;
                }
                lead.Looked=true;
                string kind=marks[lead.Mark].kind;
                Show("OBSERVE",$"{Name(i)} stops to examine {Trace(kind)} in {Place(lead.Tile)}.",i,i,i);
                if(kind!="BODY") Learn(i,"SCENE",-1,lead.About,Room(lead.Tile),lead.Mark);
                if(kind!="BODY") RaiseAlarm(i,lead);
                if(infected[i]) Frame(i,lead,kind);
                leads[i]=lead;
                return true;
            }
            for(;;)
            {
                if(lead.Suspect<0) lead.Suspect=Suspect(i,lead);
                int j=lead.Suspect;
                if(j<0 || lead.Questions>=3)
                {
                    leads[i]=null;
                    return false;
                }
                if(hp[j]>0 && !exposed[j] && Reach(pos[i],pos[j]))
                {
                    // Palmer is still answering somebody else.
                    if(Night && j==Alien && demand.HasValue)
                    {
                        leads[i]=lead;
                        return true;
                    }
                    leads[i]=Ask(i,j,lead);
                    return true;
                }
                if(glimpses[i,j].HasValue && !Reach(pos[i],glimpses[i,j].Value.tile))
                {
                    leads[i]=lead;
                    Walk(i,glimpses[i,j].Value.tile,false);
                    return true;
                }
                // Not where they were. Try somebody else.
                lead.Asked|=1<<j;
                lead.Suspect=-1;
            }
        }
        static string Trace(string kind)=>kind=="VENT_DISTURBED"?"the vent grate":kind=="TAMPERING"?"the torn wiring":
            kind=="BODY"?"the body":"the blood";
        // The person last seen nearest the scene, leaving out anyone who was in the same room as them at the time.
        int Suspect(int i,Lead lead)
        {
            var rooms=RoomsOn(lead.About);
            if(rooms==null) return -1;
            return Enumerable.Range(1,7).Where(j=>j!=i && (lead.Asked>>j&1)==0 && glimpses[i,j].HasValue && !exposed[j] &&
                    !(rooms[i]>=0 && rooms[j]==rooms[i]) && !(infected[i] && infected[j]))
                .OrderBy(j=>Distance(glimpses[i,j].Value.tile,lead.Tile)).ThenBy(j=>trust[i,j]).DefaultIfEmpty(-1).First();
        }
        // Half the time a Thing at the scene decides to blame a human it has seen lately.
        void Frame(int i,Lead lead,string kind)
        {
            if(kind!="VENT_DISTURBED" && kind!="TAMPERING") return;
            var scapegoats=Enumerable.Range(1,7).Where(j=>!infected[j] && hp[j]>0 && !restrained[j].HasValue &&
                glimpses[i,j].HasValue && glimpses[i,j].Value.turn>=lead.About-3).ToArray();
            if(scapegoats.Length==0) return;
            // A taken Norris lies about nothing but the moment it happened.
            if(Posing(i))
            {
                revised=true;
                return;
            }
            if(main.Draw()>=0x80000000u) return;
            Learn(i,kind=="TAMPERING"?"SAW_WIRES":"SAW_VENT",scapegoats[main.Range(0,scapegoats.Length-1)],
                lead.About,Room(lead.Tile),lead.Mark);
        }

        // One question, asked out loud. Anyone close enough hears the answer, MacReady included.
        Lead? Ask(int i,int j,Lead lead)
        {
            lead.Asked|=1<<j;
            lead.Suspect=-1;
            lead.Questions++;
            var rooms=RoomsOn(lead.About);
            if(rooms==null || rooms[j]==Dead) return null;
            bool hears=hp[0]>0 && (Reach(Position,pos[i]) || Reach(Position,pos[j]));
            if(hears) Note("OBSERVE",$"{Name(i)} asks {Name(j)} to account for {When(lead.About)}.",j);
            else if(Sight(i) || Sight(j))
                Note("OBSERVE",$"{Name(i)} is questioning {Name(j)}, too far off to hear.",Sight(j)?j:i);
            if(Night && j==Alien)
            {
                demand=(i,lead.About,false);
                CrewSeeQuestion(i,j,lead.About);
                return lead;
            }
            CrewSeeQuestion(i,j,lead.About);
            // Fear or plain bad temper. Innocent people do this too.
            int roll=main.Range(1,6)+main.Range(1,6)+1;
            if(roll<7 || trust[j,i]<35)
            {
                Sway(i,j,-5);
                Learn(i,"SILENT",j,lead.About,Corridor);
                if(hears) Note("INTERROGATE",$"{Name(j)} won't answer {Name(i)}.",j);
                CrewHear(j,$"{Name(j)} won't answer {Name(i)}.",j);
                return lead;
            }
            var said=Account(j,lead.About,rooms);
            if(hears) Hear(0,said);
            CrewHearAccount(i,said);
            return FollowUp(i,lead,said);
        }
        // What the one who asked does next, once they have an answer.
        Lead? FollowUp(int i,Lead lead,Statement said)
        {
            if(Overhear(said,i)) return null;
            // Check the story with someone it names.
            int asked=lead.Asked;
            lead.Suspect=said.Companions.Where(c=>c>0 && c!=i && (asked>>c&1)==0 && !exposed[c] && glimpses[i,c].HasValue)
                .DefaultIfEmpty(-1).First();
            if(lead.Suspect<0) Sway(i,said.Speaker,3);
            return lead;
        }
        // Each listener weighs an account against their own memory. True if the one who asked finds fault with it.
        bool Overhear(Statement said,int asker,bool all=false,int already=0)
        {
            if(!living) return false;
            int ears=0;
            bool fault=false;
            for(int w=1;w<8;w++)
            {
                if(w==said.Speaker || !Voter(w) || (w!=asker && !all && !Reach(pos[w],pos[said.Speaker]))) continue;
                ears|=1<<w;
                if((already>>w&1)==0 && !infected[w] && Weigh(w,said) && w==asker) fault=true;
            }
            heard.Add((said,ears));
            return fault;
        }
        bool Weigh(int w,Statement said)
        {
            int j=said.Speaker, about=said.About;
            var rooms=RoomsOn(about);
            int own=rooms[w];
            bool Doubt(string kind,int sway,int other=-1)
            {
                Sway(w,j,sway);
                if(other>=0) Sway(w,other,sway);
                Learn(w,kind,j,about,said.Room,-1,other);
                return true;
            }
            if(own>=0 && rooms[j]==own && said.Room!=own) return Doubt("ELSEWHERE",-30);
            if(own>=0 && rooms[j]!=own && said.Room==own) return Doubt("NOT_THERE",-30);
            if(said.Companions.Contains(w) && own!=said.Room) return Doubt("NOT_WITH_ME",-30);
            var before=heard.Where(h=>(h.ears>>w&1)==1 && h.said.About==about && h.said.Room!=said.Room).Select(h=>h.said).ToArray();
            if(before.Any(s=>s.Speaker==j)) return Doubt("TWO_STORIES",-25);
            // One of the two is wrong. They cannot tell which.
            var rival=before.FirstOrDefault(s=>said.Companions.Contains(s.Speaker) || s.Companions.Contains(j));
            return rival!=null && Doubt("DISPUTE",-10,rival.Speaker);
        }

        // The most serious thing this person is ready to tell MacReady, or -1.
        int Untold(int i)
        {
            if(!Voter(i) || trust[i,0]<30) return -1;
            return Enumerable.Range(0,findings.Count).Where(f=>findings[f].Who==i && !told.Contains(f) && Worth(findings[f]))
                .OrderBy(f=>Array.IndexOf(FindingKinds,findings[f].Kind)).ThenByDescending(f=>f).DefaultIfEmpty(-1).First();
        }
        bool Worth(Finding f)
        {
            if(Turn-f.Turn>30) return false;
            if(f.Target<0) return NotedOn(0,f.Mark)<f.About;
            // Openly a Thing, dead or caught by MacReady himself: old news. One Thing keeps quiet about another.
            return hp[f.Target]>0 && !exposed[f.Target] && !(infected[f.Who] && infected[f.Target]) &&
                !(f.Kind=="MISSING" && Sight(f.Target)) &&
                !(f.Kind.StartsWith("SAW_",StringComparison.Ordinal) && minds[0].Clues.Any(c=>c.Crew==f.Target && c.Turn==f.About && c.Evidence.HasValue));
        }
        // End of turn. One person at a time speaks up, if MacReady is close enough to talk to.
        void Confer()
        {
            int best=-1;
            for(int i=1;i<8;i++)
            {
                if(Night && (hp[0]==0 || i==Alien)) continue;
                if(!Reach(Position,pos[i])) continue;
                int f=Untold(i);
                if(f>=0 && (best<0 || Array.IndexOf(FindingKinds,findings[f].Kind)<Array.IndexOf(FindingKinds,findings[best].Kind))) best=f;
            }
            if(best<0) return;
            var found=findings[best];
            // The latest incident speaks for any earlier ones of the same sort.
            for(int f=0;f<findings.Count;f++)
                if(f==best || (found.Target>=0 && findings[f].Who==found.Who && findings[f].Kind==found.Kind &&
                    findings[f].Target==found.Target)) told.Add(f);
            string words=$"{Name(found.Who)}: \"{Words(found)}\"";
            // Only a date the words give. Someone who found a scene does not say how old it is.
            int? claimed=found.Target<0?(int?)null:found.About;
            Note("REPORT",words,found.Target<0?found.Who:found.Target,found.Who,found.Other,claimed,
                new Claim{Speaker=found.Who,About=found.About,Found=found});
            CrewHear(found.Who,words,found.Target<0?found.Who:found.Target,found.Who,found.Other,claimed);
            if(found.Target<0)
            {
                if(Night) tips.Add((found.Mark,found.About));
                return;
            }
            string kind=found.Kind;
            foreach(int o in Everyone) if(o==0 || (o!=found.Who && Near(o,found.Who))) minds[o].Reports.Add((Turn,found.Who,found.Target,kind));
            if(kind=="MISSING") return;
            int weight=kind=="AMBUSH" || kind=="SAW_VENT" || kind=="SAW_WIRES"?-10:kind=="SILENT" || kind=="DISPUTE"?-2:-5;
            foreach(int w in Witnesses(found.Target)) if(w!=found.Who) Sway(w,found.Target,weight);
            if(weight!=-10 || kind=="AMBUSH") return;
            // A listener may know better, because they were with the accused.
            var rooms=RoomsOn(found.About);
            if(rooms==null) return;
            foreach(int o in Everyone)
                if(o!=found.Who && o!=found.Target && (o==0 || Near(o,found.Who)) &&
                    rooms[o]>=0 && rooms[o]!=found.Room && rooms[found.Target]==rooms[o])
                    Contradict(o,new Contradiction{Turn=Turn,Kind="WITNESS",About=found.About,Crew=new[]{found.Who},
                        Message=$"{Name(found.Who)} puts {Name(found.Target)} in {The(found.Room)} on turn {found.About}, "+
                            $"but {Name(found.Target)} was with {Name(o)} in {The(rooms[o])}."});
        }
        string Words(Finding f)
        {
            string who=f.Target<0?null:Name(f.Target), when=When(f.About), room=The(f.Room);
            switch(f.Kind)
            {
                case "AMBUSH": return $"{who} came at me in {room} {when}. I barely got clear.";
                case "SAW_VENT": return $"I saw {who} climb out of the vent in {room} {when}.";
                case "SAW_WIRES": return $"I saw {who} standing over torn wiring in {room} {when}.";
                case "NOT_THERE": return $"{who} claims {room} {when}. I was there. {who} wasn't.";
                case "ELSEWHERE": return $"{who} claims {room} {when}. That's wrong. We were together somewhere else.";
                case "NOT_WITH_ME": return $"{who} says we were together in {room} {when}. We weren't.";
                case "TWO_STORIES": return $"{who} has given two different stories about {when}.";
                case "DISPUTE": return $"{who} and {Name(f.Other)} can't both be right about {when}.";
                case "MISSING": return $"I can't find {who}. Last seen in {room} {when}.";
                case "SILENT": return $"{who} won't say where they were {when}.";
                default: return marks[f.Mark].kind=="TAMPERING"?$"Somebody has torn out wiring in {room}.":
                    marks[f.Mark].kind=="BLOOD"?$"There's blood on the floor in {room}.":$"Somebody has been in the vent in {room}.";
            }
        }
    }
}
