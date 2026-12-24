using System;
using System.Collections.Generic;
using System.Linq;

namespace Rose.Simulation.M17
{
    // What the crew say about their whereabouts, and what anyone who hears it can hold against it.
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
        int?[] questioned=new int?[8];
        List<(int turn,int[] rooms)> whereabouts=new List<(int,int[])>();
        // Private: turns on which a Thing attacked someone or sabotaged something.
        List<(int turn,int actor)> acts=new List<(int,int)>();

        void CopyTestimony(ReferenceTurn source)
        {
            questioned=source.questioned.ToArray();
            whereabouts=source.whereabouts.ToList();
            acts=source.acts.ToList();
        }
        void RecordWhereabouts()
        {
            whereabouts.Add((Turn,Enumerable.Range(0,8).Select(i=>hp[i]>0?Room(pos[i]):Dead).ToArray()));
            Forget();
        }
        // A turn that Palmer has yet to answer for is kept until he has, so that whoever hears him still remembers it.
        void Forget()
        {
            while(whereabouts.Count>(Night?20:12) && demand?.about!=whereabouts[0].turn) whereabouts.RemoveAt(0);
        }

        static readonly string[] Openers={
            "Look, I already went over this.", "I don't see what this has to do with anything.",
            "Fine. Ask me anything.", "You want to know where I was?", "Same as everybody else."
        };
        // Out of reach, dead, unknown or MacReady himself: no dice, but the turn still passes.
        // On the night he can also ask over the intercom, and then everyone hears the answer.
        bool QuestionCrew(int i,bool hailed=false)
        {
            if(i<=0 || !(hailed?CanHail(i):Target(i))) return false;
            questioned[i]=Turn;
            if(Night && i==Alien) return Demand(0,Topic(i),hailed);
            int roll=main.Range(1,6)+main.Range(1,6)+1;
            if(roll<7)
            {
                paranoia=Math.Min(100,paranoia+2);
                Hold(i,12);
                Note("INTERROGATE",$"{Name(i)} won't talk (2d6+1={roll}).",i);
                if(hailed) CrewAll($"{Name(i)} won't answer MacReady.");
                else CrewHear(i,$"{Name(i)} won't answer MacReady.",i);
                return true;
            }
            var known=whereabouts.Where(w=>w.turn<Turn && w.rooms[i]!=Dead).ToArray();
            if(known.Length==0)
            {
                Note("INTERROGATE",$"{Name(i)} shrugs. Nothing has happened yet worth accounting for.",i);
                CrewHear(i,$"{Name(i)} shrugs. Nothing has happened yet worth accounting for.",i);
                return true;
            }
            known=known.Skip(known.Length-5).ToArray();
            var (about,rooms)=Night?known[0]:known[main.Range(0,known.Length-1)];
            if(Night) rooms=RoomsOn(about=Topic(i));
            var said=Account(i,about,rooms);
            if(hailed) Hail(i,about);
            else CrewSeeQuestion(0,i,about);
            Hear(0,said);
            CrewHearAccount(0,said,hailed);
            Overhear(said,0,hailed);
            if(roll>=12 && infected[i] && !Night) Slip(i,"Under questioning: ");
            return true;
        }

        // What someone says when asked about one turn. Humans tell the truth.
        Statement Account(int i,int about,int[] rooms)
        {
            if(Posing(i)) return Cover(i,about,rooms);
            var (room,companions)=Story(i,about,rooms);
            string opener=Openers[main.Range(0,Openers.Length-1)];
            return new Statement{Turn=Turn,Speaker=i,About=about,Room=room,Companions=companions,
                Text=$"\"{opener} {Alibi(about,room,companions)}\""};
        }
        (int room,int[] companions) Story(int i,int about,int[] rooms)
        {
            int room=rooms[i];
            var companions=Beside(i,rooms);
            // Humans always tell the truth. A Thing lies when the truth would look bad.
            if(infected[i] && (room==9 || companions.Length==0 || acts.Contains((about,i))))
            {
                var elsewhere=Enumerable.Range(0,9).Where(r=>r!=room).ToArray();
                room=elsewhere[main.Range(0,elsewhere.Length-1)];
                var living=Enumerable.Range(1,7).Where(j=>j!=i && hp[j]>0).ToArray();
                companions=living.Length>0 && main.Draw()<0x80000000u
                    ?new[]{living[main.Range(0,living.Length-1)]}:Array.Empty<int>();
            }
            return (room,companions);
        }
        string Alibi(int about,int room,int[] companions)
        {
            string when=Turn-about<=1?"Last shift":$"{Turn-about} shifts back";
            string where=room==Corridor?"I was walking the corridors":"I was in the "+RoomTitles[room];
            string who=companions.Length==0?"by myself":"with "+string.Join(" and ",companions.Select(Name));
            return $"{when} {where}, {who}.";
        }
        // Someone hears an account and holds it against what they already know. Speakers only remember what they said.
        // The same story told again when MacReady asks about it is not fresh evidence.
        void Hear(int o,Statement said,Claim reply=null)
        {
            bool again=reply!=null && minds[o].Statements.Any(s=>Same(s,said));
            var found=again || o==said.Speaker?new List<Contradiction>():Compare(o,said);
            if(!again) minds[o].Statements.Add(said);
            Put(o,"INTERROGATE",$"{Name(said.Speaker)}: {said.Text}",said.Speaker,said.Speaker,claimed:said.About,
                claim:reply??new Claim{Speaker=said.Speaker,About=said.About,Said=said});
            foreach(var c in found) Contradict(o,c);
        }

        static string Label(int room)=>room==Corridor?"the corridors":RoomTitles[room];
        static string The(int room)=>room==Corridor?"the corridors":"the "+RoomTitles[room];
        // Uses only what the listener saw, was told, said or watched someone leave behind.
        List<Contradiction> Compare(int o,Statement said)
        {
            var statements=minds[o].Statements;
            var found=new List<Contradiction>();
            int i=said.Speaker, about=said.About;
            void Add(string kind,string message,params int[] crew)=>found.Add(
                new Contradiction{Turn=Turn,Kind=kind,About=about,Crew=crew,Message=message});

            var earlier=statements.FirstOrDefault(s=>s.Speaker==i && s.About==about && s.Room!=said.Room);
            if(earlier!=null)
                Add("SELF",$"{Name(i)} first said {Label(earlier.Room)}, now says {Label(said.Room)} (turn {about}).",i);

            // Someone asked about an old statement can go back further than the listener remembers.
            var rooms=RoomsOn(about);
            int mine=rooms==null?Corridor:rooms[o];
            bool together=rooms!=null && rooms[i]==mine;
            if(mine!=Corridor && (said.Room==mine)!=together)
                Add("WITNESS",together
                    ?$"{Name(i)} claims {Label(said.Room)}, but {Name(o)} saw them in the {Label(mine)} (turn {about})."
                    :$"{Name(i)} claims the {Label(said.Room)}, but {Name(o)} was there and they weren't (turn {about}).",i);

            foreach(int other in statements.Where(s=>s.Speaker!=i && s.About==about && s.Room!=said.Room &&
                (said.Companions.Contains(s.Speaker) || s.Companions.Contains(i))).Select(s=>s.Speaker).Distinct())
                Add("TESTIMONY",$"{Name(i)} and {Name(other)} disagree about where they were together (turn {about}).",i,other);

            if(Night) Omissions(o,said,found);
            var physical=Clash(o,said);
            if(physical!=null) found.Add(physical);
            return found;
        }
        // A trace the listener watched them leave puts them somewhere else. Raised once for each turn they describe.
        Contradiction Clash(int o,Statement said)
        {
            int i=said.Speaker;
            if(minds[o].Contradictions.Any(c=>c.Kind=="PHYSICAL" && c.About==said.About && c.Crew[0]==i)) return null;
            var clue=minds[o].Clues.FirstOrDefault(c=>c.Crew==i && c.PlacedTurn==said.About && c.PlacedRoom!=said.Room);
            if(clue==null) return null;
            string trace=clue.Kind=="SNOW_TRACKS"?"their snowy tracks lead in from":
                clue.Kind=="BLOOD_TRAIL"?"their blood trail leads in from":
                clue.Kind=="VENT_EXIT"?$"{Name(o)} watched them climb out of the vent in":
                $"{Name(o)} found them over fresh tampering in";
            return new Contradiction{Turn=Turn,Kind="PHYSICAL",About=said.About,Crew=new[]{i},
                Message=$"{Name(i)} claims {The(said.Room)} on turn {said.About}, but {trace} {The(clue.PlacedRoom)}."};
        }
        void Contradict(int o,Contradiction c)
        {
            minds[o].Contradictions.Add(c);
            Put(o,"CONTRADICTION",c.Message,c.Crew[0],Self,c.Crew.Length>1?c.Crew[1]:-1);
        }

        // End of turn: read the traces of anyone standing alone on a tile the watcher can see.
        // Never uses infection, or who made a print.
        void RecordClues(int o)
        {
            for(int i=0;i<8;i++)
            {
                int p=pos[i], room=Room(p);
                if(i==o || hp[i]<=0 || !Visible(At(o),p,power) || Enumerable.Range(0,8).Any(j=>j!=i && pos[j]==p)) continue;
                var prints=tracks.Where(t=>t.date==Turn && t.p==p).ToArray();
                if(prints.Length>0)
                {
                    // Two prints cannot be told apart. One shows where they spent last turn.
                    int from=Room(p-Delta["NSEW".IndexOf(prints[0].dir,StringComparison.Ordinal)]);
                    if(prints.Length>1 || from==room) continue;
                    if(prints[0].tread=="BLOOD") AddClue(o,i,"BLOOD_TRAIL",Turn-1,from,null,
                        $"{Name(i)} is bleeding, leaving a blood trail into {The(room)} from {The(from)}.");
                    else if(prints[0].tread=="SNOW" && !Snowy(room)) AddClue(o,i,"SNOW_TRACKS",Turn-1,from,null,
                        $"{Name(i)} tracks fresh Kennel/Hangar snow into {The(room)} from {The(from)}.");
                    continue;
                }
                int Fresh(string kind)=>marks.FindIndex(m=>m.kind==kind && m.turn==Turn && m.tile==p)+1;
                int vent=Fresh("VENT_DISTURBED"), tampering=Fresh("TAMPERING");
                if(vent>0) AddClue(o,i,"VENT_EXIT",Turn,room,vent,$"{Name(i)} climbs out of the vent grate in {The(room)}.");
                if(tampering>0) AddClue(o,i,"TAMPERING_SCENE",Turn,room,tampering,
                    $"{Name(i)} stands alone over fresh tool marks and torn wiring in {The(room)}.");
            }
        }
        void AddClue(int o,int i,string kind,int placedTurn,int placedRoom,int? evidence,string detail)
        {
            var mind=minds[o];
            mind.Clues.Add(new Clue{Turn=Turn,Crew=i,Room=Room(pos[i]),Kind=kind,PlacedTurn=placedTurn,
                PlacedRoom=placedRoom,Evidence=evidence,Detail=detail});
            if(mind.Clues.Count>120) mind.Clues.RemoveAt(0);
            Put(o,"OBSERVE",detail,i);
            // Check it against anything they already said about that turn.
            foreach(var said in mind.Statements.Where(s=>s.Speaker==i))
                if(Clash(o,said) is Contradiction c) Contradict(o,c);
        }

        static string RoomName(int room)=>room==Corridor?null:RoomsById[room];
        object[] StatementsBy(int o,int i)=>minds[o].Statements.Where(s=>s.Speaker==i).Select(s=>(object)new {turn=s.Turn,
            speakerId=Id[i],aboutTurn=s.About,claimedRoom=RoomName(s.Room),
            claimedCompanions=s.Companions.Select(j=>Id[j]).ToArray(),text=s.Text}).ToArray();
        object[] ContradictionsOf(int o,int i)=>minds[o].Contradictions.Where(c=>c.Crew.Contains(i)).Select(c=>(object)new {turn=c.Turn,
            kind=c.Kind,aboutTurn=c.About,crewIds=c.Crew.Select(j=>Id[j]).ToArray(),message=c.Message}).ToArray();
        object[] CluesOf(int o,int i)=>minds[o].Clues.Where(c=>c.Crew==i).Select(c=>(object)new {turn=c.Turn,crewId=Id[i],
            room=RoomName(c.Room),kind=c.Kind,placedTurn=c.PlacedTurn,placedRoom=RoomName(c.PlacedRoom),
            evidenceId=c.Evidence,detail=c.Detail}).ToArray();
    }
}
