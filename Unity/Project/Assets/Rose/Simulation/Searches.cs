using System;
using System.Linq;

namespace Rose.Simulation.M17
{
    // Crew who go looking for someone nobody has seen lately. Living watches only.
    public sealed partial class ReferenceTurn
    {
        struct Hunting
        {
            public int Who, Since;
            public bool Post;
        }
        // Where and when each person last saw each other person, or was told of. Unlike a glimpse, an empty room does not erase it.
        (int tile,int turn)[,] met=new (int,int)[8,8];
        // Who they had that from and who saw it first: Self for their own eyes, Posted for where somebody works.
        const int Posted=-3;
        (int teller,int origin)[,] metFrom=new (int,int)[8,8];
        Hunting?[] searches=new Hunting?[8];
        // The turn each search for each person ended, or 0 for never.
        int[,] searched=new int[8,8];
        // Where everyone works when the watch begins. The whole crew knows this.
        static readonly int[] Posts={147,357,252,148,42,347,57,52};

        void CopySearches(ReferenceTurn source)
        {
            met=((int,int)[,])source.met.Clone();
            metFrom=((int,int)[,])source.metFrom.Clone();
            searches=source.searches.ToArray();
            searched=(int[,])source.searched.Clone();
        }
        void MeetEveryone()
        {
            for(int i=0;i<8;i++) for(int j=0;j<8;j++)
            {
                met[i,j]=(Posts[j],0);
                metFrom[i,j]=(Posted,Posted);
            }
        }
        void Met(int i,int j)
        {
            met[i,j]=(pos[j],Turn);
            metFrom[i,j]=(Self,Self);
            if(!(searches[i] is Hunting hunt) || hunt.Who!=j) return;
            searches[i]=null;
            searched[i,j]=Turn;
            Sway(i,j,3);
            if(j==0) { if(Sight(i)) Note("OBSERVE",$"{Name(i)} has been looking for MacReady.",i); }
            else if(Sight(i) || Sight(j)) Note("OBSERVE",$"{Name(i)} finds {Name(j)} in {Place(pos[j])}.",j);
            CrewSee(i,j,$"{Name(i)} finds {Name(j)} in {Place(pos[j])}.",j);
        }
        // Lowest priority, and only while the station is lit and above freezing.
        bool Search(int i)
        {
            if(!Voter(i)) return false;
            if(!power || temperature<0)
            {
                searches[i]=null;
                return false;
            }
            if(!searches[i].HasValue)
            {
                // Deaths and restraints are common knowledge. One searcher in a group is enough.
                int lost=Enumerable.Range(0,8).Where(j=>j!=i && hp[j]>0 && !exposed[j] && !restrained[j].HasValue &&
                        trust[i,j]>=50 && Turn-met[i,j].turn>=15 && (searched[i,j]==0 || Turn-searched[i,j]>=20) &&
                        !Enumerable.Range(1,7).Any(k=>k!=i && hp[k]>0 && Sees(i,pos[k]) && searches[k].HasValue && searches[k].Value.Who==j))
                    .OrderBy(j=>met[i,j].turn).ThenByDescending(j=>trust[i,j]).DefaultIfEmpty(-1).First();
                if(lost<0) return false;
                searches[i]=new Hunting{Who=lost,Since=Turn};
                if(lost>0 && hp[0]>0 && Reach(Position,pos[i])) Note("OBSERVE",$"{Name(i)} goes to look for {Name(lost)}.",lost);
                CrewHear(i,$"{Name(i)} goes to look for {Name(lost)}.",lost);
            }
            var hunt=searches[i].Value;
            int who=hunt.Who;
            // Someone nearby may have seen them since. One Thing does not give away another.
            foreach(int k in Enumerable.Range(1,7))
                if(k!=i && Voter(k) && Reach(pos[i],pos[k]) && met[k,who].turn>met[i,who].turn && !(infected[k] && infected[who]))
                {
                    met[i,who]=met[k,who];
                    metFrom[i,who]=(k,metFrom[k,who].origin==Self?k:metFrom[k,who].origin);
                    hunt.Post=false;
                }
            if(!hunt.Post && Reach(pos[i],met[i,who].tile)) hunt.Post=true;
            int goal=hunt.Post?Posts[who]:met[i,who].tile;
            if(hp[who]<=0 || exposed[who] || restrained[who].HasValue || Turn-hunt.Since>14 || Reach(pos[i],goal))
            {
                searches[i]=null;
                searched[i,who]=Turn;
                if(hp[who]<=0 || exposed[who] || restrained[who].HasValue) return false;
                Sway(i,who,-5);
                if(who>0) Learn(i,"MISSING",who,met[i,who].turn,Room(met[i,who].tile));
                return false;
            }
            searches[i]=hunt;
            Walk(i,goal,false);
            return true;
        }
    }
}
