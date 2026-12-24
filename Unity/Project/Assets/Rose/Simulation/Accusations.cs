using System;
using System.Linq;

namespace Rose.Simulation.M17
{
    // Blood tests, accusations, restraints and what the crew think of one another.
    public sealed partial class ReferenceTurn
    {
        // Private: trust[who, whom], 0 to 100. MacReady reads only the crew's mood.
        int[,] trust=StartingTrust();
        static int[,] StartingTrust()
        {
            var table=new int[8,8];
            for(int i=0;i<8;i++) for(int j=0;j<8;j++) table[i,j]=50;
            table[0,1]=table[1,0]=table[3,0]=40;
            table[6,0]=55;
            table[5,0]=table[4,3]=table[1,5]=table[5,1]=60;
            table[2,7]=table[7,2]=65;
            return table;
        }
        // The turn each person was tied up.
        int?[] restrained=new int?[8];
        string mutiny="NONE";
        // One test at a time. The wire cools 10 degrees on any turn it is not worked.
        (string phase,int target,int wire,int started) test=Idle;
        static readonly (string,int,int,int) Idle=("IDLE",-1,20,-1);
        // The last result for each person. A later one replaces it.
        (int turn,bool thing)?[] results=new (int,bool)?[8];
        // What MacReady did this turn. Step clears these.
        bool heated;
        int struck, tested;

        void CopySocial(ReferenceTurn source)
        {
            trust=(int[,])source.trust.Clone();
            restrained=source.restrained.ToArray();
            results=source.results.ToArray();
        }

        // Null when the input is something else. A refused command still costs the turn here.
        bool? Confront(string input)
        {
            int colon=input.IndexOf(':');
            int i=colon<0?-1:Array.IndexOf(Id,input.Substring(colon+1));
            switch(colon<0?input:input.Substring(0,colon))
            {
                case "BLOOD_TEST_START": return DrawBlood(i);
                case "BLOOD_TEST_HEAT": return HeatWire();
                case "BLOOD_TEST_APPLY": return ApplyWire();
                case "ACCUSE": return Accuse(i);
                case "RELEASE": return Release(i);
                case "ATTACK": return Strike(i);
                default: return null;
            }
        }

        // Starting again while a test is under way is accepted, though never offered.
        bool DrawBlood(int i)
        {
            if(i<=0 || !Target(i)) return false;
            int wire=WireFloor(25);
            test=("HEATING",i,wire,Turn);
            Note("BLOOD_TEST_START",$"MacReady draws a blood sample from {Name(i)} (wire {wire}°C).",i);
            CrewSee(0,i,$"MacReady draws a blood sample from {Name(i)}.",i);
            return heated=true;
        }
        int WireFloor(int most)=>(int)Math.Max(0,Math.Min(most,Math.Floor(LocalTemperature(Position)+0.5)));
        // Asks nothing of MacReady himself, who may have just been killed.
        bool CanWork=>test.target>0 && hp[test.target]>0 && Reach(Position,pos[test.target]);
        bool HeatWire()
        {
            if(!CanWork)
            {
                test=Idle;
                return false;
            }
            test.wire+=main.Range(30,45);
            if(test.wire>=90) test.phase="READY";
            Note("BLOOD_TEST_HEAT",test.phase=="READY"?$"Copper wire glows cherry-red ({test.wire}°C) — READY.":
                $"Heating copper wire ({test.wire}°C)...",test.target);
            CrewSee(0,0,test.phase=="READY"?"MacReady's copper wire glows cherry-red.":"MacReady heats a copper wire.",test.target);
            return heated=true;
        }
        bool ApplyWire()
        {
            if(test.phase!="READY") return false;
            int i=test.target;
            bool ready=CanWork;
            test=Idle;
            if(!ready) return false;
            heated=true;
            tested=i;
            kits--;
            results[i]=(Turn,infected[i]);
            if(!infected[i])
            {
                paranoia=Math.Max(0,paranoia-5);
                string clean=$"NEGATIVE. {Name(i)}'s blood hisses normally. Confirmed human.";
                Note("BLOOD_TEST_RESULT",clean,i);
                CrewSee(0,i,clean,i);
                CrewTold(0,i,$"{Name(i)}'s blood test is clean.");
                return true;
            }
            exposed[i]=true;
            paranoia=Math.Min(100,paranoia+15);
            string positive=$"POSITIVE! {Name(i)}'s blood shrieks and leaps from the petri dish!";
            Note("BLOOD_TEST_RESULT",positive,i);
            CrewSee(0,i,positive,i);
            CrewTold(0,i,$"{Name(i)} is one of them. The blood test proves it.");
            if(main.Range(1,6)+main.Range(1,6)+Prowess[i]-Prowess[0]<10) return true;
            // A lash, not a wound: M17 leaves no blood and no body behind.
            hp[0]--;
            Note("ATTACK",$"Exposed {Name(i)} lashes out during the test for 1 damage!",0);
            CrewSee(0,i,$"Exposed {Name(i)} lashes out during the test for 1 damage!",0);
            if(hp[0]==0)
            {
                deaths.Add((0,null,log.Count));
                CrewLose(0);
            }
            return true;
        }
        // Follows every command. Walking out of reach abandons the test.
        void CoolWire()
        {
            if(heated || test.phase=="IDLE") return;
            // On the night the others play on without him, so nobody sits waiting for a test he cannot finish.
            if(Night && (hp[0]==0 || mutiny=="MUTINY"))
            {
                test=Idle;
                revised=true;
                return;
            }
            test.wire=Math.Max(WireFloor(20),test.wire-10);
            if(test.wire<90) test.phase="HEATING";
            if(!CanWork) test=Idle;
        }
        bool Held(int i)=>test.phase!="IDLE" && test.target==i;

        // Free crew with a say: alive, not tied up and not openly a Thing.
        bool Voter(int i)=>i>0 && hp[i]>0 && !exposed[i] && !restrained[i].HasValue;
        int[] Witnesses(int except)=>Enumerable.Range(1,7)
            .Where(i=>i!=except && Voter(i) && Reach(Position,pos[i])).ToArray();
        void Sway(int who,int whom,int change)
        {
            if(who!=whom) trust[who,whom]=Math.Max(0,Math.Min(100,trust[who,whom]+change));
        }

        // Without witnesses, only strong evidence lets MacReady tie someone up.
        bool Accuse(int i)
        {
            if(i<=0 || !Target(i) || exposed[i] || restrained[i].HasValue) return false;
            var witnesses=Witnesses(i);
            int evidence=Night?Worry(i):EvidenceScore(0,i);
            int mod=evidence>=80?2:evidence>=50?1:evidence<25?-2:0;
            if(results[i] is var known && known.HasValue && !known.Value.thing && Turn-known.Value.turn<=10) mod-=3;
            int roll=main.Range(1,6)+main.Range(1,6)+1+mod;
            paranoia=Math.Min(100,paranoia+5);
            if(roll<8)
            {
                int cost=mod<=-3?20:12;
                foreach(int w in witnesses)
                {
                    Sway(w,0,-cost);
                    Sway(w,i,5);
                }
                Sway(i,0,-cost);
                Note("ACCUSE",$"MacReady accuses {Name(i)}. Nobody buys it (2d6={roll}).",i);
                CrewSee(0,i,$"MacReady accuses {Name(i)}. Nobody buys it.",i);
                return true;
            }
            foreach(int w in witnesses) Sway(w,i,-25);
            bool tied=witnesses.Length==0?evidence>=50:roll>=12 || witnesses.Average(w=>trust[w,i])<30;
            string verdict=witnesses.Length>0
                ?$"MacReady accuses {Name(i)}. {string.Join(", ",witnesses.Select(Name))} {(witnesses.Length==1?"is":"are")} convinced"
                :tied?$"MacReady levels the flamethrower at {Name(i)}. Nobody else is here, but the evidence is enough"
                :$"MacReady accuses {Name(i)}, but there is no one here to back him up";
            Note("ACCUSE",$"{verdict} (2d6={roll}).",i);
            CrewSee(0,i,verdict+".",i);
            if(!tied) return true;
            restrained[i]=Turn;
            string bound=$"{Name(i)} is tied to a chair ({Place(pos[i])}).";
            Note("RESTRAIN",bound,i);
            CrewSee(0,i,bound,i);
            CrewTold(0,i,$"{Name(i)} is tied up in {The(Room(pos[i]))}.");
            return true;
        }
        bool Release(int i)
        {
            if(i<=0 || !Target(i) || !restrained[i].HasValue) return false;
            restrained[i]=null;
            Sway(i,0,10);
            if(living) Resent(i);
            Note("RESTRAIN",$"MacReady cuts {Name(i)} loose.",i);
            CrewSee(0,i,$"MacReady cuts {Name(i)} loose.",i);
            CrewTold(0,i,$"{Name(i)} has been cut loose.");
            return true;
        }
        bool Strike(int i)
        {
            if(i<=0 || !Target(i)) return false;
            struck=i;
            Fight(0,i);
            return true;
        }

        // End of turn, unless the watch is over. No dice.
        void SettleTrust()
        {
            // Judged by where everyone stands now, not where they stood when it happened.
            if(struck>0 && !exposed[struck])
            {
                var saw=Witnesses(struck);
                for(int i=1;i<8;i++) if(i!=struck && Voter(i)) Sway(i,0,saw.Contains(i)?-25:-10);
                // Word reaches those who were not there.
                foreach(int o in Crew) if(!Sight(o,0) && !Sight(o,struck))
                    Put(o,null,$"Word goes round that MacReady attacked {Name(struck)}.",0,-1);
                Sway(struck,0,-25);
            }
            if(tested>0)
                for(int i=0;i<8;i++)
                {
                    if(i==tested) continue;
                    Sway(i,tested,results[tested].Value.thing?-100:15);
                    if(i!=0) Sway(i,0,5);
                }
            for(int i=1;i<8;i++)
            {
                if(!restrained[i].HasValue || (hp[i]>0 && !exposed[i])) continue;
                restrained[i]=null;
                if(hp[i]<=0) continue;
                Note("RESTRAIN",$"{Name(i)} tears free of the ropes!",i);
                foreach(int o in Crew) Put(o,null,$"{Name(i)} tears free of the ropes!",i,Sight(o,i)?Self:-1);
            }
            CheckIns();
            double regard=Regard;
            if(Night && (hp[0]==0 || mutiny=="MUTINY")) {}
            else if(regard<20 && Enumerable.Range(1,7).Count(Voter)>=2)
            {
                mutiny="MUTINY";
                Note("MUTINY","The crew has had enough. They wrestle MacReady to the floor and tie him up.");
                CrewAll("The crew has had enough. They wrestle MacReady to the floor and tie him up.");
            }
            else if(regard<35 && mutiny=="NONE")
            {
                mutiny="WARNING";
                Note("MUTINY","Conversations stop when MacReady walks in. Someone has moved the flamethrower.");
            }
            else if(regard>=35) mutiny="NONE";
        }
        // Each side of a quiet word gives up a quarter of its difference about everyone else.
        void Confide(int i,int j)
        {
            for(int k=0;k<8;k++)
            {
                if(k==i || k==j) continue;
                int shift=(trust[j,k]-trust[i,k])/4;
                Sway(i,k,shift);
                Sway(j,k,-shift);
            }
            Warm(i,j);
            Warm(j,i);
        }
        void Warm(int i,int j)
        {
            if(trust[i,j]>=30 && trust[i,j]<70) Sway(i,j,Math.Min(2,70-trust[i,j]));
        }
        double Regard=>Enumerable.Range(1,7).Where(Voter).Select(i=>trust[i,0]).DefaultIfEmpty(50).Average();
        string Mood()
        {
            double regard=Regard;
            return regard<20?"hostile":regard<40?"wary":regard<60?"guarded":regard<80?"steady":"trusting";
        }
    }
}
