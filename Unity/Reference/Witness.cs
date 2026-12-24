using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Rose.Public;
using Rose.Simulation;
using Rose.Simulation.M17;

// Asking somebody about a dated statement MacReady has already heard.
static partial class Runner
{
    const string NotNow="That is not possible now.";
    static int answers, refusals, blanks;

    // Exactly the dated lines of everyone he can question, and nobody else.
    static void CheckOffers(Frame frame,bool living)
    {
        var near=frame.Actions.Where(a=>a.StartsWith("INTERROGATE:")).Select(a=>a.Substring(12)).ToArray();
        var due=frame.Events.Where(e=>living && e.ClaimedTurn.HasValue && near.Contains(e.Source.ToLowerInvariant()))
            .Select(e=>$"{e.Number} {e.Source.ToLowerInvariant()} {e.ClaimedTurn} ASK_ABOUT:{e.Source.ToLowerInvariant()}:{e.Number}");
        Require(due.SequenceEqual(frame.Claims.Select(c=>$"{c.Event} {c.Speaker} {c.ClaimedTurn} {c.Action}")),"claim offers");
        Require(!frame.Actions.Any(a=>a.StartsWith("ASK_ABOUT")),"claim offer among the actions");
    }
    // One new line answers the question. Nothing else that turn does.
    static Perception CheckReply(Frame before,Frame after,ClaimOffer ask)
    {
        var replies=after.Events.Skip(before.Events.Count).Where(e=>e.ReplyTo.HasValue).ToArray();
        Require(replies.Length==(ask==null?0:1),"replies "+replies.Length);
        if(ask==null) return null;
        var reply=replies[0];
        string name=before.Events.Single(e=>e.Number==ask.Event).Source;
        Require(reply.ReplyTo==ask.Event && reply.Participants.Single()==ask.Speaker && reply.Occurred==reply.Observed,"reply identity");
        if(reply.Source=="MacReady")
        {
            refusals++;
            Require(reply.ClaimedTurn==null && reply.Caption.StartsWith(name+" won't talk (2d6+1="),"refusal");
        }
        else
        {
            Require(reply.Source==name && (reply.ClaimedTurn==null || reply.ClaimedTurn==ask.ClaimedTurn),"another shift");
            if(reply.ClaimedTurn==null) blanks++; else answers++;
        }
        return reply;
    }
    static ClassicSession Waited(uint seed,int waits)
    {
        var session=ClassicSession.WithLivingCrew(seed);
        for(int n=0;n<waits;n++) Require(session.TrySubmit(session.Prepare("WAIT"),out _),"wait");
        return session;
    }
    static Perception Answer(ClassicSession session,string action)
    {
        var before=session.Read();
        long turn=session.Tick, next=session.NextSequence;
        Require(session.TrySubmit(session.Prepare(action),out string rejection) && rejection==null,"refused "+action);
        Require(session.Tick==turn+1 && session.NextSequence==next+1,"cost of "+action);
        return CheckReply(before,session.Read(),before.Claims.Single(c=>c.Action==action));
    }
    static ReferenceTurn Inside(ClassicSession session)=>
        (ReferenceTurn)typeof(ClassicSession).GetField("game",Private).GetValue(session);
    static void SetTurn(ReferenceTurn state,int turn)=>typeof(ReferenceTurn).GetProperty("Turn").SetValue(state,turn);
    static Frame Seen(ReferenceTurn state)=>(Frame)typeof(ReferenceTurn).GetMethod("Observe",Private,null,Type.EmptyTypes,null).Invoke(state,null);

    static void Witness()
    {
        // The contract.
        var none=new string[0];
        Perception Said(long number,string who,long? about,long? to=null)=>new Perception(number,5,5,who,"words","","",none,none,about,to);
        void Refused(Action make,string what)
        {
            try { make(); } catch(ArgumentException) { return; }
            throw new Exception("session accepted "+what);
        }
        Require(Said(2,"Garry",3).ReplyTo==null && Said(2,"Garry",null,1).ReplyTo==1,"reply contract");
        foreach(long bad in new long[]{0,2,3}) Refused(()=>Said(2,"Garry",3,bad),"reply to "+bad);
        Require(new Frame(none,none,none,new[]{Said(1,"Garry",0)}).Claims.Count==0,"no offers by default");
        Frame Offer(long number,string who,long about)=>new Frame(none,none,none,new[]{Said(1,"Garry",0),Said(2,"Garry",null)},
            new[]{new ClaimOffer(number,who,about,"ASK_ABOUT:x")});
        Require(Offer(1,"garry",0).Claims.Single().Event==1,"offer contract");
        Refused(()=>Offer(1,"norris",0),"another speaker");
        Refused(()=>Offer(1,"garry",1),"another turn");
        Refused(()=>Offer(2,"garry",0),"an undated statement");
        Refused(()=>Offer(3,"garry",0),"an unknown statement");

        // The Chair, first hearing. Each blames the other for T08, and only the one who spoke is offered.
        var chair=Waited(4466,13);
        Require(string.Join(" ",chair.Read().Claims.Select(c=>$"{c.Event}/{c.Speaker}/{c.ClaimedTurn}"))=="3/copper/8 6/fuchs/8","T08 offers");
        string before=chair.Save(), chairOffers=string.Join(" ",chair.Read().Actions);
        foreach(var (action,name,words) in new[]{
            ("ASK_ABOUT:fuchs:6","Fuchs","\"It was just the two of us in the Mess Hall 6 shifts back. Copper came at me.\""),
            ("ASK_ABOUT:copper:3","Copper","\"It was just the two of us in the Mess Hall 6 shifts back. Fuchs came at me.\"")})
        {
            var reply=Answer(ClassicSession.Resume(before),action);
            Require(reply.Number==11 && reply.Source==name && reply.Occurred==14 && reply.ClaimedTurn==8 &&
                reply.Caption==name+": "+words,"T08 "+reply.Caption);
        }
        Require(chairOffers.Contains("INTERROGATE:fuchs") && chairOffers.Contains("RELEASE:copper"),"ordinary offers");

        // Nothing but a current offer is accepted, and a refusal changes nothing. 1 and 2 have no date, 6 is Fuchs's and names Copper.
        foreach(string id in new[]{"ASK_ABOUT","ASK_ABOUT:","ASK_ABOUT:fuchs","ASK_ABOUT:6","ASK_ABOUT:fuchs:","ASK_ABOUT:copper:6",
            "ASK_ABOUT:fuchs:3","ASK_ABOUT:garry:6","ASK_ABOUT:macready:2","ASK_ABOUT:copper:2","ASK_ABOUT:childs:1","ASK_ABOUT:norris:1",
            "ASK_ABOUT:fuchs:99","ASK_ABOUT:fuchs:0","ASK_ABOUT:fuchs:-6","ASK_ABOUT:fuchs:06","ASK_ABOUT:fuchs:6 ","ASK_ABOUT:Fuchs:6",
            "ask_about:fuchs:6","ASK_ABOUT:fuchs:6:8"})
        {
            Refuse(chair,chair.Prepare(id),NotNow);
            var bare=Inside(chair).Snapshot(ReferenceTurn.Version);
            uint stream=bare.MainState, weather=bare.Weather;
            Require(!id.StartsWith("ASK_ABOUT:") || !bare.Step(id) &&
                bare.Turn==13 && bare.MainState==stream && bare.Weather==weather && Show(Seen(bare))==Show(chair.Read()),"reference spent a turn");
        }
        var ready=chair.Prepare("ASK_ABOUT:fuchs:6");
        Refuse(chair,new Command(ready.Tick-1,ready.Sequence,ready.Id,ready.Target),"That moment has passed.");
        Refuse(chair,new Command(ready.Tick,ready.Sequence+1,ready.Id,ready.Target),"That moment has passed.");
        Require(chair.TrySubmit(ready,out _),"confirmed offer");
        Refuse(chair,ready,"That moment has passed.");
        RefuseSave(before+" ASK_ABOUT:copper:6");
        // The same offer is gone once the speaker is out of reach, though the statement is still in his notes.
        var apart=Inside(ClassicSession.Resume(before)).Snapshot(ReferenceTurn.Version);
        Place(apart,7,57);
        Require(Seen(apart).Claims.Single().Speaker=="copper" && !apart.Step("ASK_ABOUT:fuchs:6") && apart.Turn==13,"out of reach");
        Require(new ClassicSession(1) is var classic && classic.TrySubmit(classic.Prepare("INTERROGATE:garry"),out _) &&
            classic.Read().Events.Any(e=>e.ClaimedTurn==0) && classic.Read().Claims.Count==0,"classic offer");
        Refuse(classic,classic.Prepare("ASK_ABOUT:garry:"+classic.Read().Events.First(e=>e.ClaimedTurn==0).Number),NotNow);

        // Second hearing. Garry reported that Norris was silent about T07. He refuses, and two other reports arrive on the same turn.
        chair=Waited(245,10);
        Require(string.Join(" ",chair.Read().Claims.Select(c=>$"{c.Event}/{c.Speaker}/{c.ClaimedTurn}"))=="8/garry/7","T07 offer");
        var silent=Answer(chair,"ASK_ABOUT:garry:8");
        Require(silent.Number==14 && silent.Caption=="Garry won't talk (2d6+1=6)." && chair.Read().Events.Count==16,"T07 refusal");
        var again=Answer(chair,"ASK_ABOUT:garry:8");
        Require(again.ReplyTo==8 && again.Source=="MacReady" && again.Number==17,"asked twice");
        // He answers the third time. Later the same turn he reports somebody else's silence about the same shift.
        again=Answer(chair,"ASK_ABOUT:garry:8");
        Require(again.Number==21 && again.ClaimedTurn==7 && again.Caption==
            "Garry: \"6 shifts back I was in the Rec Room, with MacReady and Norris. I asked Norris and got no answer.\"","T07 "+again.Caption);
        Require(chair.Read().Events.Last() is var rest && rest.Source=="Garry" && rest.ClaimedTurn==7 && rest.ReplyTo==null,"T07 other report");

        // Turn zero is a date. An answer can be asked about in turn, and tells the same story.
        var opening=ClassicSession.WithLivingCrew(1);
        Require(opening.TrySubmit(opening.Prepare("INTERROGATE:garry"),out _) && opening.Read().Claims.Single().ClaimedTurn==0,"turn zero offer");
        string link=opening.Read().Claims.Single().Action;
        for(int asked=0;asked<2;)
        {
            var reply=Answer(opening,link);
            if(reply.Source!="Garry") continue;
            Require(reply.ClaimedTurn==0 && reply.Caption.EndsWith("shifts back I was in the Rec Room, with MacReady. I've said so already.\""),"turn zero "+reply.Caption);
            link=$"ASK_ABOUT:garry:{reply.Number}";
            asked++;
        }

        StagedWitness();

        // Restored before every turn or played straight through, with every kind of question in between.
        var whole=ClassicSession.WithLivingCrew(5);
        var pieces=ClassicSession.WithLivingCrew(5);
        for(int n=0;whole.Read().Actions.Count>0;n++)
        {
            pieces=ClassicSession.Resume(pieces.Save());
            var claims=whole.Read().Claims;
            string action=claims.Count>0 && n%2==0?claims[n%claims.Count].Action:"WAIT";
            Require(whole.TrySubmit(whole.Prepare(action),out _) && pieces.TrySubmit(pieces.Prepare(action),out _) &&
                Show(whole.Read())==Show(pieces.Read()) && whole.Save()==pieces.Save(),"asked and resumed");
        }
        Require(whole.Save().Contains("ASK_ABOUT:") && whole.Read().Claims.Count==0,"asked nothing");
    }

    // Blair reports something to MacReady on turn 4, who asks about it on turn 5. The stream is chosen so that Blair talks.
    static Perception Press(string kind,int target,int about,Action<ReferenceTurn> setup=null,int other=-1,bool thing=false)
    {
        for(uint stream=1;;stream++)
        {
            var state=Stage();
            Hidden<bool[]>(state,"infected")[2]=thing;
            // Where everyone was, on turns 0 to 4. Blair was in the Lab with Fuchs, MacReady and Garry in the Rec Room.
            var ledger=Hidden<List<(int,int[])>>(state,"whereabouts");
            ledger.Clear();
            for(int t=0;t<=4;t++) ledger.Add((t,new[]{5,9,6,5,-2,-2,-2,6}));
            SetTurn(state,4);
            setup?.Invoke(state);
            Place(state,2,148);
            Run(state,"Learn",2,kind,target,about,6,-1,other);
            Run(state,"Confer");
            Run(state,"Discover",0);
            var offer=Seen(state).Claims.Single(c=>c.Speaker=="blair");
            Require(offer.ClaimedTurn==about,"staged offer");
            Hidden<Stream32>(state,"main").State=stream;
            var before=Seen(state);
            Require(state.Step(offer.Action),"staged question");
            var reply=CheckReply(before,Seen(state),offer);
            CheckClaims(new[]{reply});
            if(reply.Source=="Blair") return reply;
        }
    }
    static object Statement(int speaker,int about,int room,params int[] with)
    {
        object said=Activator.CreateInstance(typeof(ReferenceTurn).GetNestedType("Statement",BindingFlags.NonPublic));
        foreach(var (field,value) in new (string,object)[]{("Turn",4),("Speaker",speaker),("About",about),("Room",room),("Companions",with),("Text","\"words\"")})
            said.GetType().GetField(field).SetValue(said,value);
        return said;
    }
    static void Overheard(ReferenceTurn state,object said)
    {
        var heard=(System.Collections.IList)typeof(ReferenceTurn).GetField("heard",Private).GetValue(state);
        heard.Add(Activator.CreateInstance(heard.GetType().GetGenericArguments()[0],said,1<<2));
    }
    static void StagedWitness()
    {
        void Says(Perception reply,string words)=>Require(reply.Caption=="Blair: \""+words+"\"","staged reply "+reply.Caption);
        foreach(int about in new[]{0,3})
        {
            string when=5-about+" shifts back";
            Says(Press("SAW_VENT",7,about),when+" I was in the Lab, with Fuchs. I saw Fuchs myself.");
            Says(Press("NOT_THERE",3,about),when+" I was in the Lab, with Fuchs. I heard what Garry said, and it isn't true.");
            Says(Press("SILENT",3,about),when+" I was in the Lab, with Fuchs. I asked Garry and got no answer. I don't know where Garry was.");
            Says(Press("AMBUSH",7,about),"It was just the two of us in the Lab "+when+". Fuchs came at me.");
            // Known only from what two people said aloud, so both are named.
            Says(Press("DISPUTE",3,about,s=>{ Overheard(s,Statement(1,about,9)); Overheard(s,Statement(3,about,6)); },1),
                "I only know what I heard about "+when+". Garry said the Lab. Childs said the Generator. I can't tell you which is true.");
            Says(Press("TWO_STORIES",3,about,s=>{ Overheard(s,Statement(3,about,1)); Overheard(s,Statement(3,about,6)); }),
                "I only know what I heard about "+when+". Garry said the Lab. Garry also said the Mess Hall. I can't tell you which is true.");
            // Something Childs said near Blair, which MacReady did not hear.
            Says(Press("SAW_VENT",7,about,s=>Overheard(s,Statement(1,about,9))),
                when+" I was in the Lab, with Fuchs. I saw Fuchs myself. I heard Childs say they were in the Generator.");
        }

        // Who saw the missing person, and who passed it on.
        const int Self=-2, Posted=-3;
        Perception Lose(int teller,int origin,bool thing=false)=>Press("MISSING",1,3,
            s=>
        {
            // One Thing would not report another missing.
            Hidden<bool[]>(s,"infected")[1]=false;
            Hidden<(int,int)[,]>(s,"metFrom")[2,1]=(teller,origin);
        },-1,thing);
        Says(Lose(Self,Self),"I saw Childs in the Lab 2 shifts back. I haven't seen them since.");
        Says(Lose(3,3),"I didn't see it. Garry told me Childs was in the Lab 2 shifts back.");
        Says(Lose(3,7),"I didn't see it. Garry told me Fuchs saw Childs in the Lab 2 shifts back.");
        Says(Lose(Posted,Posted),"I never saw Childs there. The Lab is just where Childs was working 2 shifts back.");
        // Word of mouth in play: Garry saw Fuchs, tells Blair, and Blair remembers who said so.
        var state=Lost();
        Hidden<(int,int)[,]>(state,"met")[3,7]=(357,10);
        Hidden<(int,int)[,]>(state,"metFrom")[3,7]=(1,1);
        Require(Looks(state) && Hidden<(int,int)[,]>(state,"metFrom")[2,7]==(3,1),"lost the source");
        Hidden<(int,int)[,]>(state,"metFrom")[3,7]=(Self,Self);
        Hidden<(int,int)[,]>(state,"met")[3,7]=(357,11);
        Require(Looks(state) && Hidden<(int,int)[,]>(state,"metFrom")[2,7]==(3,3),"lost the witness");

        // Too long ago for anyone to remember, and never spoken of since.
        var blank=Press("SAW_VENT",7,1,s=>Hidden<List<(int,int[])>>(s,"whereabouts").RemoveRange(0,3));
        Says(blank,"It's too long ago. I couldn't tell you any more than I did.");
        Require(blank.ClaimedTurn==null,"blank date");

        // A Thing's account, report or gossip reads the same as anyone else's. It keeps to a story once told.
        foreach(string kind in new[]{"AMBUSH","NOT_THERE"})
            Require(Show(Press(kind,3,2))==Show(Press(kind,3,2,null,-1,true)),"a truth flag showed in "+kind);
        Require(Show(Lose(3,7))==Show(Lose(3,7,true)),"a truth flag showed in gossip");
        Says(Press("SAW_VENT",3,2,s=>Overheard(s,Statement(2,2,1)),-1,true),"3 shifts back I was in the Mess Hall, by myself. I saw Garry myself.");

        // Whoever is infected, frightened or nursing a secret, the offers, the refusals and any repeated story are the same.
        int repeated=0;
        for(uint seed=300;seed<330;seed++)
        {
            var session=ClassicSession.WithLivingCrew(seed,30);
            while(session.Read().Actions.Count>0)
            {
                foreach(var offer in session.Read().Claims)
                {
                    var said=session.Read().Events.Single(e=>e.Number==offer.Event);
                    if(!said.Caption.Contains(" I was ") && !said.Caption.Contains(" came at me in ")) continue;
                    var copies=new[]{0,1}.Select(_=>Inside(session).Snapshot(ReferenceTurn.Version)).ToArray();
                    int who=Array.IndexOf(Crew,offer.Speaker);
                    Hidden<bool[]>(copies[1],"infected")[who]=!Hidden<bool[]>(copies[1],"infected")[who];
                    for(int j=0;j<8;j++) Hidden<int[,]>(copies[1],"trust")[who,j]=77;
                    Hidden<IEnumerable<(int,int)>>(copies[1],"acts").GetType().GetMethod("Clear").Invoke(Hidden<object>(copies[1],"acts"),null);
                    var replies=copies.Select(c=>{ Require(c.Step(offer.Action),"twin"); return Seen(c).Events.Single(e=>e.ReplyTo==offer.Event &&
                        e.Number>session.Read().Events.Count); }).ToArray();
                    Require(Show(replies[0])==Show(replies[1]),"hidden state changed a reply");
                    repeated++;
                }
                string question=session.Read().Actions.FirstOrDefault(a=>a.StartsWith("INTERROGATE:"));
                Require(session.TrySubmit(session.Prepare(session.Tick%3==0 && question!=null?question:"WAIT"),out _),"twin watch");
            }
        }
        Require(repeated>200,"twins sampled "+repeated);
        Console.WriteLine($"PASS witness questions, both hearings and {repeated} replies from hidden-state twins");
    }
}
