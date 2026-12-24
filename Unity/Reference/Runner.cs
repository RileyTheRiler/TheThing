using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Rose.Public;
using Rose.Simulation;
using Rose.Simulation.M17;

static partial class Runner
{
    static int line;
    static StreamReader expected;
    static void Check(params object[] parts)
    {
        line++;
        var want=expected.ReadLine();
        var got=string.Join("|",parts);
        if (want!=got) throw new Exception($"row {line}: expected {want}, got {got}");
    }
    static string Mask(Func<int,bool> test) =>
        string.Concat(Enumerable.Range(0,400).Select(i=>test(i)?"1":"0"));

    static readonly System.Web.Script.Serialization.JavaScriptSerializer Json =
        new System.Web.Script.Serialization.JavaScriptSerializer();

    static ReferenceTurn Start(string header)
    {
        string[] fields=header.Split('|');
        if(fields.Length!=4 || fields[0]!=ReferenceTurn.Version ||
            !uint.TryParse(fields[1],out uint seed) || !int.TryParse(fields[2],out int limit) || limit<=0)
            throw new InvalidDataException("incompatible reference journal");
        if(int.TryParse(fields[3],out int tile) && tile>=0 && tile<400) return ReferenceTurn.StartingAt(seed,limit,tile);
        if(fields[3]=="classic") return ReferenceTurn.Classic(seed,limit);
        throw new InvalidDataException("unknown setup");
    }

    static ReferenceTurn Restore(string journal)
    {
        var lines=journal.Split('\n');
        var state=Start(lines[0]);
        foreach(string cmd in lines.Skip(1))
        {
            if(!System.Text.RegularExpressions.Regex.IsMatch(cmd,
                @"^([NSEW]|WAIT|CALL_RESCUE|FETCH_FUEL|REFUEL|REPAIR_GENERATOR|REPAIR_RADIO|BLOOD_TEST_HEAT|BLOOD_TEST_APPLY|(INTERROGATE|OBSERVE|BLOOD_TEST_START|ACCUSE|RELEASE|ATTACK):[a-z]+|VENT_MOVE:v_[a-z_]+|[a-z_]+/(OPEN|CLOSE|LOCK|UNLOCK))$"))
                throw new InvalidDataException("unknown input");
            state.Step(cmd);
        }
        return state;
    }

    // Only the isolated runner has access to hidden fields through reflection.
    const System.Reflection.BindingFlags Private=
        System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic;

    static void CheckPrivacy(ReferenceTurn state)
    {
        var twin=state.Snapshot(ReferenceTurn.Version);
        object Hidden(string field)=>typeof(ReferenceTurn).GetField(field,Private).GetValue(twin);
        var baseline=Json.Serialize(state.PublicFrame());
        string choice=state.ChooseForMacReady();
        void Same(string variant)
        {
            if(baseline!=Json.Serialize(twin.PublicFrame()))
                throw new Exception($"privacy {variant} at {state.Turn}");
            if(choice!=twin.ChooseForMacReady()) throw new Exception($"MacReady acted on hidden {variant} at {state.Turn}");
        }
        var infected=(bool[])Hidden("infected");
        var exposed=(bool[])Hidden("exposed");
        for(int i=1;i<infected.Length;i++) if(!exposed[i]) infected[i]=!infected[i];
        Same("infection");
        twin=state.Snapshot(ReferenceTurn.Version);
        ((Stream32)Hidden("main")).State^=123;
        ((Stream32)Hidden("weather")).State^=456;
        Same("streams");
        twin=state.Snapshot(ReferenceTurn.Version);
        // The crew's mood toward MacReady shows. What they think of each other does not.
        var trust=(int[,])Hidden("trust");
        for(int i=1;i<8;i++) for(int j=1;j<8;j++) if(i!=j) trust[i,j]=100-trust[i,j];
        Same("trust");
        twin=state.Snapshot(ReferenceTurn.Version);
        void Hide(string field,Func<object,object> change)
        {
            var member=typeof(ReferenceTurn).GetField(field,Private);
            member.SetValue(twin,change(member.GetValue(twin)));
        }
        // A gauge says nothing until MacReady is back in its room.
        string room=(string)Map(Map(Map(Json.DeserializeObject(baseline))["view"])["player"])["room"];
        if(room!="generator") Hide("fuel",x=>(int)x%90+1);
        if(room!="storage") Hide("drums",x=>((int)x+1)%4);
        if(room!="radio_room") Hide("radio",x=>!(bool)x);
        Same("unread gauges");
        twin=state.Snapshot(ReferenceTurn.Version);
        var health=(int[])Hidden("hp");
        var view=(System.Collections.Generic.Dictionary<string,object>)Json.DeserializeObject(baseline);
        var crew=(object[])((System.Collections.Generic.Dictionary<string,object>)view["view"])["crew"];
        for(int i=1;i<health.Length;i++)
            if(health[i]>0 && !(bool)((System.Collections.Generic.Dictionary<string,object>)crew[i])["inSight"])
                health[i]=health[i]==1?2:health[i]-1;
        Same("unseen health");
        // People he cannot see could be anywhere else out of sight.
        for(int i=1;i<health.Length;i++)
            if(health[i]>0 && !(bool)Map(crew[i])["inSight"])
                Hidden<int[]>(twin,"pos")[i]=new[]{42,47,357,342,52}.First(t=>!ReferenceTurn.Reach(state.Position,t) && !state.Visible(state.Position,t,true));
        Same("whereabouts");
    }

    static readonly string[] Crew={"macready","childs","blair","garry","copper","palmer","norris","fuchs"};

    static System.Collections.Generic.Dictionary<string,object> Map(object value)=>
        (System.Collections.Generic.Dictionary<string,object>)value;

    static T Hidden<T>(ReferenceTurn state,string field)=>
        (T)typeof(ReferenceTurn).GetField(field,Private).GetValue(state);

    static Dictionary<string,object>[] Log(ReferenceTurn state)=>
        ((object[])Map(Map(Json.DeserializeObject(Json.Serialize(state.PublicFrame())))["view"])["log"]).Select(Map).ToArray();

    // Everyone where they started, except Garry and Blair, who stand with MacReady. Only the ledger says where they were.
    static ReferenceTurn Interview(uint stream,int turn,bool infected,(int,int[])[] ledger)
    {
        var state=ReferenceTurn.Classic(1,120);
        typeof(ReferenceTurn).GetProperty("Turn").SetValue(state,turn);
        Hidden<Stream32>(state,"main").State=new Stream32(stream).State;
        foreach(int i in new[]{2,3})
        {
            Hidden<bool[]>(state,"infected")[i]=infected;
            Hidden<int[]>(state,"pos")[i]=state.Position;
        }
        Hidden<int[]>(state,"hp")[4]=0;
        var known=Hidden<List<(int,int[])>>(state,"whereabouts");
        known.Clear();
        known.AddRange(ledger);
        return state;
    }
    static string Ask(ReferenceTurn state,int i)
    {
        int before=Log(state).Length;
        if(!(bool)typeof(ReferenceTurn).GetMethod("QuestionCrew",Private).Invoke(state,new object[]{i,false}))
            throw new Exception("question refused");
        return string.Join("/",Log(state).Skip(before).Select(x=>x["type"]+"="+x["message"]));
    }

    static void Accusation(string row)
    {
        string[] f=row.Split('|');
        var state=ReferenceTurn.Classic(1,120);
        typeof(ReferenceTurn).GetProperty("Turn").SetValue(state,15);
        Hidden<Stream32>(state,"main").State=uint.Parse(f[0]);
        var crowd=new[]{2,3,4}.Take(f[4]=="1"?0:int.Parse(f[4])).ToList();
        if(f[4]=="1") crowd.Add(Array.IndexOf(Crew,f[5]));
        for(int i=1;i<8;i++) Hidden<int[]>(state,"pos")[i]=i==7 || crowd.Contains(i)?147:357;
        int slips=int.Parse(f[1]), breaths=int.Parse(f[2]);
        for(int i=0;i<slips+breaths;i++)
            Get<List<(int,int,string,string)>>(Hidden<Array>(state,"minds").GetValue(0),"Tells").Add((15,7,i<slips?"LINGUISTIC_SLIP":"BREATH_VAPOR",""));
        if(f[3]!="-") Hidden<(int,bool)?[]>(state,"results")[7]=(int.Parse(f[3]),false);
        if(!(bool)typeof(ReferenceTurn).GetMethod("Accuse",Private).Invoke(state,new object[]{7}))
            throw new Exception("accusation refused");
        var trust=Hidden<int[,]>(state,"trust");
        Check(string.Join("|",f.Take(6)),string.Join("/",Log(state).Select(x=>x["type"]+"="+x["message"])),
            string.Join("|",new[]{2,3,4,7}.Select(i=>trust[i,0]+"|"+(i==7?"-":trust[i,7].ToString()))),
            Hidden<int?[]>(state,"restrained")[7].HasValue?1:0,Hidden<int>(state,"paranoia"),state.MainState);
    }

    // MacReady playing himself. Two numbers and a reason, a watch that somebody else plays, or a Thing near a door.
    static void Choice(string row)
    {
        string[] f=row.Split('|');
        if(f.Length==4 && char.IsDigit(f[1][0]))
        {
            var state=ReferenceTurn.Classic(1,120);
            for(int i=1;i<7;i++) Hidden<int[]>(state,"hp")[i]=0;
            var doors=Hidden<string[]>(state,"doors");
            for(int d=0;d<doors.Length;d++) doors[d]="OPEN";
            typeof(ReferenceTurn).GetProperty("Position").SetValue(state,int.Parse(f[0]));
            Place(state,0,int.Parse(f[0]));
            Place(state,7,int.Parse(f[1]));
            Hidden<int[]>(state,"hp")[0]=int.Parse(f[2]);
            Hidden<bool[]>(state,"exposed")[7]=true;
            Run(state,"Remember",0);
            Check(f[0],f[1],f[2],state.ChooseForMacReady());
            return;
        }
        var game=ReferenceTurn.Classic(uint.Parse(f[0]),120);
        var chosen=new List<string>();
        foreach(string played in f.Length==4?new string[120]:f[1].Split(' '))
        {
            if(game.Ended) break;
            chosen.Add(Choose(game));
            game.Step(played??chosen.Last());
        }
        if(f.Length==4) Check(f[0],Hidden<string>(game,"ending"),game.MainState,string.Join(" ",chosen));
        else Check(f[0],f[1],string.Join(" ",chosen));
    }
    // Choosing changes nothing, and he only does what a player in his place could do.
    static string Choose(ReferenceTurn state)
    {
        string input=state.ChooseForMacReady();
        uint before=state.MainState;
        var offered=((IEnumerable<(string id,string target,string input)>)Run(state,"Choices")).Select(c=>c.input);
        Require(input==state.ChooseForMacReady() && before==state.MainState && offered.Contains(input),"choice "+input);
        return input;
    }

    static void Observation(string row)
    {
        string[] f=row.Split('|');
        var state=ReferenceTurn.Classic(1,1);
        T Hidden<T>(string field)=>(T)typeof(ReferenceTurn).GetField(field,Private).GetValue(state);
        int from=int.Parse(f[4]), i=Array.IndexOf(Crew,f[1]);
        Hidden<Stream32>("main").State=uint.Parse(f[0]);
        typeof(ReferenceTurn).GetField("temperature",Private).SetValue(state,
            double.Parse(f[6],System.Globalization.CultureInfo.InvariantCulture));
        typeof(ReferenceTurn).GetProperty("Position").SetValue(state,from);
        Hidden<int[]>("pos")[0]=from;
        if(i>0)
        {
            Hidden<int[]>("pos")[i]=int.Parse(f[5]);
            Hidden<bool[]>("infected")[i]=f[2]=="1";
            Hidden<bool[]>("exposed")[i]=f[3]=="exposed";
            if(f[3]=="dead") Hidden<int[]>("hp")[i]=0;
        }
        bool accepted=state.Step("OBSERVE:"+f[1]);
        var view=Map(Map(Json.DeserializeObject(Json.Serialize(state.PublicFrame())))["view"]);
        string score="-",tells="-",breaths="-";
        if(i>=0)
        {
            var seen=Map(((object[])view["crew"])[i]);
            score=seen["evidenceScore"].ToString();
            tells=string.Join("/",((object[])seen["tells"]).Select(Map).Select(t=>t["kind"]+"@"+t["turn"]+"="+t["detail"]));
            breaths=string.Join(",",(object[])seen["vaporClears"]);
        }
        string log=string.Join("/",((object[])view["log"]).Select(Map).Where(x=>(string)x["type"]!="GAME_END")
            .Select(x=>x["type"]+">"+x["subjectId"]+"="+x["message"]));
        Check(string.Join("|",f.Take(7)),accepted?1:0,score,tells,breaths,log,state.MainState);
    }

    static void Replay(string directory)
    {
        string session=Directory.CreateDirectory(Path.Combine(directory,Guid.NewGuid().ToString("N"))).FullName;
        foreach(string row in File.ReadLines(Path.Combine(directory,"commands.txt")))
        {
            var fields=row.Split('|');
            string name=fields[0];
            string journal=ReferenceTurn.Version+"|"+string.Join("|",fields.Skip(1).Take(3));
            var game=Start(journal);
            var disk=Restore(journal);
            using var frames=new StreamWriter(Path.Combine(directory,name+".frames"));
            int sequence=0;
            CheckPrivacy(game);
            foreach(string cmd in fields.Skip(4))
            {
                string Apply(ReferenceTurn r,out bool accepted)
                {
                    var before=r.PublicFrame();
                    accepted=r.Step(cmd);
                    return Json.Serialize(new {cmd,accepted,before,data=r.PublicFrame(),rng=r.MainState,weather=r.Weather});
                }
                var saved=game.Snapshot(ReferenceTurn.Version);
                var actual=Apply(game,out bool accepted);
                if(actual!=Apply(saved,out _) || actual!=Apply(disk,out _)) throw new Exception("resume "+name+" "+cmd);
                CheckPrivacy(game);
                journal+="\n"+cmd;
                string path=Path.Combine(session,name+(++sequence)+".journal");
                File.WriteAllText(path+".new",journal);
                disk=Restore(File.ReadAllText(path+".new"));
                if(Json.Serialize(disk.PublicFrame())!=Json.Serialize(game.PublicFrame()) ||
                    disk.MainState!=game.MainState || disk.Weather!=game.Weather)
                    throw new Exception("journal "+name+" "+cmd);
                File.Move(path+".new",path);
                try { Restore("future\n"+journal); throw new Exception("bad journal"); }
                catch(InvalidDataException) {}
                if(File.ReadAllText(path)!=journal) throw new Exception("lost good journal");
                frames.WriteLine(actual);
                if(name=="grid") Check(cmd,accepted?1:0,
                    game.Turn,game.Position,game.Ended?"TURN_LIMIT":"-",string.Join(",",game.Offers()),game.Weather);
            }
        }
    }

    static void Require(bool ok,string message)
    {
        if(!ok) throw new Exception("session "+message);
    }
    static string Show(Perception e)=>Json.Serialize(new {e.Number,e.Occurred,e.Observed,e.Source,e.Caption,
        e.Direction,e.Cue,e.Audience,e.Participants,e.ClaimedTurn,e.ReplyTo});
    // The date an entry's own words give, read only from what the observer was told.
    static long? Dated(Perception e)
    {
        if(!e.Caption.StartsWith(e.Source+": \"")) return null;
        var when=System.Text.RegularExpressions.Regex.Matches(e.Caption,@"\b(?:(just now)|([Ll]ast shift)|(\d+) shifts back)\b");
        Require(when.Count<=1,"two dates in one quote: "+e.Caption);
        return when.Count==0?(long?)null:e.Occurred-(when[0].Groups[1].Success?0:when[0].Groups[2].Success?1:long.Parse(when[0].Groups[3].Value));
    }
    static int dated;
    static void CheckClaims(IEnumerable<Perception> events)
    {
        foreach(var e in events)
        {
            Require(e.ClaimedTurn==Dated(e),$"claimed turn {e.ClaimedTurn} on T{e.Occurred} {e.Source}> {e.Caption}");
            if(e.ClaimedTurn.HasValue) dated++;
        }
    }
    static string Show(Frame f)=>string.Join("\n",new[]{string.Join(" ",f.Objects),string.Join(" ",f.Actions),
        string.Join(" ",f.Route),string.Join(" ",f.Claims.Select(c=>$"{c.Event}/{c.Speaker}/{c.ClaimedTurn}/{c.Action}"))}
        .Concat(f.Events.Select(Show)));

    static void Refuse(ClassicSession session,Command command,string reason)
    {
        var frame=session.Read();
        string saved=session.Save();
        Require(!session.TrySubmit(command,out string rejection) && rejection==reason,"rejection "+command.Id+" "+rejection);
        Require(ReferenceEquals(frame,session.Read()) && saved==session.Save(),"rejection changed the watch");
    }

    static void RefuseSave(string saved)
    {
        try { ClassicSession.Resume(saved); }
        catch(FormatException) { return; }
        throw new Exception("session accepted a bad save");
    }

    // Plays public actions only and checks every turn against the reference simulation.
    static (int turns,int late) Watch(uint seed,int limit,bool living=false,bool asking=false)
    {
        const string impossible="That is not possible now.";
        var session=living?ClassicSession.WithLivingCrew(seed,limit):new ClassicSession(seed,limit);
        // The reference also keeps everyone's records, so any effect they had on the watch would show up here.
        var twin=(living?ReferenceTurn.Living(seed,limit):ReferenceTurn.Classic(seed,limit)).RecordEveryone();
        var choice=new Stream32(seed^0x51ed270b);
        int late=0;
        while(session.Read().Actions.Count>0)
        {
            var before=session.Read();
            string history=string.Join("\n",before.Events.Select(Show));
            foreach(string id in new[]{"OBSERVE:nobody","OBSERVE:macready","OBSERVE","ATTACK:macready","ACCUSE:nobody",
                "BLOOD_TEST_START","BLOOD_TEST_HEAT:garry","RELEASE","REPAIR_RADIO:garry","MOVE:X","OPEN:nowhere","WAIT:garry","observe:garry"})
                Refuse(session,session.Prepare(id),impossible);
            foreach(string id in new[]{"FETCH_FUEL","REFUEL","REPAIR_GENERATOR","REPAIR_RADIO","BLOOD_TEST_HEAT","BLOOD_TEST_APPLY",
                "BLOOD_TEST_START:garry","ACCUSE:garry","RELEASE:garry","ATTACK:garry"}.Except(before.Actions))
                Refuse(session,session.Prepare(id),impossible);
            foreach(string name in Crew.Where(n=>!before.Objects.Contains(n)))
                foreach(string verb in new[]{"OBSERVE:","ATTACK:","ACCUSE:","BLOOD_TEST_START:"})
                    Refuse(session,session.Prepare(verb+name),impossible);
            Refuse(session,new Command(session.Tick+1,session.NextSequence,"WAIT",null),"That moment has passed.");
            Refuse(session,new Command(session.Tick,session.NextSequence+1,"WAIT",null),"That moment has passed.");

            // Usually work a hot wire. Otherwise favor people when anyone is near, or wander.
            string wire=before.Actions.FirstOrDefault(a=>a=="BLOOD_TEST_HEAT" || a=="BLOOD_TEST_APPLY");
            var people=before.Actions.Where(a=>a.StartsWith("OBSERVE:") || a.StartsWith("INTERROGATE:")).ToArray();
            string action=wire!=null && choice.Range(0,3)>0?wire:people.Length>0 && choice.Range(0,1)==0?people[choice.Range(0,people.Length-1)]
                :before.Actions[choice.Range(0,before.Actions.Count-1)];
            CheckOffers(before,living);
            // Sometimes about something he heard long ago, so the witness has to admit they no longer know.
            ClaimOffer ask=asking && before.Claims.Count>0 && choice.Range(0,1)==0?before.Claims[choice.Range(0,before.Claims.Count-1)]:null;
            if(ask!=null) action=ask.Action;
            var parts=action.Split(':');
            string input=parts[0]=="MOVE"?parts[1]:new[]{"OPEN","CLOSE","LOCK","UNLOCK"}.Contains(parts[0])
                ?parts[1]+"/"+parts[0]:action;
            var command=session.Prepare(action);
            Require(session.TrySubmit(command,out string rejection) && rejection==null,"offer refused "+action);
            var earlier=twin.Snapshot(ReferenceTurn.Version);
            Require(twin.Step(input),"reference refused "+action);
            if(session.Read().Actions.Count>0) Refuse(session,command,"That moment has passed.");

            var after=session.Read();
            Records(earlier,twin,input,after);
            Require(session.Tick==twin.Turn && ReferenceEquals(after,session.Read()),"turn");
            Require(string.Join("\n",after.Events.Take(before.Events.Count).Select(Show))==history,"rewrote history");
            for(int i=0;i<after.Events.Count;i++) Require(after.Events[i].Number==i+1,"numbering");
            foreach(var e in after.Events.Skip(before.Events.Count))
            {
                Require(e.Observed==session.Tick && !string.IsNullOrEmpty(e.Source),"time or source");
                if(e.Occurred<e.Observed) late++;
            }
            CheckClaims(after.Events.Skip(before.Events.Count));
            CheckReply(before,after,ask);
            // The journal closes with the outcome, even if M17 logged a clue after it.
            // Every other log line must retain its order. Extra events must be visible evidence.
            var view=Map(Map(Json.DeserializeObject(Json.Serialize(twin.PublicFrame())))["view"]);
            var lines=((object[])view["log"]).Select(Map).ToArray();
            var log=new Queue<string>(lines.OrderBy(x=>(string)x["type"]=="GAME_END")
                .Select(x=>x["turn"]+" "+x["message"]));
            if(after.Actions.Count==0)
            {
                var closing=lines.Single(x=>(string)x["type"]=="GAME_END");
                var last=after.Events.Last();
                Require(last.Source=="Station" && last.Caption==(string)closing["message"] &&
                    last.Occurred==session.Tick && last.Observed==session.Tick,"closing report");
            }
            var evidence=((object[])view["evidence"]).Select(x=>Map(x)["turn"]+" "+Map(x)["detail"]).ToArray();
            foreach(var e in after.Events)
            {
                string line=e.Occurred+" "+e.Caption;
                if(log.Count>0 && log.Peek()==line) log.Dequeue();
                else Require(e.Observed<session.Tick || evidence.Contains(line),"unexplained event "+line);
            }
            Require(log.Count==0,"missing log line");
            if(living) Sound(twin);
            else Require(Findings(twin).Length==0 && !lines.Any(x=>(string)x["type"]=="REPORT"),"classic crew investigated");

            string saved=session.Save(), shown=Show(after);
            Require(saved.Split('|')[3]==twin.MainState.ToString() && saved.Split('|')[4]==twin.Weather.ToString(),"streams");
            object game=typeof(ClassicSession).GetField("game",Private).GetValue(session);
            var other=((ReferenceTurn)game).Snapshot(ReferenceTurn.Version);
            T Hidden<T>(string field)=>(T)typeof(ReferenceTurn).GetField(field,Private).GetValue(other);
            for(int i=1;i<8;i++) if(!Hidden<bool[]>("exposed")[i]) Hidden<bool[]>("infected")[i]=!Hidden<bool[]>("infected")[i];
            Hidden<Stream32>("main").State^=123;
            Hidden<Stream32>("weather").State^=456;
            Require(Show((Frame)typeof(ReferenceTurn).GetMethod("Observe",Private,null,Type.EmptyTypes,null)
                .Invoke(other,null))==shown,"private state");
            if(session.Tick%7==0 || after.Actions.Count==0)
            {
                // Carry on with the restored watch, so the rest of the run also tests it.
                session=ClassicSession.Resume(saved);
                Require(session.LivingCrew==living,"resumed as the other kind of watch");
                Require(Show(session.Read())==shown && session.Save()==saved,"resume");
            }
        }
        Refuse(session,session.Prepare("WAIT"),"The watch has ended.");
        return ((int)session.Tick,late);
    }

    // Plays to an ending through the session, restoring before every turn.
    static void Ending(uint seed,string reason,string plan)
    {
        var session=new ClassicSession(seed);
        foreach(string word in plan.Split(' '))
        {
            string action=word.Length==1?"MOVE:"+word:char.IsLower(word[0])?"INTERROGATE:"+word:word;
            Require(session.Read().Actions.Count>0,reason+" came early");
            session=ClassicSession.Resume(session.Save());
            Require(session.TrySubmit(session.Prepare(action),out _),reason+" "+action);
        }
        string caption=$"Simulation ended on turn {session.Tick}: {reason}.";
        Require(session.Read().Actions.Count==0 && session.Read().Events.Count(e=>e.Caption==caption)==1,reason);
        Refuse(session,session.Prepare("WAIT"),"The watch has ended.");
        Require(Show(ClassicSession.Resume(session.Save()).Read())==Show(session.Read()),reason+" resume");
    }

    // Fetches a drum and restarts the generator, restoring before every turn.
    static void Fuel()
    {
        var session=new ClassicSession(30);
        foreach(string word in ("N N N N N E E E E E E E E FETCH_FUEL E E S S S E E "+
            "S S S S S S S S S S REPAIR_GENERATOR REFUEL").Split(' '))
        {
            session=ClassicSession.Resume(session.Save());
            string action=word.Length==1?"MOVE:"+word:word;
            Require(session.Read().Actions.Contains(action) &&
                session.TrySubmit(session.Prepare(action),out _),"fuel "+action);
        }
        var captions=session.Read().Events.Where(e=>e.Source=="MacReady").Select(e=>e.Caption).ToArray();
        foreach(string part in new[]{"MacReady shoulders a fuel drum (","MacReady restores generator power (",
            "MacReady pours a drum into the generator tank ("})
            Require(captions.Count(c=>c.StartsWith(part))==1,"fuel report "+part);
        Require(!session.Read().Actions.Contains("REFUEL"),"empty hands");
    }

    // Ties Copper up, cuts him loose, ties him up again and tests him, restoring before every turn.
    static void Tied()
    {
        var session=new ClassicSession(8781);
        foreach(string word in ("N N ACCUSE:copper RELEASE:copper ACCUSE:copper ACCUSE:copper N N N E E E E W W ACCUSE:copper "+
            "BLOOD_TEST_START:copper BLOOD_TEST_HEAT BLOOD_TEST_HEAT BLOOD_TEST_APPLY").Split(' '))
        {
            session=ClassicSession.Resume(session.Save());
            string action=word.Length==1?"MOVE:"+word:word;
            Require(session.Read().Actions.Contains(action) &&
                session.TrySubmit(session.Prepare(action),out _),"tied "+action);
        }
        var about=session.Read().Events.Where(e=>e.Participants.Contains("copper")).Select(e=>e.Caption).ToArray();
        Require(about.Count(c=>c.StartsWith("Copper is tied to a chair ("))>=2 &&
            about.Count(c=>c=="MacReady cuts Copper loose.")==1 && about.Any(c=>c.StartsWith("POSITIVE! Copper")),"tied reports");
    }

    // Watches from the previous format carry on, unless an exposed Thing has since met a locked door.
    static void Doors()
    {
        var session=new ClassicSession(20134);
        foreach(string action in "ACCUSE:garry MOVE:N MOVE:N MOVE:N WAIT ACCUSE:fuchs LOCK:mess_s MOVE:N MOVE:N MOVE:E".Split(' '))
        {
            // The door is smashed on turn 7.
            string saved=session.Save();
            session=ClassicSession.Resume(session.Tick<7?"rose-classic/4"+saved.Substring(14):saved);
            Require(session.TrySubmit(session.Prepare(action),out _),"door "+action);
        }
        const string found="The Mess Hall / Rec Room door hangs off its hinges, the frame splintered.";
        Require(session.Read().Events.Count(e=>e.Caption==found)==1,"smashed door unseen");
        Require(Show(ClassicSession.Resume(session.Save()).Read())==Show(session.Read()),"smashed door resume");
        RefuseSave("rose-classic/4"+session.Save().Substring(14));
    }

    static void Sessions()
    {
        const string report="MacReady observes Garry";
        var first=new ClassicSession(1);
        Require(first.Read().Events.Count==0 && first.TrySubmit(first.Prepare("OBSERVE:garry"),out _),"seed 1");
        var told=first.Read().Events.Single();
        Require(told.Number==1 && told.Occurred==1 && told.Observed==1 && told.Source=="MacReady" &&
            told.Caption==report+" (behavior appears normal)." && told.Participants.Single()=="garry" &&
            told.Audience.Single()=="macready","seed 1 report");
        // The look fails. The only news that turn is the power cut.
        var second=new ClassicSession(2);
        Require(second.TrySubmit(second.Prepare("OBSERVE:garry"),out _) && second.Tick==1,"seed 2");
        Require(second.Read().Events.Single().Caption.StartsWith("Power cuts out"),"seed 2 invented a report");

        // Two people disagree. Both are named, and each voice is credited to the right person.
        var third=new ClassicSession(69);
        foreach(string action in ("INTERROGATE:garry INTERROGATE:garry MOVE:E INTERROGATE:garry INTERROGATE:garry MOVE:E "+
            "OBSERVE:garry INTERROGATE:garry INTERROGATE:garry MOVE:W INTERROGATE:garry OBSERVE:fuchs "+
            "INTERROGATE:fuchs INTERROGATE:fuchs INTERROGATE:norris").Split(' '))
            Require(third.TrySubmit(third.Prepare(action),out _),"seed 69 "+action);
        var heard=third.Read().Events.Where(e=>e.Occurred==third.Tick).ToArray();
        int dispute=Array.FindIndex(heard,e=>e.Caption.Contains("disagree about where they were together"));
        Require(dispute>0 && heard[dispute].Source=="MacReady" && heard[dispute].Participants.Count==2,"dispute");
        string speaker=heard[dispute].Participants[0];
        Require(heard.Take(dispute).Any(e=>e.Source.ToLowerInvariant()==speaker && e.Participants.Single()==speaker),"answer");

        Ending(178,"MACREADY_ASSIMILATED","garry garry garry garry garry garry garry garry garry S W "+
            "garry garry garry E norris norris norris");
        Ending(1097,"FROZEN_OUTPOST","garry garry garry garry garry garry garry garry garry garry garry N WAIT W W "+
            "copper E copper");

        Ending(1808,"MACREADY_RESTRAINED","ATTACK:garry ATTACK:garry N N ATTACK:copper WAIT N ATTACK:norris");
        // The last living Thing is tied up when the helicopter lands.
        Ending(1564,"HUMANS_WIN","N N N N N E E E E CALL_RESCUE W W S S W ACCUSE:blair W S S E E "+
            "WAIT WAIT WAIT WAIT WAIT WAIT WAIT WAIT WAIT");
        Tied();
        Claims();
        Witness();

        Fuel();
        Doors();

        string saved=first.Save();
        var fields=saved.Split('|');
        foreach(string bad in new[]{null,"","rose-classic/3"+saved.Substring(14),"rose-classic/6"+saved.Substring(14),saved+"|",saved+" OBSERVE:childs",
            saved+" ATTACK:garry",saved+" RELEASE:garry",saved+" BLOOD_TEST_APPLY",saved+" ",string.Join("|",fields.Take(5)),saved.Replace("|1|120|","|0x1|120|"),
            saved.Replace("|1|120|","|1|0|"),saved.Replace(fields[3],"5"),saved.Replace(fields[4],"5"),
            saved.Replace("OBSERVE:garry","WAIT")}) RefuseSave(bad);

        int turns=0,late=0;
        for(uint seed=0;seed<24;seed++)
        {
            var run=Watch(seed,seed%4==0?6:40);
            turns+=run.turns;
            late+=run.late;
        }
        Require(late>0,"no late discovery sampled");
        Console.WriteLine($"PASS 24 live sessions, {turns} turns, {late} late discoveries");
        turns=0;
        for(uint seed=100;seed<140;seed++) turns+=Watch(seed,seed%4==0?6:40,true).turns;
        int plain=turns;
        for(uint seed=200;seed<224;seed++) turns+=Watch(seed,60,true,true).turns;
        Require(answers>60 && refusals>30 && blanks>3,$"questions sampled {answers} {refusals} {blanks}");
        Console.WriteLine($"PASS 24 watches asking about earlier statements, {turns-plain} turns: {answers} answers, {refusals} refusals, {blanks} who no longer knew");
        turns=plain;
        Inquiries();
        StagedRecords();
        StagedChoices();
        StagedNights();
        RandomNights();
        Balance();
        Require(sameSpot>0,"nobody shared MacReady's view");
        Console.WriteLine($"PASS 40 living crew sessions, {turns} turns, and staged inquiries");
        Require(dated>1000,"too few dated claims sampled");
        Console.WriteLine($"PASS {dated} claimed turns match the words the observer heard");
        Console.WriteLine($"PASS {learned} entries in crew records, {sameSpot} turns beside MacReady");
    }

    // The turn a speaker says they are describing, and nothing else.
    static void Claims()
    {
        var none=new string[0];
        Perception Said(long occurred,long? claimed)=>new Perception(1,occurred,occurred,"Garry","words","","",none,none,claimed);
        Require(new Perception(1,5,9,"Garry","words","","",none,none).ClaimedTurn==null && Said(5,null).ClaimedTurn==null &&
            Said(5,0).ClaimedTurn==0 && Said(5,5).ClaimedTurn==5,"claim contract");
        foreach(long bad in new long[]{-1,6})
        {
            bool refused=false;
            try { Said(5,bad); } catch(ArgumentException) { refused=true; }
            Require(refused,"impossible claim "+bad);
        }

        // The Chair, both hearings, played straight through and restored before every turn.
        Perception[] Hearing(uint seed,int waits)
        {
            var whole=ClassicSession.WithLivingCrew(seed);
            var pieces=ClassicSession.WithLivingCrew(seed);
            for(int n=0;n<waits;n++)
            {
                pieces=ClassicSession.Resume(pieces.Save());
                Require(whole.TrySubmit(whole.Prepare("WAIT"),out _) && pieces.TrySubmit(pieces.Prepare("WAIT"),out _),"hearing");
            }
            Require(Show(whole.Read())==Show(pieces.Read()) && Show(ClassicSession.Resume(whole.Save()).Read())==Show(whole.Read()),"hearing resumed");
            CheckClaims(whole.Read().Events);
            return whole.Read().Events.ToArray();
        }
        var chair=Hearing(4466,13);
        foreach(var (who,turn) in new[]{("Copper",9),("Fuchs",12)})
            Require(chair.Single(e=>e.Source==who && e.Occurred==turn && e.ClaimedTurn.HasValue) is var said &&
                said.ClaimedTurn==8 && said.Observed==turn,"first hearing "+who);
        chair=Hearing(245,10);
        var garry=chair.Single(e=>e.Source=="Garry" && e.Occurred==9 && e.ClaimedTurn.HasValue);
        var seen=chair.Single(e=>e.Source=="MacReady" && e.Occurred==7 && e.Participants.Contains("norris"));
        Require(garry.ClaimedTurn==7 && garry.Observed==9 && seen.ClaimedTurn==null && seen.Number!=garry.Number,"second hearing");

        // The first answer of a watch is about turn zero, which is a date and not a blank.
        var opening=new ClassicSession(1);
        Require(opening.TrySubmit(opening.Prepare("INTERROGATE:garry"),out _),"opening question");
        var first=opening.Read().Events.Single(e=>e.Source=="Garry");
        Require(first.ClaimedTurn==0 && first.Occurred==1 && first.Observed==1,"turn zero");

        // What Blair tells MacReady and Garry on turn 4 about something on an earlier turn.
        Perception[] Tells(string kind,int target,int about,bool thing=false,int other=-1)
        {
            var state=Stage().RecordEveryone();
            Place(state,2,148);
            Hidden<bool[]>(state,"infected")[2]=thing;
            if(kind=="SCENE") Trace(state,"BLOOD",253);
            typeof(ReferenceTurn).GetProperty("Turn").SetValue(state,4);
            Run(state,"Learn",2,kind,target,about,6,kind=="SCENE"?0:-1,other);
            Run(state,"Confer");
            foreach(int o in new[]{0,3}) Run(state,"Discover",o);
            var told=new[]{0,3}.Select(o=>state.Through(Crew[o]).Events.Single(e=>e.Source=="Blair")).ToArray();
            CheckClaims(told);
            Require(told[0].ClaimedTurn==told[1].ClaimedTurn && told[0].Caption==told[1].Caption,"heard two dates");
            return told;
        }
        foreach(string kind in new[]{"AMBUSH","SAW_VENT","SAW_WIRES","NOT_THERE","ELSEWHERE","NOT_WITH_ME","TWO_STORIES","SILENT","MISSING"})
            foreach(int about in new[]{0,2,3})
                Require(Tells(kind,7,about)[0].ClaimedTurn==about,"dated report "+kind);
        Require(Tells("DISPUTE",7,2,false,1)[0].ClaimedTurn==2,"dated dispute");
        // A lie reads exactly like the truth.
        Require(Tells("SAW_VENT",3,2).Select(Show).SequenceEqual(Tells("SAW_VENT",3,2,true).Select(Show)),"a lie showed");
        // Blair does not say how old the blood is, so nothing may differ when its real date does.
        Require(Tells("SCENE",-1,1)[0].ClaimedTurn==null && Show(Tells("SCENE",-1,1)[0])==Show(Tells("SCENE",-1,3)[0]),"undated scene");
    }

    static int learned, sameSpot;
    static string Memory(ReferenceTurn state,string who)=>Json.Serialize(state.MemoryOf(who));
    static bool IsClue(Perception e)=>new[]{" climbs out of the vent grate in "," stands alone over fresh tool marks",
        " is bleeding, leaving a blood trail "," tracks fresh Kennel/Hangar snow "}.Any(e.Caption.Contains);
    // One turn of everyone's records: complete, private to each person and explained by what they could see or hear.
    static void Records(ReferenceTurn before,ReferenceTurn after,string input,Frame macready)
    {
        Require(Show(after.Through("macready"))==Show(macready),"MacReady's record");
        var view=Map(Map(Json.DeserializeObject(Json.Serialize(after.PublicFrame())))["view"]);
        var mine=Map(Json.DeserializeObject(Json.Serialize(after.MemoryOf("macready"))));
        Require(Json.Serialize(mine["evidence"])==Json.Serialize(view["evidence"]) &&
            Json.Serialize(mine["roomVisits"])==Json.Serialize(view["roomVisits"]) &&
            Json.Serialize(mine["readings"])==Json.Serialize(Map(view["station"])["readings"]),"MacReady's memory");

        string[] old=Crew.Select(who=>Memory(before,who)).ToArray();
        var oldFrames=Crew.Select(before.Through).ToArray();
        // An uninterrupted record and one carried on from a snapshot are the same, and neither disturbs the other.
        var copy=before.Snapshot(ReferenceTurn.Version);
        copy.Step(input);
        int[] from=Hidden<int[]>(before,"pos"), to=Hidden<int[]>(after,"pos");
        bool lit=Hidden<bool>(before,"power"), stillLit=Hidden<bool>(after,"power");
        // Nobody moves more than once a turn, so these are the only places anyone was.
        bool Close(int o,int i)=>new[]{from[o],to[o]}.Any(a=>new[]{from[i],to[i]}.Any(b=>ReferenceTurn.Reach(a,b)));
        bool Seen(int o,int i)=>o==i || Close(o,i) || new[]{from[o],to[o]}.Any(a=>new[]{from[i],to[i]}.Any(b=>
            before.Visible(a,b,lit||stillLit) || after.Visible(a,b,lit||stillLit)));
        var fresh=new Perception[8][];
        var memories=new string[8];
        for(int o=0;o<8;o++)
        {
            string who=Crew[o], name=char.ToUpper(who[0])+who.Substring(1);
            var was=before.Through(who);
            var now=after.Through(who);
            var again=copy.Through(who);
            // Entries never change, so the ones already there are the same objects.
            Require(was.Events.SequenceEqual(oldFrames[o].Events) && Memory(before,who)==old[o],"disturbed a record");
            Require(now.Events.Take(was.Events.Count).SequenceEqual(was.Events),"rewrote a record");
            Require(again.Objects.SequenceEqual(now.Objects) && again.Events.Count==now.Events.Count && again.Events.Skip(was.Events.Count)
                .Select(Show).SequenceEqual(now.Events.Skip(was.Events.Count).Select(Show)) &&
                Memory(copy,who)==(memories[o]=Memory(after,who)),"copied record "+who);
            fresh[o]=now.Events.Skip(was.Events.Count).ToArray();
            CheckClaims(fresh[o]);
            for(int n=0;n<now.Events.Count;n++)
                Require(now.Events[n].Number==n+1 && now.Events[n].Audience.Single()==who,"record order "+who);
            if(o==0) continue;
            learned+=fresh[o].Length;
            Require(now.Actions.Count==0,"crew were offered actions");
            if(Hidden<int[]>(before,"hp")[o]<=0) Require(fresh[o].Length==0,"the dead learned something");
            var found=((object[])Map(Json.DeserializeObject(Json.Serialize(after.MemoryOf(who))))["evidence"])
                .Select(x=>Map(x)["turn"]+" "+Map(x)["detail"]).ToArray();
            foreach(var e in fresh[o])
            {
                Require(e.Observed==after.Turn && !e.Caption.Contains("subtle anomaly") && !e.Caption.Contains("Observed: ") &&
                    !e.Caption.Contains("Under questioning: "),"someone else's judgement");
                if(e.Source=="Station") continue;
                int speaker=Array.IndexOf(Crew,e.Source.ToLowerInvariant());
                Require(e.Source==name?Enumerable.Range(0,8).Any(i=>i!=o && Seen(o,i) &&
                        (e.Participants.Contains(Crew[i]) || e.Caption.ToLowerInvariant().Contains(Crew[i]))) ||
                        e.Caption.StartsWith(name) || e.Caption.StartsWith("HYPOTHERMIA WARNING: "+name) ||
                        // Only MacReady runs tests.
                        ((e.Caption.StartsWith("NEGATIVE. ") || e.Caption.StartsWith("POSITIVE! ")) && Seen(o,0)) ||
                        // The one who did it.
                        (e.Participants.Contains(who) && (e.Caption.StartsWith("The radio set has been smashed") || e.Caption.StartsWith("Power cuts out"))) || found.Contains(e.Occurred+" "+e.Caption)
                    :e.Caption.StartsWith(e.Source+" reports ") || Close(o,speaker) ||
                        // Close enough to the one who asked.
                        (e.Caption.StartsWith(e.Source+": ") && Enumerable.Range(0,8).Any(i=>Close(o,i) && Close(i,speaker))),
                    $"unexplained entry for {who}: {e.Caption}");
            }
            // From the same spot, the same traces.
            if(to[o]!=to[0] || Hidden<int[]>(after,"hp")[o]<=0 || Hidden<int[]>(after,"hp")[0]<=0) continue;
            sameSpot++;
            string[] Clues(int i)=>fresh[i].Where(e=>IsClue(e) && !e.Participants.Contains(who) && !e.Participants.Contains(Crew[0]))
                .Select(e=>e.Caption).ToArray();
            Require(Clues(0).SequenceEqual(Clues(o)),"different traces from one spot");
        }
        // One person's record holds nothing the others keep to themselves.
        for(int o=1;o<8;o++)
        {
            string who=Crew[o], known=memories[o];
            var record=after.Through(who);
            var changed=after.Snapshot(ReferenceTurn.Version);
            var seen=changed.Through(who).Objects;
            int here=to[o];
            for(int i=0;i<8;i++)
            {
                if(i==o) continue;
                if(!Hidden<bool[]>(changed,"exposed")[i]) Hidden<bool[]>(changed,"infected")[i]=!Hidden<bool[]>(changed,"infected")[i];
                for(int j=0;j<8;j++) if(j!=i) Hidden<int[,]>(changed,"trust")[i,j]=100-Hidden<int[,]>(changed,"trust")[i,j];
                if(seen.Contains(Crew[i]) || Hidden<int[]>(changed,"hp")[i]<=0) continue;
                Hidden<int[]>(changed,"hp")[i]=Hidden<int[]>(changed,"hp")[i]==1?2:1;
                int hideout=new[]{42,47,357,342,52}.First(t=>!ReferenceTurn.Reach(here,t) && !after.Visible(here,t,true));
                Hidden<int[]>(changed,"pos")[i]=hideout;
                if(i==0) typeof(ReferenceTurn).GetProperty("Position").SetValue(changed,hideout);
            }
            Hidden<Stream32>(changed,"main").State^=123;
            Hidden<Stream32>(changed,"weather").State^=456;
            foreach(var gauge in new[]{"fuel","drums"})
                typeof(ReferenceTurn).GetField(gauge,Private).SetValue(changed,Hidden<int>(changed,gauge)+1);
            typeof(ReferenceTurn).GetField("radio",Private).SetValue(changed,!Hidden<bool>(changed,"radio"));
            var minds=Hidden<Array>(changed,"minds");
            var blank=Hidden<Array>(ReferenceTurn.Classic(1,1).RecordEveryone(),"minds");
            for(int i=0;i<8;i++) if(i!=o) minds.SetValue(blank.GetValue(i),i);
            var shown=changed.Through(who);
            Require(Memory(changed,who)==known && shown.Objects.SequenceEqual(record.Objects) && shown.Events.SequenceEqual(record.Events),"private state in the record of "+who);
        }
    }
    // The staged crew with records, and their entries once the turn's reports settle.
    static ReferenceTurn Witnesses()
    {
        var state=Stage().RecordEveryone();
        typeof(ReferenceTurn).GetField("doubtful",Private).SetValue(state,new List<(int,int,int,string)>());
        return state;
    }
    static string[] Told(ReferenceTurn state,int o)
    {
        Run(state,"Discover",o);
        return state.Through(Crew[o]).Events.Select(e=>e.Source+"> "+e.Caption).ToArray();
    }
    static void StagedRecords()
    {
        const int grate=167;
        foreach(var refuse in new Action[]{()=>ReferenceTurn.Classic(1,9).Through("garry"),()=>Witnesses().Through("nobody")})
            try { refuse(); throw new Exception("session showed a missing record"); } catch(ArgumentException) {}
        foreach(var refuse in new Action[]{()=>Witnesses().RecordEveryone(),()=>new ReferenceTurn(1,9).RecordEveryone(),
            ()=>{var late=ReferenceTurn.Classic(1,9); late.Step("WAIT"); late.RecordEveryone();}})
            try { refuse(); throw new Exception("session started a record late"); } catch(InvalidOperationException) {}

        // Garry watches Fuchs leave the vent, then catches the lie about it. Blair, in the Lab, knows nothing.
        var state=Witnesses();
        Place(state,7,grate);
        Trace(state,"VENT_DISTURBED",grate);
        for(int o=0;o<8;o++) Run(state,"RecordClues",o);
        string climbed="Fuchs climbs out of the vent grate in the Rec Room.";
        Require(Told(state,3).SequenceEqual(new[]{"Garry> "+climbed,"Garry> trace"}) && Told(state,2).Length==0,"vent witness");
        Require(Reports(state).Single()==climbed,"MacReady's vent witness");
        var type=typeof(ReferenceTurn).GetNestedType("Statement",Private);
        object said=Activator.CreateInstance(type);
        foreach(var field in new Dictionary<string,object>{{"Speaker",7},{"About",0},{"Room",6},{"Companions",new int[0]},{"Text","\"Lab.\""}})
            type.GetField(field.Key).SetValue(said,field.Value);
        Run(state,"CrewHearAccount",0,said,false);
        Require(Told(state,3).Last()=="Garry> Fuchs claims the Lab on turn 0, but Garry watched them climb out of the vent in the Rec Room.",
            "caught in a lie");
        Require(Told(state,7).SequenceEqual(new[]{"Fuchs> Fuchs: \"Lab.\"","Fuchs> trace"}) && Told(state,2).Length==0,
            "the speaker's own words");

        // MacReady is watched like anyone else.
        state=Witnesses();
        typeof(ReferenceTurn).GetProperty("Position").SetValue(state,grate);
        Place(state,0,grate);
        Trace(state,"VENT_DISTURBED",grate);
        Run(state,"RecordClues",3);
        Require(Told(state,3)[0]=="Garry> MacReady climbs out of the vent grate in the Rec Room.","MacReady watched");

        // Garry is tested, attacked and tied up. He feels it happen, and Blair hears of it over the intercom.
        state=Witnesses();
        Hidden<Stream32>(state,"main").State=1;
        typeof(ReferenceTurn).GetField("test",Private).SetValue(state,("READY",3,95,0));
        Require((bool)Run(state,"ApplyWire"),"staged test");
        Require(Told(state,3).Single()=="Garry> NEGATIVE. Garry's blood hisses normally. Confirmed human." &&
            Told(state,2).Single()=="MacReady> MacReady reports over the intercom: Garry's blood test is clean.","test news");
        Hidden<int?[]>(state,"restrained")[3]=0;
        Require((bool)Run(state,"Release",3) && Told(state,3).Last()=="Garry> MacReady cuts Garry loose." &&
            Told(state,2).Last()=="MacReady> MacReady reports over the intercom: Garry has been cut loose.","release news");
        Require((bool)Run(state,"Strike",3),"staged attack");
        Run(state,"SettleTrust");
        Require(Told(state,3).Any(x=>x.StartsWith("Garry> MacReady attacks Garry (")) &&
            Told(state,2).Contains("Station> Word goes round that MacReady attacked Garry."),"attack news");

        // A death: seen by one, found by another and announced to the rest.
        state=Witnesses();
        Place(state,2,357);
        Run(state,"Damage",7,9,"Childs");
        Run(state,"SettleReports");
        Require(Told(state,7).Any(x=>x=="Fuchs> Fuchs was killed by Childs.") &&
            Told(state,3).Single()=="Station> Fuchs misses the head count and is found dead in the Lab.","head count");
        state=Witnesses();
        Run(state,"Damage",7,9,"Childs");
        Run(state,"SettleReports");
        Require(Told(state,2)[0]=="Blair> Fuchs was killed by Childs." &&
            Told(state,3).Single()=="Blair> Blair reports over the intercom: Fuchs is found dead in the Lab.","death news");

        // A failed ambush out of sight: only the two of them know.
        for(uint stream=1;;stream++)
        {
            state=Witnesses();
            Place(state,7,252);
            Hidden<Stream32>(state,"main").State=stream;
            Run(state,"Hunt",7);
            if(Hidden<int[]>(state,"hp")[7]!=3) continue;
            Run(state,"SettleReports");
            string fought="Blair fights off an ambush by Fuchs.";
            Require(Told(state,2).Contains("Blair> "+fought) && Told(state,7).Contains("Fuchs> "+fought) &&
                Told(state,3).Length==0 && !Reports(state).Contains(fought),"private ambush");
            break;
        }
    }

    static void StagedChoices()
    {
        // Garry and Copper are both with him, both just questioned. What he is told decides whom he tests first.
        ReferenceTurn Both()
        {
            var staged=Stage();
            Hidden<int[]>(staged,"hp")[4]=4;
            Place(staged,4,149);
            Hidden<int?[]>(staged,"questioned")[3]=Hidden<int?[]>(staged,"questioned")[4]=0;
            return staged;
        }
        void Say(ReferenceTurn staged,int who,int about)
        {
            Place(staged,who,146);
            Run(staged,"Learn",who,"SAW_VENT",about,0,6,-1,-1);
            Run(staged,"Confer");
            Place(staged,who,251);
        }
        var state=Both();
        Require(state.ChooseForMacReady()=="BLOOD_TEST_START:garry","no word against anyone");
        Say(state,2,4);
        Require(state.ChooseForMacReady()=="BLOOD_TEST_START:copper","ignored a report");
        // He was with Copper in the Rec Room himself, so the next one is a lie and the liar carries no weight.
        state=Both();
        Hidden<List<(int,int[])>>(state,"whereabouts")[0].Item2[4]=5;
        Say(state,2,4);
        Require(Reports(state).Last().Contains("but Copper was with MacReady") && state.ChooseForMacReady()=="BLOOD_TEST_START:garry","believed a liar");
        // Nor does somebody who turns out to be a Thing.
        state=Both();
        Say(state,2,4);
        Hidden<bool[]>(state,"exposed")[2]=true;
        Get<(int,int,bool)?[]>(Hidden<Array>(state,"minds").GetValue(0),"Seen")[2]=null;
        Require(state.ChooseForMacReady()=="BLOOD_TEST_START:garry","believed a Thing");
        // A clean test wipes the slate.
        state=Both();
        Say(state,2,4);
        Hidden<(int,bool)?[]>(state,"results")[4]=(0,false);
        Require(state.ChooseForMacReady()=="BLOOD_TEST_START:garry","held an old report against him");

        try { new ReferenceTurn(1,9).ChooseForMacReady(); throw new Exception("session chose without a watch"); }
        catch(InvalidOperationException) {}

        int turns=0, wins=0;
        for(uint seed=1;seed<=60;seed++)
        {
            var game=ReferenceTurn.Living(seed,120);
            while(!game.Ended)
            {
                if(game.Turn%5==0) CheckPrivacy(game);
                string input=Choose(game);
                var copy=game.Snapshot(ReferenceTurn.Version);
                game.Step(input);
                copy.Step(input);
                Require(copy.Ended==game.Ended && copy.MainState==game.MainState && copy.ChooseForMacReady()==game.ChooseForMacReady(),"resumed choice");
            }
            turns+=game.Turn;
            if(Hidden<string>(game,"ending")=="HUMANS_WIN") wins++;
        }
        Console.WriteLine($"PASS 60 living watches played by MacReady himself, {turns} turns, {wins} human wins");
    }

    static object[] Findings(ReferenceTurn state)=>
        ((System.Collections.IEnumerable)typeof(ReferenceTurn).GetField("findings",Private).GetValue(state)).Cast<object>().ToArray();
    static T Get<T>(object record,string field)=>(T)record.GetType().GetField(field).GetValue(record);
    // What an honest witness holds against someone is true. Only a refusal or a dispute can land on an innocent person.
    static void Sound(ReferenceTurn state)
    {
        var infected=Hidden<bool[]>(state,"infected");
        foreach(object f in Findings(state))
        {
            string kind=Get<string>(f,"Kind");
            if(kind=="SCENE" || kind=="SILENT" || kind=="DISPUTE" || kind=="MISSING" || infected[Get<int>(f,"Who")]) continue;
            Require(infected[Get<int>(f,"Target")],"false finding "+kind);
        }
    }
    // Garry with MacReady in the Rec Room, Fuchs and Blair in the Lab, and everyone else dead. The Things are Fuchs and Childs.
    static ReferenceTurn Stage(bool living=true)
    {
        var state=living?ReferenceTurn.Living(1,120):ReferenceTurn.Classic(1,120);
        for(int i=1;i<8;i++) Hidden<bool[]>(state,"infected")[i]=i==7 || i==1;
        foreach(int i in new[]{4,5,6}) Hidden<int[]>(state,"hp")[i]=0;
        Place(state,1,357);
        Place(state,2,251);
        Place(state,3,148);
        Place(state,7,253);
        return state;
    }
    static void Place(ReferenceTurn state,int i,int tile)=>Hidden<int[]>(state,"pos")[i]=tile;
    static object Run(ReferenceTurn state,string method,params object[] args)=>
        typeof(ReferenceTurn).GetMethod(method,Private).Invoke(state,args);
    static void Trace(ReferenceTurn state,string kind,int tile)=>Run(state,"Mark",kind,tile,"trace");
    static string[] Reports(ReferenceTurn state)=>Log(state).Select(x=>(string)x["message"]).ToArray();

    // Blair holds something against Fuchs with Garry there to hear it. The stream decides the roll.
    static ReferenceTurn Dispute(uint stream,int fear)
    {
        var state=Stage();
        Place(state,2,148);
        Place(state,7,149);
        Run(state,"Learn",2,"AMBUSH",7,0,6,-1,-1);
        Hidden<int[,]>(state,"trust")[2,7]=fear;
        Hidden<Stream32>(state,"main").State=stream;
        return state;
    }
    static void Charges()
    {
        bool tied=false, doubted=false, watched=false;
        for(uint stream=1;stream<200;stream++)
        {
            var state=Dispute(stream,0);
            Require((bool)Run(state,"Charge",2) && Reports(state)[0].StartsWith("Blair accuses Fuchs. "),"charge");
            bool held=Hidden<int?[]>(state,"restrained")[7].HasValue;
            int regard=Hidden<int[,]>(state,"trust")[3,7];
            if(held)
            {
                tied=true;
                Require(regard==25 && Reports(state)[1]=="Blair ties Fuchs to a chair (Rec Room).","tied by the crew");
                // Not cleared, so nobody unties him. A clean test changes that. An older one does not.
                Require(!(bool)Run(state,"Untie",3),"untied without cause");
                Hidden<(int,bool)?[]>(state,"results")[7]=(-1,false);
                Require(!(bool)Run(state,"Untie",3),"untied on an old test");
                Hidden<(int,bool)?[]>(state,"results")[7]=(0,false);
                Require((bool)Run(state,"Untie",3) && Reports(state).Last()=="Garry cuts Fuchs loose.","cleared");
            }
            else if(Reports(state)[0].EndsWith("Nobody buys it."))
            {
                doubted=true;
                Require(regard==50 && Hidden<int[,]>(state,"trust")[3,2]==42,"a failed charge costs the accuser");
            }
            else watched=true;
            Require(!(bool)Run(state,"Charge",2),"charged twice");
        }
        Require(tied && doubted && !watched,"outcomes "+tied+doubted+watched);

        // No fear, no reason or nobody to help: no charge.
        Require(!(bool)Run(Dispute(1,26),"Charge",2) && !(bool)Run(Dispute(1,0),"Charge",3),"charge without cause");
        var alone=Dispute(1,0);
        Place(alone,3,357);
        Require(!(bool)Run(alone,"Charge",2),"charge without help");

        // Out of MacReady's sight, the news comes over the intercom.
        for(uint stream=1;;stream++)
        {
            var state=Dispute(stream,0);
            Place(state,2,251);
            Place(state,3,252);
            Place(state,7,253);
            Run(state,"Charge",2);
            if(!Hidden<int?[]>(state,"restrained")[7].HasValue) continue;
            Require(Reports(state).Single()=="Blair reports over the intercom: Fuchs is tied up in the Lab.","announced");
            break;
        }

        // Lasting to the end with every Thing tied up is a win here and a draw in Classic.
        foreach(bool living in new[]{true,false})
        {
            var state=Stage(living);
            foreach(int i in new[]{1,7}) Hidden<int?[]>(state,"restrained")[i]=0;
            typeof(ReferenceTurn).GetProperty("Turn").SetValue(state,120);
            Run(state,"Finish");
            Require(Hidden<string>(state,"ending")==(living?"HUMANS_WIN":"TURN_LIMIT"),"contained");
        }
    }

    // Blair, who trusts Fuchs, has not seen Fuchs for 15 turns. Everyone believes Fuchs is at work in the Radio Room.
    static ReferenceTurn Lost(int turn=15)
    {
        var state=Stage();
        typeof(ReferenceTurn).GetProperty("Turn").SetValue(state,turn);
        Place(state,2,148);
        Place(state,7,57);
        foreach(int i in new[]{0,1,3}) Hidden<(int,int)[,]>(state,"met")[2,i]=(148,turn);
        return state;
    }
    static bool Looks(ReferenceTurn state)=>(bool)Run(state,"Search",2);
    static void Searches()
    {
        Require(!Looks(Lost(14)),"searched too early");
        foreach(string reason in new[]{"dead","tied","distrusted","dark","freezing","seen with"})
        {
            var not=Lost();
            if(reason=="dead") Hidden<int[]>(not,"hp")[7]=0;
            if(reason=="tied") Hidden<int?[]>(not,"restrained")[7]=1;
            if(reason=="distrusted") Hidden<int[,]>(not,"trust")[2,7]=49;
            if(reason=="dark") typeof(ReferenceTurn).GetField("power",Private).SetValue(not,false);
            if(reason=="freezing") typeof(ReferenceTurn).GetField("temperature",Private).SetValue(not,-1.0);
            if(reason=="seen with") Hidden<(int,int)[,]>(not,"met")[2,7]=(57,1);
            Require(!Looks(not),"searched for someone "+reason);
        }

        // Blair heads for the last known place. Where Fuchs really is makes no difference.
        var state=Lost();
        var elsewhere=Lost();
        Place(elsewhere,7,357);
        for(int step=0;step<6;step++)
        {
            Require(Looks(state) && Looks(elsewhere) && Hidden<int[]>(state,"pos")[2]==Hidden<int[]>(elsewhere,"pos")[2],"knew a hidden position");
            if(step==0) Require(Reports(state).Single()=="Blair goes to look for Fuchs." && Hidden<int[]>(state,"pos")[2]!=148,"search start");
        }

        // Found, and the search is over.
        Place(state,2,58);
        Run(state,"Notice");
        Require(!Hidden<Array>(state,"searches").Cast<object>().Any(x=>x!=null) && Hidden<int[,]>(state,"trust")[2,7]==68,"found");

        // Not there and not at work. MacReady is told, unless he can see them himself.
        Place(elsewhere,2,52);
        Require(!Looks(elsewhere) && Hidden<int[,]>(elsewhere,"trust")[2,7]==60,"gave up");
        var missing=Findings(elsewhere).Single();
        Require(Get<string>(missing,"Kind")=="MISSING" && Get<int>(missing,"Target")==7,"missing");
        Place(elsewhere,2,148);
        var together=elsewhere.Snapshot(ReferenceTurn.Version);
        Place(together,7,149);
        Run(together,"Confer");
        Run(elsewhere,"Confer");
        Require(Reports(together).Length==1 && Reports(elsewhere).Last()==
            "Blair: \"I can't find Fuchs. Last seen in the Radio Room 15 shifts back.\"","missing report");

        // Garry has seen Fuchs since, and says where.
        state=Lost();
        Hidden<(int,int)[,]>(state,"met")[3,7]=(357,10);
        Require(Looks(state) && Hidden<(int,int)[,]>(state,"met")[2,7]==(357,10),"asked around");
    }

    static void Inquiries()
    {
        const int grate=167;
        // Garry sees Fuchs over a fresh grate and says so. Blair, behind walls, learns nothing.
        var state=Stage();
        Place(state,7,grate);
        Trace(state,"VENT_DISTURBED",grate);
        Run(state,"Notice");
        var saw=Findings(state).Single();
        Require(Get<int>(saw,"Who")==3 && Get<int>(saw,"Target")==7 && Get<string>(saw,"Kind")=="SAW_VENT","witness");
        Require(Hidden<int[,]>(state,"trust")[3,7]==15 && Hidden<int[,]>(state,"trust")[2,7]==65,"suspicion without a source");
        Run(state,"Confer");
        Require(Reports(state).Single()=="Garry: \"I saw Fuchs climb out of the vent in the Rec Room just now.\"","report");
        Run(state,"Confer");
        Require(Reports(state).Length==1,"repeated report");

        // Someone who no longer trusts MacReady keeps it to himself.
        state=Stage();
        Place(state,7,grate);
        Trace(state,"VENT_DISTURBED",grate);
        Run(state,"Notice");
        Hidden<int[,]>(state,"trust")[3,0]=29;
        Run(state,"Confer");
        Require(Reports(state).Length==0,"confided in someone he distrusts");

        // Both sides of an ambush blame the other, in the same words.
        state=Stage();
        Run(state,"Survived",2,7);
        var both=Findings(state);
        Require(both.Length==2 && both.All(f=>Get<string>(f,"Kind")=="AMBUSH") && Get<int>(both[1],"Target")==2,"two sides");

        // Two attacks by the same person make one report, about the latest.
        state=Stage();
        Place(state,2,148);
        Run(state,"Survived",2,7);
        typeof(ReferenceTurn).GetProperty("Turn").SetValue(state,1);
        Run(state,"Survived",2,7);
        Run(state,"Confer");
        Run(state,"Confer");
        Require(Reports(state).Single()=="Blair: \"Fuchs came at me in the Rec Room just now. I barely got clear.\"","one report");

        // A Thing blames someone who was with MacReady. He knows better.
        state=Stage();
        Run(state,"Learn",7,"SAW_VENT",3,0,6,-1,-1);
        Place(state,7,149);
        Run(state,"Confer");
        var caught=Reports(state);
        Require(caught.Length==2 && caught[0]=="Fuchs: \"I saw Garry climb out of the vent in the Lab just now.\"" &&
            caught[1]=="Fuchs puts Garry in the Lab on turn 0, but Garry was with MacReady in the Rec Room.","false report");

        // Garry goes where he last saw Fuchs, not where Fuchs really is.
        state=Stage();
        Trace(state,"VENT_DISTURBED",grate);
        Run(state,"Notice");
        Require(Findings(state).Length==0,"a grate alone names nobody");
        Place(state,3,grate);
        Hidden<(int,int)?[,]>(state,"glimpses")[3,7]=(149,0);
        for(int i=1;i<7;i++) Hidden<(int,int)?[,]>(state,"glimpses")[3,i]=null;
        Require((bool)Run(state,"Inquire",3) && Reports(state).Single().StartsWith("Garry stops to examine the vent grate"),"look");
        Place(state,3,352);
        var elsewhere=state.Snapshot(ReferenceTurn.Version);
        Place(elsewhere,7,57);
        foreach(var each in new[]{state,elsewhere}) Require((bool)Run(each,"Inquire",3),"search");
        Require(Hidden<int[]>(state,"pos")[3]==Hidden<int[]>(elsewhere,"pos")[3],"knew a hidden position");

        // MacReady is watched too. A frightened man leaves the room.
        state=Stage();
        typeof(ReferenceTurn).GetProperty("Position").SetValue(state,grate);
        Place(state,0,grate);
        Trace(state,"VENT_DISTURBED",grate);
        Run(state,"Notice");
        Require(Hidden<int[,]>(state,"trust")[3,0]==28 &&
            Reports(state).Single()=="Garry watches MacReady climb out of the vent, and says nothing.","watched");
        Hidden<int[,]>(state,"trust")[3,0]=25;
        Require((bool)Run(state,"Shun",3) && Reports(state).Last()=="Garry will not stay alone with MacReady.","shun");

        Charges();
        Searches();

        // The classic crew do none of this.
        state=Stage(false);
        Require(!(bool)Run(state,"Pursue",3) && !(bool)Run(state,"Pretend",7),"classic crew");

        // Restoring before every turn matches an uninterrupted watch, and the two kinds of save stay apart.
        var whole=ClassicSession.WithLivingCrew(1003);
        var pieces=ClassicSession.WithLivingCrew(1003);
        while(whole.Read().Actions.Count>0)
        {
            pieces=ClassicSession.Resume(pieces.Save());
            Require(whole.TrySubmit(whole.Prepare("WAIT"),out _) && pieces.TrySubmit(pieces.Prepare("WAIT"),out _) &&
                Show(whole.Read())==Show(pieces.Read()) && whole.Save()==pieces.Save(),"living resume");
        }
        string saved=whole.Save();
        Require(saved.StartsWith("rose-living/4|"),"living format");
        RefuseSave(saved.Replace("rose-living/4","rose-classic/5"));
        RefuseSave(saved.Replace("rose-living/4","rose-living/5"));
        Require(ClassicSession.Resume(saved.Replace("rose-living/4","rose-living/3")).Save()==saved,"earlier living save");
    }

    static void Main(string[] args)
    {
        expected=File.OpenText(args[0]);
        foreach(uint seed in new uint[]{0,1,0xfedcba98,0x5eedb112})
        {
            for(int restore=0; restore<2; restore++)
            {
                var rng=new Stream32(seed);
                if(restore==1) rng.State=seed;
                Check(seed,restore,string.Join("|",Enumerable.Range(0,16).Select(_=>rng.Draw())),
                    rng.Range(-9,9),rng.Range(1,6),rng.Range(1,6),
                    string.Concat(rng.Shuffle(Enumerable.Range(0,7).ToArray())),rng.State);
            }
            var weather=new ReferenceTurn(seed,121);
            for(int t=0;t<=120;t++)
            {
                Check(seed,t,weather.Storm?1:0,weather.Change,weather.Weather);
                weather.Step("WAIT");
            }
        }
        var game=ReferenceTurn.Classic(1,9);
        for(int p=0;p<400;p++)
            Check(p,string.Concat(game.Moves(p)),string.Join(",",ReferenceTurn.Neighbors(p)),
                Mask(q=>ReferenceTurn.Reach(p,q)),Mask(q=>game.Visible(p,q,false)),Mask(q=>game.Visible(p,q,true)));
        try { game.Snapshot("future"); throw new Exception("accepted future version"); }
        catch(ArgumentException) {}
        Replay(Path.GetDirectoryName(args[0]));
        for(int side=0;side<40;side++)
        {
            ReferenceTurn door=null;
            foreach(var op in new[]{"OPEN","CLOSE","LOCK","UNLOCK"})
            {
                var row=expected.ReadLine().Split('|');
                line++;
                int a=int.Parse(row[0]),b=int.Parse(row[1]);
                if(door==null) door=new ReferenceTurn(1,120,a);
                string direction=b-a==1?"E":b-a==-1?"W":b>a?"S":"N";
                if(!row[2].EndsWith("/"+op) || !door.Step(row[2]) ||
                    door.Moves(a).Contains(direction)!=(row[3]=="1") ||
                    door.Visible(a,b,true)!=(row[4]=="1")) throw new Exception($"door row {line}");
            }
        }
        var memory=new ReferenceTurn(1,120);
        foreach(int tile in new[]{148,392,393,148})
        {
            memory.Observe(tile,true);
            var seen=memory.LastSeen.Value;
            Check(tile,seen.turn,seen.tile,seen.searched?1:0);
            memory.Step("WAIT");
        }
        var opening=ReferenceTurn.Classic(1,1);
        uint start=opening.MainState;
        opening.Step("INTERROGATE:garry");
        Check(start,Log(opening).First(x=>(string)x["type"]=="INTERROGATE")["message"]);
        foreach(uint seed in new uint[]{0,1,0xfedcba98,0x5eedb112})
        {
            var radio=new ReferenceTurn(seed,120,52);
            for(int t=1;t<=31;t++)
            {
                radio.Step("WAIT");
                bool called=t<=2 && radio.CallRescue(true);
                Check(seed,t,called?1:0,radio.Eta,radio.Landing(true)??"-",radio.Landing(false)??"-");
                radio=radio.Snapshot(ReferenceTurn.Version);
            }
        }
        for(uint seed=0;seed<128;seed++)
        {
            // Childs and Blair in the Lab with Garry on turn 3, then Garry alone in a corridor.
            var ask=Interview(seed,5,false,new[]{(0,new[]{5,9,6,5,0,8,2,2}),
                (3,new[]{-2,6,6,6,-2,-2,-2,-2}),(4,new[]{-2,-2,-2,-1,-2,-2,-2,-2})});
            Check(seed,Ask(ask,3).Substring(12),ask.MainState);
        }
        foreach(uint seed in new uint[]{0,1,0xfedcba98,0x5eedb112})
        for(int origin=0;origin<400;origin++)
        {
            if(ReferenceTurn.Neighbors(origin).Length==0) continue;
            foreach(string dest in new[]{"v_nw","v_nc","v_ne_in","v_ne","v_cw","v_cc",
                "v_ce_in","v_ce","v_sw","v_sc","v_se_in","v_se"})
            {
                var vent=new ReferenceTurn(seed,1,origin);
                string offers=string.Join(",",vent.Offers().Where(x=>x.StartsWith("VENT_MOVE:")).Select(x=>x.Substring(10)));
                bool accepted=vent.Step("VENT_MOVE:"+dest);
                Check(seed,origin,dest,offers,accepted?1:0,vent.Position,vent.InVent?1:0,vent.MainState);
            }
        }
        var ledger=new[]{(2,new[]{5,6,5,5,6,-1,9,3}),(3,new[]{5,6,6,6,-1,5,5,3}),(4,new[]{1,7,1,1,-1,8,7,3}),
            (5,new[]{-1,7,-1,-1,-2,8,7,6}),(6,new[]{1,8,9,9,-2,8,3,6}),(7,new[]{5,8,5,0,-2,6,3,6})};
        var talks=new List<object[]>();
        for(uint seed=1;seed<=128;seed++) foreach(bool thing in new[]{false,true})
        {
            var talk=Interview(seed,8,thing,ledger);
            foreach(int i in new[]{3,3,2,3,2,2})
            {
                string said=Ask(talk,i);
                var view=Map(Map(Json.DeserializeObject(Json.Serialize(talk.PublicFrame())))["view"]);
                var totals=new[]{3,2}.Select(j=>Map(((object[])view["crew"])[j])).SelectMany(c=>new[]{
                    c["evidenceScore"],((object[])c["statements"]).Length,c["contradictionCount"]});
                talks.Add(new object[]{seed,thing?1:0,Crew[i],said,string.Join("|",totals),view["paranoia"],talk.MainState});
            }
        }
        int observations=0;
        foreach(string row in File.ReadLines(args[0]).Skip(line).Take(1206).ToArray())
        {
            Observation(row);
            observations++;
        }
        if(observations!=1206) throw new Exception("observation rows "+observations);
        foreach(var row in talks) Check(row);
        foreach(string row in File.ReadLines(args[0]).Skip(line).Take(1920).ToArray()) Accusation(row);
        foreach(string row in File.ReadLines(args[0]).Skip(line).ToArray()) Choice(row);
        if(expected.ReadLine()!=null) throw new Exception("extra rows");
        Console.WriteLine($"PASS {line} M17 subset rows");
        Sessions();
    }
}
