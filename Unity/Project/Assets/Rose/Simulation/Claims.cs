using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation.M17
{
    // Asking someone about a dated statement of theirs that MacReady has heard. Living watches only.
    public sealed partial class ReferenceTurn
    {
        const string AskAbout="ASK_ABOUT:";

        // What lies behind a dated line, for whoever said it to stand by. Never changes once made.
        sealed class Claim
        {
            public int Speaker, About;
            // Exactly one of these: an account of where they were, or something they reported.
            public Statement Said;
            public Finding Found;
            // The entry this line answers.
            public long? ReplyTo;
        }
        // By number in MacReady's history, oldest first.
        List<(long number,Claim claim)> claims=new List<(long,Claim)>();

        // Drawn from his own history and who is in reach, so nothing hidden can change it.
        internal IEnumerable<ClaimOffer> ClaimOffers()
        {
            if(!living || Night || Ended) yield break;
            foreach(var (number,claim) in claims)
                if(Target(claim.Speaker))
                    yield return new ClaimOffer(number,Id[claim.Speaker],claim.About,$"{AskAbout}{Id[claim.Speaker]}:{number}");
        }
        // Everything a session accepts now.
        internal IEnumerable<(string id,string target,string input)> Offered()=>Choices().Concat(ClaimOffers()
            .Select(c=>(AskAbout.TrimEnd(':'),c.Action.Substring(AskAbout.Length),c.Action)));

        static bool Same(Statement a,Statement b)=>a.Speaker==b.Speaker && a.About==b.About && a.Room==b.Room &&
            a.Companions.SequenceEqual(b.Companions);

        // One line always answers, whatever else happens this turn. It carries the number of the entry he asked about.
        void AskAgain((long number,Claim claim) asked)
        {
            var claim=asked.claim;
            int i=claim.Speaker, about=claim.About;
            var reply=new Claim{Speaker=i,About=about,Said=claim.Said,Found=claim.Found,ReplyTo=asked.number};
            questioned[i]=Turn;
            // The same odds and cost as any other question.
            int roll=main.Range(1,6)+main.Range(1,6)+1;
            if(roll<7)
            {
                paranoia=Math.Min(100,paranoia+2);
                Hold(i,12);
                Note("INTERROGATE",$"{Name(i)} won't talk (2d6+1={roll}).",i,claim:reply);
                CrewHear(i,$"{Name(i)} won't answer MacReady.",i);
                return;
            }
            CrewSeeQuestion(0,i,about);
            if(claim.Said!=null) StandBy(reply,claim.Said.Room,claim.Said.Companions,"I've said so already.");
            else Explain(reply);
            if(roll>=12 && infected[i]) Slip(i,"Under questioning: ");
        }

        // What somebody can say for a thing they reported.
        void Explain(Claim reply)
        {
            var f=reply.Found;
            int i=f.Who, about=f.About;
            string who=Name(f.Target), when=When(about), room=The(f.Room);
            switch(f.Kind)
            {
                case "AMBUSH":
                    // Both sides tell this one. An ambush needs the two of them alone.
                    Say(reply,$"It was just the two of us in {room} {when}. {who} came at me.",true);
                    return;
                case "TWO_STORIES":
                case "DISPUTE":
                    // Known only from what others said, so it names them and settles nothing.
                    var told=heard.Where(h=>(h.ears>>i&1)==1 && h.said.About==about &&
                        (h.said.Speaker==f.Target || h.said.Speaker==f.Other)).Select(h=>h.said).ToArray();
                    var last=told.LastOrDefault(s=>s.Speaker==f.Target && s.Room==f.Room);
                    var rival=told.LastOrDefault(s=>s.Speaker==(f.Kind=="DISPUTE"?f.Other:f.Target) && s.Room!=f.Room);
                    if(last==null || rival==null) break;
                    Say(reply,$"I only know what I heard about {when}. {who} said {The(last.Room)}. "+
                        $"{Name(rival.Speaker)} {(rival.Speaker==f.Target?"also ":"")}said {The(rival.Room)}. I can't tell you which is true.",true);
                    return;
                case "MISSING":
                    Say(reply,f.Teller==Posted?$"I never saw {who} there. {room.Substring(0,1).ToUpperInvariant()+room.Substring(1)} is just where {who} was working {when}.":
                        f.Teller==Self?$"I saw {who} in {room} {when}.{(met[i,f.Target].turn>about && metFrom[i,f.Target].teller==Self?" I've seen them since.":" I haven't seen them since.")}":
                        f.Teller==f.Origin?$"I didn't see it. {Name(f.Teller)} told me {who} was in {room} {when}.":
                        $"I didn't see it. {Name(f.Teller)} told me {Name(f.Origin)} saw {who} in {room} {when}.",true);
                    return;
                default:
                    // Where they were themselves. They keep to whatever they have already said aloud.
                    var before=heard.LastOrDefault(h=>h.said.Speaker==i && h.said.About==about).said;
                    var rooms=RoomsOn(about);
                    if(before==null && rooms==null) break;
                    // These three already rest on where the speaker was, so there is no other story to tell.
                    bool committed=f.Kind=="NOT_THERE" || f.Kind=="ELSEWHERE" || f.Kind=="NOT_WITH_ME";
                    var (mine,company)=before!=null?(before.Room,before.Companions):
                        committed?(rooms[i],Beside(i,rooms)):Story(i,about,rooms);
                    StandBy(reply,mine,company,
                        committed?$"I heard what {who} said, and it isn't true.":
                        f.Kind!="SILENT"?$"I saw {who} myself.":
                        $"I asked {who} and got no answer."+(company.Contains(f.Target)?"":$" I don't know where {who} was."));
                    return;
            }
            Say(reply,"It's too long ago. I couldn't tell you any more than I did.",false);
        }
        static int[] Beside(int i,int[] rooms)=>rooms[i]==Corridor?Array.Empty<int>():
            Enumerable.Range(0,8).Where(j=>j!=i && rooms[j]==rooms[i]).ToArray();
        // An account of that turn, with anything they heard someone else say about it that MacReady did not.
        void StandBy(Claim reply,int room,int[] companions,string more)
        {
            int i=reply.Speaker, about=reply.About;
            var gossip=heard.Where(h=>h.said.Speaker!=i && h.said.About==about && (h.ears>>i&1)==1 &&
                !minds[0].Statements.Any(s=>Same(s,h.said))).Select(h=>h.said).LastOrDefault();
            if(gossip!=null) more+=$" I heard {Name(gossip.Speaker)} say they were in {The(gossip.Room)}.";
            var said=new Statement{Turn=Turn,Speaker=i,About=about,Room=room,Companions=companions,
                Text=$"\"{Alibi(about,room,companions)} {more}\""};
            Hear(0,said,reply);
            foreach(int o in Crew) if(Near(o,0) || Near(o,i)) Hear(o,said,reply);
            // Whoever has heard this story from them before has already weighed it.
            int known=heard.Where(h=>Same(h.said,said)).Aggregate(0,(ears,h)=>ears|h.ears);
            if(RoomsOn(about)!=null) Overhear(said,0,already:known);
        }
        void Say(Claim reply,string words,bool dated)
        {
            int i=reply.Speaker;
            int? claimed=dated?reply.About:(int?)null;
            words=$"{Name(i)}: \"{words}\"";
            Note("INTERROGATE",words,i,i,claimed:claimed,claim:reply);
            CrewHear(i,words,i,i,claimed:claimed);
        }
    }
}
