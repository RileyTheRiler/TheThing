using System;
using System.Collections.Generic;
using System.Linq;

namespace Rose.Simulation.M17
{
    // What the crew say about their whereabouts, and what MacReady can hold against it.
    public sealed partial class ReferenceTurn
    {
        // Rooms are numbers, with these for a corridor and for someone who had already died.
        const int Corridor=-1, Dead=-2;

        // These records never change once made, so snapshots can share them.
        sealed class Statement
        {
            public int Turn, Speaker, About, Room;
            public int[] Companions;
            public string Text;
        }
        sealed class Contradiction
        {
            public int Turn, About;
            public string Kind, Message;
            public int[] Crew;
        }
        sealed class Clue
        {
            public int Turn, Crew, Room, PlacedTurn, PlacedRoom;
            public int? Evidence;
            public string Kind, Detail;
        }
        List<Statement> statements=new List<Statement>();
        List<Contradiction> contradictions=new List<Contradiction>();
        List<Clue> clues=new List<Clue>();
        int?[] questioned=new int?[8];
        List<(int turn,int[] rooms)> whereabouts=new List<(int,int[])>();
        // Private: turns on which a Thing attacked someone or sabotaged something.
        List<(int turn,int actor)> acts=new List<(int,int)>();

        void CopyTestimony(ReferenceTurn source)
        {
            statements=source.statements.ToList();
            contradictions=source.contradictions.ToList();
            clues=source.clues.ToList();
            questioned=source.questioned.ToArray();
            whereabouts=source.whereabouts.ToList();
            acts=source.acts.ToList();
        }
        void RecordWhereabouts()
        {
            whereabouts.Add((Turn,Enumerable.Range(0,8).Select(i=>hp[i]>0?Room(pos[i]):Dead).ToArray()));
            if(whereabouts.Count>12) whereabouts.RemoveAt(0);
        }

        static readonly string[] Openers={
            "Look, I already went over this.", "I don't see what this has to do with anything.",
            "Fine. Ask me anything.", "You want to know where I was?", "Same as everybody else."
        };
        // Out of reach, dead, unknown or MacReady himself: no dice, but the turn still passes.
        bool QuestionCrew(int i)
        {
            if(i<=0 || !Target(i)) return false;
            questioned[i]=Turn;
            int roll=main.Range(1,6)+main.Range(1,6)+1;
            if(roll<7)
            {
                paranoia=Math.Min(100,paranoia+2);
                Note("INTERROGATE",$"{Name(i)} won't talk (2d6+1={roll}).",i);
                return true;
            }
            var known=whereabouts.Where(w=>w.turn<Turn && w.rooms[i]!=Dead).ToArray();
            if(known.Length==0)
            {
                Note("INTERROGATE",$"{Name(i)} shrugs. Nothing has happened yet worth accounting for.",i);
                return true;
            }
            known=known.Skip(known.Length-5).ToArray();
            var (about,rooms)=known[main.Range(0,known.Length-1)];
            var said=Account(i,about,rooms);
            Hear(said);
            Overhear(said,0);
            if(roll>=12 && infected[i]) Slip(i,"Under questioning: ");
            return true;
        }

        // What someone says when asked about one turn. Humans tell the truth.
        Statement Account(int i,int about,int[] rooms)
        {
            int room=rooms[i];
            var companions=Enumerable.Range(0,8).Where(j=>j!=i && room!=Corridor && rooms[j]==room).ToArray();
            // Humans always tell the truth. A Thing lies when the truth would look bad.
            if(infected[i] && (room==9 || companions.Length==0 || acts.Contains((about,i))))
            {
                var elsewhere=Enumerable.Range(0,9).Where(r=>r!=room).ToArray();
                room=elsewhere[main.Range(0,elsewhere.Length-1)];
                var living=Enumerable.Range(1,7).Where(j=>j!=i && hp[j]>0).ToArray();
                companions=living.Length>0 && main.Draw()<0x80000000u
                    ?new[]{living[main.Range(0,living.Length-1)]}:Array.Empty<int>();
            }
            string opener=Openers[main.Range(0,Openers.Length-1)];
            string when=Turn-about<=1?"Last shift":$"{Turn-about} shifts back";
            string where=room==Corridor?"I was walking the corridors":"I was in the "+RoomTitles[room];
            string who=companions.Length==0?"by myself":"with "+string.Join(" and ",companions.Select(Name));
            return new Statement{Turn=Turn,Speaker=i,About=about,Room=room,Companions=companions,
                Text=$"\"{opener} {when} {where}, {who}.\""};
        }
        // MacReady hears an account and holds it against what he already knows.
        void Hear(Statement said)
        {
            var found=Compare(said);
            statements.Add(said);
            Note("INTERROGATE",$"{Name(said.Speaker)}: {said.Text}",said.Speaker,said.Speaker);
            foreach(var c in found) Contradict(c);
        }

        static string Label(int room)=>room==Corridor?"the corridors":RoomTitles[room];
        static string The(int room)=>room==Corridor?"the corridors":"the "+RoomTitles[room];
        // Uses only what MacReady saw, was told or watched someone leave behind.
        List<Contradiction> Compare(Statement said)
        {
            var found=new List<Contradiction>();
            int i=said.Speaker, about=said.About;
            void Add(string kind,string message,params int[] crew)=>found.Add(
                new Contradiction{Turn=Turn,Kind=kind,About=about,Crew=crew,Message=message});

            var earlier=statements.FirstOrDefault(s=>s.Speaker==i && s.About==about && s.Room!=said.Room);
            if(earlier!=null)
                Add("SELF",$"{Name(i)} first said {Label(earlier.Room)}, now says {Label(said.Room)} (turn {about}).",i);

            var rooms=whereabouts.First(w=>w.turn==about).rooms;
            int mine=rooms[0];
            bool together=rooms[i]==mine;
            if(mine!=Corridor && (said.Room==mine)!=together)
                Add("WITNESS",together
                    ?$"{Name(i)} claims {Label(said.Room)}, but MacReady saw them in the {Label(mine)} (turn {about})."
                    :$"{Name(i)} claims the {Label(said.Room)}, but MacReady was there and they weren't (turn {about}).",i);

            foreach(int other in statements.Where(s=>s.Speaker!=i && s.About==about && s.Room!=said.Room &&
                (said.Companions.Contains(s.Speaker) || s.Companions.Contains(i))).Select(s=>s.Speaker).Distinct())
                Add("TESTIMONY",$"{Name(i)} and {Name(other)} disagree about where they were together (turn {about}).",i,other);

            var physical=Clash(said);
            if(physical!=null) found.Add(physical);
            return found;
        }
        // A trace MacReady watched them leave puts them somewhere else. Raised once for each turn they describe.
        Contradiction Clash(Statement said)
        {
            int i=said.Speaker;
            if(contradictions.Any(c=>c.Kind=="PHYSICAL" && c.About==said.About && c.Crew[0]==i)) return null;
            var clue=clues.FirstOrDefault(c=>c.Crew==i && c.PlacedTurn==said.About && c.PlacedRoom!=said.Room);
            if(clue==null) return null;
            string trace=clue.Kind=="SNOW_TRACKS"?"their snowy tracks lead in from":
                clue.Kind=="BLOOD_TRAIL"?"their blood trail leads in from":
                clue.Kind=="VENT_EXIT"?"MacReady watched them climb out of the vent in":
                "MacReady found them over fresh tampering in";
            return new Contradiction{Turn=Turn,Kind="PHYSICAL",About=said.About,Crew=new[]{i},
                Message=$"{Name(i)} claims {The(said.Room)} on turn {said.About}, but {trace} {The(clue.PlacedRoom)}."};
        }
        void Contradict(Contradiction c)
        {
            contradictions.Add(c);
            Note("CONTRADICTION",c.Message,c.Crew[0],0,c.Crew.Length>1?c.Crew[1]:-1);
        }

        // End of turn: read the traces of anyone standing alone on a tile MacReady can see.
        // Never uses infection, or who made a print.
        void RecordClues()
        {
            for(int i=1;i<8;i++)
            {
                int p=pos[i], room=Room(p);
                if(hp[i]<=0 || !Visible(Position,p,power) || Enumerable.Range(0,8).Any(j=>j!=i && pos[j]==p)) continue;
                var prints=tracks.Where(t=>t.date==Turn && t.p==p).ToArray();
                if(prints.Length>0)
                {
                    // Two prints cannot be told apart. One shows where they spent last turn.
                    int from=Room(p-Delta["NSEW".IndexOf(prints[0].dir,StringComparison.Ordinal)]);
                    if(prints.Length>1 || from==room) continue;
                    if(prints[0].tread=="BLOOD") AddClue(i,"BLOOD_TRAIL",Turn-1,from,null,
                        $"{Name(i)} is bleeding, leaving a blood trail into {The(room)} from {The(from)}.");
                    else if(prints[0].tread=="SNOW" && !Snowy(room)) AddClue(i,"SNOW_TRACKS",Turn-1,from,null,
                        $"{Name(i)} tracks fresh Kennel/Hangar snow into {The(room)} from {The(from)}.");
                    continue;
                }
                int Fresh(string kind)=>marks.FindIndex(m=>m.kind==kind && m.turn==Turn && m.tile==p)+1;
                int vent=Fresh("VENT_DISTURBED"), tampering=Fresh("TAMPERING");
                if(vent>0) AddClue(i,"VENT_EXIT",Turn,room,vent,$"{Name(i)} climbs out of the vent grate in {The(room)}.");
                if(tampering>0) AddClue(i,"TAMPERING_SCENE",Turn,room,tampering,
                    $"{Name(i)} stands alone over fresh tool marks and torn wiring in {The(room)}.");
            }
        }
        void AddClue(int i,string kind,int placedTurn,int placedRoom,int? evidence,string detail)
        {
            clues.Add(new Clue{Turn=Turn,Crew=i,Room=Room(pos[i]),Kind=kind,PlacedTurn=placedTurn,
                PlacedRoom=placedRoom,Evidence=evidence,Detail=detail});
            if(clues.Count>120) clues.RemoveAt(0);
            Note("OBSERVE",detail,i);
            // Check it against anything they already said about that turn.
            foreach(var said in statements.Where(s=>s.Speaker==i))
                if(Clash(said) is Contradiction c) Contradict(c);
        }

        static string RoomName(int room)=>room==Corridor?null:RoomsById[room];
        object[] StatementsBy(int i)=>statements.Where(s=>s.Speaker==i).Select(s=>(object)new {turn=s.Turn,
            speakerId=Id[i],aboutTurn=s.About,claimedRoom=RoomName(s.Room),
            claimedCompanions=s.Companions.Select(j=>Id[j]).ToArray(),text=s.Text}).ToArray();
        object[] ContradictionsOf(int i)=>contradictions.Where(c=>c.Crew.Contains(i)).Select(c=>(object)new {turn=c.Turn,
            kind=c.Kind,aboutTurn=c.About,crewIds=c.Crew.Select(j=>Id[j]).ToArray(),message=c.Message}).ToArray();
        object[] CluesOf(int i)=>clues.Where(c=>c.Crew==i).Select(c=>(object)new {turn=c.Turn,crewId=Id[i],
            room=RoomName(c.Room),kind=c.Kind,placedTurn=c.PlacedTurn,placedRoom=RoomName(c.PlacedRoom),
            evidenceId=c.Evidence,detail=c.Detail}).ToArray();
    }
}
