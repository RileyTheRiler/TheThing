using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // Breakfast, the last kits, and the night nobody has seen yet.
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
            foreach (int i in Living) if (i != missing || !hurt[i]) place[i] = here;
            foreach (var gift in Gifts)
                if (Owed(gift.vow))
                {
                    promises.First(p => p.Key == gift.vow).State = "Broken";
                    Trust(gift.who, bag.Contains(gift.item) ? -3 : -1);
                }
            See("Everybody who can walk is at the table. Nobody sits next to anybody.");
            if (done.Contains("log.given") && Able(Garry))
            {
                Speak(Garry, "\"Before we eat. There was a flight on Monday. I turned it down. It's written here, and I'd like you to hear it from me.\"");
                See("Nobody speaks. Then Norris's chair, or somebody's, moves an inch closer to Garry's.");
                foreach (int i in Living) Trust(i, 1);
            }
            See(Count(food) + " tins on the shelf.");
        }

        bool Handy(int i) => Able(i) && place[i] == here;

        void BreakfastOffers()
        {
            switch (step)
            {
                case 0:
                    if (food >= 8) Offer("MEAL:full", "Full plates", StormKind.Say, () => Feed(true), 0, null, "8 tins");
                    Offer("MEAL:half", "Half plates", StormKind.Say, () => Feed(false), 0, null, Math.Min(4, food) + " tins");
                    break;
                case 1:
                    foreach (int i in Living)
                    {
                        int who = i;
                        Offer("ACCUSE:" + Id[i], "Accuse " + Names[i], StormKind.Say, () => Accuse(who), 0, Id[i], Against(i));
                    }
                    if (owned && !thing[thief] && alive[thief])
                        Offer("NAME", "\"" + Names[thief] + " took the kit, and I know why.\"", StormKind.Say, () =>
                        {
                            bool hush = Owed("thief");
                            Settle("thief", false);
                            See("You tell them. It takes a minute, and then it's a different kind of quiet.");
                            foreach (int i in Living) Trust(i, i == thief ? hush ? 0 : 1 : 1);
                            step = 2;
                        }, 0, Id[thief], Owed("thief") ? "Breaks your promise" : null);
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
                case 3:
                    if (bag.Contains("flare"))
                        Offer("FIGHT:flare", "Use the flare", StormKind.Say, () => Fight("flare"));
                    Offer("FIGHT:axe", "Take the fire axe to it", StormKind.Say, () => Fight("axe"), 0, null, Allies() >= 2 ? "Some of them will stand with you" : "You'd be alone");
                    Offer("FIGHT:out", "Get everyone out and let it run", StormKind.Say, () => Fight("out"), 0, null, "Nobody gets hurt. Not today");
                    break;
                case 5:
                    if (kits > 0)
                        Offer("SELF:test", "Hold out your own hand first", StormKind.Say, () =>
                        {
                            OpenKit();
                            cleared[Mac] = true;
                            step = 1;
                            See("You do it yourself, slowly, where they can all see. The wire hisses. It's only blood. You find you'd been holding your breath.");
                            foreach (int i in Living) Trust(i, 2);
                        }, 0, null, "1 kit. They'll listen to you again");
                    Offer("SELF:refuse", "\"We haven't got the kits to waste on me.\"", StormKind.Say, () =>
                    {
                        step = 1;
                        See("It's true. It's also exactly what one of them would say, and you all think of that at once.");
                        foreach (int i in Living) Trust(i, -1);
                    }, 0, null, "They'll be slower to believe you");
                    break;
                default:
                    Offer("NIGHT", "Let the day go by", StormKind.Next, BeginTonight);
                    break;
            }
        }

        void Feed(bool full)
        {
            food = Math.Max(0, food - (full ? 8 : 4));
            foreach (int i in Living) hungry[i] = !full;
            hungry[Mac] = !full;
            See(full ? "They eat like people who've been told it's the last time." : "Four tins between you. It's gone before it's warm.");
            int who = Handy(Childs) && !thing[Childs] ? Childs : Living.Where(Handy).DefaultIfEmpty(-1).First();
            if (who > 0) Speak(who, "\"Somebody took that kit. And somebody on this station isn't somebody. Give us a name, Mac.\"");
            step = Living.Average(i => trust[i]) < 4.5 ? 5 : 1;
            if (step == 5)
            {
                See("Nobody moves. Then you notice where they're all looking.");
                Speak(who > 0 ? who : Garry, "\"You were out there too. An hour, in the dark. Who's been checking on you?\"");
            }
        }

        string Against(int who) => held[who].Count == 0 ? "Nothing noted" : held[who].Count + (held[who].Count == 1 ? " thing noted" : " things noted");

        void Accuse(int who)
        {
            accused = who;
            step = 2;
            var jury = Living.Where(i => i != who && Able(i)).ToArray();
            double regard = jury.Length == 0 ? 5 : jury.Average(i => trust[i]);
            See("You lay it out: " + (held[who].Count == 0 ? "a feeling, mostly." : held[who].Count == 1 ? "one thing, said twice." : held[who].Count + " things, in order."));
            if (held[who].Count * 2 + regard >= 9)
            {
                tied[who] = true;
                Trust(who, -3);
                See("Chairs go back. Nobody has to be told. " + Names[who] + " is tied to the pipe by the stove, and doesn't fight, which is worse.");
                Speak(who, "\"When you find out you're wrong, I want you to be the one who unties me.\"");
                Note(who, "Seen", "The crew tied up " + Names[who] + " on your word.");
            }
            else
            {
                Trust(who, -3);
                foreach (int i in jury) Trust(i, -1);
                See("They look at " + Names[who] + ". Then they look at you, for longer.");
                Speak(who, "\"Is that it?\"");
            }
        }

        void KitOffers()
        {
            if (Owed("ask") && Able(Copper) && (kits > 0 || testsLeft > 0) && !askedCopper)
                Offer("ASKFIRST", "Ask Copper before you open a kit", StormKind.Say, () =>
                {
                    askedCopper = true;
                    Settle("ask", true);
                    Speak(Copper, rescue != "left" && hurt[missing] && alive[missing] ? "\"There's a patient in there who can use it, and a question out here that needs it. I can't tell you which. But you asked.\"" :
                        "\"Spend it on the question. I'll live with the answer.\"");
                }, 0, "copper", "You promised");
            if (kits > 0 && alive[missing] && hurt[missing] && !treated)
                Offer("TREAT:" + Id[missing], "Treat " + Names[missing], StormKind.Work, () =>
                {
                    OpenKit();
                    treated = true;
                    hurt[missing] = false;
                    Trust(missing, 3);
                    Trust(Copper, 1);
                    See("It takes an hour. When it's over the leg is straight, and " + Names[missing] + " is asleep, and there's one less box in the cabinet.");
                }, 0, Id[missing], "1 kit");
            if (kits > 0 && hurt[Mac])
                Offer("TREAT:macready", "Treat your own hand", StormKind.Work, () =>
                {
                    OpenKit();
                    hurt[Mac] = false;
                    See("You keep the fingers. Everybody watches you keep them.");
                }, 0, null, "1 kit");
            if (kits > 0 || testsLeft > 0)
                foreach (int i in Living.Where(i => !cleared[i] && !proven[i]))
                {
                    int who = i;
                    Offer("TEST:" + Id[i], "Test " + Names[i], StormKind.Work, () => Test(who), 0, Id[i], testsLeft > 0 ? "Half a kit left" : "1 kit");
                }
            Offer("HOLD", kits > 0 ? "Keep what's left" : "Get up from the table", StormKind.Next, AfterKits, 0, null, kits > 0 ? Count(kits) + (kits == 1 ? " kit" : " kits") + " for whatever comes next" : null);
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
                if (done.Contains("notebook.given")) testsLeft = 1;
            }
            tests.Add(who);
            tested = who;
            See(trust[who] >= 5 || tied[who] ? Names[who] + " holds out a hand and looks at the wall." : "It takes two people to hold " + Names[who] + " still.");
            See("Needle. A thumb of blood in a dish. The wire goes in the flame until it's the colour of the lamp.");
            if (thing[who])
            {
                proven[who] = true;
                step = 3;
                See("The blood screams.");
                See("It goes up the wall of the dish and over the side. " + Names[who] + " watches it go, and then looks at you with great interest, and starts to come undone.");
                Note(who, "Seen", Poss(who) + " blood ran from the wire. Not human.");
            }
            else
            {
                cleared[who] = true;
                tied[who] = false;
                Trust(who, -1);
                foreach (int i in Living.Where(i => i != who)) Trust(i, 1);
                See("The wire hisses. A little smoke. It's only blood.");
                Voice(who, Cleared[who]);
                Note(who, "Seen", Poss(who) + " blood only hissed. Human.");
            }
        }

        static readonly string[] Cleared =
        {
            null, "\"I could've told you that for free.\"", "\"Oh.\"|\"I really wasn't sure.\"", "\"Thank you. Next, please.\"", "\"Put a plaster on it. No. We haven't got one now.\"",
            "\"Ow. Human ow. Did everybody hear that?\"", "\"Well. That's a relief, isn't it? I found I was wondering.\"", "\"I'm me. I'm me. Sorry. I'm just going to say it for a while.\"",
        };

        int Allies() => Living.Count(i => i != tested && Able(i) && !hurt[i] && !thing[i] && trust[i] >= 6);

        void Fight(string how)
        {
            step = 2;
            int who = tested;
            tied[who] = false;
            if (how == "flare")
            {
                bag.Remove("flare");
                alive[who] = false;
                See("It lights the first time. The thing that was " + Names[who] + " burns like a wet coat, and it calls you by your first name until it can't.");
            }
            else if (how == "axe" && Allies() >= 2)
            {
                alive[who] = false;
                int brave = Living.First(i => i != who && Able(i) && !hurt[i] && !thing[i] && trust[i] >= 6);
                hurt[brave] = true;
                See(List(Living.Where(i => i != who && Able(i) && !thing[i] && trust[i] >= 6).Take(2)) + " don't wait to be asked. It takes all of you, and lamp oil, and a long time.");
                See(Names[brave] + " is bleeding when it's over.");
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
            foreach (int i in Living) Trust(i, 2);
            place[who] = null;
            See("Nobody asks how long it had been sitting with you at supper.");
        }

        void AfterKits()
        {
            step = 4;
            if (!power)
            {
                See("The generator stays quiet all day. People wear their blankets and get in each other's way at the stove.");
                foreach (int i in Living)
                {
                    tired[i] = true;
                    Trust(i, -1);
                }
            }
            if (rescue != "left" && alive[missing] && hurt[missing] && !tied[missing] && !fled[missing])
            {
                if (thing[missing])
                {
                    hurt[missing] = false;
                    See("Around noon " + Names[missing] + " walks in and asks what's for lunch. On that leg.");
                    Hold(missing, "walks", Names[missing] + " got up and walked on a broken leg, untreated.");
                }
                else if (stable && (legacy ? Chance(power ? 75 : 40) : power))
                    See("Around noon the fever breaks. You did that, with hot water and a shirt.");
                else
                {
                    alive[missing] = false;
                    place[missing] = null;
                    See("Around noon " + Names[missing] + " asks whether the storm has stopped. You say yes.");
                    See("There are kits for the living now. That's how Garry writes it down.");
                    Note(missing, "Seen", Names[missing] + " died of the injury.");
                }
            }
            else See("The day goes by in small jobs. Nobody does one alone if they can help it.");
        }

        // The last decision, and the first minutes of a night that isn't written yet.
        void BeginTonight()
        {
            Part = StormPart.Tonight;
            here = "generator";
            foreach (int i in Living) place[i] = Handy(i) ? here : place[i];
            See("Seven in the evening again. The forecast comes through for eleven seconds. Four more days.");
            See("The generator needs one person all night, awake, with the door shut. Two would be better. You haven't got two you'd leave together.");
        }

        void TonightOffers()
        {
            foreach (int i in Living.Where(i => Able(i) && !hurt[i]))
            {
                int who = i;
                Offer("KEEP:" + Id[i], Names[i] + " takes it", StormKind.Next, () => Finish(who), 0, Id[i], cleared[i] ? "Tested human" : Against(i));
            }
            Offer("KEEP:macready", "Take it yourself", StormKind.Next, () => Finish(Mac), 0, null, "You won't be watching anybody else");
        }

        void Finish(int who)
        {
            keeper = who;
            Part = StormPart.End;
            talking = -1;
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
                        (!alive[i] ? " He died." : hurt[i] ? " He is still hurt." : ""));
                Tell(-1, "Fuchs dropped the bar on Palmer while the others were looking for lamps.");
                foreach (string line in events) Tell(-1, line);
                return lines.ToArray();
            }
            foreach (int i in Everyone)
                Tell(i, Names[i] + (!thing[i] ? " was human." + (tied[i] ? " You had the wrong person tied up." : "") : turned[i] > 0 ? " was human until last night." : " wasn't human. Not even at supper.") +
                    (cleared[i] ? " The wire told you so." : ""));
            Tell(-1, barrer < 0 ? "Nobody dropped the bar. " + Names[missing] + " made up the red glove to give you three innocent people to look at."
                : Names[barrer] + " dropped the bar on " + Names[missing] + ", and sat back down in the dark.");
            foreach (string line in events) Tell(-1, line);
            Tell(-1, skipper >= 0 && thing[skipper] && turned[skipper] == 0 ? Names[skipper] + " left supper because it didn't need any." : Names[skipper] + " skipped supper for an ordinary reason.");
            return lines.ToArray();
        }
    }
}
