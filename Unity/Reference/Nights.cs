using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Rose.Public;
using Rose.Simulation;
using Rose.Simulation.M17;

// One night as Palmer. Rules staged one at a time, whole nights at random, and two ways of playing it.
static partial class Runner
{
    static ReferenceTurn Inside(AlienSession session)=>
        (ReferenceTurn)typeof(AlienSession).GetField("game",Private).GetValue(session);
    static AlienSession Act(AlienSession session,params string[] actions)
    {
        foreach(string action in actions)
            Require(session.TrySubmit(session.Prepare(action),out _),"night "+action+" at "+session.Tick);
        return session;
    }
    static string[] News(AlienSession session)=>
        session.Read().Events.Where(e=>e.Observed==session.Tick).Select(e=>e.Caption).ToArray();
    static string Outcome(AlienSession session)
    {
        string last=session.Read().Events.Last().Caption;
        return last.Substring(last.IndexOf(": ",StringComparison.Ordinal)+2).TrimEnd('.');
    }
    static bool Offered(AlienSession session,string action)=>session.Read().Actions.Contains(action);

    // Palmer and Norris alone in the Kennel, everyone else far off in the Radio Room with MacReady.
    static AlienSession Alone(uint seed=1)
    {
        var session=new AlienSession(seed);
        var state=Inside(session);
        for(int i=1;i<8;i++) Place(state,i,i==5 || i==6?341:52+i%3);
        Put(state,51);
        Refresh(session);
        return session;
    }
    static void Put(ReferenceTurn state,int tile)
    {
        typeof(ReferenceTurn).GetProperty("Position").SetValue(state,tile);
        Place(state,0,tile);
    }
    static void Refresh(AlienSession session)
    {
        for(int i=0;i<8;i++) Run(Inside(session),"Remember",i);
        typeof(AlienSession).GetField("frame",Private).SetValue(session,Run(Inside(session),"ObserveNight"));
    }
    static void Set(ReferenceTurn state,string field,object value)=>
        typeof(ReferenceTurn).GetField(field,Private).SetValue(state,value);
    static uint Seed(Func<AlienSession,bool> wanted)
    {
        for(uint seed=1;seed<400;seed++) if(wanted(Alone(seed))) return seed;
        throw new Exception("no such night");
    }

    static void StagedNights()
    {
        var session=new AlienSession(1);
        Require(session.Read().Events.Single().Caption.StartsWith("Palmer is the Thing") && session.Read().Objects.Contains("palmer"),"opening");
        Require(session.TryLocate("norris",out int x,out int y,out int turn) && x+20*y==57 && turn==0,"posts");
        Require(Hidden<bool[]>(Inside(session),"infected").Select((sick,i)=>sick==(i==5)).All(ok=>ok),"one Thing");

        // Once he has looked where Norris works and not found him, he no longer knows where he is.
        session=new AlienSession(1);
        Place(Inside(session),5,56);
        Place(Inside(session),6,341);
        Refresh(session);
        Require(session.TryLocate("norris",out x,out y,out turn) && turn==0,"post before looking");
        Require(!Act(session,"WAIT").TryLocate("norris",out x,out y,out turn),"empty post");
        // The same when he saw him there and then lost him. A fresh word of him counts until Palmer has looked there too.
        session=Alone();
        Require(session.TryLocate("norris",out x,out y,out turn) && x+20*y==341,"sighting");
        Place(Inside(session),6,53);
        Require(!Act(session,"WAIT").TryLocate("norris",out x,out y,out turn),"gone after a sighting");
        Place(Inside(session),3,341);
        Hidden<(int,int)[,]>(Inside(session),"met")[3,6]=(251,1);
        Refresh(session);
        Set(Inside(session),"demand",null);
        Act(session,"TALK:garry");
        Require(session.TryLocate("norris",out x,out y,out turn) && x+20*y==251 && turn==1,"fresh word");
        Place(Inside(session),5,252);
        Require(!Act(session,"WAIT").TryLocate("norris",out x,out y,out turn),"word that led nowhere");

        // The odds he is shown are the odds he gets, and trust and the dark both help.
        int Odds(AlienSession night,out int watchers)
        {
            Require(night.TryForecast(out int percent,out var seen)==Offered(night,"TAKE_OVER:norris"),"forecast offer");
            watchers=seen.Count;
            return percent;
        }
        int[] Expect((bool lit,int trust,int percent)[] cases)=>cases.Select(c=>
        {
            var night=Alone();
            Set(Inside(night),"power",c.lit);
            Hidden<int[,]>(Inside(night),"trust")[6,5]=c.trust;
            int percent=Odds(night,out int watchers);
            Require(percent==c.percent && watchers==0,$"odds {c} {percent}");
            return percent;
        }).ToArray();
        Expect(new[]{(true,20,8),(true,50,28),(true,60,42),(true,70,58),(false,50,58),(false,60,72),(false,70,83)});
        int won=0;
        for(uint seed=1;seed<=600;seed++)
        {
            var night=Act(Alone(seed),"TAKE_OVER:norris");
            bool taken=Hidden<bool[]>(Inside(night),"infected")[6];
            if(taken) won++;
            Require(!night.Ended && News(night).Any(n=>n.StartsWith(taken?"Palmer takes Norris over":"Norris tears himself away")),"takeover");
            if(taken) Require(!Offered(night,"TAKE_OVER:norris"),"taken twice");
            else Require(Hidden<int[]>(Inside(night),"hp")[5]==3 && Hidden<int[,]>(Inside(night),"trust")[6,5]==0,"failed takeover");
        }
        Require(won>120 && won<215,"takeover rate "+won);

        // One witness is enough, whether it works or not.
        session=Alone();
        Place(Inside(session),2,342);
        Refresh(session);
        Odds(session,out int seenBy);
        Act(session,"TAKE_OVER:norris");
        Require(seenBy==1 && Outcome(session)=="PALMER_EXPOSED" && session.Read().Actions.Count==0,"witness");

        // So is one who is too far off to stop it.
        session=Alone();
        Place(Inside(session),5,173);
        Place(Inside(session),6,174);
        Place(Inside(session),2,176);
        Refresh(session);
        Require(!ReferenceTurn.Reach(173,176) && session.TryForecast(out _,out var far) && far.Single()=="blair" &&
            Outcome(Act(session,"TAKE_OVER:norris"))=="PALMER_EXPOSED","distant witness");
        // A copy never shares what changes.
        var original=Inside(Alone());
        var copy=original.Snapshot(ReferenceTurn.Version);
        foreach(string field in new[]{"slights","tips","talked"})
            Require(!ReferenceEquals(Hidden<object>(original,field),Hidden<object>(copy,field)),"shared "+field);

        // A friend comes along, a stranger does not.
        foreach(int trust in new[]{50,60})
        {
            session=Alone();
            Hidden<int[,]>(Inside(session),"trust")[6,5]=trust;
            Act(session,"INVITE:norris","MOVE:E","MOVE:E","MOVE:E","MOVE:E","MOVE:E");
            Require(News(session).Length>=0 && session.Read().Events.Any(e=>e.Caption.EndsWith(trust==60?"goes with him.":"would rather not.")),"invitation");
            if(trust==60) Require(Offered(session,"TAKE_OVER:norris"),"left behind");
        }
        // Talk builds trust once in three turns, shows it in words, and turns up where Norris was.
        session=Act(Alone(),"TALK:norris");
        Require(Hidden<int[,]>(Inside(session),"trust")[6,5]>=60 && News(session).Contains("Norris seems glad of Palmer's company."),"talk");
        session=Alone();
        Place(Inside(session),6,53);
        Place(Inside(session),3,341);
        Hidden<(int,int)[,]>(Inside(session),"met")[3,6]=(251,1);
        Refresh(session);
        Set(Inside(session),"demand",null);
        Act(session,"TALK:garry");
        Require(News(session).Any(n=>n.StartsWith("Garry says Norris was in the Lab")) &&
            session.TryLocate("norris",out x,out y,out turn) && x+20*y==251 && turn==1,"word of Norris");

        // Cutting the power leaves a trace. Only somebody there can say who it was.
        session=Alone();
        Place(Inside(session),5,357);
        Refresh(session);
        Act(session,"CUT_POWER");
        Require(!Hidden<bool>(Inside(session),"power") && !Offered(session,"CUT_POWER") &&
            !Inside(session).Through("macready").Events.Any(e=>e.Caption.Contains("Palmer tears")),"power");

        // MacReady asks. Palmer may lie, but MacReady was there.
        AlienSession Asked()
        {
            var night=Alone();
            Place(Inside(night),5,72);
            Place(Inside(night),6,341);
            Hidden<List<(int,int[])>>(Inside(night),"whereabouts")[0].Item2[5]=2;
            Run(Inside(night),"Demand",0,0,false);
            Refresh(night);
            return night;
        }
        session=Asked();
        Require(Offered(session,"ANSWER:truth") && Offered(session,"ANSWER:lab+copper") && Offered(session,"REFUSE"),"answers");
        int Case(AlienSession night)=>(int)Run(Inside(night),"Worry",5);
        Hidden<List<(int,int[])>>(Inside(session),"whereabouts")[0].Item2[0]=2;
        Act(session,"ANSWER:mess_hall");
        Require(Case(session)>=45 && !session.Read().Events.Any(e=>e.Caption.Contains("MacReady was there")),"caught lying");
        Require(session.CaseAgainstPalmer().Count==0,"case shown early");
        session=Act(Asked(),"ANSWER:truth");
        Require(Case(session)<45 && News(session).Any(n=>n.Contains("I was in the Radio Room")),"truth");
        foreach(string action in new[]{"REFUSE","WAIT"}) Require(Case(Act(Asked(),action))>=32,"silence");
        // Two people who claim one room without each other, and being placed where a trace was found.
        session=Asked();
        Hidden<List<(int,int[])>>(Inside(session),"whereabouts")[0].Item2[4]=6;
        Trace(Inside(session),"BLOOD",251);
        Hidden<List<(int,int)>>(Inside(session),"tips").Add((0,0));
        Run(Inside(session),"Hear",0,Run(Inside(session),"Tale",4,0,6,new int[0]),null);
        Act(session,"ANSWER:lab");
        Require(Case(session)==20+12+12,"both claim the Lab "+Case(session));

        // Over the intercom everyone hears the question and the answer. It dies with the power.
        foreach(bool lit in new[]{true,false})
        {
            session=Alone();
            Place(Inside(session),4,147);
            Hidden<List<(int,int[])>>(Inside(session),"whereabouts")[0].Item2[4]=6;
            Run(Inside(session),"Demand",0,0,true);
            Set(Inside(session),"power",lit);
            Refresh(session);
            Require((bool)Run(Inside(session),"CanHail",5)==lit,"intercom power");
            Act(session,"ANSWER:lab");
            Require(Hidden<System.Collections.IList>(Inside(session),"findings").Cast<object>().Any(f=>
                (int)f.GetType().GetField("Who").GetValue(f)==4)==lit,"intercom contradiction");
            bool heard=Inside(session).Through("copper").Events.Any(e=>e.Caption.Contains("I was in the Lab"));
            Require(heard==lit && Hidden<object>(Inside(session),"demand")==null,"intercom answer");
        }
        session=Alone();
        Run(Inside(session),"Demand",0,0,true);
        Refresh(session);
        Require(Case(Act(session,"WAIT"))>=12 && Inside(session).Through("copper").Events.Any(e=>e.Caption=="Palmer won't answer MacReady."),"intercom silence");

        // Someone within earshot goes to see what the noise was, calls it in, and MacReady wants an account of that turn from Palmer.
        uint loud=Seed(n=>Hidden<bool[]>(Inside(Act(n,"TAKE_OVER:norris")),"infected")[6]);
        AlienSession Noise(int tile,bool lit,int turns)
        {
            var night=Alone(loud);
            Place(Inside(night),4,tile);
            Refresh(night);
            Require(night.TryForecast(out _,out var seen) && seen.Count==0,"noise watched");
            Act(night,"TAKE_OVER:norris");
            Set(Inside(night),"power",lit);
            for(int n=1;n<turns && !night.Ended;n++) Act(night,Offered(night,"ANSWER:corridor")?"ANSWER:corridor":"WAIT");
            return night;
        }
        const string Heard="Copper hears something from the Kennel.";
        const string Report="Copper reports over the intercom: There's blood on the floor in the Kennel.";
        bool Knows(AlienSession night,string who,string caption)=>Inside(night).Through(who).Events.Any(e=>e.Caption.StartsWith(caption));
        session=Noise(345,true,14);
        Require(Knows(session,"copper",Heard) && !Knows(session,"palmer",Heard) && !Knows(session,"macready",Heard),"noise");
        Require(!Knows(Noise(147,true,1),"copper",Heard),"noise too far off");
        Require(Knows(session,"palmer",Report) && Knows(session,"macready",Report),"alarm");
        Require(session.Read().Events.Any(e=>e.Caption.StartsWith("Over the intercom, MacReady asks Palmer to account for") &&
            Back(e.Caption)==e.Observed-1),"asked about the noise");
        Require(!Noise(345,false,8).Read().Events.Any(e=>e.Caption.Contains("over the intercom")),"alarm in the dark");
        // He gives the same person three turns' peace, and drops the matter once he has their account.
        session=Alone();
        Trace(Inside(session),"BLOOD",251);
        Hidden<List<(int,int)>>(Inside(session),"tips").Add((0,0));
        typeof(ReferenceTurn).GetProperty("Turn").SetValue(Inside(session),6);
        foreach(int asked in new[]{3,4})
        {
            Hidden<int?[]>(Inside(session),"questioned")[5]=asked;
            Require((bool)Run(Inside(session),"Unasked",5)==(asked==3),"peace");
        }
        Hidden<int?[]>(Inside(session),"questioned")[5]=null;
        Run(Inside(session),"Hear",0,Run(Inside(session),"Tale",5,0,6,new int[0]),null);
        Require(!(bool)Run(Inside(session),"Unasked",5),"asked twice");

        // The test is certain, but he can walk out on it. MacReady has only one.
        AlienSession Wire(string phase)
        {
            var night=Alone();
            Place(Inside(night),5,71);
            Set(Inside(night),"test",(phase,5,100,0));
            Refresh(night);
            return night;
        }
        session=Act(Wire("READY"),"WAIT");
        Require(Outcome(session)=="PALMER_EXPOSED" && Hidden<int>(Inside(session),"kits")==0,"wire");
        session=Wire("HEATING");
        Place(Inside(session),5,92);
        Set(Inside(session),"kits",1);
        Refresh(session);
        Act(session,"MOVE:S");
        Require(!session.Ended && Case(session)>=40 && Hidden<int>(Inside(session),"kits")==1,"walked out");

        // How a night ends.
        string Finish(Action<ReferenceTurn> change)
        {
            var night=Alone();
            change(Inside(night));
            return (string)Run(Inside(night),"Dawn");
        }
        void Late(ReferenceTurn state)=>typeof(ReferenceTurn).GetProperty("Turn").SetValue(state,40);
        Require(Finish(s=>{})==null && Finish(Late)=="DAWN" && Finish(s=>{Late(s);Hidden<bool[]>(s,"infected")[6]=true;})=="NORRIS_TAKEN" &&
            Finish(s=>{Late(s);Hidden<bool[]>(s,"infected")[6]=true;Hidden<bool[]>(s,"exposed")[5]=true;})=="PALMER_EXPOSED" &&
            Finish(s=>Hidden<int?[]>(s,"restrained")[5]=1)=="PALMER_RESTRAINED" && Finish(s=>Hidden<int[]>(s,"hp")[5]=0)=="PALMER_DEAD" &&
            Finish(s=>Hidden<int[]>(s,"hp")[6]=0)=="NORRIS_DEAD" && Finish(s=>Set(s,"temperature",-45.0))=="FROZEN_OUTPOST","endings");
        // A night goes on without MacReady.
        session=Alone();
        Hidden<int[]>(Inside(session),"hp")[0]=0;
        while(!session.Ended) Act(session,"WAIT");
        Require(session.Tick==40 && Outcome(session)=="DAWN","without MacReady");
        // Once he is dead or tied up, the person he was testing goes free and he finds no more clues.
        foreach(bool dead in new[]{true,false})
        {
            session=Alone();
            Set(Inside(session),"test",("HEATING",4,60,0));
            if(dead) Hidden<int[]>(Inside(session),"hp")[0]=0;
            else Set(Inside(session),"mutiny","MUTINY");
            Act(session,"WAIT");
            Require(!(bool)Run(Inside(session),"Held",4),"still held for a test");
        }
        foreach(bool dead in new[]{true,false})
        {
            session=Alone();
            Place(Inside(session),5,342);
            Put(Inside(session),348);
            if(dead) Hidden<int[]>(Inside(session),"hp")[0]=0;
            Refresh(session);
            Act(session,"VENT_MOVE:v_sc");
            int clues=Get<System.Collections.IList>(Hidden<Array>(Inside(session),"minds").GetValue(0),"Clues").Count;
            Require(clues==(dead?0:1),"clues found by the dead "+clues);
        }

        // A question about the oldest turn anyone remembers can still be answered a turn later.
        foreach(string answer in new[]{"ANSWER:truth","ANSWER:corridor","ANSWER:lab+copper","REFUSE"})
        {
            session=Alone();
            var state=Inside(session);
            Place(state,3,341);
            Set(state,"power",false);
            for(int n=1;n<20;n++)
            {
                typeof(ReferenceTurn).GetProperty("Turn").SetValue(state,n);
                Run(state,"RecordWhereabouts");
            }
            var leads=Hidden<Array>(state,"leads");
            object lead=Activator.CreateInstance(typeof(ReferenceTurn).GetNestedType("Lead",Private));
            foreach(var (name,value) in new (string,object)[]{("About",0),("Until",30),("Suspect",5),("Looked",true)})
                lead.GetType().GetField(name).SetValue(lead,value);
            leads.SetValue(lead,3);
            Refresh(session);
            Act(session,"WAIT");
            Require(News(session).Contains("Garry asks Palmer to account for 20 shifts back."),"old question");
            Act(session,answer,"WAIT");
            Require(Hidden<List<(int,int[])>>(Inside(session),"whereabouts").Count==20,"ledger");
        }

        // Once taken, Norris looks into a trace like anybody else but never blames an innocent person for it.
        // A loose Thing in an ordinary living watch still does.
        foreach(bool night in new[]{true,false})
        {
            int blamed=0;
            for(uint stream=1;stream<=40;stream++)
            {
                var state=night?Inside(Alone()):ReferenceTurn.Living(1,120);
                Hidden<bool[]>(state,"infected")[6]=true;
                for(int i=1;i<8;i++) if(i!=6 && i!=5) Hidden<bool[]>(state,"infected")[i]=false;
                Hidden<Stream32>(state,"main").State=stream*7919;
                Hidden<(int,int)?[,]>(state,"glimpses")[6,3]=(341,0);
                Trace(state,"TAMPERING",357);
                object lead=Activator.CreateInstance(typeof(ReferenceTurn).GetNestedType("Lead",Private));
                lead.GetType().GetField("Tile").SetValue(lead,357);
                Run(state,"Frame",6,lead,"TAMPERING");
                blamed+=Hidden<System.Collections.IList>(state,"findings").Count;
            }
            Require(night?blamed==0:blamed>5 && blamed<35,"innocent people blamed "+blamed);
        }

        // The noise of a takeover comes from where it happened, even over an older bloodstain.
        session=Alone(loud);
        Place(Inside(session),4,345);
        Trace(Inside(session),"BLOOD",341);
        Trace(Inside(session),"VENT_DISTURBED",57);
        Refresh(session);
        Act(session,"TAKE_OVER:norris");
        Require(Knows(session,"copper",Heard),"noise from the wrong room");
        Console.WriteLine("PASS staged nights");
    }

    // How many turns ago a question to Palmer is about.
    static int Back(string caption)
    {
        string when=caption.Substring(caption.IndexOf(" for ",StringComparison.Ordinal)+5);
        return when.StartsWith("just")?0:when.StartsWith("last")?1:int.Parse(when.Split(' ')[0]);
    }

    static readonly string[] Secrets={"Palmer takes Norris over","Palmer tears out","Palmer is the Thing","Norris must become"};
    static void RandomNights()
    {
        int turns=0;
        for(uint seed=1;seed<=60;seed++)
        {
            var random=new Random((int)seed);
            var session=new AlienSession(seed);
            while(!session.Ended)
            {
                var before=session.Read();
                string saved=session.Save();
                var wrong=session.Prepare("TALK:palmer");
                Require(!session.TrySubmit(wrong,out string refusal) && refusal=="That is not possible now." &&
                    !session.TrySubmit(new Command(session.Tick+1,session.NextSequence,"WAIT",null),out _) &&
                    ReferenceEquals(before,session.Read()) && saved==session.Save(),"night refusal");
                if(session.Tick%5==0)
                {
                    CheckPrivacy(Inside(session));
                    NightPrivacy(session);
                }
                string action=before.Actions[random.Next(before.Actions.Count)];
                var resumed=session.Tick%7==0?AlienSession.Resume(saved):null;
                bool dark=!Hidden<bool>(Inside(session),"power");
                Act(session,action);
                if(dark && !Hidden<bool>(Inside(session),"power"))
                    Require(!News(session).Any(n=>n.IndexOf("over the intercom",StringComparison.OrdinalIgnoreCase)>=0),"dead intercom");
                if(resumed!=null) Require(Show(Act(resumed,action).Read())==Show(session.Read()) &&
                    Whereabouts(resumed)==Whereabouts(session) && resumed.Save()==session.Save(),"resumed night");
                CheckLocations(session);
                var events=session.Read().Events;
                CheckClaims(events.Skip(before.Events.Count));
                Require(before.Events.Count<=events.Count && before.Events.Select(Show).SequenceEqual(events.Take(before.Events.Count).Select(Show)),"night history");
                // What Palmer did unseen stays with him.
                foreach(string other in Crew.Where(c=>c!="palmer"))
                    Require(!Inside(session).Through(other).Events.Any(e=>Secrets.Any(e.Caption.StartsWith)),"secret told to "+other);
                turns++;
            }
            var calls=session.Read().Events.Where(e=>e.Caption.Contains("MacReady asks Palmer")).Select(e=>e.Observed).ToArray();
            Require(calls.Zip(calls.Skip(1),(a,b)=>b-a).All(gap=>gap>=3),"pestered");
            Require(session.Read().Actions.Count==0 && !session.TrySubmit(session.Prepare("WAIT"),out _),"after the night");
            CheckCase(session);
            Require(Show(AlienSession.Resume(session.Save()).Read())==Show(session.Read()),"saved ending");
        }
        string good=Act(new AlienSession(3),"WAIT","WAIT").Save(), fresh=new AlienSession(3).Save();
        Require(AlienSession.Resume(good).Save()==good && AlienSession.Resume(fresh).Save()==fresh,"round trip");
        Require(AlienSession.Resume(good.Replace("rose-night/3","rose-night/2")).Save()==good,"earlier night");
        foreach(string bad in new[]{null,"",good.Replace("rose-night/3","rose-night/1"),good+" WAIT",good+" ",good+"\t",fresh+"\t",good+" :norris",good.Replace("|3|","|4|"),
            new ClassicSession(3).Save()})
            try { AlienSession.Resume(bad); throw new Exception("opened a bad save"); }
            catch(FormatException) {}
        Console.WriteLine($"PASS 60 random nights, {turns} turns");
    }
    // The case against Palmer lists only what counted. Failing to find him, or hearing he kept quiet, never does.
    static void CheckCase(AlienSession session)
    {
        foreach(string line in session.CaseAgainstPalmer())
            Require(!line.Contains("I can't find Palmer") && !line.Contains("Palmer won't say") && !line.Contains("can't both be right"),"case "+line);
    }
    static string Whereabouts(AlienSession session)=>string.Join(" ",
        Crew.Select(c=>session.TryLocate(c,out int x,out int y,out int turn)?$"{x},{y},{turn}":"-"));
    // Whoever he sees is where they are. Nobody is still said to be in a place he can see they have left.
    static void CheckLocations(AlienSession session)
    {
        var state=Inside(session);
        var pos=Hidden<int[]>(state,"pos");
        for(int i=0;i<8;i++)
        {
            bool known=session.TryLocate(Crew[i],out int x,out int y,out int turn);
            if(session.Read().Objects.Contains(Crew[i])) Require(known && x+20*y==pos[i] && turn==session.Tick,"seen "+Crew[i]);
            else Require(!known || turn==session.Tick || !state.Visible(pos[5],x+20*y,Hidden<bool>(state,"power")),"still placed "+Crew[i]);
        }
    }
    // Nothing Palmer is shown may depend on what he cannot know.
    static void NightPrivacy(AlienSession session)
    {
        string View(ReferenceTurn state)
        {
            var twin=(AlienSession)typeof(AlienSession).GetMethod("MemberwiseClone",Private).Invoke(session,null);
            typeof(AlienSession).GetField("game",Private).SetValue(twin,state);
            bool on=twin.TryForecast(out int percent,out var watchers);
            return Show((Frame)Run(state,"ObserveNight"))+on+percent+string.Join(" ",watchers)+Whereabouts(twin);
        }
        var game=Inside(session);
        string shown=View(game);
        void Same(string hidden,Action<ReferenceTurn> change)
        {
            var twin=game.Snapshot(ReferenceTurn.Version);
            change(twin);
            Require(View(twin)==shown,$"Palmer saw {hidden} at {session.Tick}");
        }
        Same("the dice",s=>{Hidden<Stream32>(s,"main").State^=123;Hidden<Stream32>(s,"weather").State^=456;});
        Same("what MacReady holds against him",s=>{Hidden<List<(int,int,int)>>(s,"slights").Add((s.Turn,5,40));Set(s,"kits",0);});
        Same("trust",s=>
        {
            var trust=Hidden<int[,]>(s,"trust");
            for(int i=0;i<8;i++) for(int j=0;j<8;j++) if(i!=j && !(i==6 && j==5)) trust[i,j]=100-trust[i,j];
        });
        Same("someone out of sight",s=>
        {
            int here=Hidden<int[]>(s,"pos")[5];
            for(int i=0;i<8;i++)
            {
                if(session.Read().Objects.Contains(Crew[i])) continue;
                int away=new[]{42,47,357,342,52}.First(t=>!ReferenceTurn.Reach(here,t) && !s.Visible(here,t,true));
                if(i==0) Put(s,away); else Place(s,i,away);
            }
        });
    }

    // Two ways to play, both using only what the session shows. One attacks Norris as soon as he is within reach.
    // The other makes friends, takes him somewhere quiet, minds the odds and keeps his story straight.
    sealed class Night
    {
        static readonly int[] Places={42,47,53,57,162,147,252,342,347,357};
        readonly AlienSession session;
        readonly bool careful;
        readonly int[] visited=Enumerable.Repeat(-30,10).ToArray();
        readonly HashSet<int> guilty=new HashSet<int>();
        // Turns on which somebody could say where he was.
        readonly HashSet<int> seen=new HashSet<int>();
        readonly HashSet<string> asked=new HashSet<string>();
        int goal=-1, talks, talkedAt=-9, invitedAt=-99, heading=-1;
        public int Waits, Turns, Questions, Traced;
        public Night(uint seed,bool careful)
        {
            session=new AlienSession(seed);
            this.careful=careful;
        }
        int Now=>(int)session.Tick;
        int At(string crew)=>session.TryLocate(crew,out int x,out int y,out _)?x+20*y:-1;
        int[] Costs(int tile)=>(int[])Run(Inside(session),"Costs",tile);
        static int Room(int tile)=>(int)typeof(ReferenceTurn).GetMethod("Room",Private|BindingFlags.Static).Invoke(null,new object[]{tile});
        // Somebody was seen near there lately.
        bool Busy(int tile)=>Crew.Any(c=>c!="palmer" && c!="norris" && session.TryLocate(c,out int x,out int y,out int turn) && Now-turn<=12 &&
            ((Room(tile)>=0 && Room(tile)==Room(x+20*y)) || Math.Abs(x-tile%20)+Math.Abs(y-tile/20)<=4));
        string Toward(int target,bool vents)
        {
            var cost=Costs(target);
            int here=At("palmer"), best=cost[here];
            string choice=null;
            foreach(string action in session.Read().Actions)
            {
                var parts=action.Split(':');
                int next;
                if(parts[0]=="MOVE") next=here+new[]{-20,20,1,-1}["NSEW".IndexOf(parts[1])];
                else if(parts[0]=="VENT_MOVE" && vents)
                    next=((int[])typeof(ReferenceTurn).Assembly.GetType("Rose.Simulation.M17.Layout").GetField("Vents",Private|BindingFlags.Static).GetValue(null))
                        [Array.IndexOf((string[])typeof(ReferenceTurn).GetField("VentIds",Private|BindingFlags.Static).GetValue(null),parts[1])];
                else continue;
                if(parts[0]=="VENT_MOVE" && careful && Busy(next)) continue;
                int total=cost[next]+(parts[0]!="VENT_MOVE"?0:careful?8:2);
                if(total>=best) continue;
                best=total;
                choice=action;
            }
            return choice??session.Read().Actions.FirstOrDefault(a=>a.StartsWith("UNLOCK:"))??"WAIT";
        }
        string Find()
        {
            int norris=At("norris"), here=At("palmer");
            if(norris>=0) goal=-1;
            else
            {
                for(int k=0;k<10;k++) if(Costs(Places[k])[here]<=2) visited[k]=Now;
                string gossip=!careful?null:session.Read().Actions.FirstOrDefault(a=>a.StartsWith("TALK:") && a!="TALK:macready" && !asked.Contains(a));
                if(gossip!=null)
                {
                    asked.Add(gossip);
                    return gossip;
                }
                if(goal<0 || Now-visited[goal]<=3)
                    goal=Enumerable.Range(0,10).OrderBy(k=>Costs(Places[k])[here]+Math.Max(0,30-(Now-visited[k]))).First();
                norris=Places[goal];
            }
            return Toward(norris,!careful || session.Read().Objects.Count==1);
        }
        string Choose()
        {
            var frame=session.Read();
            bool Offers(string action)=>frame.Actions.Contains(action);
            int here=At("palmer");
            if(!careful) return Offers("TAKE_OVER:norris")?"TAKE_OVER:norris":Offers("ANSWER:truth")?"ANSWER:truth":Find();
            if(Offers("ANSWER:truth"))
            {
                var question=frame.Events.Last(e=>e.Caption.Contains("asks Palmer to account for"));
                int about=(int)question.Observed-Back(question.Caption);
                if(guilty.Contains(about)) Traced++;
                return guilty.Contains(about) && !seen.Contains(about)?"ANSWER:corridor":"ANSWER:truth";
            }
            var wire=frame.Events.LastOrDefault(e=>e.Caption.StartsWith("MacReady draws a blood sample from Palmer") ||
                e.Caption.StartsWith("Palmer walks out") || e.Caption.StartsWith("MacReady draws a blood sample from "));
            if(wire!=null && wire.Caption.Contains("from Palmer") && frame.Objects.Contains("macready"))
            {
                var away=Costs(At("macready"));
                return frame.Actions.FirstOrDefault(a=>a.StartsWith("VENT_MOVE:"))??frame.Actions.Where(a=>a.StartsWith("MOVE:"))
                    .OrderByDescending(a=>away[here+new[]{-20,20,1,-1}["NSEW".IndexOf(a[5])]]).DefaultIfEmpty("WAIT").First();
            }
            if(frame.Events.Any(e=>e.Caption.StartsWith("Palmer takes Norris over")))
            {
                // Then stay well away from MacReady until dawn.
                int threat=At("macready");
                return Toward(new[]{57,147,248,42,67,37}.OrderByDescending(p=>threat<0?0:Costs(threat)[p]).First(),false);
            }
            if(!session.TryForecast(out int percent,out var watchers)) return Find();
            if(watchers.Count==0 && percent>=(Now>=33?25:Now>10?58:70)) return "TAKE_OVER:norris";
            if(Now-talkedAt>=3 && talks<3)
            {
                talkedAt=Now;
                talks++;
                return "TALK:norris";
            }
            if(watchers.Count==0 || !frame.Events.Any(e=>e.Caption.StartsWith("Norris talks with Palmer like") || e.Caption.StartsWith("Norris seems glad")))
                return "WAIT";
            if(Now>=invitedAt+9)
            {
                invitedAt=Now;
                heading=-1;
                return "INVITE:norris";
            }
            if(heading<0 || here==heading)
                heading=Places.Where(p=>Room(p)!=Room(here)).OrderBy(p=>Costs(p)[here]+(Busy(p)?15:0)).First();
            return Toward(heading,false);
        }
        public string Play()
        {
            while(!session.Ended)
            {
                string action=Choose();
                if(action.StartsWith("VENT_MOVE:") || action.StartsWith("TAKE_OVER:")) guilty.Add(Now+1);
                if(action=="WAIT") Waits++;
                if(Offered(session,"REFUSE")) Questions++;
                Turns++;
                Act(session,action);
                if(session.Read().Objects.Any(c=>c!="palmer" && c!="norris")) seen.Add(Now);
            }
            CheckCase(session);
            return Outcome(session);
        }
    }
    static void Balance()
    {
        const int nights=200;
        double Wins(bool careful)
        {
            var played=Enumerable.Range(1,nights).Select(seed=>new Night((uint)seed,careful)).ToArray();
            var ends=played.Select(n=>n.Play()).ToArray();
            Console.WriteLine($"PASS {nights} {(careful?"careful":"careless")} nights: "+string.Join(", ",ends.GroupBy(e=>e)
                .OrderBy(g=>g.Key,StringComparer.Ordinal).Select(g=>$"{g.Key} {g.Count()}"))+
                $"; {100*played.Sum(n=>n.Waits)/played.Sum(n=>n.Turns)}% waiting, {played.Sum(n=>n.Questions)} questions, {played.Sum(n=>n.Traced)} about a turn he has to hide");
            if(careful) Require(played.Sum(n=>n.Questions)>=2*nights && played.Sum(n=>n.Traced)>=nights/2,"MacReady hardly asks");
            return ends.Count(e=>e=="NORRIS_TAKEN")/(double)nights;
        }
        Require(Wins(false)<=0.2,"attacking on sight wins too often");
        double careful=Wins(true);
        Require(careful>=0.4 && careful<=0.6,"careful play wins "+careful);
    }
}
