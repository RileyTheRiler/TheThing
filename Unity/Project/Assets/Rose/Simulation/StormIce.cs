using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // Outside. One companion, one rope, a small bag, and a body that is running out of heat.
    internal sealed partial class Storm
    {
        const int BagSize = 4;
        static readonly Dictionary<string, string> ItemNames = new Dictionary<string, string>
        {
            ["coupling"] = "Brass coupling", ["diesel"] = "Fuel can", ["pouch"] = "Chart pouch",
            ["belt"] = "Spare belt", ["log"] = "Station log", ["kit"] = "Medical kit", ["case"] = "Steel case", ["batteries"] = "Batteries",
            ["notebook"] = "Green notebook", ["tins"] = "Four tins", ["flare"] = "Flare",
        };
        int Size(string item) => item == "coupling" || item == "diesel" ||
            item == "case" && (legacy || companion != Blair) ? 2 : 1;
        readonly List<string> bag = new List<string>();
        readonly Dictionary<string, List<string>> left = new Dictionary<string, List<string>>
        {
            ["snowcat"] = new List<string> { "belt", "log", "kit" },
            ["hut"] = new List<string> { "case", "batteries", "notebook", "tins" },
        };
        int BagRoom => BagSize - bag.Sum(Size);
        int warmth = 8, companion;
        bool found, slack, person, fuelHome;
        // Together, ahead, carried, sled or left
        string rescue;

        // Always enough to reach the shed and start for home.
        bool Spare(int cost) => warmth - cost >= 3;

        string Detour(string stop)
        {
            bool only = !Spare(4) || done.Contains(stop == "hut" ? "snowcat" : "hut");
            string reason = string.Join(", ", Gifts.Where(g => Owed(g.vow) && left[stop].Contains(g.item)).Select(g => Names[g.who]));
            return "1 there + 1 search" + (only ? ". Last stop" : "") +
                (reason.Length > 0 ? ". For " + reason : "");
        }

        void BeginIce()
        {
            companion = Home.First(i => job[i] == Along);
            Part = StormPart.Ice;
            talking = -1;
            warmth = 8 + (built.Contains("liners") ? 2 : 0) + (done.Contains("rested") ? 1 : 0)
                - hunger[Mac] - (done.Contains("dog.coat") ? 1 : 0);
            foreach (int i in Home.Where(p => p != companion)) place[i] = null;
            GoIce("yard");
            See("You and " + Names[companion] + " go out on one rope. The door shuts behind you, and the station is gone. Not dark. Gone.");
            See("There's a dent in the outside of the door, low down, and frozen blood in the dent. Whoever hit it was on their knees.");
            if (!legacy)
            {
                if (companion == Blair) Speak(Blair, "\"I'll take one end of the sample case. Leaves you an extra space.\"");
                if (companion == Copper) Speak(Copper, "\"I'll splint anything that's broken. After that we'll need heat or a kit.\"");
                if (companion == Childs) Speak(Childs, "\"If there's a drum out there I'll drag it in. Just get him home.\"");
            }
        }

        void GoIce(string to)
        {
            here = to;
            place[companion] = to;
        }

        void Chill(int cost)
        {
            bool warm = warmth > 3;
            warmth = Math.Max(0, warmth - cost);
            if (warm && warmth <= 3 && warmth > 0) See("You can't feel the rope any more. You look down to check you're holding it.");
        }

        void March(string id, string label, string to, int cost, string text, Action then = null, string hint = null) =>
            Offer("ICE:" + id, label, StormKind.Go, () =>
            {
                GoIce(to);
                See(text);
                Chill(cost);
                then?.Invoke();
            }, cost, to, hint);

        void IceOffers()
        {
            if (person)
            {
                RescueOffers();
                return;
            }
            if (slack)
            {
                Offer("ROPE:haul", "Haul the rope in", StormKind.Say, () => Slack(0));
                Offer("ROPE:call", "Call " + Poss(companion) + " name", StormKind.Say, () => Slack(1));
                Offer("ROPE:still", "Stand still and listen", StormKind.Say, () => Slack(2));
                return;
            }
            if (here != "shed" && !done.Contains("rope.talk") && here != "yard")
                Offer("TALK:" + Id[companion], "Talk to " + Names[companion], StormKind.Talk, RopeTalk, 0, Id[companion]);
            switch (here)
            {
                case "yard":
                    if (!done.Contains("tracks"))
                        Offer("LOOK:tracks", "Look at the snow by the door", StormKind.Look, () =>
                        {
                            done.Add("tracks");
                            See("One set of boots, going away from the door. After ten yards there are knees as well. The trail follows the rope towards the fuel shed.");
                            Note(missing, "Seen", "One trail still visible between the door and the fuel shed. The snow is filling it in.");
                        }, 0, "tracks");
                    March("rope", "Follow the rope out", "rope", 1, "You go hand over hand. The snow comes sideways, and then it comes from below.", () =>
                    {
                        slack = true;
                        See("Halfway along, the rope behind you goes slack.");
                    });
                    break;
                case "rope":
                    if (!done.Contains("snowcat") && Spare(2))
                        March("snowcat", "Snowcat / belt, log, medical kit", "snowcat", 1, "The snowcat is a hump with an aerial. You dig out the door with your forearms.", () => done.Add("snowcat"), Detour("snowcat"));
                    if (!done.Contains("hut") && Spare(2))
                        March("hut", "Hut / case, batteries, book, tins", "hut", 1, "The drill hut's door is open. It has been open a while. Snow has come in and sat down.", () => done.Add("hut"), Detour("hut"));
                    March("shed", "Go on to the fuel shed", "shed", 1, "The shed is a corner of something, then a wall, then a door with a light under it.", FindMissing,
                        "1 there + 2 or 3 home. No more stops");
                    break;
                case "snowcat":
                    Search("snowcat", "Search the cab", "The seat is still warm on one side. No. It's the heater. It's only the heater.",
                        "There's a voice on the radio, very faint, reading out a list. You hear the word MacReady. Then you hear it again, from the beginning.");
                    Goods("snowcat");
                    March("back", "Back to the rope", "rope", 0, "You find the rope with your boot.");
                    break;
                case "hut":
                    Search("hut", "Search the hut", "The core rack is empty. In the middle of the floor there's a block of ice the size of a wardrobe, melted from the inside.",
                        "The hollow has shoulders.");
                    Goods("hut");
                    March("back", "Back to the rope", "rope", 0, "You leave the door as you found it. You go back and shut it.");
                    break;
            }
        }

        void Search(string id, string label, params string[] text)
        {
            if (done.Contains("search." + id) || !Spare(1)) return;
            Offer("SEARCH:" + id, label, StormKind.Work, () =>
            {
                done.Add("search." + id);
                foreach (string line in text) See(line);
                if (id == "hut") Note(-1, "Seen", "Something the size of a person melted its way out of the ice in the drill hut.");
                Chill(1);
            }, 1);
        }

        void Goods(string at)
        {
            if (!done.Contains("search." + at)) return;
            foreach (string item in left[at].ToArray())
            {
                string what = item;
                if (Size(what) > BagRoom) continue;
                Offer("TAKE:" + what, "Take " + Article(what), StormKind.Work, () =>
                {
                    left[at].Remove(what);
                    bag.Add(what);
                    See(Taking(what));
                }, 0, what, (Size(what) == 1 ? "1 space" : Size(what) + " spaces") + (Owed(what) ? ". You promised" : ""));
            }
            foreach (string item in bag.ToArray())
            {
                string what = item;
                if (what == "flare") continue;
                Offer("DROP:" + what, "Leave " + Article(what) + " here", StormKind.Work, () =>
                {
                    bag.Remove(what);
                    left[at].Add(what);
                    See("You put " + Article(what) + " down. Once you're back on the rope you can't return for it.");
                }, 0, what, Owed(what) ? "You promised to bring this back" : "Free " + Size(what) + (Size(what) == 1 ? " space" : " spaces"));
            }
        }

        static string Article(string item) => "the " + ItemNames[item].ToLowerInvariant();
        static string Taking(string item)
        {
            switch (item)
            {
                case "belt": return "The belt is stiff as a hoop. It goes over your shoulder like a medal.";
                case "log": return "The log falls open at the last page by itself. OFFERED FLIGHT. DECLINED. ALL WELL. You close it.";
                case "kit": return "A medical kit, seal unbroken. It weighs almost nothing and you feel better for it.";
                case "case": return "The case is shut. It's heavier than steel ought to be, and colder than the air.";
                case "batteries": return "The lamp goes out when you take them. You hadn't noticed it was the only light.";
                case "notebook": return "The green notebook. There are, in fact, a lot of drawings of Blair.";
                default: return "Four tins with no labels. Supper, or possibly paint.";
            }
        }

        void Slack(int choice)
        {
            slack = false;
            bool odd = legacy ? Chance(thing[companion] ? 70 : 25) : choice == 2 || trust[companion] <= 3;
            talking = companion;
            if (choice == 0) See("It comes in light, far too light, and then all at once there's a weight on it.");
            else if (choice == 1) See("The wind takes the name away. Something out there says it back.");
            else See("Wind. Wind. Then boots.");
            if (odd)
            {
                See(Names[companion] + " walks up out of the dark on the wrong side of you, holding the end of the rope.");
                Speak(companion, "\"Knot slipped. I was right behind you.\"");
                See("The knot hasn't slipped. It's been untied. Though you couldn't say your own fingers wouldn't do the same, in this.");
                Note(companion, "Seen", Names[companion] + " came off the rope outside and came back from the wrong side. The knot had been undone.", legacy ? null : "rope");
            }
            else
            {
                See(Names[companion] + " is down in a drift to the waist, and laughing, or something like laughing.");
                Speak(companion, "\"Don't. Don't say anything. Just pull.\"");
                Trust(companion, choice == 0 ? 2 : 1);
            }
            if (!legacy)
                See("The rope forks. Allow one warmth to reach a side stop and one to search it. Save three for the shed and a light carry home, four for a heavy one.");
        }

        static readonly Reply[] Rope =
        {
            null,
            R(null, "\"You know what I can't stop thinking? If one of them's not right, it's already fixed my engine. It's already passed me a wrench.\"", next: new[]
            {
                R("\"Has anyone been too helpful?\"", "\"See, now that's an ugly question. Yeah. You, tonight.\"", 1),
                R("\"Keep your mind on the rope.\"", "\"My mind's never been anywhere else.\"", 0),
            }),
            R(null, "\"If you find me out here some day, and I say something that sounds like me, ask me what I was wrong about.\"", next: new[]
            {
                R("\"What were you wrong about?\"", "\"I said it needed a few minutes. I think it's quicker.\"", 1, "Blair now thinks it needs less than a few minutes."),
                R("\"You're never wrong.\"", "\"There. That's what it would say.\"", 0),
            }),
            R(null, "\"I should tell you about the flight. In case only one of us goes back.\"", next: new[]
            {
                R("\"You told me already.\"", "\"Did I?\"|Garry walks a while. \"I've been practising so long I wasn't sure.\"", 1, when: s => s.done.Contains("topic.log")),
                R("\"Tell me.\"", "\"They offered. I said no. That's all of it. It's shorter out loud.\"", 1, "Garry turned down the last flight out before the storm."),
                R("\"Tell them, not me.\"", "\"Yes. Everyone says that.\"", 0),
            }),
            R(null, "\"If it's bad when we get there, let me look first. You make a face.\"", next: new[]
            {
                R("\"I don't make a face.\"", "\"You're making it now.\"", 1),
                R("\"Look all you want.\"", "\"Thank you. Nobody ever says that as if they mean it.\"", 1),
            }),
            R(null, "\"I had a good joke for this. It's gone. It's frozen in there. It's a very small joke in a block of ice.\"", next: new[]
            {
                R("\"Tell it when it thaws.\"", "\"You'll be sorry.\"", 1),
                R("\"Are you scared?\"", "\"I'm so scared I'm being quiet, Mac. That was me being quiet.\"", 1),
            }),
            R(null, "Norris stops, one glove inside the coat.|\"Just listening to the engine.\"", next: new[]
            {
                R("Stop too, and fuss with your boot.", "Neither of you mentions it. After a minute Norris nods.", 2),
                R("\"We have to keep moving.\"", "\"Yes. We do, don't we.\"", -1),
            }),
            R(null, "\"I keep counting us. One, two. One, two. It's a very short count, and I keep losing my place.\"", next: new[]
            {
                R("\"One.\"", "\"...Two.\"|You do it all the way to the turn.", 2),
                R("\"Save your breath.\"", "\"Yes. Yes. Two.\"", 0),
            }),
        };

        void RopeTalk()
        {
            done.Add("rope.talk");
            talking = companion;
            Answer(Rope[companion]);
        }

        // The shed

        static readonly string[] Hurt =
        {
            null, "\"Took you long enough.\"|Childs' leg is bent somewhere legs don't.", "Blair is sitting very upright, packing snow around one ankle.|\"It's broken. I've checked twice.\"", null,
            "\"Compound, tib and fib. I'd send me home.\"|Copper is grey with it.", "\"Hey, Mac. I found the shed.\"|Palmer's leg is folded the wrong way under him.",
            "\"Oh, thank goodness. I'm so sorry about this.\"|There's a lot of blood frozen into one boot.", "\"One,\" says Fuchs, and then sees there are two of you, and starts to cry.",
        };

        void FindMissing()
        {
            found = true;
            person = true;
            place[missing] = "shed";
            hurt[missing] = true;
            talking = missing;
            Voice(missing, Hurt[missing]);
            if (!legacy && done.Contains("penguin"))
                Speak(missing, "\"Do the penguin for me, Mac. Just until I can feel my feet.\"");
            Speak(missing, "\"I only stepped out to look. The door shut behind me and I heard the bar drop. That was me knocking. Twice. Nobody came.\"");
            replies = new[]
            {
                R("\"Who dropped the bar?\"", null, 0, then: s =>
                {
                    s.Speak(s.missing, "\"I had the lamp on the little window. I saw a glove. Grey wool, mended across the knuckles in red. That's all. I'm sorry. That's all I saw.\"");
                    s.Note(s.missing, "Heard", Names[s.missing] + " says a hand in a grey glove, mended in red, dropped the bar.");
                    s.done.Add("glove");
                }),
                R("\"Why did you go outside?\"", null, 0, then: s =>
                {
                    s.Speak(s.missing, "\"Somebody called my name. From out here. I thought it was you.\"");
                    s.See("It wasn't you.");
                    s.Speak(s.missing, "\"And there was a hand on the bar. Grey glove. Mended in red. I saw it through the window, and then it was gone.\"");
                    s.Note(s.missing, "Heard", Names[s.missing] + " says a voice outside called, and a hand in a grey glove, mended in red, dropped the bar.");
                    s.done.Add("glove");
                }),
            };
        }

        void RescueOffers()
        {
            string m = Names[missing], c = Names[companion];
            if (!done.Contains("drum"))
                Offer("LOOK:drum", "Look at the fuel", StormKind.Look, () =>
                {
                    done.Add("drum");
                    See("One full drum. Three nights of heat. It takes two people to lift it, or one person and a lot of time.");
                    Note(-1, "Seen", "One drum in the shed is three nights of heat. At home there are two nights left.");
                }, 0, "drum");
            void Home(string how, string label, int cost, string hint) =>
                Offer("HOME:" + how, label, StormKind.Next, () => GoHome(how, cost), cost, null,
                    (cost > warmth ? "Frostbite. " : "") + hint);
            if (built.Contains("sled")) Home("sled", "Sled / " + m + " and fuel", legacy ? 3 : 2, "Bring both home together");
            if (!legacy && built.Contains("flare")) Home("flare", "Flare / " + m + " and fuel", 2, "Spend the flare. Stay in sight");
            Home("together", "Carry " + m + " together", 2, "Leave the fuel. Nobody is alone");
            Home("ahead", c + " carries " + m, 3, !legacy && RiskToCarrier ? c + " risks injury. You drag fuel" : "You drag fuel. They'll be alone");
            Home("carried", "You carry " + m, 3, !legacy && !CanHaul ? c + " may lose the drum" : c + " drags fuel out of sight");
            Home("left", "Leave " + m + " for fuel", legacy ? 3 : 2, "He may die. Everyone will know");
        }

        bool CanHaul => companion == Childs || Willingness(companion) >= 5;
        bool RiskToCarrier => hunger[companion] > 0 || fatigue[companion] > 0;

        void GoHome(string how, int cost)
        {
            string m = Names[missing], c = Names[companion];
            rescue = how;
            person = false;
            talking = -1;
            bool frozen = warmth < cost;
            Chill(cost);
            switch (how)
            {
                case "flare":
                    built.Remove("flare");
                    fuelHome = true;
                    See("You lash the flare to the drum. By its red light " + c + " can follow in your tracks, Palmer on his back. You pull the drum all the way home.");
                    Trust(missing, 2);
                    Trust(companion, 2);
                    Note(-1, "Seen", "We spent the flare bringing Palmer and the drum in together.");
                    break;
                case "sled":
                    fuelHome = true;
                    See("It pulls to the left the whole way. You lean right and curse, and " + m + " apologises to you from under a blanket.");
                    Trust(missing, 3);
                    break;
                case "together":
                    See("You make a chair of your arms. The drum stays behind with its light on it. Three nights, sitting there.");
                    Trust(missing, 3);
                    Trust(companion, 1);
                    break;
                case "ahead":
                    fuelHome = true;
                    See(c + " gets " + m + " up across the shoulders and goes. In ten steps you can't see them. In twenty you can't hear them.");
                    See("You drag the drum. Twice you think you hear them stop.");
                    Trust(missing, 2);
                    if (!legacy && RiskToCarrier)
                    {
                        hurt[companion] = true;
                        Trust(companion, -2);
                        See("At the door " + c + " can't straighten up. You take the last few steps with a man on each arm.");
                        Note(companion, "Seen", c + " was hurt carrying Palmer alone.");
                    }
                    if (legacy && thing[missing] != thing[companion] && Chance(60))
                        Convert(thing[missing] ? missing : companion, thing[missing] ? companion : missing, "on the rope, coming home");
                    break;
                case "carried":
                    See(m + " weighs what a person weighs. You feel every breath through your coat, and you count them.");
                    Trust(missing, 3);
                    if (legacy ? Chance(thing[companion] ? 45 : trust[companion] >= 5 ? 90 : 60) : CanHaul)
                    {
                        fuelHome = true;
                        See(c + " comes in a long time after you, with the drum, and lies down on the floor beside it.");
                        Trust(companion, 1);
                    }
                    else
                    {
                        See(c + " comes in a long time after you, with nothing.");
                        Speak(companion, "\"It went through the crust. I had it, and then I didn't.\"");
                        Note(companion, "Heard", c + " says the fuel drum went through the ice. Nobody else saw.", legacy ? null : "fuel");
                        if (legacy && thing[companion]) events.Add(c + " let the drum go on purpose.");
                    }
                    break;
                default:
                    fuelHome = true;
                    Speak(missing, "\"You'll come back.\"");
                    See("It isn't a question, so you don't answer it. You leave the lamp. You put your blanket round " + m + ", and you don't look at the lamp again.");
                    Trust(companion, -2);
                    Note(missing, "Seen", "You left " + m + " in the fuel shed.");
                    break;
            }
            if (frozen)
            {
                hurt[Mac] = true;
                See("You're on the floor of the hall. You don't remember the last part. Two of your fingers are white, and they don't belong to you.");
            }
            if (fuelHome) fuel += 3;
            Night();
            BeginMorning();
        }
    }
}
