using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // Who the crew are, and the free hours before supper.
    internal sealed partial class Storm
    {
        sealed class Reply
        {
            public string Prompt, Text, Hint;
            public int Trust;
            public string Fact;
            public (string key, string text)? Vow;
            public Reply[] Next;
            public Func<Storm, bool> When;
            public Action<Storm> Then;
        }

        sealed class Topic
        {
            public string Key;
            public Reply Lead;
        }

        static Reply R(string prompt, string text, int trust = 0, string fact = null, (string, string)? vow = null,
            Action<Storm> then = null, Func<Storm, bool> when = null, string hint = null, params Reply[] next) =>
            new Reply { Prompt = prompt, Text = text, Trust = trust, Fact = fact, Vow = vow, Then = then, When = when,
                Hint = hint, Next = next };
        static Topic T(string key, Reply lead) => new Topic { Key = key, Lead = lead };

        // Leading quotes mean the person says it. Anything else is what MacReady sees.
        void Voice(int who, string text)
        {
            foreach (string part in text.Split('|'))
            {
                string line = part.Trim();
                if (line.StartsWith("\"", StringComparison.Ordinal)) Speak(who, line);
                else See(line);
            }
        }

        void Answer(Reply reply)
        {
            replies = null;
            Trust(talking, reply.Trust);
            if (reply.Text != null) Voice(talking, reply.Text);
            if (reply.Fact != null) Note(talking, "Heard", reply.Fact);
            if (reply.Vow.HasValue) Vow(talking, reply.Vow.Value.key, reply.Vow.Value.text);
            if (reply.Next != null && reply.Next.Length > 0) replies = reply.Next;
            reply.Then?.Invoke(this);
        }

        static readonly string[] Greeting =
        {
            null,
            "\"Pull up a chair, Mac. Not that one. That one's got Palmer's luck on it.\"",
            "Blair doesn't look up from the microscope.|\"Close the door. It matters less than I'd like, but close it.\"",
            "\"MacReady. Good. Somebody who'll listen to a number.\"",
            "\"If you're bleeding, sit. If you're not, sit anyway. I'm tired of talking to the cabinet.\"",
            "\"Mac! Settle something. Does a pair of threes beat Childs' bad attitude?\"",
            "Norris is slicing one onion as if there were two hundred people coming.|\"Hello, Mac. Mind the knife.\"",
            "\"Oh, good, it's you. I mean, not good. I mean I'm glad it's you.\"",
        };

        // Each person has one private memory you can come back to in the morning.
        static readonly Topic[][] Evening =
        {
            null,
            new[]
            {
                T("boat", R("\"What would you be doing if you weren't here?\"",
                    "\"Sanding a boat. Twenty-two foot. She's in my brother's garage in Tampa with a sheet over her. Name's Loretta.\"",
                    1, "Childs is building a boat called Loretta in a brother's garage.", next: new[]
                    {
                        R("\"You'll finish her.\"", "\"Yeah. That's what a man says about a boat.\"|Childs smiles at the cards, not at you.", 1),
                        R("\"Does she float?\"", "\"She's got no bottom yet, Mac. So, no.\"|It gets a real laugh, which Childs seems to regret.", 1),
                    })),
                T("generator", R("\"How's the generator?\"",
                    "\"Running on spit. The belt's cracked right through. There's a good one in the snowcat, half a mile down the rope, under eight feet of nobody's going.\"",
                    0, "The generator belt is cracked. There is a spare in the snowcat.", next: new[]
                    {
                        R("\"If I'm ever out there, I'll bring it.\"", "\"I'm going to remember you said that.\"", 1,
                            vow: ("belt", "Bring Childs the spare belt from the snowcat.")),
                        R("\"Can't Palmer rig something?\"", "\"Palmer did rig something. That's the spit.\"", 0),
                    })),
                T("palmer", R("\"You and Palmer getting along?\"",
                    "\"He leaves my tools in the snow and tells me a joke about it. So I'm out a wrench and I've heard a joke.\"",
                    0, "Childs doesn't trust Palmer's work on the generator.", next: new[]
                    {
                        R("\"Cut him some slack. He misses his kid.\"", "\"Everybody misses somebody. I still count my wrenches.\"", -1),
                        R("\"I'd want my wrenches back too.\"", "\"Thank you.\"|Childs deals you in without being asked.", 1),
                    })),
            },
            new[]
            {
                T("dog", R("\"What did you find in the kennel?\"",
                    "\"Four dogs, I thought. I counted the legs again this morning.\"|Blair turns the microscope towards you. The blood on the slide is moving away from the lamp.",
                    0, "Something in the kennel copied a dog. Its blood pulls away from heat.",
                    then: s => s.done.Add("knows"), next: new[]
                    {
                        R("\"Copied it how?\"", "\"Completely. It ate from the bowl. It wagged. It needs to be alone with you, and it needs a few minutes. That's all I'm sure of.\"", 1,
                            "Blair: it needs to be alone with one person, for a few minutes."),
                        R("\"Who else have you told?\"", "\"Fuchs. And now you. Think about why I stopped there.\"", 1,
                            "Only Blair, Fuchs and you know about the dog."),
                        R("\"You need some sleep.\"", "\"Yes. I'd like to be the only one in the room when I do.\"", -1),
                    })),
                T("case", R("\"What's worrying you most?\"",
                    "\"The drill hut. We left a sample case there the day the storm came in. Steel, so big. If it's still shut I can sleep. If anyone opens it, I'd rather it were me.\"",
                    0, "Blair left a sealed steel case in the drill hut.", next: new[]
                    {
                        R("\"I'll bring it back shut.\"", "\"Shut, MacReady. Say it again when you're holding it.\"", 1,
                            vow: ("case", "Bring Blair's sample case back from the drill hut, unopened.")),
                        R("\"Better it stays out there.\"", "\"That was my other idea.\"", 0),
                    })),
                T("heron", R("\"Were you always like this about dead things?\"",
                    "\"Since I was nine. I found a heron behind the school and wanted to know where it kept its voice.\"",
                    1, "The first thing Blair ever cut open was a heron.", next: new[]
                    {
                        R("\"Did you find it?\"", "\"No. That's the whole career, really.\"", 1),
                        R("\"That's a sad story.\"", "\"Is it? I was delighted.\"", 0),
                    })),
            },
            new[]
            {
                T("food", R("\"What's the number?\"", null, then: s =>
                    {
                        s.Speak(Garry, "\"" + Count(s.food) + " tins. Eight mouths. Four more days, if the forecast holds. Go on, you do it. I'm sick of doing it.\"");
                        s.Note(Garry, "Heard", "Garry counted " + s.food + " tins for eight people and at least four more days.");
                    }, next: new[]
                    {
                        R("\"Then we go short from tonight.\"", "\"I hoped you'd say it. It sounds better from someone they like.\"", 1),
                        R("\"Let them have one good meal.\"", "\"I'd like that too. I'd like a lot of things that aren't in the tins.\"", 0),
                        R("\"I'll save eight for tomorrow night.\"", "Garry draws a box around the last eight marks.|\"There. I can stop counting those.\"",
                            vow: ("reserve", "Leave Garry eight tins for the next supper after breakfast."),
                            when: s => !s.legacy, hint: "Promise to keep eight tins in reserve"),
                    })),
                T("log", R("\"You've been staring at that radio all day.\"",
                    "\"There was a flight. The morning before. They asked if I wanted it, and I said we were fine.\"|Garry squares a stack of paper that was already square.|\"It's written down. The log's in the snowcat.\"",
                    0, "Garry turned down the last flight out. It is written in the log in the snowcat.", next: new[]
                    {
                        R("\"If I find it, I'll bring it straight to you.\"", "\"Unread, I'd hope.\"|\"But I won't ask that.\"", 1,
                            vow: ("log", "Bring Garry the station log from the snowcat.")),
                        R("\"The others should hear that from you.\"", "\"They should. Not at supper.\"", 0),
                        R("\"You did this to us.\"", "\"Yes.\"|Garry turns the dial one notch, to nothing.", -2),
                    })),
                T("watch", R("\"Why two watches?\"",
                    "\"This one's ours. That one's Duluth. My wife puts the porch light on at six, and I like to know when it's on.\"",
                    1, "Garry keeps a second watch on Duluth time.", next: new[]
                    {
                        R("\"Is it on now?\"", "Garry looks.|\"Eleven more minutes.\"|You both wait for some of them.", 1),
                        R("\"You should be with her.\"", "\"She says the house is quieter to clean.\"", 0),
                    })),
            },
            new[]
            {
                T("kits", R("\"What have we got if someone gets hurt?\"",
                    "\"Three kits. One kit is one bad night. After that I'm just somebody holding your hand.\"",
                    0, "There are three medical kits. Each one treats one person.", next: new[]
                    {
                        R("\"I won't touch them without asking you.\"", "\"People say that right up until they're scared.\"|\"But thank you.\"", 1,
                            vow: ("ask", "Don't use a medical kit without asking Copper.")),
                        R("\"Then lock them up.\"", "\"From whom? No, go on. From whom?\"", 0),
                    })),
                T("orange", R("\"Who taught you to stitch?\"",
                    "\"An orange. A whole crate of them, in my mother's kitchen. She made marmalade out of my mistakes.\"",
                    1, "Copper learned to stitch on oranges.", next: new[]
                    {
                        R("\"Was it any good?\"", "\"It had thread in it. We ate it for a year.\"", 1),
                        R("\"I'd have used a pig's foot.\"", "\"You'd have had worse marmalade.\"", 1),
                    })),
                T("crew", R("\"Who are you worried about?\"",
                    "\"Norris takes the stairs in two goes. Fuchs hasn't slept. Blair washes till it bleeds. And you ask about everyone but yourself.\"",
                    0, "Copper says Norris gets out of breath and Fuchs isn't sleeping.", next: new[]
                    {
                        R("\"I'm fine.\"", "\"That's four for four, then.\"", 0),
                        R("\"I miss those lousy dogs.\"", "\"I still wake up at five to let them out. It's been two months.\"", 2),
                    })),
            },
            new[]
            {
                T("girl", R("\"What's on the tape?\"",
                    "\"Wind, mostly. It's for my kid. She turns six on Sunday and she wants a minute of Antarctica.\"|He turns the recorder so you can read the label. ONE MINUTE, DAD.",
                    1, "Palmer's daughter turns six on Sunday.", next: new[]
                    {
                        R("\"Get me on it. I'll do a penguin.\"", "It is a terrible penguin. He plays it back three times.", 2, then: s => s.done.Add("penguin")),
                        R("\"She'll like that.\"", "\"She'll say it's too short. She says that about everything I do.\"", 1),
                    })),
                T("batteries", R("\"Is it still running?\"",
                    "\"Batteries are going. There's a lamp in the drill hut that takes the same ones. I'm not asking. I'm just telling you about a lamp.\"",
                    0, "The lamp in the drill hut has batteries that fit Palmer's recorder.", next: new[]
                    {
                        R("\"I'll get your batteries.\"", "\"You're a prince. Don't tell Childs, he'll want a throne.\"", 1,
                            vow: ("batteries", "Bring Palmer batteries from the drill hut.")),
                        R("\"Nobody's dying for a tape.\"", "\"No. Course not.\"|He winds the cord very neatly.", -1),
                    })),
                T("wrench", R("\"Childs says you leave tools in the snow.\"",
                    "\"One wrench. One time.\"|\"Okay, I know where it is. It's under the generator. I dropped it and I couldn't reach and he was looking at me.\"",
                    0, "Palmer dropped Childs' wrench under the generator and won't admit it.", next: new[]
                    {
                        R("\"Tell him.\"", "\"In front of people?\"", 0),
                        R("\"I'll fish it out. You never said a word.\"", "\"Prince. I said it before and I'll say it again.\"", 1,
                            then: s => s.done.Add("wrench")),
                    })),
            },
            new[]
            {
                T("chest", R("\"You all right? You've gone grey.\"",
                    "Norris puts the knife down to answer.|\"It comes and goes. Like a hand, here. Please don't tell Copper. I'd be sent to lie down, and then I'd have to lie there.\"",
                    0, "Norris has chest pains and hasn't told Copper.", next: new[]
                    {
                        R("\"I'll keep it to myself.\"", "\"You're kind. I'll do your washing up.\"", 1,
                            vow: ("chest", "Keep Norris's chest pains secret.")),
                        R("\"I can't promise that.\"", "\"No. I don't suppose you can.\"|The knife starts again, slower.", 0),
                    })),
                T("cigarette", R("\"What's in the tin?\"",
                    "\"My last cigarette. I gave up in March, and I keep one in with the rock hammers so I know I could.\"",
                    1, "Norris keeps one last cigarette with the rock hammers.", next: new[]
                    {
                        R("\"What are you saving it for?\"", "\"A very good day or a very bad one. I thought I'd know.\"", 1),
                        R("\"I'll split it with you.\"", "\"Ha. You'd have to find it first.\"", 1),
                    })),
                T("supper", R("\"What's for supper?\"",
                    "\"Beans, and an onion's worth of hope. Garry gave me an opener and a look.\"",
                    0, null, next: new[]
                    {
                        R("Peel the potatoes nobody has.", "You stand beside Norris and do nothing useful, quietly. It seems to help.", 1),
                        R("\"Make it stretch.\"", "\"It's stretched, Mac. You can see through it.\"", 0),
                    })),
            },
            new[]
            {
                T("sleep", R("\"When did you last sleep?\"",
                    "\"I do the last page first. Of books, I mean. I always read the ending so I can relax. I can't find the last page of this one.\"",
                    1, "Fuchs always reads the last page of a book first.", next: new[]
                    {
                        R("\"Then we write it.\"", "\"That's either very comforting or a terrible thing to say.\"", 1),
                        R("\"Lie down before you fall down.\"", "\"After supper. Everyone's together at supper.\"", 0),
                    })),
                T("blair", R("\"What isn't Blair telling me?\"",
                    "Fuchs checks the door.|\"That it learns. The dog came when you called it. By its name. I never told it the name.\"",
                    0, "Fuchs: whatever copied the dog knew the dog's name.",
                    then: s => s.done.Add("knows"), next: new[]
                    {
                        R("\"So it would know mine.\"", "\"It would know what you'd say next.\"", 1),
                        R("\"Say that quietly.\"", "\"I've only been saying it to myself.\"", 1),
                    })),
                T("notebook", R("\"Is there any way to tell?\"",
                    "\"Heat. Blood and heat. I worked it out in my green notebook, and the notebook's in the drill hut, because I am an idiot.\"",
                    0, "Fuchs worked out a blood test. The green notebook is in the drill hut.", next: new[]
                    {
                        R("\"I'll bring you the notebook.\"", "\"Would you? It could be the most useful thing on this continent. Or it's mostly drawings of Blair.\"", 1,
                            vow: ("notebook", "Bring Fuchs the green notebook from the drill hut.")),
                        R("\"Do it from memory.\"", "\"I'll try. I'll be wrong somewhere.\"", 0),
                    })),
            },
        };

        // Only old saves have already had an incident when the evening begins.
        static readonly Topic LabDuty = T("dog", R("\"How's the winter collection?\"",
            "\"Fuchs keeps putting faces on the specimen jars. I keep washing them off. We haven't discussed it.\"",
            next: new[]
            {
                R("\"Do you have a favourite?\"", "\"The little fellow in spectacles. Looks a bit like my father.\"", 1),
                R("\"Leave him one.\"", "Blair slides one jar to the back of the shelf.", 1),
                R("\"He could be working.\"", "\"We could both be working, MacReady.\"", -1),
            }));
        static readonly Topic Whistle = T("blair", R("\"What are you whistling?\"",
            "\"Two low notes. Used to bring every dog on the base to the gate. I miss having someone that pleased to see me.\"",
            0, "Two low notes used to call the station dogs in.", next: new[]
            {
                R("Try it.", "\"That's remarkably close. Try it without your fingers next time. They're filthy.\"", 1),
                R("\"I'll come if there's food.\"", "\"So will Blair.\"", 1),
            }));
        static readonly Topic Notebook = T("notebook", R("\"What are you looking for?\"",
            "\"Green notebook. I left it out in the drill hut. A year's figures on what heat does to a frozen sample. And some drawings I'd rather Blair didn't see.\"",
            0, "Fuchs left a green notebook on heating samples in the drill hut.", next: new[]
            {
                R("\"I'll bring it back.\"", "\"Would you? Don't turn it sideways. That's when it looks like him.\"", 1,
                    vow: ("notebook", "Bring Fuchs the green notebook from the drill hut.")),
                R("\"You could start again.\"", "\"I could. It'd take another year.\"", 0),
            }));

        static Topic BeforeArrival(Topic original)
        {
            switch (original.Key)
            {
                case "dog": return LabDuty;
                case "blair": return Whistle;
                case "notebook": return Notebook;
                default: return original;
            }
        }

        static readonly string[] Rooms =
            { "rec_room", "mess_hall", "infirmary", "lab", "radio_room", "storage", "generator", "hangar", "kennel", "sleeping_quarters" };
        static string RoomName(string id)
        {
            switch (id)
            {
                case "rec_room": return "Rec Room";
                case "mess_hall": return "Mess Hall";
                case "infirmary": return "Infirmary";
                case "lab": return "Lab";
                case "radio_room": return "Radio Room";
                case "storage": return "Storage";
                case "generator": return "Generator";
                case "hangar": return "Hangar";
                case "kennel": return "Kennel";
                default: return "Sleeping Quarters";
            }
        }

        // One authored night. These are roles, NOT infections. Everyone starts the shift
        // together. The only two changes happen at the handoff and the blackout.
        void FirstShift()
        {
            missing = Palmer;
            fatigue[Fuchs] = 1;
            skipper = barrer = Fuchs;
            trio = new[] { Garry, Childs, Fuchs };
            tell[Garry] = tell[Fuchs] = 1;
            tell[Blair] = tell[Norris] = 2;
            tell[Copper] = tell[Childs] = 3;
            tellTrue[Fuchs] = tellTrue[Blair] = tellTrue[Childs] = true;
            slips[Childs] = slips[Norris] = true;
        }

        // The deal is retained only to replay older chapters.
        int missing, barrer, thief;
        int[] trio;
        // One small thing about each person that a Thing or a tired human might show.
        readonly int[] tell = new int[8];
        readonly bool[] tellTrue = new bool[8];
        readonly bool[] slips = new bool[8];
        int skipper = -1;

        void Deal()
        {
            foreach (int i in deal.Shuffle(Everyone).Take(2)) thing[i] = true;
            var lost = Everyone.Where(i => i != Garry).ToArray();
            missing = lost[deal.Range(0, lost.Length - 1)];
            // A human who was shut out saw a glove on the bar. A Thing makes the glove up.
            var others = deal.Shuffle(Everyone.Where(i => i != missing).ToArray());
            barrer = thing[missing] ? -1 : others.First(i => thing[i]);
            var humans = others.Where(i => !thing[i]).ToArray();
            trio = deal.Shuffle(thing[missing] ? humans.Take(3).ToArray()
                : new[] { barrer, humans[0], humans[1] });
            var kinds = deal.Shuffle(new[] { 1, 2, 3, 1, 2, 3, 1 });
            foreach (int i in Everyone)
            {
                bool shows = deal.Range(1, 100) <= (thing[i] ? 75 : 30);
                tell[i] = shows ? kinds[i - 1] : 0;
                // A human reason usually leaves something behind that backs it up. Usually.
                tellTrue[i] = !thing[i] && deal.Range(1, 100) <= 65;
                slips[i] = deal.Range(1, 100) <= (thing[i] ? 50 : 10);
            }
            // Somebody leaves supper alone. It is a Thing about half the time.
            var table = Everyone.Where(i => i != missing && i != Garry).ToArray();
            var odd = table.Where(i => thing[i]).ToArray();
            skipper = odd.Length > 0 && deal.Range(1, 100) <= 50 ? odd[deal.Range(0, odd.Length - 1)]
                : table.Where(i => !thing[i]).ToArray()[deal.Range(0, table.Count(i => !thing[i]) - 1)];
        }

        void Open()
        {
            place[Childs] = place[Palmer] = "rec_room";
            place[Norris] = "mess_hall";
            place[Copper] = "infirmary";
            place[Blair] = place[Fuchs] = "lab";
            place[Garry] = "radio_room";
            if (station)
            {
                See("Two taps in the radiator. Palmer holds up his mug without looking up from his cards.");
                Speak(Childs, "\"Coffee's on. Last one to the Mess takes the tray.\"");
                return;
            }
            if (legacy)
            {
                See("Third day of the storm. The wind has found a note it likes and is holding it against the station.");
                See("Childs and Palmer have the cards out. Supper is in four hours, and nobody has anywhere to be. It's almost nice.");
                return;
            }
            See("The wind has found a note it likes. Childs shuffles. Palmer cuts. It's almost nice.");
            See("Four hours till supper. Help Norris cook, try the Hangar bench or let Palmer take your money.");
        }

        string Job(int i)
        {
            if (station && Part == StormPart.Evening) return AfternoonJob(i);
            if (!legacy && keeper >= 0)
            {
                if (!alive[i] || fled[i]) return "";
                if (tied[i]) return "Tied up";
                if (OnBuckets && i == hauler) return "Hauling snow";
                if (OnBuckets && i == Norris) return "On the stove";
                if (i == keeper) return "Keeper";
                return Part == StormPart.Ice && i == companion ? "With you" : "";
            }
            if (Part == StormPart.Ice || Part == StormPart.Dark)
                return i == missing ? found ? "Hurt" : "Missing" : JobName(job[i]);
            if (tied[i]) return "Tied up";
            return "";
        }

        void Hello(int who)
        {
            talking = who;
            if (Part == StormPart.Evening)
            {
                bool first = done.Add("met." + who);
                Voice(who, station && AfternoonJob(who).Length > 0 ? OnRounds(who) : first ? Greeting[who] : Back(who));
            }
            else MorningHello(who);
        }

        static readonly string[] Returns =
        {
            null, "\"You in or out, Mac?\"", "\"Still here. Still counting.\"", "\"Something else?\"", "\"Back already? Which finger?\"",
            "\"There he is.\"", "\"Pass me that cloth, would you?\"", "\"Did something happen? No? Good.\"",
        };
        string Back(int who) => Returns[who];

        void Leave()
        {
            talking = -1;
            See(Look(here));
        }

        void Walk(string room)
        {
            here = room;
            talking = -1;
            See(Look(room));
            // The coffee scene already names the men in the Mess. Keep the
            // invitation beside its answer, even with large type on a narrow screen.
            if (CoffeeReady) return;
            var people = Living.Where(i => place[i] == room).ToArray();
            if (people.Length > 0) See(List(people) + (people.Length == 1 ? " is here." : " are here."));
        }

        void TravelOffers()
        {
            foreach (string room in Rooms)
                if (room != here)
                {
                    string to = room;
                    var people = Living.Where(i => place[i] == to).ToArray();
                    Offer("GO:" + to, RoomName(to), StormKind.Go, () => Walk(to), 0, to,
                        people.Length == 0 ? null : List(people));
                }
        }

        void EveningOffers()
        {
            if (step == 1)
            {
                CoffeeOffers();
                return;
            }
            if (talking > 0)
            {
                foreach (var original in Evening[talking])
                {
                    var topic = legacy ? original : BeforeArrival(original);
                    string key = "topic." + topic.Key;
                    if (done.Contains(key)) continue;
                    Offer("ASK:" + topic.Key, topic.Lead.Prompt, StormKind.Say, () => { done.Add(key); Answer(topic.Lead); },
                        0, Id[talking]);
                }
                Offer("LEAVE", "Leave " + Names[talking] + " to it", StormKind.Next, Leave);
                return;
            }
            if (CoffeeReady)
                Offer("COFFEE", "Tap back with a spoon", StormKind.Say, Coffee, hint: "Coffee with Norris. Free");
            foreach (int i in Living.Where(p => place[p] == here))
                Offer("TALK:" + Id[i], "Talk to " + Names[i], StormKind.Talk, () => Hello(i), 0, Id[i]);
            LookOffers();
            if (hours > 0) WorkOffers();
            TravelOffers();
            Offer("SUPPER", hours > 0 ? "Call everyone to supper early" : "Call everyone to supper", StormKind.Next,
                () => { if (legacy) BeginSupper(); else ServiceDoor(); }, 0, null,
                hours > 0 ? "Skip " + hours + (hours == 1 ? " hour" : " hours") + " of work" : null);
        }

        void Work(string id, string label, string hint, Action act, int cost = 1)
        {
            if (hours < cost || done.Contains(id)) return;
            Offer("WORK:" + id, label, StormKind.Work, () =>
            {
                done.Add(id);
                Spend(cost);
                act();
                FinishWork(id);
            }, cost, null, hint);
        }

        void WorkOffers()
        {
            switch (here)
            {
                case "rec_room":
                    Work("cards", "Play a hand with Childs and Palmer", "Company. They both like you better for it", () =>
                    {
                        See("Palmer deals from the bottom of the deck, badly. Childs sees it. Childs sees you see it.");
                        talking = Palmer;
                        replies = new[]
                        {
                            R("Say nothing. Lose a dollar.", "\"Read 'em and weep, gentlemen.\"|Childs weeps, for effect. For a minute it's any winter anywhere.", 2, then: s => s.Trust(Childs, 1)),
                            R("\"Try that again, from the top this time.\"", "\"A misunderstanding between me and gravity.\"|Childs slides the pot to you, delighted.", 0, then: s => s.Trust(Childs, 2)),
                        };
                    });
                    break;
                case "mess_hall":
                    Work("cook", "Help Norris cook", "Makes one tin go further", () =>
                    {
                        food++;
                        Trust(Norris, 1);
                        See("Norris finds a sack of split peas. By the time the pot thickens you've saved a tin. He taps your spoon with his.");
                    });
                    break;
                case "infirmary":
                    Work("bandage", "Roll bandages with Copper", "Copper will remember it", () =>
                    {
                        Trust(Copper, 2);
                        See("You roll. Copper re-rolls. By the end there is a box of them and you've stopped being told how.");
                        Note(-1, "Seen", "The medical cabinet opens with one key and closes with a click you can hear in the hall.");
                    });
                    break;
                case "storage":
                    Work("shelves", "Go through the shelves", "Finds supplies, and checks Garry's count", () =>
                    {
                        parts++;
                        food += 2;
                        Trust(Garry, 1);
                        See("Two tins of peaches behind the paint, and a box of fittings somebody labelled MISC in a bad mood.");
                        Note(-1, "Seen", "You found two tins that weren't on Garry's list.");
                    });
                    break;
                case "generator":
                    Work("engine", "Clean the fuel line", "The generator is easier to restart later", () =>
                    {
                        done.Add("tuned");
                        Trust(Childs, 1);
                        See("An hour on your back with a rag. The engine drops half a tone and sounds less like it's thinking about it.");
                        if (done.Contains("wrench"))
                        {
                            See("Your hand finds the wrench, just where Palmer said. You wipe it and hang it on its hook.");
                            Trust(Childs, 1);
                            Trust(Palmer, 2);
                        }
                    });
                    break;
                case "kennel":
                    if (!legacy)
                    {
                        Work("gate", "Mend the kennel gate", "Palmer owes Childs a working latch", () =>
                        {
                            Trust(Palmer, 1);
                            See("You straighten the pin Palmer bent. Let go of the gate and it swings back on its own. Click. Satisfying.");
                            Note(-1, "Seen", "The kennel latch catches by itself now.");
                        });
                        break;
                    }
                    Work("run", "Dig through the burned run", "You'll wish you hadn't", () =>
                    {
                        done.Add("knows");
                        See("Under the ash there are ribs. Then more ribs, going the other way, sharing them. One paw is almost finished.");
                        See("Whatever it was, it had been good at being a dog.");
                        Note(-1, "Seen", "The thing in the kennel was caught halfway through becoming a dog.");
                    });
                    break;
                case "sleeping_quarters":
                    Work("nap", "Lie down for an hour", legacy ? "You'll last longer in the cold" : "Ask Fuchs to wake you. +1 warmth", Nap);
                    break;
                case "hangar":
                    BuildOffers();
                    break;
            }
        }

        void BuildOffers()
        {
            void Make(string id, string name, int cost, string hint, string text)
            {
                if (!legacy && Part == StormPart.Morning && id != "flare") return;
                if (hours < 1 || parts < cost || built.Contains(id)) return;
                Offer("BUILD:" + id, "Build " + name, StormKind.Work, () =>
                {
                    parts -= cost;
                    built.Add(id);
                    Spend(1);
                    See(text);
                    if (!legacy)
                    {
                        if (id == "sled") Trust(Palmer, 1);
                        if (id == "alarm") Trust(Garry, 1);
                        if (id == "liners") Trust(Childs, -1);
                        if (id == "flare") Trust(Garry, -1);
                        Note(-1, "Built", "Made " + name + ". " + hint);
                    }
                    FinishWork(id);
                }, 1, null, cost + " parts. " + hint);
            }
            Make("sled", "a sled", 3, "Bring a heavy load home", "You follow Palmer's sketch. Two ski blades and a door nobody was using. It pulls to the left. It pulls.");
            Make("alarm", "a tin-can alarm", 2, "Check for movement at the bunks", "Six cans on a line across the Quarters door. Only Garry knows to step over it.");
            Make("liners", "boot liners", 2, "Childs' pool table felt. +2 warmth", "You slice into the last good corner of felt. Childs put that table together himself.");
            Make("flare", "a flare torch", 2, Part == StormPart.Morning ? "Stop a fight over a test" : "Light a rescue or stop a fight",
                "One of Garry's last road flares, a pipe and a trigger. You hear him ask who signed it out.");
        }

        void LookOffers()
        {
            foreach (var (key, label, text, note) in Sights(here))
            {
                string id = key;
                string words = text, fact = note;
                Offer("LOOK:" + id, label, StormKind.Look, () =>
                {
                    done.Add("look." + id);
                    if (Part == StormPart.Morning && id == "hatch") done.Add("checked.hatch");
                    See(words);
                    if (fact != null) Note(-1, "Seen", fact);
                }, 0, id);
            }
        }

        string Look(string room)
        {
            if (Part == StormPart.Thaw) return AfternoonRoom(room);
            bool dark = !power;
            switch (room)
            {
                case "rec_room": return dark ? "The Rec Room by lamplight. The cards are where they fell." : "The Rec Room. Warm light, bad sofa, the good heater.";
                case "mess_hall":
                    if (CoffeeReady) return place[Fuchs] == here ?
                        "Fuchs holds the tray. Norris taps the pipe." :
                        "Norris points his spoon at the pipe by the stove.";
                    return dark ? "The Mess Hall is cold enough to see the soup breathe." : "The Mess Hall smells of onion and wet wool.";
                case "infirmary": return "The Infirmary. Two beds, one lamp, and a cabinet everybody looks at.";
                case "lab": return "The Lab hums in a colour you don't like.";
                case "radio_room": return "The Radio Room. Static, turned down to a whisper.";
                case "storage": return "Storage. You could count the shelves from the door, and people do.";
                case "generator": return dark ? "The generator sits there ticking as it cools." : "The generator fills the room. You feel it in your teeth.";
                case "hangar": return "The Hangar. The helicopter is a red shape under frost, with nowhere to go.";
                case "kennel":
                    if (!legacy && Part == StormPart.Evening)
                        return "The last team flew out in October. " + (done.Contains("gate") ? "The new latch holds." : "Palmer still hasn't fixed the gate.");
                    return "The Kennel is swept, and quiet, and nobody has taken the bowls away.";
                default: return "Sleeping Quarters. Eight bunks, and eight ways of pretending there's a wall between them.";
            }
        }

        // Things to look at. They cost nothing. In the morning some of them settle an argument.
        (string, string, string, string)[] Sights(string room)
        {
            if (Part == StormPart.Morning) return MorningSights(room);
            switch (room)
            {
                case "rec_room": return new (string, string, string, string)[]
                {
                    ("hatch", "Look at the outer door", "The bar stands up in its bracket. It takes two hands to drop, and it makes a noise like a gate.", null),
                    ("shelf", "Look at the book shelf", "Eleven westerns. The last chapter is torn out of most of them.", null),
                };
                case "mess_hall": return new (string, string, string, string)[]
                    { ("table", "Look at the table", "Eight places. Somebody has carved a tally under the edge, and somebody else has corrected it.", null) };
                case "infirmary": return new (string, string, string, string)[]
                    { ("cabinet", "Look at the cabinet", "Three kits, side by side, like teeth. Needles, spirit, morphine, thread, copper wire.", null) };
                case "lab": return new (string, string, string, string)[]
                    { ("jars", "Look at the jars", "A shelf of tiny things in alcohol. On the last jar Fuchs has drawn a pair of spectacles.", null) };
                case "radio_room": return new (string, string, string, string)[]
                    { ("radio", "Listen to the static", "It isn't a voice. You listen for a while to be sure it isn't.", null) };
                case "storage": return new (string, string, string, string)[]
                    { ("drum", "Look at the fuel", "Enough for two nights. The rest is in the shed at the far end of the rope.", null) };
                case "generator": return new (string, string, string, string)[]
                    { ("belt", "Look at the belt", "Cracked through and bound with tape. It ticks once every time around.", null) };
                case "hangar": return new (string, string, string, string)[]
                    { ("bench", "Look at the workbench", "A vice, a drawer of parts, and a sign in Palmer's writing: PUT IT BACK, PALMER.", null) };
                case "kennel": return new (string, string, string, string)[]
                    { ("bowls", "Look at the bowls", "Four bowls nested together. Rust, Mabel, George and, in a child's handwriting, Dad.", null) };
                default: return new (string, string, string, string)[]
                    { ("bunks", "Look at the bunks", "Photographs, socks, a rosary, a fishing reel. You know whose is whose without trying.", null) };
            }
        }
    }
}
