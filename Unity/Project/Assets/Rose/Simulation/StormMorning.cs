using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // Coming home, counting what is left, and asking people about the same few hours.
    internal sealed partial class Storm
    {
        bool stable, owned, returned;

        void BeginMorning()
        {
            Part = StormPart.Morning;
            talking = -1;
            replies = null;
            hours = 4;
            here = "infirmary";
            place[missing] = "infirmary";
            fatigue[companion] = legacy ? 1 : 2;
            if (!legacy)
            {
                fatigue[Mac] = done.Contains("rested") ? 1 : 2;
                fatigue[missing] = 2;
            }
            bool spare = bag.Remove("kit");
            if (spare) kits++;
            if (bag.Remove("tins")) food += 4;

            See(power ? "Four in the morning. The lights are on, low and yellow, and the pipes are knocking as they warm." :
                "Four in the morning. No lights. The generator is quiet, and every pipe in the station is ticking as it shrinks.");
            if (rescue == "left") LeftBehind();
            else
            {
                stable = !legacy && companion == Copper;
                See(stable ? "Copper splinted the break on the way in. Keep the heat on and Palmer has a chance without a kit." :
                    "You put " + Names[missing] + " on the nearest bed. The leg needs a kit. It needed one yesterday.");
                Note(missing, "Seen", Names[missing] + " has a bad break. " + (stable ? "Copper set it. Keep the heat on." : "Treat it or spend time keeping the wound clean."));
            }
            string how = forced ? "The lock's been levered off with something flat." : keyholder < 0 ? "The door is hanging open." : "The lock isn't scratched.";
            Note(-1, "Seen", "A medical kit was taken in the night. " + how);
            if (legacy)
            {
                See("The cabinet is short one kit. " + how + (spare ? " The one you found makes three again." : " Two left."));
                BackToPosts();
                return;
            }

            if (bag.Count > 0)
                Note(-1, "Bag", "Brought back " + string.Join(", ", bag.Select(b => Article(b) + " for " + Names[Gifts.First(g => g.item == b).who])) + ".");
            step = -1;
            foreach (int i in Living) place[i] = here;
            Speak(Garry, "\"" + Count(Living.Count() + 1) + " of us back. " + Count(food) + " tins. Fuel for " +
                fuel + (fuel == 1 ? " night." : " nights.") + "\"");
            Speak(Copper, "\"Three kits when we sat down. Two on the shelf." + (spare ? " The spare Mac brought makes three again." : "") + "\"");
            See(how);
            if (mug == SupperMug.Norris)
            {
                See("Norris sets the blue mug on the sill. It's empty. Fuchs watches him do it.");
                Note(Norris, "Count", "Norris brought the empty mug back. I can ask him and Fuchs separately.");
            }
            else if (mug == SupperMug.Watch)
            {
                if (MugGuard == 0) See("The blue mug is still by the lamp. The spoon is frozen in it.");
                else
                {
                    Speak(MugGuard, "\"Thanks for the supper, Mac. I kept my hands round that mug till two.\"");
                    Note(MugGuard, "Count", Names[MugGuard] + " had the hot supper on watch. Tired, but still on his feet.");
                }
            }
            Statement(thief);
            Statement(witness);
        }

        void BackToPosts()
        {
            step = 0;
            foreach (int i in Home)
                place[i] = i == companion ? "mess_hall" : i == Copper ? "infirmary" : i == Garry || job[i] == Hall ? "rec_room" :
                    job[i] == Engine ? "generator" : "sleeping_quarters";
        }

        void Statement(int who)
        {
            Voice(who, accounts[who]);
            string quote = accounts[who].Split('|')[0].Trim('"');
            if (names[who] > 0) Hold(names[who], "named." + who, quote, "Says", who);
            else Note(who, "Says", quote);
        }

        void CloseCount(bool privateWord)
        {
            BackToPosts();
            Trust(thief, privateWord ? 1 : -1);
            Trust(witness, privateWord ? -1 : 1);
            if (privateWord) Speak(thief, "\"Come find me, then. Just you.\"");
            else Speak(witness, "\"Put my name by it. I know what time it was.\"");
            See("Chairs scrape. " + Names[thief] + " heads for the " + RoomName(place[thief]) + ". You have four hours before breakfast.");
            if (bag.Count > 0) See("Hand out what you brought back before the bell. The list is in your casebook.");
            Note(witness, "Count", privateWord ? "You cut the argument short and asked for a private word." : "You backed " + Poss(witness) + " account in front of the others.");
        }

        void LeftBehind()
        {
            if (legacy && thing[missing])
            {
                hurt[missing] = false;
                See("The outer door opens while you're still taking off your gloves. It's " + Names[missing] + ".");
                Speak(missing, "\"Found a ski. Slid on my belly most of the way.\"");
                See("There are splinters in the blanket. You don't see a ski.");
                Hold(missing, "walked", Names[missing] + " says a ski was enough to get home with that injury.");
            }
            else
            {
                alive[missing] = false;
                place[missing] = null;
                See("At four the lamp in the fuel shed goes out. You can see it from the infirmary window. You could see it all along.");
                foreach (int i in Living) Trust(i, -2);
                Note(missing, "Seen", Names[missing] + " died in the fuel shed.");
            }
        }

        static readonly string[] Wake =
        {
            null, "\"If you're here to ask me something, ask it. I'm too cold for the long way round.\"", "\"You're going to ask where I was. Good. Somebody ought to.\"",
            "\"I've counted it three times. It keeps being two.\"", "\"I know how many there were. I put them there.\"",
            "\"Mac. You look like hell. I mean that in a friendly way. Hell's warm.\"", "\"Sit down, Mac. You've ice in your eyebrows.\"",
            "\"It's gone, isn't it? The kit. Everyone's saying it's gone.\"",
        };

        void MorningHello(int who)
        {
            if (who == missing && hurt[who]) Voice(who, done.Add("morning." + who) ? Names[who] + " finds your sleeve and holds on to it.|\"You came out for me.\"" : "\"Still here. Mostly.\"");
            else Voice(who, done.Add("morning." + who) ? Wake[who] : Back(who));
        }

        // The same thing asked twice, once at supper and once by lamplight.
        static readonly (string topic, string ask, string right, string wrong, string note)[] Memory =
        {
            default,
            ("boat", "\"How's Loretta?\"", "\"Still got no bottom. You remembered her name.\"", "\"Who?\"|A pause, about as long as a breath.|\"Oh. Fine. She writes.\"", "Childs seemed to think Loretta was a woman."),
            ("heron", "\"Where did the heron keep its voice?\"", "\"I never found it. I believe I told you that was the whole career.\"", "\"The gull? In the throat, I'd imagine.\"", "Blair called the heron a gull."),
            ("watch", "\"What time is it in Duluth?\"", "Garry doesn't have to look.|\"Late. The porch light's off.\"", "Garry looks at one watch, then the other.|\"I think this one's stopped.\"|You can hear it ticking.", "Garry didn't seem to know what the second watch was for."),
            ("orange", "\"Any marmalade going?\"", "\"Full of thread. Don't make me laugh, I've been up all night.\"", "\"I don't keep food in here, Mac.\"", "Copper didn't pick up on the marmalade."),
            ("girl", "\"How many candles on Sunday?\"", "\"Six. She'll want seven. She always wants one more.\"", "\"Seven. No. Yeah. Seven.\"", "Palmer said his daughter would be seven, not six."),
            ("cigarette", "\"Is it a cigarette kind of day?\"", "\"Not yet. It's still in with the hammers. I looked.\"", "\"Oh, I never smoked, Mac.\"", "Norris claimed never to have smoked."),
            ("sleep", "\"Read any good endings?\"", "\"I've stopped. I'd only go looking for ours.\"", "\"I never look at the ending. It spoils it.\"", "Fuchs claimed never to read the ending first."),
        };

        static readonly (string look, string ask, string reason, string note)[] Tells =
        {
            default,
            ("Everyone's scarf is stiff with frozen breath this morning. {0}'s is dry.", "\"Your scarf's dry.\"", "\"It was soaked through. I hung it up and took another.\"", "{0}'s scarf had no frozen breath on it."),
            ("{0} is leaning one bare hand on the stove pipe. It has to be burning. {0} hasn't noticed.", "\"Your hand. The pipe.\"", "\"Oh. Those fingers. I froze them on my first trip down, and I can't feel a thing with them. It's in my file.\"", "{0} didn't feel a burning pipe."),
            ("{0} was wearing a different shirt last night.", "\"That's a clean shirt.\"", "\"I got oil down the other one. It's soaking in the kitchen sink.\"", "{0} changed shirts in the night."),
        };

        void MorningOffers()
        {
            if (step == -1)
            {
                Offer("COUNT:private", "\"Let me speak to " + Names[thief] + " alone.\"", StormKind.Say, () => CloseCount(true), 0, Id[thief]);
                Offer("COUNT:record", "\"I believe you, " + Names[witness] + ".\"", StormKind.Say, () => CloseCount(false), 0, Id[witness]);
                return;
            }
            if (talking > 0 && alive[talking] && !fled[talking])
            {
                PersonOffers(talking);
                Offer("LEAVE", "Leave " + Names[talking] + " to it", StormKind.Next, Leave);
                return;
            }
            foreach (int i in Living.Where(p => place[p] == here))
                Offer("TALK:" + Id[i], "Talk to " + Names[i], StormKind.Talk, () => Hello(i), 0, Id[i]);
            LookOffers();
            if (hours > 0) MorningWork();
            TravelOffers();
            Offer("BREAKFAST", hours > 0 ? "Call everyone to breakfast early" : "Sit down to breakfast", StormKind.Next, BeginBreakfast, 0, null,
                !legacy && bag.Count > 0 ? "Last chance to give out your finds" : hours > 0 ? "Ends the search" : null);
        }

        void PersonOffers(int who)
        {
            string target = Id[who];
            void Ask(string id, string label, Action act, string hint = null) => Offer(id, label, StormKind.Say, () =>
            {
                done.Add(id + "." + who);
                act();
            }, 0, target, hint);
            bool Fresh(string id) => !done.Contains(id + "." + who);

            foreach (var gift in Gifts.Where(g => g.who == who && bag.Contains(g.item)))
                Ask("GIVE:" + gift.item, "Hand over " + Article(gift.item), () => Give(gift.item));
            if (mug == SupperMug.Norris && (who == Fuchs || who == Norris) && Fresh("MUG"))
                Ask("MUG", who == Fuchs ? "\"Where did you leave the mug?\"" : "\"How were the beans?\"", () => MugAccount(who));
            if (accounts[who] != null && Fresh("WHERE") && (legacy || !owned || who != thief))
                Ask("WHERE", "\"Where were you last night?\"", () => Statement(who));
            if (!legacy && who == thief && !owned && done.Contains("wrapper"))
                Ask("WRAPPER", "\"I found the kit in your bunk.\"", Confess);
            if (Fresh("LOOKOVER"))
                Ask("LOOKOVER", "Look " + Names[who] + " over", () => LookOver(who));
            else if (tell[who] > 0 && Fresh("TELL"))
                Ask("TELL", Tells[tell[who]].ask, () =>
                {
                    Voice(who, Tells[tell[who]].reason);
                    Note(who, "Says", Tells[tell[who]].reason.Trim('"'));
                });
            if (done.Contains("LOOKOVER." + who) && trio.Contains(who) && done.Contains("glove") && Fresh("GLOVE"))
                Ask("GLOVE", "\"Did you drop the bar on that door?\"", () =>
                {
                    Trust(who, -1);
                    Voice(who, "\"Half of us darn with that wool. And we hang them all on the same hook.\"");
                    Note(who, "Says", "The mended gloves hang together on one hook.");
                });
            var memory = Memory[who];
            if (done.Contains("topic." + memory.topic) && Fresh("MEMORY"))
                Ask("MEMORY", memory.ask, () =>
                {
                    Voice(who, slips[who] ? memory.wrong : memory.right);
                    if (slips[who]) Hold(who, "memory", memory.note, "Heard");
                    else Note(who, "Heard", Names[who] + " remembered what you talked about before supper.");
                }, "Only the two of you had that conversation");
            foreach (int i in Everyone.Where(i => names[i] == who && (done.Contains("WHERE." + i) || !legacy && i == witness) && (legacy || !owned)))
            {
                int from = i;
                if (Fresh("NAMED:" + Id[from]))
                    Ask("NAMED:" + Id[from], "\"" + Names[from] + " says you were out of place.\"", () => Confront(who, from));
            }
            if (who == Copper && Owed("chest") && alive[Norris])
                Ask("CHEST", "\"Norris has been having chest pains.\"", () =>
                {
                    Settle("chest", false);
                    Trust(Copper, 2);
                    Speak(Copper, "\"I know. I was waiting for someone to say it, so I wouldn't have to have noticed.\"");
                }, "Breaks your promise to Norris");
            if (who == companion && Fresh("COMPANY"))
                Ask("COMPANY", "\"What did you make of last night?\"", () =>
                {
                    Trust(who, 1);
                    Speak(who, rescue == "left" ? "\"I made of it that you'd leave me too.\"" : "\"I keep thinking about the rope. How you can't tell what's on the other end. Only that something is.\"");
                });
            if (who == missing && rescue != "left" && Fresh("DOOR"))
                Ask("DOOR", "\"Tell me again about the door.\"", () =>
                {
                    Speak(who, "\"It shut. The bar dropped. I saw the glove. I've told it right, haven't I?\"");
                    See("Word for word what you were told in the shed.");
                });
        }

        void MugAccount(int who)
        {
            if (who == Fuchs)
            {
                Speak(Fuchs, "\"On the draining board. I didn't see him. You said you'd keep him out of this, Mac.\"");
                Note(Fuchs, "Says", "Fuchs says he left the mug by the sink and didn't see Norris.");
            }
            else
            {
                Speak(Norris, "\"Cold. Fuchs found me getting blankets. Held the mug steady while I ate. Stood there looking the other way.\"");
                Note(Norris, "Says", "Norris says Fuchs held the mug for him by the blanket cupboard.");
            }
            if (!done.Contains("MUG." + Fuchs) || !done.Contains("MUG." + Norris)) return;
            See("You can put both accounts to the table. You'd have to give them the name you promised to leave out.");
            Hold(Fuchs, "mug", "Fuchs says he never saw Norris. Norris says Fuchs held the mug while he ate.", "Compared");
        }

        static readonly (int who, string item, string vow)[] Gifts =
        {
            (Childs, "belt", "belt"), (Garry, "log", "log"), (Blair, "case", "case"), (Palmer, "batteries", "batteries"), (Fuchs, "notebook", "notebook"),
        };

        void Give(string item)
        {
            bag.Remove(item);
            var gift = Gifts.First(g => g.item == item);
            if (Owed(gift.vow)) Settle(gift.vow, true);
            else Trust(gift.who, 2);
            if (!legacy) Note(gift.who, "Given", "You handed " + Names[gift.who] + " " + Article(item) + ".");
            switch (item)
            {
                case "belt":
                    done.Add("belt.fitted");
                    Voice(Childs, "Childs turns the belt over twice, looking for the catch.|\"You went out in that, and you thought of my engine.\"");
                    if (!power && fuel > 0)
                    {
                        power = true;
                        See("Ten minutes later the lights come up all over the station.");
                    }
                    break;
                case "log":
                    done.Add("log.given");
                    Voice(Garry, "Garry doesn't open it.|\"I'll read it to them at breakfast. I'd like you to sit where I can see you.\"");
                    break;
                case "case":
                    done.Add("case.given");
                    Voice(Blair, "Blair runs a thumb round the seal, all four sides.|\"Shut. You said shut, and it's shut. Do you know how rare that is?\"");
                    Note(Blair, "Seen", "The sample case came home sealed. Whatever is loose didn't come out of it.");
                    break;
                case "batteries":
                    done.Add("tape");
                    Voice(Palmer, "He has them in before you've sat down.|\"It was running, Mac. When the lights went. I'd left it on by the hatch.\"");
                    if (barrer < 0)
                    {
                        See("The tape hisses. Supper, through a wall. The hatch opens. Wind. The hatch closes. Then the wind again, and two knocks. Nobody touches the bar.");
                        Hold(missing, "tape", "Palmer's tape has no sound of the bar dropping. " + Names[missing] + " said it dropped.", "Heard");
                    }
                    else
                    {
                        int clear = trio.First(i => i != barrer);
                        See("The tape hisses. The hatch opens and closes. Boots come up the hall. The bar goes down like a gate, and somebody breathes out.");
                        Speak(Palmer, clear == Palmer ? "\"That's not me. I was at the table, you can hear me. I'm the one laughing.\"" :
                            "\"Wait. Hear that? That's " + Names[clear] + " back at the table. I think. Run it again.\"");
                        Note(clear, "Heard", "Palmer thinks he can hear " + Names[clear] + " at the table when the bar dropped.", source: Palmer);
                        Note(-1, "Heard", "Palmer's tape caught the bar being dropped from inside, just after the lights went out.");
                    }
                    break;
                default:
                    done.Add("notebook.given");
                    if (!legacy)
                    {
                        Voice(Fuchs, "Fuchs finds a page with two kitchen saucers on it.|\"If the blood jumps, test a drop of water in the same dish. A wet rim can fool you.\"");
                        Note(Fuchs, "Heard", "For a jumping sample, try water in the same dish before anybody acts. No second kit needed.");
                        break;
                    }
                    Voice(Fuchs, "Fuchs goes straight past Blair, and Blair again, to a page of figures.|\"Half. You only need half a kit. Mac, you can test two people with one.\"");
                    Note(Fuchs, "Heard", "With the notebook, one kit is enough to test two people.");
                    break;
            }
        }

        void LookOver(int who)
        {
            string name = Names[who];
            if (trio.Contains(who))
            {
                See(Poss(who) + " gloves are grey wool, darned across the knuckles in red.");
                if (done.Contains("glove")) Hold(who, "glove", name + " has grey gloves mended in red.");
                else Note(who, "Seen", name + " has grey gloves mended in red.");
            }
            else See(Poss(who) + " gloves are leather, and there's no red on them.");
            if (tell[who] > 0)
            {
                See(string.Format(Tells[tell[who]].look, name));
                Hold(who, "tell", string.Format(Tells[tell[who]].note, name));
            }
            else See("Otherwise it's just " + name + ", short of sleep.");
        }

        void Confront(int who, int from)
        {
            int others = Evidence(who).Count(e => e.Key.StartsWith("named.", StringComparison.Ordinal));
            if (who == thief && (!legacy || !thing[who]))
            {
                if (owned) { Speak(who, "\"I've told you. I'm not going to tell it better.\""); return; }
                if (others >= 2 || trust[who] >= 6 || done.Contains("wrapper")) { Confess(); return; }
                See(Names[who] + " looks at the floor, at the door, and at you.");
                Speak(who, "\"" + Names[from] + " was half asleep. Go on, turn my bunk over if you like.\"");
                Note(who, "Seen", Names[who] + " had to think before answering " + Names[from] + ".");
                return;
            }
            if (who == thief)
            {
                Speak(who, "\"Then " + Names[from] + " is wrong, or " + Names[from] + " is lying. You should think about which.\"");
                See("It comes out smooth and warm, without a gap in it.");
                return;
            }
            Trust(who, -1);
            Speak(who, "\"" + Names[from] + " said that? I was where I told you. Ask anybody. Ask " + Names[from] + " again.\"");
        }

        void Confess()
        {
            owned = true;
            int who = thief;
            talking = who;
            Speak(who, Motive[who].confess);
            Note(who, "Heard", Names[who] + " admits taking the kit. " + Motive[who].confess);
            Settle("confess", true);
            if ((who == Blair || who == Garry || who == Copper) && !returned)
            {
                returned = true;
                kits++;
                See("The kit comes out from behind a loose panel. The seal isn't broken.");
            }
            else if (!returned) See("The kit is used. There's nothing to give back.");
            replies = new[]
            {
                R("\"It stays between us.\"", "\"I won't forget that.\"", 2, vow: ("thief", "Don't tell the others that " + Names[who] + " took the kit.")),
                R("\"I'll have to tell them.\"", "\"I know. I'd think less of you if you didn't.\"", -1),
            };
        }

        void MorningWork()
        {
            switch (here)
            {
                case "infirmary":
                    if (rescue != "left" && alive[missing] && hurt[missing] && !stable)
                        Work("sit", "Sit with " + Names[missing], "Clean the wound and keep them warm. It buys time", () =>
                        {
                            stable = true;
                            Trust(missing, 1);
                            See("You boil water. You do what you've seen Copper do. " + Names[missing] + " talks the whole time, quietly, about nothing.");
                            if (legacy && thing[missing])
                            {
                                See("The swelling has come down already. It might be the cold.");
                                Hold(missing, "knit", Poss(missing) + " leg is less swollen than you expected.");
                            }
                            else See("The leg is every colour. Keep the heat on and the fever might break.");
                        });
                    break;
                case "rec_room":
                    Work("stove", "Rake out the stove", "Somebody may have burned something", () =>
                    {
                        if (legacy && thing[thief])
                        {
                            See("Glass. Three ampoules melted flat, a needle, a buckle. A whole kit, burned with the seal on.");
                            See("Somebody wanted one less kit. Or one less test.");
                            Note(-1, "Seen", "Someone burned an unopened kit. Were they afraid of being tested?");
                        }
                        else See("Ash, and a playing card. The kit wasn't burned here. So somebody wanted it for something.");
                    });
                    break;
                case "generator":
                    if (!power && fuel > 0)
                        Work("restart", "Get the generator running", done.Contains("belt.fitted") ? "The new belt is in. The station gets its heat back" : "The station gets its heat back", () =>
                        {
                            power = true;
                            if (!legacy)
                                foreach (int i in Home.Where(i => job[i] == Engine)) Trust(i, 1);
                            See("It takes most of an hour and the skin off two knuckles. Then it catches, and the bulbs come up brown, orange, white.");
                            if (wrecked)
                            {
                                See("The end of the hose is newly cut. Somebody took a knife to it. To trim a split, or to start one?");
                                foreach (int i in Everyone.Where(i => job[i] == Engine)) Hold(i, "hose", "The generator hose was cut while " + List(Everyone.Where(p => job[p] == Engine)) + " had the watch.");
                            }
                        });
                    break;
                case "sleeping_quarters":
                    foreach (int i in Living.Where(p => accounts[p] != null))
                    {
                        int who = i;
                        Work("bunk." + Id[i], "Search " + Poss(i) + " bunk", "They'll know", () => SearchBunk(who));
                    }
                    break;
                case "hangar":
                    BuildOffers();
                    break;
            }
        }

        static readonly string[] Under =
        {
            null, "A drawing of a hull, corrected in four colours.", "A jar with a feather in it.", "Forty letters to Duluth, all of them stamped.",
            "An orange, gone hard as a ball, with neat black stitches in it.", "Eleven tapes, all labelled in crayon.", "One cigarette, in a tin, with the rock hammers.",
            "Nine books with the last page folded over.",
        };

        void SearchBunk(int who)
        {
            Trust(who, -1);
            See(Under[who]);
            if (who == thief && (!legacy || !thing[who]) && !owned)
            {
                done.Add("wrapper");
                bool intact = who == Blair || who == Garry || who == Copper;
                if (intact)
                {
                    returned = true;
                    kits++;
                }
                See(intact ? "And under the mattress, the kit. The seal isn't broken." : "And under the mattress, the empty kit, folded very small.");
                Hold(who, "wrapper", "You found the stolen kit under " + Poss(who) + " mattress.");
            }
            else if (who == thief && (!legacy || !thing[who])) See("Nothing you haven't already been told about.");
            else See("Nothing else. You put it back the way it was, and it doesn't look the way it was.");
        }

        // Free looks that can clear somebody, or not.
        (string, string, string, string)[] MorningSights(string room)
        {
            string Backs(int kind, string some, string none)
            {
                var who = Everyone.Where(i => tell[i] == kind && tellTrue[i] && (alive[i] || i == missing)).ToArray();
                return who.Length == 0 ? none : string.Format(some, List(who));
            }
            string Clears(int kind, string some)
            {
                var who = Everyone.Where(i => tell[i] == kind && tellTrue[i]).ToArray();
                return who.Length == 0 ? null : string.Format(some, List(who));
            }
            switch (room)
            {
                case "rec_room":
                    return new[]
                    {
                        ("hatch", "Look at the bar on the outer door", barrer < 0
                            ? "There's old frost furred all the way round the bracket. Nobody has dropped this bar in days."
                            : "The bracket has a fresh bright groove in it. The bar was dropped, hard, by someone in a hurry.", barrer < 0
                            ? "The bar on the outer door is frosted into its bracket. It was never dropped last night." : "The bar on the outer door was dropped last night. Someone shut " + Names[missing] + " out."),
                    };
                case "mess_hall":
                    return new[] { ("sink", "Look in the sink", Backs(3, "A shirt is soaking in grey water. The name tape says {0}.", "Plates. Last night's plates, and nothing else."),
                        Clears(3, "An oily shirt is soaking in the kitchen sink: {0}.")) };
                case "infirmary":
                    return new[]
                    {
                        ("file", "Look through the medical files", Backs(2, "Old frostbite, no feeling in the fingers. It's noted in the file of {0}.", "Eight files. Nobody has a word about numb fingers."),
                            Clears(2, "The files confirm old frostbite and numb fingers: {0}.")),
                        ("cabinet", "Look at the cabinet", forced ? "Levered with something flat. Whoever did it didn't have the key, or wanted you to think so." :
                            keyholder < 0 ? "The door swings free. You left it unlocked." : "Not a scratch on it. Then you remember who had the key.", null),
                    };
                case "generator":
                    return new[] { ("line", "Look at the drying line", Backs(1, "A scarf hangs there, stiff as a board. The name tape says {0}.", "Two socks and a dishcloth. No scarf."),
                        Clears(1, "A frozen scarf is hanging up to dry by the generator: {0}.")) };
                case "sleeping_quarters":
                    if (built.Contains("alarm"))
                        return new[] { ("cans", "Look at your tin cans", cans < 0 ? "The line is tight and the cans are where you left them. Nobody went out this way." :
                            "The line is down. One can has rolled under a bunk, the bunk it was kicked from. " + Poss(cans) + ".", cans < 0 ? "The tin-can alarm wasn't touched. Whoever took the kit wasn't in the Quarters." :
                            "The tin-can alarm was tripped from " + Poss(cans) + " bunk.") };
                    return new[] { ("bunks", "Look at the bunks", "All of them slept in. All of them got out of in a hurry.", (string)null) };
                case "storage":
                    return new[] { ("drum", "Look at the fuel", fuelHome ? "One more drum than yesterday." : "The space where another drum would go.", (string)null) };
                case "lab":
                    return new[] { ("jars", "Look at the jars", "They've all been turned to face the wall.", (string)null) };
                case "radio_room":
                    return new[] { ("radio", "Listen to the static", "Four days, says the forecast, or four of something.", (string)null) };
                case "hangar":
                    return new[] { ("bench", "Look at the workbench", "Someone has put everything back.", (string)null) };
                default:
                    if (!legacy)
                        return new[] { ("bowls", "Read the kennel check sheet", "Childs, Fuchs, Norris. One pencil. No times. The run is empty and there's a hole in the wire at floor level.",
                            "Three names on the kennel checks. Childs, Fuchs, Norris. The dog is gone.") };
                    return new[] { ("bowls", "Look at the bowls", "One of them has been moved.", (string)null) };
            }
        }
    }
}
