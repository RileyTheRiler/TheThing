using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // Breakfast, the last kits and the keeper's pledge.
    internal sealed partial class Storm
    {
        int accused = -1, tested = -1, keeper = -1, testsLeft;
        bool treated, askedCopper;
        readonly List<int> tests = new List<int>();

        void BeginBreakfast()
        {
            Part = StormPart.Breakfast;
            talking = -1;
            replies = null;
            hours = 0;
            step = 0;
            here = "mess_hall";
            foreach (int i in Living) if (!legacy || i != missing || !hurt[i]) place[i] = here;
            foreach (var gift in Gifts)
                if (Owed(gift.vow))
                {
                    promises.First(p => p.Key == gift.vow).State = "Broken";
                    Trust(gift.who, bag.Contains(gift.item) ? -3 : -1);
                }
            if (!legacy && alive[missing] && hurt[missing])
                See("Two men bring Palmer in on a door and rest it across three chairs. He asks if he's too late for coffee.");
            else if (!legacy && !alive[Palmer])
            {
                See("Norris counts out eight spoons. He counts them again, slower.");
                Speak(Norris, "\"I know, Mac. I know how many came back.\"");
            }
            else See("Everybody who can walk is at the table. Nobody sits next to anybody.");
            if (done.Contains("log.given") && Able(Garry))
            {
                Speak(Garry, "\"Before we eat. There was a flight on Monday. I turned it down. It's written here, and I'd like you to hear it from me.\"");
                See("Nobody speaks. Then Norris's chair, or somebody's, moves an inch closer to Garry's.");
                foreach (int i in Living) Trust(i, 1);
            }
            See(Count(food) + " tins on the shelf.");
            if (Owed("mug"))
            {
                See("Garry turns a blue mug over. He taps the chip with the end of his pencil.");
                Speak(Garry, "\"Fuchs sent his plate back. Someone finished it. Whose name goes in the book?\"");
            }
            if (!legacy)
            {
                Speak(Copper, "\"We can try a hot wire in a dish of blood. If it moves, we talk before anybody swings. Every test costs a kit I can't use on a patient.\"");
                if (NeedsKit)
                    Speak(Copper, stable ? "\"He's still cold. Without heat the leg won't hold. Leave me one box for Palmer.\"" :
                        "\"If you want Palmer to see noon, leave me one box for his leg.\"");
                else if (alive[Palmer] && hurt[Palmer])
                    Speak(Copper, "\"Palmer's warm and the leg's clean. He can get through today without a kit. He'll still be laid up.\"");
            }
        }

        bool Handy(int i) => Able(i) && place[i] == here;

        string BreakfastCost(int cost)
        {
            int left = food - cost;
            string price = cost + " tins";
            if (legacy) return price;
            if (Owed("reserve")) return price + ". " + left + " left. " + (left < 8 ? "Breaks" : "Keeps") + " your word to Garry";
            int shortfall = Living.Count() + 1 - left;
            return price + ". " + left + " left" + (shortfall > 0 ? ". " + shortfall + " short at supper" : " for supper");
        }

        void BreakfastOffers()
        {
            switch (step)
            {
                case 0:
                    bool emptyPlace = !legacy && !alive[Palmer];
                    if (food >= 8) Offer("MEAL:full", emptyPlace ? "Set a full plate for Palmer too" : "Full plates",
                        StormKind.Say, () => Feed(8), 0, null, BreakfastCost(8));
                    if (emptyPlace && food >= 7)
                        Offer("MEAL:seven", "Feed the seven at the table", StormKind.Say, () => Feed(7), 0, null, BreakfastCost(7));
                    Offer("MEAL:half", "Half plates", StormKind.Say, () => Feed(4), 0, null, BreakfastCost(Math.Min(4, food)));
                    break;
                case 1:
                    foreach (int i in Living)
                    {
                        int who = i;
                        Offer("ACCUSE:" + Id[i], (legacy ? "Accuse " : "Question ") + Names[i], StormKind.Say, () => PickCharge(who), 0, Id[i], Against(i));
                    }
                    if (owned && alive[thief])
                        Offer("NAME", "\"" + Names[thief] + " took the kit, and I know why.\"", StormKind.Say, () =>
                        {
                            bool hush = Owed("thief");
                            Settle("thief", false);
                            See("You tell them. It takes a minute, and then it's a different kind of quiet.");
                            foreach (int i in Living) Trust(i, i == thief ? hush ? 0 : 1 : 1);
                            step = 2;
                        }, 0, Id[thief], Owed("thief") ? "Breaks your promise" : null);
                    if (Owed("mug"))
                        Offer("VOUCH", "\"Put the mug under my name.\"", StormKind.Say, () =>
                        {
                            Settle("mug", true);
                            Trust(Norris, 2);
                            Trust(Garry, -2);
                            Speak(Garry, "\"I asked who ate it. That's a different question.\"");
                            See("He writes your name anyway. Under the table Norris puts a hand on your knee. Just for a second.");
                            Note(Fuchs, "Table", "I took responsibility for the mug. Garry knows I held something back.");
                            step = 2;
                        }, 0, null, "Protect Norris. Garry loses trust. No charge");
                    Offer("NOBODY", "\"I don't know yet. And I won't guess.\"", StormKind.Say, () =>
                    {
                        See(Living.Count(i => trust[i] >= 6) >= 3 ? "It isn't what they wanted. But they take it from you." : "Somebody laughs. It isn't a nice one.");
                        if (Living.Count(i => trust[i] >= 6) < 3) foreach (int i in Living) Trust(i, -1);
                        step = 2;
                    });
                    break;
                case 2:
                    KitOffers();
                    break;
                case 6:
                    foreach (var entry in Evidence(accused))
                    {
                        var fact = entry;
                        Offer("CITE:" + fact.Key, Caption(fact), StormKind.Say, () => PutCase(fact), 0, null,
                            fact.Key == "mug" ? "Name Norris. Break your promise to Fuchs" : fact.Time + " / " + fact.Credit);
                    }
                    Offer("CITE:doubt", "Go on a feeling", StormKind.Say, () => PutCase(null), 0, null, "No evidence. You risk their trust");
                    Offer("BACK", "Hear someone else", StormKind.Next, () =>
                    {
                        accused = -1;
                        step = 1;
                        See("You turn back to the table. There's still time to think.");
                    });
                    break;
                case 3:
                    if (done.Contains("unreadable.sample"))
                        Offer("FIGHT:calm", "Set the dish aside", StormKind.Say, () =>
                        {
                            done.Remove("unreadable.sample");
                            step = 2;
                            See("You cover the dish. Slowly the chairs slide back under the table.");
                        }, hint: "Keep everyone here. No more kits spent");
                    if (!legacy)
                    {
                        if (done.Contains("notebook.given"))
                            Offer("FIGHT:control", "Heat a drop of water beside it", StormKind.Say, () => Fight("control"), 0, null, "Use the notebook. No kit needed");
                        Offer("FIGHT:hold", "Keep them apart", StormKind.Say, () => Fight("hold"), 0, null, Names[tested] + " loses the watch");
                        if (built.Contains("flare"))
                            Offer("FIGHT:flare", "Burn the spilled sample", StormKind.Say, () => Fight("flare"), 0, null, "Spend the flare to break up the fight");
                    }
                    Offer("FIGHT:axe", "Swing the fire axe", StormKind.Say, () => Fight("axe"), 0, null,
                        legacy ? "Someone could die" : Allies() >= 2 ? "Two will help. This could kill " + Names[tested] : "You'd be alone");
                    Offer("FIGHT:out", "Clear the room", StormKind.Say, () => Fight("out"), 0, null, Names[tested] + " could get away");
                    break;
                case 5:
                    if (!legacy) AskBeforeOpening();
                    if (kits > 0)
                        Offer("SELF:test", "Hold out your own hand first", StormKind.Say, () =>
                        {
                            OpenKit();
                            step = 1;
                            See("You do it yourself, slowly, where they can all see. The wire hisses. Someone puts the lid on the dish for you.");
                            foreach (int i in Living) Trust(i, 2);
                        }, 0, null, Owed("ask") ? "1 kit. You promised to ask Copper" : "1 kit. They'll listen to you again");
                    Offer("SELF:refuse", "\"We haven't got the kits to waste on me.\"", StormKind.Say, () =>
                    {
                        step = 1;
                        See("It's true. It's also exactly what one of them would say, and you all think of that at once.");
                        foreach (int i in Living) Trust(i, -1);
                    }, 0, null, "They'll be slower to believe you");
                    break;
                default:
                    Offer("NIGHT", legacy ? "Meet the next watch" : "Plan the second watch", StormKind.Next, BeginTonight);
                    break;
            }
        }

        void Feed(int tins)
        {
            food = Math.Max(0, food - tins);
            bool full = tins >= 7;
            foreach (int i in Living.Concat(new[] { Mac }))
                hunger[i] = full ? 0 : legacy ? 1 : Math.Min(2, hunger[i] + 1);
            if (tins == 7)
            {
                Trust(Garry, 1);
                Trust(Norris, -1);
                See("Garry slips the eighth tin back onto the shelf. Norris puts the spare spoon in his pocket.");
            }
            else if (full && !legacy && !alive[Palmer])
                See("Norris picks the little burnt bits out of Palmer's beans, the way he always does. Nobody touches the plate.");
            else See(full ? "They eat like people who've been told it's the last time." : "Four tins between you. It's gone before it's warm.");
            if (Owed("reserve"))
            {
                bool kept = food >= 8;
                Settle("reserve", kept);
                if (kept)
                {
                    See("Garry counts eight tins into a box under the sink. For once the pencil stays in his pocket.");
                    Speak(Garry, full ? "\"Fed everybody and kept your word. I owe you a pencil.\"" :
                        "\"You can tell them I made you do it, if you like.\"");
                }
                else
                {
                    See("Garry rubs out " + (8 - food) + " of the marks inside his little box. The paper tears.");
                    Speak(Garry, food < Living.Count() + 1 ? "\"Which of us do I tell to skip supper, Mac?\"" :
                        "\"You said eight. I wish we still needed eight.\"");
                }
            }
            int who = Living.Where(Handy).DefaultIfEmpty(-1).First();
            if (who > 0) Speak(who, "\"Somebody shut that door. Nobody here will own up to it. Who are you worried about, Mac?\"");
            step = Living.Average(i => trust[i]) < 4.5 ? 5 : 1;
            if (step == 5)
            {
                See("Nobody moves. Then you notice where they're all looking.");
                Speak(who > 0 ? who : Garry, "\"You were out there too. An hour, in the dark. Who's been checking on you?\"");
            }
        }

        string Against(int who) => Evidence(who).Select(Caption).LastOrDefault() ?? "No evidence";

        string Caption(Entry e)
        {
            switch (e.Key)
            {
                case "glove": return "Red wool on the glove";
                case "wrapper": return "The kit under the mattress";
                case "plate": return "The untouched plate";
                case "mug": return "Two stories about the blue mug";
                case "hose": return "The cut hose";
                case "memory": return "A different answer";
                case "tell": return tell[e.Who] == 1 ? "The dry scarf" : tell[e.Who] == 2 ? "The hot pipe" : "The clean shirt";
                case "rope": return "The untied rope";
                case "fuel": return "The lost fuel drum";
                default: return e.Key.StartsWith("named.", StringComparison.Ordinal) ? Poss(e.Source) + " account" : "Last night's story";
            }
        }

        void PickCharge(int who)
        {
            accused = who;
            if (!legacy)
            {
                step = 6;
                See("You turn to " + Names[who] + ". You can still change your mind. Make a charge and the others may tie him up.");
                foreach (var entry in Evidence(who)) See(entry.Credit + " / " + entry.Text);
                return;
            }
            int count = Evidence(who).Select(e => e.Key).Distinct().Count();
            double regard = Living.Where(i => i != who && Able(i)).Select(i => trust[i]).DefaultIfEmpty(5).Average();
            See("You lay out what you know about " + Names[who] + ".");
            ResolveCharge(count * 2 + regard >= 9);
        }

        void PutCase(Entry fact)
        {
            int who = accused;
            if (fact == null) See("You say you don't like the way " + Names[who] + " looks at you. It sounded better in your head.");
            else
            {
                See("You read from your book. " + fact.Credit + " / " + fact.Text);
                string answer;
                switch (fact.Key)
                {
                    case "glove": answer = "Any one of us could have borrowed those gloves. They're on the same hook."; break;
                    case "plate": answer = "I saved it for the dog. I didn't know what we'd let in."; break;
                    case "mug":
                        Settle("mug", false);
                        Trust(Norris, -2);
                        Speak(Norris, "\"You want to know how bad it is, Mac? Here.\"");
                        See("Norris holds out a spoon. It ticks against the edge of Garry's cup.");
                        answer = "He wanted to hold his own cup in front of you. I thought I could give him that much.";
                        break;
                    case "hose": answer = "You cut back a split end before you clamp it. Ask anybody who's fixed one."; break;
                    case "wrapper": answer = "If I was hiding it, why put it right where you were going to look?"; break;
                    case "tell": answer = Tells[tell[who]].reason.Trim('"'); break;
                    case "memory": answer = "I haven't slept properly in days. Ask me which day it is. Go on."; break;
                    case "rope": answer = "Pull a wet knot with mittens on and see what happens."; break;
                    case "fuel": answer = "I let go when the ice went. You'd rather I'd gone in with it?"; break;
                    default: answer = "It was two in the morning. Ask what the light was like."; break;
                }
                Speak(who, "\"" + answer + "\"");
                Note(who, "Charge", "You raised " + Caption(fact).ToLowerInvariant() + ". " + Names[who] + " answered, \"" + answer + "\"");
            }
            bool backed = fact != null && (fact.Key == "wrapper" ||
                fact.Key == "glove" && (done.Contains("checked.hatch") || done.Contains("tape")) ||
                fact.Key.StartsWith("named.", StringComparison.Ordinal) && (done.Contains("wrapper") || done.Contains("look.cans") && cans == who));
            var support = Living.Where(i => i != who && Able(i) && !hurt[i] && !(fact?.Key == "mug" && i == Norris) &&
                Willingness(i) + (fact == null ? -2 : backed ? 2 : i == fact.Source ? 1 : 0) >= 6).ToArray();
            if (support.Length > 0) See(List(support) + (support.Length == 1 ? " stands" : " stand") + " with you.");
            ResolveCharge(support.Length >= 2);
        }

        void ResolveCharge(bool supported)
        {
            int who = accused;
            step = 2;
            Trust(who, -3);
            if (supported)
            {
                tied[who] = true;
                See("Chairs go back. Nobody has to be told. " + Names[who] + " holds still while they tie the knot.");
                Speak(who, "\"When you find out you're wrong, I want you to be the one who unties me.\"");
                Note(who, "Seen", "The crew tied up " + Names[who] + " on your word.");
            }
            else
            {
                foreach (int i in Living.Where(i => i != who && Able(i))) Trust(i, -1);
                See("They look at " + Names[who] + ". Then they look at you, for longer.");
                Speak(who, "\"Is that it?\"");
            }
        }

        void AskBeforeOpening()
        {
            if (Owed("ask") && Able(Copper) && (kits > 0 || testsLeft > 0) && !askedCopper)
                Offer("ASKFIRST", "Ask Copper before you open a kit", StormKind.Say, () =>
                {
                    askedCopper = true;
                    Settle("ask", true);
                    Speak(Copper, rescue != "left" && hurt[missing] && alive[missing] ? "\"There's a patient in there who can use it, and a question out here that needs it. I can't tell you which. But you asked.\"" :
                        "\"Spend it on the question. I'll live with the answer.\"");
                }, 0, "copper", "You promised");
        }

        // Make the same risk visible before spending a box that is resolved at noon.
        bool NeedsKit => !legacy && alive[Palmer] && !fled[Palmer] && hurt[Palmer] && !(stable && power);

        void KitOffers()
        {
            AskBeforeOpening();
            string cost = kits == 1 && NeedsKit ? "Last kit. None left for Palmer" : "1 kit";
            if (kits > 0 && alive[missing] && (legacy || !fled[missing]) && hurt[missing] && !treated)
                Offer("TREAT:" + Id[missing], "Treat " + Names[missing], StormKind.Work, () =>
                {
                    OpenKit();
                    treated = true;
                    hurt[missing] = false;
                    Trust(missing, 3);
                    Trust(Copper, 1);
                    See(legacy || Able(Copper) ? "You hold the leg steady until Copper ties the last knot. " + Names[missing] + " is asleep. One less box in the cabinet." :
                        "You tie the last knot yourself. Palmer goes to sleep with a fistful of your sleeve.");
                }, 0, Id[missing], legacy ? "1 kit" : NeedsKit ? "1 kit before noon. No climbing" : "1 kit. Stable without it, still hurt");
            if (!legacy && kits > 0)
                foreach (int i in Living.Where(i => hurt[i] && (i != missing || treated)))
                {
                    int patient = i;
                    Offer("TREAT:" + Id[i], "Treat " + Names[i], StormKind.Work, () =>
                    {
                        OpenKit();
                        hurt[patient] = false;
                        Trust(patient, 3);
                        if (patient == companion) Speak(patient, "\"I thought you'd forgotten I was out there too.\"");
                        else See("You wind the gauze tight. " + Names[patient] + " watches the red spot on it get bigger. Then it stops.");
                    }, 0, Id[i], i == missing ? "1 kit" : cost);
                }
            if (kits > 0 && hurt[Mac])
                Offer("TREAT:macready", "Treat your own hand", StormKind.Work, () =>
                {
                    OpenKit();
                    hurt[Mac] = false;
                    See("You keep the fingers. Everybody watches you keep them.");
                }, 0, null, cost);
            if (kits > 0 || testsLeft > 0)
                foreach (int i in Living.Where(i => !tests.Contains(i)))
                {
                    int who = i;
                    Offer("TEST:" + Id[i], "Test " + Names[i], StormKind.Work, () => Test(who), 0, Id[i], testsLeft > 0 ? "Half a kit left" : cost);
                }
            string leave = kits == 0 ? "Get up from the table" : NeedsKit ? "Leave Palmer untreated" : "Keep what's left";
            string hint = NeedsKit ? "Without care, Palmer may not see noon" :
                kits > 0 ? Count(kits) + (kits == 1 ? " kit" : " kits") + " for whatever comes next" : null;
            Offer("HOLD", leave, StormKind.Next, AfterKits, 0, null, hint);
        }

        void OpenKit()
        {
            kits--;
            if (!askedCopper) Settle("ask", false);
        }

        void Test(int who)
        {
            if (testsLeft > 0) testsLeft--;
            else
            {
                OpenKit();
                if (legacy && done.Contains("notebook.given")) testsLeft = 1;
            }
            tests.Add(who);
            tested = who;
            See(trust[who] >= 5 || tied[who] ? Names[who] + " holds out a hand and looks at the wall." : "It takes two people to hold " + Names[who] + " still.");
            See("Needle. A thumb of blood in a dish. The wire goes in the flame until it's the colour of the lamp.");
            if (legacy && Restoring)
            {
                // Old samples were conclusive. Keep the recorded decisions, never
                // reprint the reaction. Both kinds of interrupted test resume at
                // the same table with a safe way to put the dish aside.
                See("Nobody wrote down how hot the wire was. People are talking over one another.");
                Note(who, "Test", "I tested " + Names[who] + ". The temperature of the wire is in dispute.");
                if (priorSteps == 1)
                {
                    done.Add("unreadable.sample");
                    step = 3;
                }
                else if (thing[who]) step = 3;
                else ReleaseSample(who);
                return;
            }
            // Both a dry scarf and cold hands have innocent parallels. New tests
            // on imported watches use the same observations as a fresh game.
            bool spat = tell[who] == 1 || tell[who] == 2 && !power;
            if (spat)
            {
                step = 3;
                See("A bead jumps clear of the dish. A chair goes over. Hands close on " + Poss(who) + " throat.");
                Speak(who, "\"The dish was wet. Look at the rim. Look at it!\"");
                Note(who, "Test", "A drop spat clear of " + Poss(who) + " dish. There was moisture on the rim.");
            }
            else
            {
                ReleaseSample(who);
                See("A hiss. A thread of smoke. The wire has gone black already. Did you wait too long?");
                Voice(who, QuietSample[who]);
                Note(who, "Test", Poss(who) + " sample hissed. The wire was already cooling.");
            }
        }

        void ReleaseSample(int who)
        {
            tied[who] = false;
            Trust(who, -1);
            foreach (int i in Living.Where(i => i != who)) Trust(i, 1);
        }

        static readonly string[] QuietSample =
        {
            null, "\"I could've told you that for free.\"", "\"Oh.\"|\"I really wasn't sure.\"", "\"Thank you. Next, please.\"", "\"Put a plaster on it. No. We haven't got one now.\"",
            "\"Ow. Can you put that on the record?\"", "\"Well. That's a relief, isn't it? I found I was wondering.\"", "\"I'm me. I'm me. Sorry. I'm just going to say it for a while.\"",
        };

        bool WillHelp(int i) => i != tested && FitForDuty(i) && Willingness(i) >= 6 &&
            (!legacy || !Restoring || !thing[i]);
        int Allies() => Living.Count(WillHelp);

        void Fight(string how)
        {
            done.Remove("unreadable.sample");
            step = 2;
            int who = tested;
            tied[who] = false;
            if (how == "hold")
            {
                tied[who] = true;
                Trust(who, -2);
                See("You pry the fingers loose. You trade them for a length of clothesline. " + Names[who] + " lets you knot it.");
                Note(who, "Seen", "You tied up " + Names[who] + " after the dish spat.");
                return;
            }
            if (how == "control" || how == "flare")
            {
                if (how == "flare")
                {
                    built.Remove("flare");
                    See("You put the flare to the bead on the floor. White light fills the room. When you can see again the hands are gone.");
                }
                else
                {
                    See("You try the notebook's trick. A bead of water skips halfway across the table. Somebody starts to cry.");
                    Note(who, "Test", "Plain water jumped too. Nobody could agree how far.");
                }
                Trust(who, 2);
                Speak(who, "\"Give me a minute before you ask me for anything else.\"");
                return;
            }
            if (how == "axe" && Allies() >= 2)
            {
                alive[who] = false;
                int brave = Living.First(WillHelp);
                hurt[brave] = true;
                See("Two more pairs of hands on the haft. You feel the full weight of " + Names[who] + " go slack. Someone covers the body.");
                See(Names[brave] + " is bleeding when it's over.");
                Note(who, "Seen", Names[who] + " died at the table. " + Names[brave] + " was hurt.");
            }
            else if (how == "axe")
            {
                fled[who] = true;
                hurt[Mac] = true;
                See("You get one good swing. Then you're on your back, and the table is on you, and the outer door is open.");
            }
            else
            {
                fled[who] = true;
                See("You get them into the hall and put your back to the door. When the noise stops, the window is gone, and so is " + Names[who] + ".");
            }
            foreach (int i in Living) Trust(i, legacy ? 2 : how == "axe" ? -2 : -1);
            place[who] = null;
            See("The dish lies upside down on the floor. You leave it that way.");
        }

        void AfterKits()
        {
            step = 4;
            if (!legacy)
            {
                Settle("chest", true);
                Settle("thief", true);
                Settle("ask", true);
                Settle("mug", true);
            }
            if (!power)
            {
                See(legacy ? "The generator stays quiet all day. People wear their blankets and get in each other's way at the stove." :
                    "The generator is still quiet at noon. The men huddle at the stove in their blankets. Nobody has slept.");
                foreach (int i in Living)
                {
                    fatigue[i] = legacy ? 1 : Math.Min(2, fatigue[i] + 1);
                    Trust(i, -1);
                }
            }
            if (rescue != "left" && alive[missing] && hurt[missing] && (!legacy || !tied[missing]) && !fled[missing])
            {
                if (legacy && thing[missing])
                {
                    hurt[missing] = false;
                    See("At noon you find " + Names[missing] + " propped against the wall, using a broom as a crutch. That's a long way to go on a bad leg.");
                    Hold(missing, "walks", Names[missing] + " made it to the hall using a broom for support.");
                }
                else if (legacy ? stable && Chance(power ? 75 : 40) : !NeedsKit)
                    See("Around noon the fever breaks. You did that, with hot water and a shirt.");
                else
                {
                    alive[missing] = false;
                    place[missing] = null;
                    See("Around noon " + Names[missing] + " asks whether the storm has stopped. You say yes.");
                    if (!legacy && !Able(Garry)) See("You look for Garry's pencil. Somebody has to write it down.");
                    else See(kits > 0 || legacy ? "There are kits for the living now. That's how Garry writes it down." :
                        "Garry puts the last empty box in the stove. He has to light it twice.");
                    Note(missing, "Seen", Names[missing] + " died of the injury.");
                }
            }
            else See(legacy ? "The day goes by in small jobs. Nobody does one alone if they can help it." :
                "By noon you've scrubbed the table twice. The dark ring from the dish won't come out.");
        }

        // Reserve the keeper before spending the afternoon. Old watches end here.
        void BeginTonight()
        {
            Part = StormPart.Tonight;
            here = "generator";
            if (!legacy)
            {
                foreach (int i in Living.Where(FitForDuty)) place[i] = here;
                See("A spanner drops. From under the floor two more knocks answer it. The generator needs a keeper for tonight.");
                See("The keeper stays inside. Take it yourself and you'll need relief to go up to the weather station.");
                if (fuel == 1) See("One drum. The rest is still out on the ice.");
                return;
            }
            See("Seven in the evening again. The forecast comes through for eleven seconds. Four more days.");
            See("The generator needs one person all night, awake, with the door shut. Two would be better. You haven't got two you'd leave together.");
        }

        void TonightOffers()
        {
            foreach (int i in Living.Where(i => FitForDuty(i) && !done.Contains("declined." + i)))
            {
                int who = i;
                Offer("KEEP:" + Id[i], "Ask " + Names[i], StormKind.Next, () => AskKeeper(who), 0, Id[i],
                    fatigue[i] == 2 ? Condition(i) : tests.Contains(i) ? "Sample taken" : Against(i));
            }
            Offer("KEEP:macready", "Take it yourself", StormKind.Next, () => Finish(Mac), 0, null,
                legacy ? "You won't be watching anybody else" : "Stay in unless someone relieves you");
        }

        void AskKeeper(int who)
        {
            if (!legacy && (Willingness(who) <= 2 || fatigue[who] == 2 && Willingness(who) < 5))
            {
                done.Add("declined." + who);
                Speak(who, fatigue[who] == 2 ? "\"I can barely stay upright, Mac. I'd fall asleep on the switch.\"" :
                    done.Contains("heard." + who) ? "\"You heard me out last night. Hear me now. No.\"" :
                    "\"You want to lock me in here with the engine after that? Get somebody else.\"");
                Note(who, "Refusal", Names[who] + " wouldn't take the next watch.");
                return;
            }
            Finish(who);
        }

        void Finish(int who)
        {
            keeper = who;
            talking = -1;
            if (!legacy)
            {
                BeginFrozenLine();
                return;
            }
            Part = StormPart.End;
            here = "generator";
            if (who == Mac)
                See("You sit with your back against the housing and feel it run through your ribs. Around two you hear the door to the Quarters open and close. You can't leave the engine to see who it was.");
            else if (thing[who])
            {
                power = false;
                See(Names[who] + " nods, takes the lamp, and shuts the door.");
                See("At ten past two the note of the engine drops. You're awake. You lie there and wait for it to come back up.");
                See("It doesn't.");
            }
            else
            {
                See(Names[who] + " nods, takes the lamp, and shuts the door.");
                See("At ten past two you wake, sure that it's stopped. It hasn't. You lie there and listen to somebody keeping their word.");
            }
            if (Everyone.Any(i => fled[i])) See("Then something knocks on the outer door. Twice, low down.");
            else if (rescue == "left" && !alive[missing]) See("Out at the end of the rope, in the fuel shed, a lamp comes on.");
            else if (Living.Any(i => thing[i])) See("Down the hall, somebody who isn't asleep turns over so that you'll think they are.");
            else See("For the first time in days, everyone you can hear breathing is somebody. You don't know that. You won't be sure for a long while.");
        }

        public StormLine[] Truth()
        {
            var lines = new List<StormLine>();
            void Tell(int who, string text) => lines.Add(new StormLine(who < 0 ? null : Id[who], text));
            if (!legacy)
            {
                Tell(-1, "All eight of you were still yourselves when the supper bell rang.");
                Tell(Fuchs, "The dog took Fuchs during his turn in the kennel. He left a full plate because he no longer needed it.");
                Tell(Norris, "Norris went for blankets during the blackout. Fuchs followed. The man who brought the blankets back was a copy.");
                foreach (int i in Everyone.Where(i => !thing[i]))
                    Tell(i, Names[i] + " was human." + (tied[i] ? " You had the wrong person tied up." : "") +
                        (!alive[i] ? " He died." : hurt[i] ? " He is still hurt." : Splinted(i) ? " His leg is still in a splint." : ""));
                Tell(-1, "Fuchs dropped the bar on Palmer while the others were looking for lamps.");
                foreach (string line in events) Tell(-1, line);
                foreach (int i in tests)
                    Tell(i, Poss(i) + " sample came from " + (thing[i] ? "a copy." : "a human being.") +
                        (fled[i] ? " He got away." : !alive[i] ? " He died." : ""));
                if (promises.Count > 0)
                    Tell(-1, "Promises kept " + promises.Count(p => p.State == "Kept") + ". Broken " + promises.Count(p => p.State == "Broken") + ".");
                return lines.ToArray();
            }
            foreach (int i in Everyone)
                Tell(i, Names[i] + (!thing[i] ? " was human." + (tied[i] ? " You had the wrong person tied up." : "") : turned[i] > 0 ? " was human until last night." : " wasn't human. Not even at supper.") +
                    (tests.Contains(i) ? " You tested this sample." : ""));
            Tell(-1, barrer < 0 ? "Nobody dropped the bar. " + Names[missing] + " made up the red glove to give you three innocent people to look at."
                : Names[barrer] + " dropped the bar on " + Names[missing] + ", and sat back down in the dark.");
            foreach (string line in events) Tell(-1, line);
            Tell(-1, skipper >= 0 && thing[skipper] && turned[skipper] == 0 ? Names[skipper] + " left supper because it didn't need any." : Names[skipper] + " skipped supper for an ordinary reason.");
            return lines.ToArray();
        }
    }
}
