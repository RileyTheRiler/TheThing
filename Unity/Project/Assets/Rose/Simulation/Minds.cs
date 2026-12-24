using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;
using static Rose.Simulation.M17.Layout;

namespace Rose.Simulation.M17
{
    // What each person has seen, heard and worked out. MacReady always keeps a record, by M17's rules.
    // After RecordEveryone the rest of the crew keep theirs by the same rules. Records draw no dice and decide nothing.
    public sealed partial class ReferenceTurn
    {
        sealed class Mind
        {
            public (int tile,int turn,bool searched)?[] Seen=new (int,int,bool)?[8];
            public Dictionary<string,int> Visits=new Dictionary<string,int>();
            // Gauges as last read. Each can only be read in its own room.
            public (int value,int turn)? Fuel, Drums;
            public (bool online,int turn)? Radio;
            public List<(int turn,int target,string kind,string detail)> Tells=new List<(int,int,string,string)>();
            public List<(int turn,int target)> Breaths=new List<(int,int)>();
            public List<Statement> Statements=new List<Statement>();
            public List<Contradiction> Contradictions=new List<Contradiction>();
            public List<Clue> Clues=new List<Clue>();
            // When they last saw each person refuse to be left alone with somebody.
            public int[] Shunned=new int[8];
            // What people came and said about somebody. It may be a lie.
            public List<(int turn,int who,int target,string kind)> Reports=new List<(int,int,int,string)>();
            // The date of each mark when it was last found, by position in marks.
            public Dictionary<int,int> Noted=new Dictionary<int,int>();
            // Everything learned, in order. Entries never change once added.
            public List<Perception> History=new List<Perception>();
            // This turn's lines and the reports that depend on where the turn ends. MacReady's are in log and doubtful.
            public List<Line> Lines=new List<Line>();
            public List<(int index,int a,int b,string unseen)> Doubtful=new List<(int,int,int,string)>();

            public Mind Copy()=>new Mind{Seen=Seen.ToArray(),Visits=new Dictionary<string,int>(Visits),Fuel=Fuel,
                Drums=Drums,Radio=Radio,Tells=Tells.ToList(),Breaths=Breaths.ToList(),Statements=Statements.ToList(),
                Contradictions=Contradictions.ToList(),Clues=Clues.ToList(),Reports=Reports.ToList(),Shunned=Shunned.ToArray(),Noted=new Dictionary<int,int>(Noted),
                History=History.ToList(),Lines=Lines.ToList(),Doubtful=Doubtful.ToList()};
        }
        struct Line
        {
            public int Subject, Source, Other;
            public string Type, Text;
            // Someone whose death is reported here once the turn is over.
            public int? Victim;
            // The turn a speaker says they are describing.
            public int? Claimed;
        }
        // The source of anything a person perceives for themselves.
        const int Self=-2;
        // MacReady alone, or one for each person.
        Mind[] minds={new Mind()};

        // Starts a record for everyone. Only before the first turn, so that nobody's has a gap.
        public ReferenceTurn RecordEveryone()
        {
            if(!watch || Turn>0 || minds.Length>1) throw new InvalidOperationException("Records start with the watch");
            minds=new[]{minds[0]}.Concat(Enumerable.Range(1,7).Select(_=>new Mind())).ToArray();
            for(int o=1;o<8;o++) Remember(o);
            return this;
        }
        int Recorded(string crew)
        {
            int o=Array.IndexOf(Id,crew);
            if(o<0 || o>=minds.Length) throw new ArgumentException("No record",nameof(crew));
            return o;
        }
        // What one person can see now and has learned so far. Only MacReady has actions.
        // It holds that person's own secrets, so never show one person's to somebody playing another.
        public Frame Through(string crew)
        {
            int o=Recorded(crew);
            return o==0?Observe():new Frame(Enumerable.Range(0,8).Where(i=>Sight(o,i)).Select(i=>Id[i]).ToArray(),
                Array.Empty<string>(),Array.Empty<string>(),minds[o].History.ToArray());
        }
        // The same memory as MacReady's part of PublicFrame, for anyone with a record.
        public object MemoryOf(string crew)
        {
            int o=Recorded(crew);
            var mind=minds[o];
            return new {
                crew=Enumerable.Range(0,8).Select(i=>new {id=Id[i],inSight=Sight(o,i),lastSeen=Sighting(o,i),
                    statements=StatementsBy(o,i),contradictions=ContradictionsOf(o,i),physicalClues=CluesOf(o,i),
                    evidenceScore=EvidenceScore(o,i)}).ToArray(),
                roomVisits=new Dictionary<string,int>(mind.Visits),readings=Readings(o),evidence=Evidence(o)
            };
        }
        object Readings(int o)
        {
            object none=null;
            return new {fuel=Reading(minds[o].Fuel),fuelDrums=Reading(minds[o].Drums),
                radio=minds[o].Radio is var set && set.HasValue?new {value=set.Value.online?"ONLINE":"SABOTAGED",set.Value.turn}:none};
        }

        int At(int o)=>o==0?Position:pos[o];
        bool Sight(int o,int i)=>i==o || (hp[o]>0 && hp[i]>0 && (Reach(At(o),At(i)) || Visible(At(o),At(i),power)));
        // Close enough to talk to, or to hear.
        bool Near(int o,int i)=>hp[o]>0 && Reach(At(o),At(i));

        // Living crew with a record, MacReady aside.
        IEnumerable<int> Crew=>Enumerable.Range(1,minds.Length-1).Where(o=>hp[o]>0);
        // MacReady first, then the crew.
        IEnumerable<int> Everyone=>new[]{0}.Concat(Crew);
        void Put(int o,string type,string message,int subject=-1,int source=Self,int other=-1,int? claimed=null,Claim claim=null)
        {
            if(o==0) Note(type,message,subject,source==Self?0:source,other,claimed,claim);
            else minds[o].Lines.Add(new Line{Type=type,Text=message,Subject=subject,Source=source==Self?o:source,Other=other,Claimed=claimed});
        }
        // Something anyone who can see one of two people sees, MacReady included.
        void Show(string type,string message,int a,int b,int subject)
        {
            foreach(int o in Everyone) if(Sight(o,a) || Sight(o,b)) Put(o,type,message,subject);
        }
        // The crew's side of something MacReady has already logged in his own words.
        void CrewSee(int a,int b,string message,int subject)
        {
            foreach(int o in Crew) if(Sight(o,a) || Sight(o,b)) Put(o,null,message,subject);
        }
        void CrewHear(int speaker,string message,int subject,int source=Self,int other=-1,int? claimed=null)
        {
            foreach(int o in Crew) if(Near(o,speaker)) Put(o,null,message,subject,source,other,claimed);
        }
        // For those who see neither person. The whole station hears about tests, restraints and deaths.
        void CrewTold(int a,int b,string news)
        {
            foreach(int o in Crew) if(!Sight(o,a) && !Sight(o,b)) Put(o,null,Announcement(a,news),b,a);
        }
        // Known only to the person who does it.
        void CrewDo(int i,string message,int subject=-1)
        {
            if(i>0 && i<minds.Length) Put(i,null,message,subject);
        }
        void CrewAll(string message)
        {
            foreach(int o in Crew) Put(o,null,message,source:-1);
        }
        string Announcement(int i,string news)=>
            $"{Name(i)} reports {(power?"over the intercom":"out of breath, having run through the dark")}: {news}";

        // One person questioning another, as the crew around them see it.
        void CrewSeeQuestion(int asker,int i,int about)
        {
            foreach(int o in Crew)
                if(Near(o,asker) || Near(o,i)) Put(o,null,$"{Name(asker)} asks {Name(i)} to account for {When(about)}.",i);
                else if(Sight(o,asker) || Sight(o,i))
                    Put(o,null,$"{Name(asker)} is questioning {Name(i)}, too far off to hear.",Sight(o,i)?i:asker);
        }
        void CrewHearAccount(int asker,Statement said,bool all=false)
        {
            foreach(int o in Crew) if(all || Near(o,asker) || Near(o,said.Speaker)) Hear(o,said);
        }

        // Keeps a place for a death among this turn's lines, for everyone who lived to hear of it and for the victim.
        void CrewLose(int i)
        {
            for(int o=1;o<minds.Length;o++)
                if(hp[o]>0 || o==i) minds[o].Lines.Add(new Line{Text="",Victim=i});
        }
        // Each person who was not there hears it from whoever is nearest, MacReady included.
        Line Obituary(int o,int i,string source)
        {
            int p=At(i);
            bool there=o==i || Reach(At(o),p);
            int finder=there?o:Enumerable.Range(0,8).Where(j=>hp[j]>0 && Reach(At(j),p) && !Bound(j))
                .OrderBy(j=>Distance(At(j),p)).DefaultIfEmpty(-1).First();
            string where=Room(p)<0?"a corridor":The(Room(p));
            return new Line{Subject=i,Source=finder,Other=-1,Text=
                there?source==null?"MacReady is killed in the blood-test ambush.":$"{Name(i)} was killed by {source}.":
                finder<0?$"{Name(i)} misses the head count and is found dead in {where}.":
                Announcement(finder,$"{Name(i)} is found dead in {where}.")};
        }
        // The crew's version of SettleReports.
        void SettleCrewReports()
        {
            for(int o=1;o<minds.Length;o++)
            {
                var lines=minds[o].Lines;
                foreach(var d in minds[o].Doubtful)
                    if((!Sight(o,d.a) && !Sight(o,d.b)) ||
                        (lines[d.index].Type=="ASSIMILATION" && infected[d.b] && o!=d.a && o!=d.b))
                        lines[d.index]=new Line{Text=d.unseen,Subject=-1,Source=-1,Other=-1};
                minds[o].Doubtful.Clear();
                for(int n=0;n<lines.Count;n++)
                    if(lines[n].Victim is int victim)
                        lines[n]=Obituary(o,victim,deaths.First(d=>d.victim==victim).source);
                lines.RemoveAll(l=>l.Text==null);
            }
        }
    }
}
