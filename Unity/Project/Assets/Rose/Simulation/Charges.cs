using System;
using System.Linq;

namespace Rose.Simulation.M17
{
    // Crew who accuse one another and tie people up without waiting for MacReady. Living watches only.
    public sealed partial class ReferenceTurn
    {
        // The turn after each person last accused each other person, or 0 for never.
        int[,] charged=new int[8,8];

        // Accuses someone face to face, given a reason, real fear and somebody to help.
        bool Charge(int i)
        {
            if(!Voter(i)) return false;
            int t=findings.Where(f=>f.Who==i && f.Target>0 && Array.IndexOf(FindingKinds,f.Kind)<=6 && Turn-f.Turn<=30)
                .OrderBy(f=>Array.IndexOf(FindingKinds,f.Kind)).Select(f=>f.Target)
                .Where(j=>Voter(j) && !Held(j) && Reach(pos[i],pos[j]) && !(infected[i] && infected[j]) &&
                    (infected[i] || trust[i,j]<=25) && (charged[i,j]==0 || Turn-charged[i,j]>=12))
                .DefaultIfEmpty(-1).First();
            if(t<0) return false;
            var crowd=Enumerable.Range(1,7).Where(w=>w!=i && w!=t && Voter(w) && Reach(pos[w],pos[t])).ToArray();
            if(crowd.Length==0) return false;
            charged[i,t]=Turn+1;
            // Two people, one word against the other. The crowd leans toward whoever it trusts more.
            double lean=crowd.Average(w=>trust[w,i]-trust[w,t]);
            int roll=main.Range(1,6)+main.Range(1,6)+(lean>=25?2:lean>=10?1:lean<=-10?-2:0);
            bool Close(int o)=>Near(o,i) || Near(o,t);
            string scene=Place(pos[t]);
            if(roll<8)
            {
                foreach(int w in crowd) Sway(w,i,-8);
                Sway(t,i,-15);
                foreach(int o in Everyone)
                    if(Close(o)) Put(o,"ACCUSE",$"{Name(i)} accuses {Name(t)}. Nobody buys it.",t);
                    else if(Sight(o,i) || Sight(o,t))
                        Put(o,"ACCUSE",$"{Name(i)} and {Name(t)} are shouting at each other in {scene}.",Sight(o,t)?t:i);
                return true;
            }
            foreach(int w in crowd) Sway(w,t,-25);
            Sway(t,i,-25);
            bool tied=roll>=12 || crowd.Average(w=>trust[w,t])<30;
            foreach(int o in Everyone) if(Close(o)) Put(o,"ACCUSE",$"{Name(i)} accuses {Name(t)}. {string.Join(", ",crowd.Select(Name))} {(crowd.Length==1?"is":"are")} convinced.",t);
            if(!tied) return true;
            restrained[t]=Turn;
            foreach(int o in Everyone)
                if(Close(o) || Sight(o,t)) Put(o,"RESTRAIN",$"{Name(i)} ties {Name(t)} to a chair ({scene}).",t);
                else Announce(o,i,$"{Name(t)} is tied up in {The(Room(pos[t]))}.",t);
            return true;
        }
        // A clean blood test is known to all. Whoever reaches the person first cuts them loose.
        bool Untie(int i)
        {
            if(!Voter(i)) return false;
            int t=Enumerable.Range(1,7).Where(j=>j!=i && hp[j]>0 && !exposed[j] && restrained[j].HasValue && Reach(pos[i],pos[j]) &&
                results[j] is var r && r.HasValue && !r.Value.thing && r.Value.turn>=restrained[j].Value).DefaultIfEmpty(-1).First();
            if(t<0) return false;
            restrained[t]=null;
            Sway(t,i,10);
            foreach(int o in Everyone)
                if(Sight(o,i) || Sight(o,t)) Put(o,"RESTRAIN",$"{Name(i)} cuts {Name(t)} loose.",t);
                else Announce(o,i,$"{Name(t)} has been cut loose.",t);
            return true;
        }
        // The whole station hears who is tied up, so nobody's list is ever out of date.
        void Announce(int o,int i,string news,int about)=>Put(o,"RESTRAIN",Announcement(i,news),about,i);
        // Whoever had them tied up takes it badly when MacReady lets them go.
        void Resent(int i)
        {
            for(int j=1;j<8;j++)
                if(j!=i && Voter(j) && charged[j,i]>0 && !(results[i] is var r && r.HasValue && !r.Value.thing)) Sway(j,0,-8);
        }
    }
}
