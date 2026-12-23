using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;
using static Rose.Simulation.M17.Layout;

namespace Rose.Simulation.M17
{
    public sealed partial class ReferenceTurn
    {
        string ending, endDetail;

        // Checked after MacReady acts, after each crew member and after the cold. The first match decides.
        bool Finish()
        {
            if(ending!=null) return true;
            if(hp[0]==0) ending="MACREADY_DEAD";
            else if(infected[0]) ending="MACREADY_ASSIMILATED";
            else if(!Enumerable.Range(1,7).Any(i=>infected[i] && hp[i]>0)) ending="HUMANS_WIN";
            else if(Landing(Enumerable.Range(1,7).Any(i=>infected[i] && hp[i]>0 && !restrained[i].HasValue)) is string landing)
            {
                ending=landing=="RESCUED"?"HUMANS_WIN":"THINGS_WIN";
                endDetail=landing;
            }
            else if(mutiny=="MUTINY") ending="MACREADY_RESTRAINED";
            else if(temperature<=-45) ending="FROZEN_OUTPOST";
            else if(living && Turn>=limit && !Enumerable.Range(1,7).Any(i=>infected[i] && hp[i]>0 && !restrained[i].HasValue))
            {
                // Holding out with every Thing tied up counts, as it does when a helicopter lands.
                ending="HUMANS_WIN";
                endDetail="CONTAINED";
            }
            else if(Turn>=limit) ending="TURN_LIMIT";
            else return false;
            Note("GAME_END",$"Simulation ended on turn {Turn}: {ending}.",source:-1);
            return true;
        }
        bool[] exposed=new bool[8];
        List<object> reports=new List<object>();
        List<(string kind,int tile,int turn,string detail,int noted)> marks=
            new List<(string,int,int,string,int)>();

        // A classic watch with MacReady moved somewhere else before the first turn.
        public static ReferenceTurn StartingAt(uint seed,int limit,int tile)
        {
            var game=Classic(seed,limit);
            game.Position=game.pos[0]=tile;
            game.Remember();
            return game;
        }
        object Sighting(int i)
        {
            if(!seen[i].HasValue) return null;
            var s=seen[i].Value;
            return new {s.turn,room=RoomId(s.tile),pos=Coord(s.tile),s.searched};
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
            if(passed) Note("OBSERVE",
                $"MacReady observes {Name(i)} ({(infected[i]?"subtle anomaly noticed":"behavior appears normal")}).",i);
            double air=LocalTemperature(pos[i]);
            if(air<=0)
            {
                string degrees=air.ToString("0.0",System.Globalization.CultureInfo.InvariantCulture);
                if(infected[i]) Tell(i,"BREATH_VAPOR",$"No vapor from {Name(i)}'s breath at {degrees}°C.");
                else
                {
                    breaths.Add((Turn,i));
                    Note("TELL",$"{Name(i)}'s breath fogs in the {degrees}°C air.",i);
                }
            }
            if(passed && infected[i]) Slip(i,"Observed: ");
            return true;
        }
        void Slip(int i,string context)=>
            Tell(i,"LINGUISTIC_SLIP",Slips[main.Range(0,Slips.Length-1)].Replace("{name}",Name(i)),context);
        void Tell(int i,string kind,string detail,string context="")
        {
            tells.Add((Turn,i,kind,detail));
            Note("TELL",context+detail,i);
        }
        // Built only from what MacReady saw, never from infection. A blood test wipes out everything up to
        // that turn, then doubt creeps back at 2 a turn to 40.
        int EvidenceScore(int i)
        {
            if(i==0) return 0;
            if(exposed[i]) return 100;
            int since=results[i]?.turn ?? -1;
            int score=since<0?20:Math.Min(40,2*(Turn-since));
            foreach(var clue in clues) if(clue.Turn>since && clue.Crew==i && (clue.Kind=="VENT_EXIT" || clue.Kind=="TAMPERING_SCENE")) score+=25;
            foreach(var c in contradictions) if(c.Turn>since && c.Crew.Contains(i)) score+=c.Kind=="TESTIMONY"?12:25;
            foreach(var tell in tells) if(tell.turn>since && tell.target==i) score+=tell.kind=="BREATH_VAPOR"?30:15;
            foreach(var breath in breaths) if(breath.turn>since && breath.target==i) score-=10;
            return Math.Max(0,Math.Min(100,score));
        }
        string Place(int p)=>Room(p)<0?$"Corridor ({p%20},{p/20})":RoomTitles[Room(p)];
        int Mark(string kind,int tile,string detail)
        {
            // Old marks fade at the end of a turn, so one that is due to go can still be renewed.
            int index=Lasting(kind)?-1:marks.FindIndex(m=>m.tile==tile && m.kind==kind && Active(m.kind,m.turn+1));
            if(index<0)
            {
                index=marks.Count;
                marks.Add((kind,tile,Turn,detail,-1));
            }
            else marks[index]=(kind,tile,Turn,detail,marks[index].noted);
            return index+1;
        }
        // Everything MacReady has learned, in the order he learned it. Entries never change once added.
        List<Perception> history=new List<Perception>();
        int published;
        void Discover()
        {
            // M17 can log the outcome before resolving the last clues. Keep its log intact
            // and number the closing report only after the journal has received those clues.
            int closing=-1;
            for(;published<log.Count;published++)
            {
                if(log[published].type=="GAME_END") closing=published;
                else PublishLine(published);
            }
            // Evidence counts as found once he can see it at the end of a turn.
            // A mark renewed out of his sight is not reported until he sees it again.
            for(int i=0;hp[0]>0 && i<marks.Count;i++)
            {
                var m=marks[i];
                if(m.noted>=m.turn || !Active(m.kind,m.turn) || !Visible(Position,m.tile,power)) continue;
                marks[i]=(m.kind,m.tile,m.turn,m.detail,m.turn);
                Publish(m.turn,Name(0),m.detail,Array.Empty<string>());
            }
            if(closing>=0) PublishLine(closing);
        }
        void PublishLine(int index)
        {
            var l=log[index];
            Publish(l.turn,l.source<0?"Station":Name(l.source),l.message,
                new[]{l.subject,l.other}.Where(i=>i>=0).Select(i=>Id[i]).ToArray());
        }
        void Publish(int occurred,string source,string caption,string[] participants)=>
            history.Add(new Perception(history.Count+1,occurred,Turn,source,caption,"","",new[]{Id[0]},participants));
        static bool Lasting(string kind)=>kind=="BODY" || kind=="TAMPERING" || kind=="BROKEN_DOOR";
        bool Active(string kind,int date)=>Lasting(kind) || Turn-date<=(kind=="BLOOD"?40:8);
        object[] Evidence()=>marks.Select((m,i)=>new {id=i+1,m.kind,x=m.tile%20,y=m.tile/20,m.turn,
                m.detail,visibleNow=hp[0]>0 && Visible(Position,m.tile,power),m.noted})
            .Where(m=>Active(m.kind,m.turn) && m.noted>=0)
            .Select(m=>(object)new {m.id,m.kind,m.x,m.y,m.turn,m.detail,m.visibleNow}).ToArray();
        // Reports about other people that MacReady gets only if he can see one of them when the turn is over.
        List<(int index,int a,int b,string unseen)> doubtful;
        void Witnessed(int a,int b,string type,string message,int subject,string unseen=null)
        {
            doubtful.Add((log.Count,a,b,unseen));
            Note(type,message,subject);
        }
        // Blank the ones he missed, so the order of deaths still holds, then drop them.
        // Someone who fought off one ambush and fell to the next that turn is not reported at all.
        void SettleReports()
        {
            foreach(var d in doubtful)
                if((!Sight(d.a) && !Sight(d.b)) || (log[d.index].type=="ASSIMILATION" && infected[d.b]))
                    log[d.index]=(Turn,d.unseen==null?null:log[d.index].type,d.unseen,-1,-1,-1);
            FinishDeaths();
            log.RemoveAll(l=>l.type==null);
        }
        void VentExit(int i)
        {
            int p=pos[i];
            Mark("VENT_DISTURBED",p,$"The vent grate in {Place(p)} has been pushed ajar.");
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
        // An exposed Thing is out of its ropes by the end of the turn, unless the watch ends first.
        bool Bound(int i)=>restrained[i].HasValue && (ending!=null || !exposed[i]);
        void Report(int i,string source,int index)
        {
            int p=pos[i];
            bool witnessed=i==0 || (hp[0]>0 && Reach(Position,p));
            // Whoever is nearest at the scene brings word. With nobody there, the head count comes up short.
            int finder=witnessed?0:Enumerable.Range(1,7).Where(j=>hp[j]>0 && Reach(pos[j],p) && !Bound(j))
                .OrderBy(j=>Distance(pos[j],p)).DefaultIfEmpty(-1).First();
            string roomName=Room(p)<0?"a corridor":Place(p);
            string cause=source==null?"MacReady is killed in the blood-test ambush.":witnessed?$"{Name(i)} was killed by {source}.":null;
            string where=Room(p)<0?roomName:"the "+roomName;
            string message=cause??(finder<0?$"{Name(i)} misses the head count and is found dead in {where}.":
                $"{Name(finder)} reports {(power?"over the intercom":"out of breath, having run through the dark")}: {Name(i)} is found dead in {where}.");
            reports.Add(new {victimId=Id[i],turn=Turn,witnessed,witnesses=witnessed?new[]{Id[0]}.Concat(Enumerable.Range(1,7).Where(j=>hp[j]>0 && Reach(pos[j],p) && Reach(Position,pos[j])).Select(j=>Id[j])).ToArray():Array.Empty<string>(),
                location=new {room=RoomId(p),roomName,pos=Coord(p)},discovererId=finder<0?null:Id[finder],
                method=witnessed?"WITNESSED":finder<0?"ROLL_CALL":power?"INTERCOM":"RUNNER",cause,message});
            log.Insert(index,(Turn,"DEATH",message,i,finder,-1));
        }
        static readonly int[] Prowess={3,5,2,3,2,3,1,2};
        void Fight(int i,int j)
        {
            int mod=Prowess[i]-2+(i==0 && exposed[j]?2:0);
            int roll=main.Range(1,6)+main.Range(1,6)+mod;
            int damage=roll>=12?3:roll>=10?2:roll>=7?1:0;
            int counter=roll>=10?0:roll<7 && exposed[j]?2:1;
            string result=new[]{"MISS","PARTIAL","SUCCESS","CRITICAL"}[damage];
            // The dead do not strike back.
            if(hp[j]<=damage) counter=0;
            string message=$"{Name(i)} attacks {Name(j)} (2d6+{mod}={roll}, {result}) for {damage} dmg.";
            if(i==0)
            {
                Note("ATTACK",message,j);
                if(!infected[j] && !exposed[j]) paranoia=Math.Min(100,paranoia+20);
            }
            else Witnessed(i,j,"ATTACK",message,j==0?j:i);
            Damage(j,damage,Name(i));
            Damage(i,counter,Name(j)+"'s counterattack");
        }
        bool[] venting=new bool[8];
        int[,] checkIns=new int[8,8];
        int[] warnings=new int[8];
        void CheckIns()
        {
            bool Present(int i)=>Voter(i) && !venting[i] && Room(pos[i])>=0;
            for(int i=1;i<8;i++)
            for(int j=i+1;j<8;j++)
            {
                if(!Present(i)||!Present(j)||Room(pos[i])!=Room(pos[j])) continue;
                if(checkIns[i,j]>0 && Turn-checkIns[i,j]<12) continue;
                // People who fear each other have nothing quiet to say.
                if(living && (trust[i,j]<=25 || trust[j,i]<=25)) continue;
                checkIns[i,j]=Turn;
                Confide(i,j);
                if(Sight(i))
                    Note("OBSERVE",$"{Name(i)} and {Name(j)} trade a few quiet words ({Place(pos[i])}).",i);
            }
        }
        void Repair(int i)
        {
            if(Room(pos[i])!=9){Walk(i,357);return;}
            // A dry tank needs a drum first, and nobody can restart it on the same turn.
            if(fuel==0){TopUp(i);return;}
            int[] logic={3,2,5,3,4,2,4,5};
            if(main.Range(1,6)+main.Range(1,6)+logic[i]-1>=9)
            {
                power=true;
                damaged=false;
                Witnessed(i,i,"REPAIR",$"{Name(i)} restores generator power.",i,
                    "The generator coughs back to life. Power is restored.");
            }
        }
        bool TopUp(int i)
        {
            if(Room(pos[i])!=9 || fuel>=30 || drums==0) return false;
            drums--;
            fuel+=40;
            Witnessed(i,i,"REPAIR",$"{Name(i)} hauls a drum over and refuels the generator.",i);
            return true;
        }
        bool FetchFuel()
        {
            if(!CanFetch) return false;
            drums--;
            carrying=true;
            Note("REPAIR",$"MacReady shoulders a fuel drum ({drums} left in Storage).",0);
            return true;
        }
        bool Refuel()
        {
            if(!CanRefuel) return false;
            carrying=false;
            fuel=Math.Min(100,fuel+40);
            Note("REPAIR",$"MacReady pours a drum into the generator tank (fuel {fuel}).",0);
            return true;
        }
        // Trying a dry tank is accepted without dice, though it is never offered.
        bool RestartGenerator()
        {
            if(Room(Position)!=9 || power) return false;
            if(fuel==0)
            {
                Note("REPAIR","MacReady checks the gauge: the tank is bone dry. It needs fuel first.",0);
                return true;
            }
            int roll=main.Range(1,6)+main.Range(1,6)+2;
            if(roll>=8)
            {
                power=true;
                damaged=false;
            }
            Note("REPAIR",roll>=8?$"MacReady restores generator power (roll {roll}).":
                $"MacReady fails to restart the generator (roll {roll}).",0);
            return true;
        }
        bool RepairRadio()
        {
            if(!CanFixRadio) return false;
            int roll=main.Range(1,6)+main.Range(1,6)+2;
            radio=roll>=8;
            Note("REPAIR",radio?$"MacReady gets the radio working again (roll {roll}).":
                $"MacReady can't make sense of the torn wiring (roll {roll}).",0);
            return true;
        }
        // A locked door costs the whole move. Everyone has a key, but an exposed Thing does not bother with one.
        void Force(int i,int door)
        {
            doors[door]=exposed[i]?"BROKEN":"CLOSED";
            if(exposed[i]) Mark("BROKEN_DOOR",Doors[2*door+1],$"The {DoorTitles[door]} hangs off its hinges, the frame splintered.");
        }
        internal bool Smashed=>doors.Contains("BROKEN");
        void BurnFuel()
        {
            if(!power) return;
            fuel=Math.Max(0,fuel-1);
            if(fuel==0)
            {
                power=false;
                Thermal("The generator coughs, sputters and dies. The tank is dry.");
            }
            else if(fuel==15) Thermal("The generator note drops. Fuel is running low.");
        }
        void Thermal(string message)=>Note("THERMAL",message,source:-1);
        void Cold()
        {
            BurnFuel();
            double prior=temperature;
            temperature=power
                ? (prior<8?Math.Min(8,prior+2):Math.Max(8,prior-0.5))
                : Math.Max(-50,prior-(damaged?3:2)-(Storm?1:0));
            // A blizzard takes a degree off any warming, but never cools a heated station.
            if(power && Storm && temperature>prior) temperature=Math.Max(prior,temperature-1);
            if(prior>-25 && temperature<=-25)
                Thermal(FormattableString.Invariant($"CRITICAL COLD: Station temperature dropped to {temperature}°C."));
            if(temperature>-30) return;
            if(prior>-30)
                Thermal(FormattableString.Invariant($"HYPOTHERMIA RISK: Station temperature is {temperature}°C. Exposure will cost 1 HP every 4 turns."));
            // Warnings go by health alone, so they say nothing about who is human. All of them come before any harm.
            for(int i=0;i<8;i++)
            {
                if(hp[i]!=1 || !(Turn%4==3 || (Turn%4==0 && Turn-warnings[i]>4))) continue;
                warnings[i]=Turn;
                if(i==0) Note("THERMAL","HYPOTHERMIA WARNING: MacReady can no longer feel his hands. One more stretch in this cold will kill him.",i);
                else Witnessed(i,i,"THERMAL",$"HYPOTHERMIA WARNING: {Name(i)} is shaking badly and slurring. One more stretch in this cold will kill them.",i);
            }
            if(Turn%4!=0) return;
            for(int i=0;i<8;i++)
                if(hp[i]>0 && !infected[i] && warnings[i]!=Turn) Damage(i,1,"hypothermia");
        }
    }
}
