using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    internal sealed partial class Storm
    {
        int listener;

        void BeginCount()
        {
            Part = StormPart.Count;
            Gather();
            listener = Living.Where(i => i != keeper).OrderByDescending(i => i == nextPartner)
                .ThenByDescending(i => job[i] == Hall).FirstOrDefault();
            See("Five ten. The cook pot goes down the table, upside down. Everybody taps it once. " + Mouths + " knocks.");
            See(food + (food == 1 ? " tin. " : " tins. ") + water + " water. " + fuel + " fuel. " + kits + (kits == 1 ? " kit. " : " kits. ") +
                (warmBeds ? "The sleepers have their colour back." : "Nobody from the bunks looks rested."));
            if (water == 0) See("The cups are dry. You can hear every swallow.");
            See("The pump key lies on the table. Someone has to bleed the feed at the far end, out of sight. Or you can let the line drain.");
            if (listener > 0)
                Speak(listener, "\"Before you give anybody that key, ask which end of the pipe the knocking started at.\"");
            Note(-1, "Count", Mouths + " present. Water " + water + ", tins " + food + ", fuel " + fuel + ", kits " + kits + ".");
        }

        bool ReadBoth => done.Contains("heard.keeper") && done.Contains("heard.bunks");
        bool Corroborated => done.Contains("read.pouch") || done.Contains("watched") || built.Contains("alarm") ||
            done.Contains("pipe.belt") && done.Contains("pipe.sink") || nextPartner > 0 && !done.Contains("weather.split");

        int SupportNeeded => Corroborated ? 4 : 6;
        bool CanBeAsked(int i) => Able(i) && i != keeper && !hurt[i] && !BrokeWord(i) && !done.Contains("declined." + i);

        int SecondHand() => Living.Where(i => CanBeAsked(i) && fatigue[i] < 2 && hunger[i] < 2 && Willingness(i) >= SupportNeeded)
            .OrderByDescending(i => KeptWord(i)).ThenByDescending(Willingness).FirstOrDefault();

        // A warm meal can get one willing pair of hands back. It cannot buy out a refusal.
        int BreakfastVolunteer() => food == 0 || water == 0 || done.Contains("last.breakfast") ? 0 :
            Living.Where(i => CanBeAsked(i) && (hunger[i] > 0 || fatigue[i] > 0) && trust[i] >= SupportNeeded)
                .OrderByDescending(i => trust[i]).FirstOrDefault();

        void CountOffers()
        {
            if (!done.Contains("heard.keeper"))
                Offer("ACCOUNT:keeper", keeper == Mac ? "Tell them what you heard" : "Ask " + Names[keeper], StormKind.Say,
                    KeeperAccount, 0, Id[keeper], "The generator end");
            if (!done.Contains("heard.bunks"))
                Offer("ACCOUNT:bunks", listener == 0 ? "Check the empty bunks" : "Hear " + Names[listener], StormKind.Say,
                    BunkAccount, 0, Id[listener], "The sleeping end");
            if (done.Contains("chart.pouch") && !done.Contains("read.pouch"))
                Offer("READ:pouch", "Open pouch 06", StormKind.Say, () =>
                {
                    int before = SecondHand();
                    done.Add("read.pouch");
                    See("A maintenance card, nearly dry. TWO KNOCKS ON THE RETURN. BLEED AT THE FAR END. In pencil below it, KEEP A MAN ON EACH WHEEL.");
                    if (done.Contains("chart.drum")) See("No date. The drum up the hill ran twice over the same paper. You can't put either knock on that chart.");
                    See("Old instructions. Somebody could have followed them. Somebody could have counted on you following them.");
                    Note(-1, "Pouch 06", "The pump can knock twice. The card calls for a man at each end." +
                        (done.Contains("pipe.sink") ? " The note in the infirmary left that part out." : ""));
                    if (ReadBoth && SecondHand() != before) CallForHands();
                }, 0, "pouch", "Compare the pump instructions");

            if (ReadBoth)
            {
                int other = SecondHand();
                if (other > 0)
                    Offer("KEY:pair", "Ask " + Names[other] + " to help", StormKind.Next, () => EndLine(other),
                        0, Id[other], "Two wheels. Both lose sleep");
                else
                {
                    int tired = BreakfastVolunteer();
                    if (tired > 0)
                        Offer("BREAK:share", "Feed " + Names[tired], StormKind.Say, () =>
                        {
                            done.Add("last.breakfast");
                            food--;
                            water--;
                            hunger[tired] = 0;
                            fatigue[tired] = Math.Min(1, fatigue[tired]);
                            Trust(tired, 1);
                            See("You pour hot water over the beans. " + Names[tired] + " eats them with the handle of a spoon.");
                            Note(tired, "Breakfast", "One tin and a pot of water got " + Names[tired] + " back on his feet.");
                            Speak(tired, "\"All right. I'll take the second wheel.\"");
                        }, 0, Id[tired], "1 tin and 1 water for a second hand");
                }
            }
            if (keeper != Mac || !done.Contains("numb"))
                Offer("KEY:alone", keeper == Mac ? "Go down alone" : "Back " + Names[keeper], StormKind.Next,
                    () => EndLine(0), 0, Id[keeper], "Send the keeper alone. Risk the line");
            Offer("KEY:drain", "Pocket the key", StormKind.Next, () => EndLine(-1),
                hint: "Drain the pipe. No fresh water");
        }

        void KeeperAccount()
        {
            done.Add("heard.keeper");
            string account = done.Contains("watched") ? "The door was shut. The noise came through the floor." :
                "Two sharp blows, right under the wheel. It sounded like metal on metal.";
            if (keeper == Mac) See("You tell them about your pencil marks. " + account);
            else Speak(keeper, "\"" + account + " That was the pump asking for relief.\"");
            Note(keeper, "Generator", account);
            if (ReadBoth) CallForHands();
        }

        void BunkAccount()
        {
            done.Add("heard.bunks");
            if (listener > 0)
            {
                Speak(listener, "\"The pipe by the bunks was quiet. Somebody knocked on the wall with a ring. Then the pipes started.\"");
                Note(listener, "Heard", Names[listener] + " heard a ring on the wall before the pipes started. The two ends disagree.");
                if (done.Contains("weather.split"))
                    See(Names[listener] + " looks at you. On the ice there were three minutes when neither of you could say where the other was.");
                else if (nextPartner == listener) Speak(listener, "\"I was with Mac every step up there. I'll put my name to that.\"");
            }
            else See("The only mark by the bunks is a dent in the wall. The pipe comes loose if you lean on it.");
            if (ReadBoth) CallForHands();
        }

        void CallForHands()
        {
            if (done.Contains("pipe.sink") && done.Contains("pipe.belt"))
                See("You put the wet note by the piece of copper wire. Somebody knew the trick with the red wheel before last night.");
            if (built.Contains("alarm")) See("The cans rang after the knocks. Whoever moved in the hall may have been answering them.");
            int who = SecondHand();
            if (who == 0)
            {
                int tired = BreakfastVolunteer();
                if (tired > 0) Speak(tired, "\"Get something hot into me and I'll take the other wheel. I can't do it like this.\"");
                else See("Nobody offers to take the far wheel. A man needs a reason to trust you and enough strength left to turn it.");
            }
            else Speak(who, KeptWord(who) ? "\"You kept your end of the deal. I'll take the other wheel.\"" :
                "\"Two ends, two men. I'll go if you'll keep the door open.\"");
        }

        // The only second-day decision allowed to depend on the private timeline is
        // the outcome, after all player-facing investigation and voting have closed.
        void EndLine(int other)
        {
            Part = StormPart.End;
            bool paired = other > 0, drained = other < 0;
            bool cut = !paired && !drained && thing[keeper];
            if (drained)
            {
                Trust(keeper, -2);
                See("You put the key in your pocket. The line empties into the snow. Everybody stays where you can count them.");
            }
            else
            {
                fatigue[keeper] = 2;
                if (paired)
                {
                    fatigue[other] = 2;
                    Trust(other, 2);
                    See(Names[keeper] + " takes the near wheel. " + Names[other] + " calls down the pipe. They turn together on three.");
                }
                else See(keeper == Mac ? "You walk the length of the line alone. Nobody calls after you." :
                    Names[keeper] + " takes the key. You can hear each footstep until the last door closes.");
                if (cut)
                {
                    water = Math.Max(0, water - 1);
                    See("One clean knock, then a rush. By the time you get there the hose is whipping round an empty tank.");
                }
                else
                {
                    if (built.Remove("coupling")) built.Add("main");
                    int fresh = built.Contains("main") ? 2 : 1;
                    water += fresh;
                    See(fresh == 2 ? "The brass joint holds. Two more pots, then a steady stream. For a moment nobody can think what to put under it." :
                        "You catch one pot before the split opens up again. It will get you through breakfast.");
                }
            }
            events.Add("Fuchs wired the bypass open during the blackout. He wanted the feed to freeze. The wire also kept the infirmary warm.");
            events.Add(Able(Norris) && nextPartner != Norris ?
                "Norris knocked on the wall with a spoon. He wanted a man at the far wheel alone. The pipe carried the sound." :
                "With Norris out of the way, the knocks that night really were the loose pump.");
            if (cut) events.Add(Names[keeper] + " loosened the hose out of sight. The supply tank drained.");
            else if (paired) events.Add("With two people on the job nobody had a chance to cut the hose.");
            if (Able(Palmer))
                See(done.Contains("tape") && done.Contains("penguin") ? "From the next room your own terrible penguin call. Palmer rewinds it. You hear it twice more." :
                    "Palmer whistles two low notes into the pipe. For a second it sounds as if he's got an answer.");
            else See("Under the table you find the three of clubs. Nobody has the heart to put it back.");
            See(Mouths + " still here. " + water + " water, " + food + (food == 1 ? " tin, " : " tins, ") + fuel + " fuel and " +
                kits + (kits == 1 ? " kit." : " kits."));
            CountAftermath(!drained && !cut && built.Contains("main"));
        }

        void CountAftermath(bool running)
        {
            // A pot saved at supper is drinking water, even with a dry pipe.
            if (!running)
                See(water == 0 ? "At first light you put a bucket outside. The snow is already coming in sideways." :
                    water == 1 ? "One pot between you. You put a saucer over it, as if that would stop anybody." :
                    "You mark the level on each pot with a pencil. The tap has nothing left to give you.");

            var crew = Living.Prepend(Mac);
            int hungry = crew.Count(i => hunger[i] == 2);
            if (food == 0)
                See("The last tin is empty. Somebody scrapes it out again anyway.");
            else if (hungry > 0)
                See(hungry == Mouths && done.Contains("no.supper") ?
                    "Nobody ate last night. The opener goes round the table until it comes to you." :
                    "The tins are right there on the shelf. You feel every eye follow your hand to the opener.");
            else if (!power || fuel == 0)
                See(power ? "The last drum is empty. You sit with your hands round your cup until it goes cold." :
                    "A skin of frost has grown on the inside of the windows. You can still see the palm prints in it.");
            else if (food < Mouths)
                See("You set out a tin at each place until you run out. You move yours to the other end of the table.");
            else if (crew.Count(i => fatigue[i] == 2) * 2 >= Mouths)
                See("A spoon hits the floor. Half the table wakes up.");
            else if (running)
                See("For the first time in two days the men are arguing about who left the tap running.");
        }
    }
}
