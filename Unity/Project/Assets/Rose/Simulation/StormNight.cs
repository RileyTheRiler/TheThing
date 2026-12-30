using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // Supper, the lights going out, who does what, and what the station got up to while MacReady was outside.
    internal sealed partial class Storm
    {
        const int None = 0, Along = 1, Engine = 2, Hall = 3, Sleep = 4;
        readonly int[] job = new int[8];
        int step, keyholder = -1;
        bool told;
        enum SupperMug { None, Norris, Watch, Mac }
        SupperMug mug;
        int spareHalves;
        static string JobName(int j) => j == Along ? "With you" : j == Engine ? "Generator" : j == Hall ? "Keeping watch" : j == Sleep ? "Asleep" : "No job yet";

        // The last call of the afternoon. Reading, or kneeling for a closer look, never
        // starts the handoff. The work done in the kennel can save both food and warmth.
        void ServiceDoor()
        {
            Part = StormPart.Supper;
            step = -1;
            hours = 0;
            here = "yard";
            place[Palmer] = here;
            See("You ring the supper bell. Palmer catches your sleeve on the second swing.");
            Speak(Palmer, "\"Mac. Look how fast he's going.\"");
            See("A russet dog comes running up the line of flags. A blue strap trails behind him. He stops just short of the service door.");
            if (done.Contains("topic.blair"))
                See("You try those two low notes. One ear comes up. Palmer tries it too. The other ear stays down.");
            else Speak(Palmer, "\"I think he wants us to ask him in.\"");
        }

        void DoorOffers()
        {
            if (!done.Contains("strap"))
                Offer("LOOK:strap", "Kneel and read the tag", StormKind.Look, () =>
                {
                    done.Add("strap");
                    See("A numbered brass disc. 06. Meteorology. A few threads of blue webbing still hold a buckle shut.");
                    Speak(Palmer, "\"Weather boys used to send a dog down with the charts. Right down this line. Where's the pouch?\"");
                    Note(-1, "Seen", "Weather station tag 06. The chart pouch is missing from the harness.");
                }, 0, "strap");
            Offer("DOG:tin", "Let Palmer open a tin", StormKind.Say, () => TakeIn("tin"), 0, "palmer", "1 tin. Palmer feeds him");
            Offer("DOG:coat", "Wrap him in your coat", StormKind.Say, () => TakeIn("coat"), 0, null, "Wet lining costs 1 warmth outside");
            if (done.Contains("gate"))
                Offer("DOG:gate", "Leave the run open and back away", StormKind.Say, () => TakeIn("gate"), 0, null, "Trust the latch you mended");
        }

        void TakeIn(string how)
        {
            done.Add("dog." + how);
            if (how == "tin")
            {
                food--;
                Trust(Palmer, 2);
                Trust(Garry, -1);
                See("Palmer walks backwards with the tin. The dog walks forwards with his nose in it. At the gate they both sit down.");
                Note(Palmer, "Seen", "Palmer fed the dog a tin. Garry crossed it off our count.");
            }
            else if (how == "coat")
            {
                Trust(Garry, 1);
                Trust(Palmer, 1);
                See("He comes in against your chest. Your lining soaks through. Palmer takes your coat to the dryer and hangs his own up wet.");
                Note(-1, "Seen", "My coat is wet through. One less warmth on the ice.");
            }
            else
            {
                Trust(Palmer, 1);
                See("He trots straight in. The latch clicks shut. Palmer looks at you as if you've just done a very good card trick.");
            }
            See("Garry pencils up a kennel watch. A fresh towel every ten minutes, one man at a time. You put the soup back on and set out the spoons.");
            thing[Fuchs] = true;
            BeginSupper();
        }

        // Supper

        void BeginSupper()
        {
            Part = StormPart.Supper;
            talking = -1;
            hours = 0;
            step = 0;
            here = "mess_hall";
            foreach (int i in Everyone) place[i] = here;
            See("Eight of you around a table for ten. Norris serves. Garry stands, which means a number is coming.");
            Speak(Garry, "\"" + Count(food) + " tins. Eight mouths. Four days, if the last forecast was honest. MacReady, how do you want it to go round?\"");
            if (Owed("reserve"))
                See("Garry has his thumb over eight marks on the page. You promised him those for tomorrow night.");
        }

        static string Count(int n)
        {
            string[] words = { "No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
                "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty", "Twenty-one",
                "Twenty-two", "Twenty-three", "Twenty-four", "Twenty-five", "Twenty-six", "Twenty-seven", "Twenty-eight" };
            return words[Math.Min(n, words.Length - 1)];
        }

        void SupperOffers()
        {
            switch (step)
            {
                case -1: DoorOffers(); break;
                case 0:
                    Offer("MEAL:full", "Full plates tonight", StormKind.Say, () => Serve(8), 0, null,
                        legacy ? "8 tins. Everyone sleeps fed" : "8 tins. " + (food - 8) + " left on the shelf");
                    Offer("MEAL:half", "Half plates for everyone", StormKind.Say, () => Serve(4), 0, null,
                        legacy ? "4 tins. Everyone stays hungry" : "4 tins. Hungry. Lose 1 warmth outside");
                    Offer("MEAL:mine", "Half plates, and give mine away", StormKind.Say, () => { step = 1; See("You push your plate into the middle of the table. It goes quiet."); }, 0, null,
                        legacy ? "4 tins. One person eats, you don't" : "4 tins. Go without. Lose 2 warmth");
                    break;
                case 1:
                    foreach (int i in Everyone)
                    {
                        int who = i;
                        Offer("PLATE:" + Id[i], "Pass it to " + Names[i], StormKind.Say, () =>
                        {
                            Serve(4, who);
                        }, 0, Id[i]);
                    }
                    break;
                case 2:
                    Offer("SKIP:ask", "\"Not hungry, " + Names[skipper] + "?\"", StormKind.Say, () => { AskSkipper(); KeyRow(); }, 0, Id[skipper]);
                    Offer("SKIP:quiet", "Notice it, and say nothing", StormKind.Say, () => { KeyRow(); });
                    if (!legacy)
                        Offer("SKIP:private", "Help Fuchs clear the plates", StormKind.Say, ClearPlates, 0, Id[Fuchs], "A word away from the table");
                    break;
                case 5: MugOffers(); break;
                case 3:
                    Offer("KEY:copper", "\"Copper keeps the key.\"", StormKind.Say, () => GiveKey(Copper), 0, "copper");
                    Offer("KEY:garry", "\"Garry keeps the key.\"", StormKind.Say, () => GiveKey(Garry), 0, "garry");
                    Offer("KEY:macready", "\"I'll keep the key.\"", StormKind.Say, () => GiveKey(Mac));
                    Offer("KEY:none", "\"Nobody's locking anything.\"", StormKind.Say, () => GiveKey(-1));
                    break;
                default:
                    if (done.Contains("knows"))
                        Offer("DOG:tell", legacy ? "Tell them what was in the kennel" : "Tell everyone what Blair saw", StormKind.Say, () => { TellDog(); LightsOut(); }, 0, null,
                            "Childs wants to know. Blair asked for quiet");
                    Offer("DOG:keep", done.Contains("knows") ? "Keep it to yourself" : "Finish your coffee", StormKind.Say, () =>
                    {
                        See(done.Contains("knows") ? "Blair looks at you across the beans. You look at your cup." : "For a minute it's only supper.");
                        LightsOut();
                    });
                    break;
            }
        }

        void Serve(int tins, int extra = -1)
        {
            food = Math.Max(0, food - tins);
            if (tins == 8)
            {
                foreach (int i in Everyone) Trust(i, 1);
                See("For ten minutes nobody says a word, in the good way.");
            }
            else
            {
                foreach (int i in Everyone) hunger[i] = i == extra ? 0 : 1;
                hunger[Mac] = extra >= 0 ? legacy ? 1 : 2 : legacy ? 0 : 1;
                Trust(Garry, 1);
                Trust(Childs, extra == Childs ? 0 : -1);
                if (extra < 0) See("Half a ladle each. Forks scrape for a long time after there's anything to scrape.");
                else
                {
                    Trust(extra, 3);
                    if (!legacy && extra == skipper)
                        Speak(extra, "\"Both halves? Mac, you haven't had a mouthful.\"");
                    else Voice(extra, Thanks[extra]);
                }
            }
            spareHalves = tins == 8 || extra == skipper ? 2 : 1;
            hunger[skipper] = legacy ? 1 : 2;
            step = 2;
            See(!legacy && extra == skipper ? "When the plates come back, both helpings are still there. Even the skin on the beans is whole." :
                skipper == Norris ? "Norris serves everyone and hasn't filled a plate." :
                Poss(skipper) + " plate goes round the table and comes back full.");
            Note(skipper, "Seen", Names[skipper] + " didn't eat at supper.", legacy ? null : "plate");
        }

        void ClearPlates()
        {
            step = 5;
            talking = Fuchs;
            See(done.Contains("coffee") ? "Fuchs scrapes his supper into the blue cup from the coffee tray. He turns the chip away from the drinking side." :
                "At the serving hatch Fuchs scrapes his supper into a blue enamel mug. He tests a chip in the rim with his thumb.");
            Speak(Fuchs, "\"Norris used to bring me soup in this when I was sick. Sat on the floor with his back to me so I could get it down.\"");
            Speak(Fuchs, "\"Look at his hands. I thought I'd leave it for him. Could we keep his name out of it?\"");
            See(done.Contains("cook") ? "Norris tries to tap your spoon again. This time he misses." :
                "Across the room Norris is trying to fit the lid on a tin. Both hands.");
            Note(Fuchs, "Heard", "Fuchs wanted to leave his supper for Norris. He said Norris used to do the same for him.");
        }

        void MugOffers()
        {
            Offer("MUG:norris", "\"Leave it for him. I'll keep quiet.\"", StormKind.Say, () => PassMug(SupperMug.Norris),
                0, Id[Fuchs], "Norris gets the food. A promise to Fuchs");
            Offer("MUG:watch", "Put it by the hall lamp", StormKind.Say, () => PassMug(SupperMug.Watch),
                0, null, "A hall guard will be less tired");
            if (hunger[Mac] > 0)
                Offer("MUG:macready", "Eat it yourself", StormKind.Say, () => PassMug(SupperMug.Mac),
                    0, null, "Regain " + spareHalves + " warmth. Fuchs is watching");
        }

        // The tins were paid for when Norris served. A mug can reach just one person.
        void PassMug(SupperMug recipient)
        {
            mug = recipient;
            talking = -1;
            if (mug == SupperMug.Norris)
            {
                Vow(Fuchs, "mug", "Keep Norris's name out of the story about Fuchs's supper.");
                See("Fuchs puts a saucer over the mug to keep the heat in. He waits for you to go first.");
            }
            else if (mug == SupperMug.Watch)
            {
                Speak(Fuchs, "\"You'll see he gets something, though? He never asks.\"");
                See("You wrap the mug in a towel. Garry writes on the cloth. FIRST NAME ON HALL WATCH.");
            }
            else
            {
                hunger[Mac] = Math.Max(0, hunger[Mac] - spareHalves);
                Trust(Fuchs, -2);
                See("You eat standing up. Fuchs stays right where he is until you finish.");
                Note(Fuchs, "Supper", "I ate the food Fuchs put aside for Norris.");
            }
            KeyRow();
        }

        static readonly string[] Thanks =
        {
            null, "\"I'm not proud, Mac. I'm big.\"", "\"That's irrational. Thank you.\"", "\"I can't take that.\"|Garry takes it.",
            "\"Doctor's orders are that you eat. I'm eating it anyway.\"", "\"I'm telling my kid about this. I'm telling her it was a steak.\"",
            "\"Oh, you mustn't. Oh, all right.\"", "\"Are you sure? You can say no. I'll eat slowly in case.\"",
        };

        static readonly string[] NotHungry =
        {
            null, "\"Ate a tin this morning. Put it on my bill.\"", "\"I've had my hands in that dog all day. You eat it.\"", null,
            "\"I'll have it later. Someone will need it later.\"", "\"Saving room for dessert.\"|There is no dessert.",
            "\"I picked while I cooked. A cook's vice.\"", "\"It's the smell. It smells like the kennel. Doesn't it? Sorry.\"",
        };

        void AskSkipper()
        {
            Voice(skipper, NotHungry[skipper]);
            Trust(skipper, -1);
        }

        void KeyRow()
        {
            step = 3;
            See("Childs folds his napkin around one hand. Under the cloth you hear a teaspoon rattling against his ring.");
            Speak(Childs, "\"Lock up those medical kits. One key. Last winter the morphine ran out in a week.\"");
            Speak(Copper, "\"And if a man needs it while the key's asleep?\"");
            See("Copper holds the key over the table. They look at you.");
        }

        void GiveKey(int who)
        {
            keyholder = who;
            step = 4;
            if (who == Copper) { Trust(Copper, 2); Speak(Copper, "\"Good. It was already on my belt.\""); }
            else if (who == Garry) { Trust(Garry, 1); Trust(Copper, -1); Speak(Garry, "\"I'll sign for it.\""); Speak(Copper, "\"In triplicate, I hope.\""); }
            else if (who == Mac) { Trust(Copper, -1); Trust(Childs, 1); See("Copper drops the key into your hand from slightly too high."); }
            else { Trust(Copper, 1); Trust(Childs, -2); Speak(Childs, "\"Then don't come crying to me with your arm off.\""); }
            Note(-1, "Seen", who < 0 ? "The medical cabinet was left unlocked." : (who == Mac ? "You have" : Names[who] + " has") + " the only key to the medical cabinet.");
            if (!legacy)
            {
                done.Add("knows");
                See("Blair leans across you for the salt. His mouth is almost against your ear.");
                Speak(Blair, "\"Keep this quiet. A drop off that harness crawled up the side of a warm slide. I put a light on it. It grew a hair, Mac. Then a second one.\"");
                Note(Blair, "Heard", "Blair says a drop off the harness grew hairs under a lamp. He wants it kept quiet.");
            }
        }

        void TellDog()
        {
            told = true;
            See(legacy ? "You tell it plainly: the ribs, the paw, the blood on the slide. Nobody interrupts." :
                "You tell them about the slide. Palmer looks at the cook pot. A hair floats on the surface. He fishes it out with one finger.");
            Speak(Blair, "\"If it can make a hair, what else can it make? Give it a few minutes alone with one of us. Then count us again.\"");
            See("Eight people look at seven other people.");
            Trust(Blair, -1);
            Trust(Childs, 1);
            Note(Blair, "Heard", "Blair thinks it might only need a few minutes alone with somebody.");
        }

        static readonly string[] Errand =
        {
            null, "\"Belt's slipping. Hear it?\"|Childs takes a lamp and goes to look.", "\"I left the slide under the lamp.\"|Blair is gone before anyone answers.", null,
            "\"I'll fetch something for that cough.\"|Copper goes out with a lamp.", "\"Recorder's by the hatch. Two minutes. Nobody touch my beans.\"",
            "\"We're out of salt.\"|Norris goes out, wiping both hands on a cloth.", "\"Did anyone else hear a dog?\"|Fuchs is already standing. Fuchs goes to look.",
        };

        void LightsOut()
        {
            Part = StormPart.Dark;
            power = false;
            Voice(missing, Errand[missing]);
            place[missing] = null;
            See("The bulb goes orange, then brown, then it isn't there.");
            if (!legacy)
            {
                See("People go for lamps, blankets, the fuse box. A pan rolls in a slow circle on the floor. You wait for it to stop.");
                thing[Norris] = true;
                turned[Norris] = Fuchs;
            }
            See("In the dark, chairs. Somebody swears. Then something hits the outer door. Twice, hard, low down. Then nothing.");
            See("Garry gets a lamp lit and counts heads out loud. The count stops at seven.");
            if (!legacy)
            {
                Speak(Childs, "\"I can turn that engine over alone. Anyone else, send a second pair of hands. Somebody ought to watch the hall too.\"");
                See("One goes outside with you. The others can work or rest. Whoever takes the hall will miss the whole night's sleep.");
                if (mug == SupperMug.Watch) See("The blue mug is by the lamp. Nobody in the hall and it goes cold.");
            }
            Note(missing, "Seen", Names[missing] + " left the table a minute before the lights went out.");
            foreach (int i in Everyone) place[i] = i == missing ? null : "rec_room";
            here = "rec_room";
        }

        // The rota

        IEnumerable<int> Home => Everyone.Where(i => i != missing && Able(i));
        int MugGuard => Home.FirstOrDefault(i => job[i] == Hall);

        static readonly string[] Volunteer =
        {
            null, "\"I go where the engine is. You know that.\"", "\"Out there? If the case is still shut, yes.\"", "\"I'll stand wherever you put me.\"",
            "\"If somebody's hurt, you'll want me. If nobody is, you'll want me here.\"", "\"Me? Sure. I mean. Sure.\"",
            "\"I can keep a rope in my hands. I've done it all my life.\"", "\"I'd rather be with people. Whichever way has the most people.\"",
        };

        string Objection(int who, int to)
        {
            if (!legacy)
            {
                if (to == Along && who == Norris) return "Norris grips the sink.|\"I can't get enough air in here. Put me in the hall. Please.\"";
                if (to == Hall && who == Fuchs)
                    return HasPartner() ? null : "\"Get someone else to take the hall first. I'll sit it with them. I won't sit it alone.\"";
                if (to == Along && Willingness(who) <= 2) return "\"No. Find somebody else for that rope. I'll take the engine.\"";
            }
            if (done.Contains("insist." + who + "." + to)) return null;
            if (to == Along && Willingness(who) <= 3) return "\"Out there, in the dark, with you? Ask someone who likes you.\"";
            if (to == Along && who == Norris) return "Norris puts a hand flat on the wall.|\"I'd slow you down, Mac. I'd only slow you down.\"";
            if (to == Engine && who == Childs && job[Palmer] == Engine) return "\"Not with Palmer. I'd like to still have a wrench at sunrise.\"";
            if (to == Engine && who == Palmer && job[Childs] == Engine) return "\"With Childs? He'll make me hold the light and then complain about the light.\"";
            if (to == Hall && who == Fuchs) return "\"On my own? In the hall? No. I'm sorry. No.\"";
            if (to == Sleep && who == Blair) return "\"In a room full of people with their eyes shut? I don't think you've been listening.\"";
            return null;
        }

        int asked = -1, askedFor;
        bool HasPartner() => Home.Any(i => i != Fuchs && job[i] == Hall);
        bool Firm(int who, int to) => !legacy && (to == Along && (who == Norris || Willingness(who) <= 2) ||
            to == Hall && who == Fuchs && !HasPartner());

        // Changing one's mind cannot put two people on the rope or strand a reluctant
        // partner on watch alone. Only the original replay allowed the former on INSIST.
        void GiveJob(int who, int to)
        {
            if (to == Along)
                foreach (int i in Home.Where(p => job[p] == Along)) job[i] = None;
            job[who] = to;
            if (!legacy && job[Fuchs] == Hall && !HasPartner())
            {
                job[Fuchs] = None;
                Speak(Fuchs, "\"That leaves me by myself, Mac. I said I wouldn't.\"");
            }
        }

        void RotaOffers()
        {
            if (asked > 0)
            {
                int who = asked, to = askedFor;
                if (Firm(who, to))
                {
                    int instead = who == Norris ? Hall : who == Fuchs && to == Hall ? Sleep : Engine;
                    if (job[who] != instead)
                        Offer("INSTEAD", instead == Hall ? "\"Take the hall, then.\"" : instead == Sleep ?
                            "\"Get some sleep.\"" : "\"Take the engine.\"", StormKind.Say, () =>
                        {
                            talking = asked = -1;
                            GiveJob(who, instead);
                            Speak(who, "\"That I can do.\"");
                        }, 0, Id[who], "He won't take the first job");
                }
                else Offer("INSIST", "\"I need you to do it.\"", StormKind.Say, () =>
                {
                    asked = -1;
                    done.Add("insist." + who + "." + to);
                    Trust(who, -2);
                    if (legacy) job[who] = to;
                    else
                    {
                        GiveJob(who, to);
                        Note(who, "Rota", "You pressed " + Names[who] + " to take the job after he objected.");
                    }
                    Speak(who, "\"Fine. I want it remembered that I said something.\"");
                    talking = -1;
                }, 0, Id[who], "They'll do it, and like you less");
                Offer("RELENT", "\"All right. Something else.\"", StormKind.Say, () =>
                {
                    asked = -1;
                    talking = -1;
                    Speak(who, "\"Thanks, Mac.\"");
                    if (!legacy && done.Add("heard." + who)) Trust(who, 1);
                }, 0, Id[who]);
                return;
            }
            foreach (int i in Home)
                foreach (int to in new[] { Along, Engine, Hall, Sleep })
                {
                    if (job[i] == to) continue;
                    int who = i, what = to;
                    Offer("ROTA:" + Id[i] + "=" + to, JobName(to), StormKind.Rota, () => Assign(who, what), 0, Id[i],
                        to == Along ? "One partner. Replaces the last choice." : to == Engine ? "Childs knows the engine. Help matters." :
                        to == Hall ? "A witness, but no sleep." : "Rest restores energy.");
                }
            if (Home.All(i => job[i] != None) && Home.Count(i => job[i] == Along) == 1 && Home.Any(i => job[i] == Engine))
            {
                string hint = mug != SupperMug.Watch ? "Everyone goes to their jobs" :
                    MugGuard == 0 ? "No hall watch. The mug goes cold." : Names[MugGuard] + " gets the hot supper.";
                Offer("GO_OUT", "Open the outer door", StormKind.Next, BeginIce, 0, null, hint);
            }
        }

        void Assign(int who, int to)
        {
            string no = Objection(who, to);
            if (no != null)
            {
                talking = asked = who;
                askedFor = to;
                Voice(who, no);
                if (!legacy && to == Along && Firm(who, to)) done.Add("rope.no." + who);
                if (!legacy)
                    Note(who, "Refusal", Names[who] + (to == Along ? " balked at going out on the ice." :
                        to == Hall ? " refused to take the hall alone." : " objected to the sleeping rota."));
                return;
            }
            GiveJob(who, to);
            if (to == Along) Voice(who, Volunteer[who]);
            else if (to == Engine && Home.Count(i => job[i] == Engine) == 1)
                See(Names[who] + " takes the generator. On their own, unless you send somebody.");
            else See(to == Engine ? List(Home.Where(i => job[i] == Engine)) + " take the generator together." : to == Hall
                ? Names[who] + " takes a chair, a lamp and the hall."
                : Names[who] + " goes to lie down with boots on.");
        }

        // While he was out

        readonly string[] hourNames = { "midnight", "two", "four" };
        int stolenAt, witness;
        bool forced, wrecked;
        readonly int[] turned = new int[8];
        readonly string[] accounts = new string[8];
        // Who somebody says was out of place at the hour the kit went, or -1.
        readonly int[] names = Enumerable.Repeat(-1, 8).ToArray();
        // Whoever tripped the alarm, if there was one.
        int cans = -1;

        void Convert(int by, int who, string how)
        {
            thing[who] = true;
            turned[who] = by;
            events.Add(Names[by] + " was alone with " + Names[who] + " " + how + ". Only one of them came back human, for a moment.");
            tell[who] = Pick(new[] { 1, 2, 3 });
            tellTrue[who] = false;
            slips[who] = Chance(50);
        }
        readonly List<string> events = new List<string>();

        void Night()
        {
            var home = Home.Where(i => job[i] != Along).ToArray();
            var engine = home.Where(i => job[i] == Engine).ToArray();
            var hall = home.Where(i => job[i] == Hall).ToArray();
            var beds = home.Where(i => job[i] == Sleep).ToArray();

            int fed = mug == SupperMug.Norris ? Norris : mug == SupperMug.Watch ? MugGuard : 0;
            if (fed > 0)
            {
                hunger[fed] = Math.Max(0, hunger[fed] - spareHalves);
                Trust(fed, 1);
            }
            if (legacy) OriginalNight(home, engine, hall, beds);
            else StationNight(home, engine, hall);
            if (power) fuel = Math.Max(0, fuel - 1);
            if (power && fuel == 0) power = false;
            if (built.Contains("alarm") && beds.Contains(thief)) cans = thief;
            foreach (int i in home)
            {
                fatigue[i] = job[i] == Sleep ? 0 : legacy ? 1 : Math.Min(2, fatigue[i] + (job[i] == Hall ? 2 : 1));
                if (i == fed && job[i] == Hall) fatigue[i]--;
                place[i] = job[i] == Engine ? "generator" : job[i] == Hall ? "rec_room" : "sleeping_quarters";
            }
        }

        // The theft is an act of desperation by someone left inside. It is a separate
        // question from the hand on the hatch. Posts decide what each witness can know.
        void StationNight(int[] home, int[] engine, int[] hall)
        {
            thief = companion == Childs ? Blair : Childs;
            stolenAt = 1;
            forced = keyholder >= 0 && keyholder != thief;
            kits--;
            events.Add(Names[thief] + " took the kit at two. " + Motive[thief].truth);
            int hands = engine.Sum(i => i == Childs ? 4 : Math.Max(1, 2 - (hunger[i] + fatigue[i]) / 2));
            wrecked = engine.Length == 1 && !done.Contains("tuned") && engine[0] != Childs;
            power = !wrecked && hands + (done.Contains("tuned") ? 2 : 0) >= 3;
            if (wrecked) events.Add("The loose fuel line split during the restart. The crew had to cut it back.");

            witness = home.Where(i => i != thief).OrderByDescending(i => job[i] == Hall)
                .ThenByDescending(i => job[i] == job[thief]).First();
            foreach (int i in home)
            {
                string post = job[i] == Engine ? "at the generator" : job[i] == Hall ? "in the hall" : "in my bunk";
                if (i == thief)
                    accounts[i] = "\"I was " + post + " until you came in. Never went near the cabinet.\"";
                else if (i == witness || hall.Contains(i) && told)
                {
                    names[i] = thief;
                    string saw = job[i] == Hall ? "I saw " + Names[thief] + " turn down the infirmary passage. No lamp." :
                        job[i] == job[thief] ? Names[thief] + " was missing for ten minutes. I thought it was the john." :
                        "I heard the cabinet click. Then " + Names[thief] + " coughing through the vent. Or somebody with that cough.";
                    accounts[i] = "\"" + Capital(post) + ". Two in the morning. " + saw + "\"";
                }
                else if (job[i] == job[thief] && job[i] != Sleep)
                {
                    names[i] = thief;
                    accounts[i] = Seen(post, hourNames[stolenAt], i);
                }
                else accounts[i] = job[i] == Engine ? "\"I had both hands on that engine. Couldn't hear a blessed thing.\"" :
                    job[i] == Hall ? "\"Someone went by without a lamp. I couldn't put a face to it.\"" :
                    "\"I woke up at two. Somebody was trying to open a door very quietly. I let them.\"";
            }
        }

        void OriginalNight(int[] home, int[] engine, int[] hall, int[] beds)
        {
            // It needs one person, alone, for a few minutes.
            foreach (var pair in new[] { (engine, "at the generator"), (hall, "in the hall"), (beds, "in the Quarters") })
            {
                if (pair.Item1.Length != 2 || thing[pair.Item1[0]] == thing[pair.Item1[1]]) continue;
                int by = pair.Item1.First(i => thing[i]), who = pair.Item1.First(i => !thing[i]);
                if (Chance(told ? 40 : 60)) Convert(by, who, pair.Item2);
            }

            // Somebody has a reason to want a kit, and usually it's a human one.
            var wants = home.Where(i => thing[i]).ToArray();
            thief = wants.Length > 0 && Chance(45) ? Pick(wants) : Pick(home.Where(i => !thing[i]).DefaultIfEmpty(home[0]).ToArray());
            stolenAt = dice.Range(0, 2);
            forced = keyholder >= 0 && keyholder != thief;
            kits--;
            events.Add(Names[thief] + " took the kit at " + hourNames[stolenAt] + ". " +
                (thing[thief] ? "It was smashed in the stove, so there would be one less test." : Motive[thief].truth));

            // The generator
            int hands = engine.Sum(i => (i == Childs || i == Palmer ? 45 : 25) - (hunger[i] > 0 ? 10 : 0)) + (done.Contains("tuned") ? 25 : 0);
            wrecked = engine.Any(i => thing[i]) && engine.Count(i => !thing[i]) == 0 && Chance(60);
            power = !wrecked && Chance(Math.Min(95, hands + 10));
            if (wrecked) events.Add(List(engine) + " could have fixed the generator. " + (engine.Length > 1 ? "They" : "It") + " cut a hose instead.");
            foreach (int i in home) Account(i, engine, hall, beds);
        }

        // What each person says about the night. Everyone gives one piece. Some of the pieces are lies.
        void Account(int i, int[] engine, int[] hall, int[] beds)
        {
            string hour = hourNames[stolenAt];
            int[] with = engine.Contains(i) ? engine : hall.Contains(i) ? hall : beds;
            var others = with.Where(o => o != i).ToArray();
            string post = engine.Contains(i) ? "at the generator" : hall.Contains(i) ? "in the hall" : "in my bunk";
            if (i == thief)
            {
                if (thing[i])
                {
                    int blame = Pick(Everyone.Where(o => o != i && o != missing && job[o] != Along && Able(o)).DefaultIfEmpty(-1).ToArray());
                    if (blame > 0)
                    {
                        names[i] = blame;
                        accounts[i] = "\"I was " + post + " all night. " + Names[blame] + " wasn't. I heard " + Names[blame] + " by the cabinet around " + hour + ".\"";
                        return;
                    }
                }
                accounts[i] = "\"" + Capital(post) + ". All night.\"|" + Names[i] + " answers before you've quite finished asking.";
                return;
            }
            if (thing[i] && others.Contains(thief) == false && Chance(50))
            {
                int blame = Pick(Everyone.Where(o => o != i && o != missing && o != thief && !thing[o] && job[o] != Along && Able(o)).DefaultIfEmpty(-1).ToArray());
                if (blame > 0)
                {
                    names[i] = blame;
                    accounts[i] = "\"" + Capital(post) + ". And I'll tell you who wasn't where you put them. " + Names[blame] + ", around " + hour + ".\"";
                    return;
                }
            }
            if (engine.Contains(i))
            {
                if (others.Contains(thief))
                {
                    names[i] = thief;
                    accounts[i] = Seen("at the generator", hour, i);
                }
                else if (others.Length > 0) accounts[i] = "\"At the generator, with " + List(others) + ". Nobody left. You could hear us arguing in the hall.\"";
                else accounts[i] = "\"At the generator, by myself. So I suppose you've only got my word.\"";
            }
            else if (hall.Contains(i))
            {
                if (others.Contains(thief))
                {
                    names[i] = thief;
                    accounts[i] = Seen("in the hall", hour, i);
                }
                else if (Chance(75))
                {
                    names[i] = thief;
                    accounts[i] = "\"In the hall. Around " + hour + " somebody went by without a lamp. " + Names[thief] + ", by the walk.\"";
                }
                else accounts[i] = "\"In the hall. Quiet. I may have rested my eyes.\"";
            }
            else
            {
                if (others.Contains(thief) && others.Where(o => !thing[o] && o != thief && names[o] == thief).Any() == false)
                {
                    names[i] = thief;
                    accounts[i] = "\"In my bunk. I woke around " + hour + " and " + Poss(thief) + " blankets were flat. They weren't flat by morning.\"";
                }
                else if (others.Length > 0 && !others.Contains(thief))
                    accounts[i] = "\"In my bunk. I got up at " + hour + " for water. " + List(others) + (others.Length == 1 ? " was" : " were") + " snoring.\"";
                else accounts[i] = "\"In my bunk. I slept like something at the bottom of a lake.\"";
            }
        }

        // No two people describe the same walk the same way.
        string Seen(string post, string hour, int by)
        {
            string t = Names[thief];
            int nth = names.Where((n, i) => i != by && n == thief).Count();
            string[] ways =
            {
                t + " got up around " + hour + " and went towards the infirmary. To stretch, I thought.",
                t + " went for a rag. " + Capital(hour) + ", or near it. It took a long time to find one.",
                "I wasn't going to say anything. But " + t + " was gone a good while around " + hour + ".",
                "All of us, all night. Except " + t + ", around " + hour + ". Nature, I assumed.",
                "You'd do better asking " + t + " about " + hour + ".",
            };
            return "\"" + Capital(post) + ". " + ways[nth % ways.Length] + "\"";
        }

        static string Capital(string text) => char.ToUpperInvariant(text[0]) + text.Substring(1);

        // Human reasons for taking a kit. Each one can be found out.
        static readonly (string confess, string truth)[] Motive =
        {
            default,
            ("\"I put a screwdriver through my hand on Tuesday. I stitched it myself. A mechanic with one hand is a mouth, Mac.\"", "Childs had a bad cut and hid it, afraid of being no use."),
            ("\"I took it for the wire and the spirit. I was going to test my own blood. I didn't light the lamp. I didn't want to know.\"", "Blair wanted to test Blair, and couldn't."),
            ("\"I put one aside. For whoever I'd have to choose to save. I thought if nobody saw it, I wouldn't have to choose yet.\"", "Garry put it aside so nobody would have to choose yet."),
            ("\"I hid it. You were all going to spend them on finding a monster, and somebody was going to break a leg.\"", "Copper hid it so that it would be used on a patient."),
            ("\"I burned my arm on the manifold. If Childs finds out he'll never let me near it again. I just wanted the cream.\"", "Palmer burned an arm and didn't want Childs to know."),
            ("\"It was my chest. I sat on the floor and couldn't get up. I took it so I wouldn't have to call out.\"", "Norris had an attack in the dark and didn't want to call for help."),
            ("\"To sleep. Just the morphine. I haven't slept since the dog. I only used half, I marked the line.\"", "Fuchs wanted one night's sleep."),
        };
    }
}
