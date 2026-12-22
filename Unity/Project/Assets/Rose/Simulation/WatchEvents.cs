using System;
using System.Collections.Generic;
using System.Linq;

namespace Rose.Simulation.M17
{
    public sealed partial class ReferenceTurn
    {
        bool victory;
        bool[] exposed=new bool[8];
        object[] clues=new object[8];
        List<object> reports=new List<object>();
        List<(string kind,int tile,int turn,string detail,bool known)> marks=
            new List<(string,int,int,string,bool)>();
        int speaker=-1;
        object statement;

        public static ReferenceTurn RadioSetup(uint seed,int limit)
        {
            var game=Classic(seed,limit);
            game.Position=game.pos[0]=52;
            game.Remember();
            return game;
        }
        object Sighting(int i)
        {
            if(!seen[i].HasValue) return null;
            var s=seen[i].Value;
            return new {s.turn,room=RoomId(s.tile),pos=Coord(s.tile),s.searched};
        }
        bool OpeningQuestion(int i)
        {
            if(Turn!=1 || i<=0 || !Target(i)) return false;
            speaker=i;
            int r=Room(pos[i]);
            var group=Enumerable.Range(0,8).Where(j=>j!=i && r>=0 && Room(pos[j])==r).ToArray();
            string message=Question(main,3,Name(i),Turn,new[]{(0,r<0?null:RoomTitles[r],group.Select(Name).ToArray())});
            if(message.Contains(": \""))
                statement=new {turn=Turn,speakerId=Id[i],aboutTurn=0,claimedRoom=RoomId(pos[i]),
                    claimedCompanions=group.Select(j=>Id[j]).ToArray(),text=message.Substring(Name(i).Length+2)};
            log.Add(new {turn=Turn,type="INTERROGATE",message,subjectId=Id[i]});
            return true;
        }
        static readonly string[] Slips={
            "{name} answers to their own name half a beat late.",
            "{name} retells last night's card game, but gets who won wrong.",
            "{name} speaks in complete, tidy sentences with no \"uh\" or \"y'know\".",
            "{name} repeats your question back word for word before answering.",
            "{name} can't recall the name of the dog they fed that morning.",
            "{name} laughs at the joke a moment after everyone else stops.",
            "{name} uses the station call sign nobody has said out loud in weeks.",
            "{name} describes the cold outside without once mentioning being cold."
        };
        List<(int turn,int target,string kind,string detail)> tells=new List<(int,int,string,string)>();
        List<(int turn,int target)> breaths=new List<(int,int)>();
        // Out of reach, dead, unknown or MacReady himself: no dice, but the turn still passes.
        // An exposed target is never offered, yet M17 accepts it.
        // A failed roll is accepted and logs nothing. Breath needs cold air, not a roll.
        bool ObserveCrew(int i)
        {
            if(i<=0 || !Target(i)) return false;
            bool passed=main.Range(1,6)+main.Range(1,6)+1>=8;
            if(passed) log.Add(new {turn=Turn,type="OBSERVE",subjectId=Id[i],
                message=$"MacReady observes {Name(i)} ({(infected[i]?"subtle anomaly noticed":"behavior appears normal")})."});
            double air=LocalTemperature(pos[i]);
            if(air<=0)
            {
                string degrees=air.ToString("0.0",System.Globalization.CultureInfo.InvariantCulture);
                if(infected[i]) Tell(i,"BREATH_VAPOR",$"No vapor from {Name(i)}'s breath at {degrees}°C.");
                else
                {
                    breaths.Add((Turn,i));
                    log.Add(new {turn=Turn,type="TELL",message=$"{Name(i)}'s breath fogs in the {degrees}°C air.",subjectId=Id[i]});
                }
            }
            if(passed && infected[i])
                Tell(i,"LINGUISTIC_SLIP",Slips[main.Range(0,Slips.Length-1)].Replace("{name}",Name(i)),"Observed: ");
            return true;
        }
        void Tell(int i,string kind,string detail,string context="")
        {
            tells.Add((Turn,i,kind,detail));
            log.Add(new {turn=Turn,type="TELL",message=context+detail,subjectId=Id[i]});
        }
        // Built only from what MacReady saw, never from infection.
        int EvidenceScore(int i)
        {
            if(i==0) return 0;
            if(exposed[i]) return 100;
            int score=ventClue(i)?45:20;
            foreach(var tell in tells) if(tell.target==i) score+=tell.kind=="BREATH_VAPOR"?30:15;
            foreach(var breath in breaths) if(breath.target==i) score-=10;
            return Math.Max(0,Math.Min(100,score));
        }
        string Place(int p)=>Room(p)<0?$"Corridor ({p%20},{p/20})":RoomTitles[Room(p)];
        int Mark(string kind,int tile,string detail)
        {
            int index=kind=="BODY"?-1:marks.FindIndex(m=>m.tile==tile && m.kind==kind && Active(m.kind,m.turn));
            bool known=hp[0]>0 && Visible(Position,tile,power);
            if(index<0)
            {
                index=marks.Count;
                marks.Add((kind,tile,Turn,detail,known));
            }
            else marks[index]=(kind,tile,Turn,detail,known || marks[index].known);
            return index+1;
        }
        bool Active(string kind,int date)=>kind=="BODY" || kind=="TAMPERING" || Turn-date<=(kind=="BLOOD"?40:8);
        object[] Evidence()=>marks.Select((m,i)=>new {id=i+1,m.kind,x=m.tile%20,y=m.tile/20,m.turn,
                m.detail,visibleNow=hp[0]>0 && Visible(Position,m.tile,power),m.known})
            .Where(m=>Active(m.kind,m.turn) && (m.known || m.visibleNow))
            .Select(m=>(object)new {m.id,m.kind,m.x,m.y,m.turn,m.detail,m.visibleNow}).ToArray();
        void VentExit(int i)
        {
            int p=pos[i];
            int evidenceId=Mark("VENT_DISTURBED",p,$"The vent grate in {Place(p)} has been pushed ajar.");
            if(!Sight(i)) return;
            string detail=$"{Name(i)} climbs out of the vent grate in the {Place(p)}.";
            exitClues|=1<<i;
            clues[i]=new {turn=Turn,crewId=Id[i],room=RoomId(p),kind="VENT_EXIT",placedTurn=Turn,
                placedRoom=RoomId(p),evidenceId,detail};
            log.Add(new {turn=Turn,type="OBSERVE",message=detail,subjectId=Id[i]});
        }
        void Damage(int i,int amount,string source)
        {
            if(amount==0) return;
            hp[i]=Math.Max(0,hp[i]-amount);
            int p=pos[i];
            if(source!="hypothermia") Mark("BLOOD",p,$"Fresh blood spattered across the floor in {Place(p)}.");
            if(hp[i]>0) return;
            Mark("BODY",p,$"{Name(i)}'s body lies in {Place(p)}.");
            deaths.Add((i,source,log.Count));
        }
        List<(int victim,string source,int index)> deaths=new List<(int,string,int)>();
        void FinishDeaths()
        {
            int added=0;
            foreach(var death in deaths) Report(death.victim,death.source,death.index+added++);
            deaths.Clear();
        }
        void Report(int i,string source,int index)
        {
            int p=pos[i];
            bool witnessed=Reach(Position,p);
            int finder=witnessed?0:Enumerable.Range(1,7).Where(j=>hp[j]>0).OrderBy(j=>Distance(pos[j],p)).First();
            string roomName=Room(p)<0?"a corridor":Place(p);
            string cause=witnessed?$"{Name(i)} was killed by {source}.":null;
            string where=Room(p)<0?roomName:"the "+roomName;
            string message=cause??$"{Name(finder)} reports over the intercom: {Name(i)} is found dead in {where}.";
            reports.Add(new {victimId=Id[i],turn=Turn,witnessed,witnesses=witnessed?new[]{Id[0]}.Concat(Enumerable.Range(1,7).Where(j=>hp[j]>0 && Reach(pos[j],p) && Reach(Position,pos[j])).Select(j=>Id[j])).ToArray():Array.Empty<string>(),
                location=new {room=RoomId(p),roomName,pos=Coord(p)},discovererId=Id[finder],
                method=witnessed?"WITNESSED":"INTERCOM",cause,message});
            log.Insert(index,new {turn=Turn,type="DEATH",message,subjectId=Id[i]});
        }
        static readonly int[] Prowess={3,5,2,3,2,3,1,2};
        void Fight(int i,int j)
        {
            int mod=Prowess[i]-2;
            int roll=main.Range(1,6)+main.Range(1,6)+mod;
            int damage=roll>=12?3:roll>=10?2:roll>=7?1:0;
            int counter=roll>=10?0:roll<7 && exposed[j]?2:1;
            string result=new[]{"MISS","PARTIAL","SUCCESS","CRITICAL"}[damage];
            if((Sight(i)||Sight(j)) && (j==0 || counter<hp[i]))
                log.Add(new {turn=Turn,type="ATTACK",message=$"{Name(i)} attacks {Name(j)} (2d6+{mod}={roll}, {result}) for {damage} dmg.",subjectId=Id[j==0?j:i]});
            Damage(j,damage,Name(i));
            Damage(i,counter,Name(j)+"'s counterattack");

        }
        int exitClues;
        bool ventClue(int i)=>(exitClues & (1<<i))!=0;
        bool[] venting=new bool[8];
        int[,] checkIns=new int[8,8];
        int[] warnings=new int[8];
        void CheckIns(int[] previous)
        {
            for(int i=1;i<8;i++)
            {
                int room=Room(pos[i]), old=Room(previous[i]);
                if(!Sight(i) || room<0 || old<0 || room==old || venting[i] || hp[i]>=MaxHp[i]) continue;
                string detail=$"{Name(i)} is bleeding, leaving a blood trail into the {RoomTitles[room]} from the {RoomTitles[old]}.";
                clues[i]=new {turn=Turn,crewId=Id[i],room=RoomsById[room],kind="BLOOD_TRAIL",
                    placedTurn=Turn-1,placedRoom=RoomsById[old],evidenceId=(int?)null,detail};
                log.Add(new {turn=Turn,type="OBSERVE",message=detail,subjectId=Id[i]});
            }
            bool Present(int i)=>hp[i]>0 && !exposed[i] && !venting[i] && Room(pos[i])>=0;
            for(int i=1;i<8;i++)
            for(int j=i+1;j<8;j++)
            {
                if(!Present(i)||!Present(j)||Room(pos[i])!=Room(pos[j])) continue;
                if(checkIns[i,j]>0 && Turn-checkIns[i,j]<12) continue;
                checkIns[i,j]=Turn;
                if(Room(Position)==Room(pos[i]))
                    log.Add(new {turn=Turn,type="OBSERVE",message=$"{Name(i)} and {Name(j)} trade a few quiet words ({Place(pos[i])}).",subjectId=Id[i]});
            }
        }
        void Repair(int i)
        {
            if(Room(pos[i])!=9){Walk(i,357);return;}
            int[] logic={3,2,5,3,4,2,4,5};
            if(main.Range(1,6)+main.Range(1,6)+logic[i]-1>=9)
            {
                power=true;
                damaged=false;
            }
        }
        void Thermal(string message)=>log.Add(new {turn=Turn,type="THERMAL",message});
        void Cold()
        {
            double prior=temperature;
            temperature=power
                ? (prior<8?Math.Min(8,prior+(Storm?1:2)):Math.Max(8,prior-0.5))
                : Math.Max(-50,prior-(damaged?3:2)-(Storm?1:0));
            if(prior>-25 && temperature<=-25)
                Thermal(FormattableString.Invariant($"CRITICAL COLD: Station temperature dropped to {temperature}°C."));
            if(temperature>-30) return;
            if(prior>-30)
                Thermal(FormattableString.Invariant($"HYPOTHERMIA RISK: Station temperature is {temperature}°C. Exposure will cost 1 HP every 4 turns."));
            for(int i=0;i<8;i++)
            {
                if(hp[i]==0) continue;
                if(hp[i]==1 && (Turn%4==3 || (Turn%4==0 && Turn-warnings[i]>4)))
                {
                    warnings[i]=Turn;
                    if(i==0) log.Add(new {turn=Turn,type="THERMAL",message="HYPOTHERMIA WARNING: MacReady can no longer feel his hands. One more stretch in this cold will kill him.",subjectId=Id[i]});
                }
                else if(Turn%4==0 && !infected[i]) Damage(i,1,"hypothermia");
            }
        }
    }
}
