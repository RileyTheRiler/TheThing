using System;
using System.IO;
using System.Linq;
using Rose.Simulation.M17;

class Runner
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
        if(fields[3]=="radio") return ReferenceTurn.RadioSetup(seed,limit);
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
                @"^([NSEW]|WAIT|CALL_RESCUE|(INTERROGATE|OBSERVE):[a-z]+|VENT_MOVE:v_[a-z_]+|[a-z_]+/(OPEN|CLOSE|LOCK|UNLOCK))$"))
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
        void Same(string variant)
        {
            if(baseline!=Json.Serialize(twin.PublicFrame()))
                throw new Exception($"privacy {variant} at {state.Turn}");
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
        var health=(int[])Hidden("hp");
        var view=(System.Collections.Generic.Dictionary<string,object>)Json.DeserializeObject(baseline);
        var crew=(object[])((System.Collections.Generic.Dictionary<string,object>)view["view"])["crew"];
        for(int i=1;i<health.Length;i++)
            if(health[i]>0 && !(bool)((System.Collections.Generic.Dictionary<string,object>)crew[i])["inSight"])
                health[i]=health[i]==1?2:health[i]-1;
        Same("unseen health");
    }

    static readonly string[] Crew={"macready","childs","blair","garry","copper","palmer","norris","fuchs"};

    static System.Collections.Generic.Dictionary<string,object> Map(object value)=>
        (System.Collections.Generic.Dictionary<string,object>)value;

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
        var main=new Stream32(1);
        main.Shuffle(new[]{"childs","blair","garry","copper","palmer","norris","fuchs"});
        Check(main.State,ReferenceTurn.Question(main,3,"Garry",1,new[]{(0,"Rec Room",new[]{"MacReady"})}));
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
            var rng=new Stream32(seed);
            string reply=ReferenceTurn.Question(rng,3,"Garry",5,new[]{
                (0,"Rec Room",new[]{"MacReady"}),
                (3,"Lab",new[]{"Blair","Childs"}),
                (4,(string)null,Array.Empty<string>())});
            Check(seed,reply,rng.State);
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
        int observations=0;
        foreach(string row in File.ReadLines(args[0]).Skip(line).ToArray())
        {
            Observation(row);
            observations++;
        }
        if(observations!=1206) throw new Exception("observation rows "+observations);
        if(expected.ReadLine()!=null) throw new Exception("extra rows");
        Console.WriteLine($"PASS {line} M17 subset rows");
    }
}
