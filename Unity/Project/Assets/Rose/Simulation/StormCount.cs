using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    internal sealed partial class Storm
    {
        int listener, fedHand;

        void BeginCount(int[] cold)
        {
            Part = StormPart.Count;
            // Choose the witness before the men leave their posts for the table.
            listener = Living.Where(i => i != keeper && place[i] == "sleeping_quarters").OrderByDescending(i => i == nextPartner)
                .ThenByDescending(i => job[i] == Hall).FirstOrDefault();
            bool fuchsInBunks = Able(Fuchs) && place[Fuchs] == "sleeping_quarters" &&
                (Fuchs != nextPartner || done.Contains("covered.partner"));
            Gather();
            See("Five ten. You turn the cook pot upside down and pass it along. One tap each.");
            AtThePot(cold, fuchsInBunks);
            See(Mouths + " knocks." + (water == 0 ? " Dry cups. You can hear every swallow." : ""));
            See("The pump key's on the table. One wheel here, one through two closed doors. Bleed the far end or lose the line.", startsExchange: true);
            if (!KeeperCanTurn)
                See(keeper == Mac ? "You can't grip either wheel. You'll have to ask two men to take over." :
                    "Palmer can't stand at the wheel on that leg. Two other men will have to turn it.");
            if (listener > 0)
                Speak(listener, "\"Ask which end the knocking started at, Mac.\"");
            Note(-1, "Count", Mouths + " present. Water " + water + ", tins " + food + ", fuel " + fuel + ", kits " + kits + ".");
        }

        void AtThePot(int[] cold, bool fuchsInBunks)
        {
            // Only this watch's losses leave a new place empty. The count and
            // store totals stay in the casebook and on the bar while we sit here.
            int lost = cold.FirstOrDefault(i => !alive[i]);
            if (lost > 0)
            {
                See("The pot stops at " + Poss(lost) + " place. After a while you reach across and slide it on.");
                return;
            }
            if (done.Contains("numb"))
            {
                See("You drop your spoon twice. Someone slides the pot over to your good hand.");
                return;
            }

            int patient = cold.FirstOrDefault(i => i != Mac);
            if (patient > 0) See(Names[patient] + " taps the pot. You'd been holding your breath.");
            var pledge = promises.FirstOrDefault(p => p.Key == "bunks");
            if (fuchsInBunks && pledge != null)
            {
                if (pledge.State == "Broken")
                    See("Fuchs rubs his ankle through the leather. He slept in his boots again.");
                else if (warmBeds)
                    See("Fuchs comes to breakfast in his socks. He hooks a foot round a chair leg and pulls it out for you.");
                else
                {
                    See("Fuchs is still lacing his boots.");
                    Speak(Fuchs, "\"I got 'em off, Mac. I'll give you that.\"");
                }
            }
            else if (patient == 0)
                See(cold.Contains(Mac) ? "You turn the spoon over in your hand. You can feel the little dent in the handle." :
                    warmBeds ? "Somebody yawns. It gets to the end of the table ahead of the pot." :
                    "Halfway round, a man nods off with the spoon in his hand. You wait for him.");
        }

        bool ReadBoth => done.Contains("heard.keeper") && done.Contains("heard.bunks");
        bool Corroborated => done.Contains("echo.shared") || done.Contains("read.pouch") || done.Contains("watched") || built.Contains("alarm") ||
            done.Contains("pipe.belt") && done.Contains("pipe.sink") || nextPartner > 0 && !done.Contains("weather.split");

        int SupportNeeded => Corroborated ? 4 : 6;
        bool KeeperCanTurn => keeper == Mac ? !done.Contains("numb") : FitForDuty(keeper);
        bool NeedsRelief => !Restoring && !KeeperCanTurn;
        bool CanBrace => done.Contains("read.pouch") || done.Contains("pipe.belt") && done.Contains("pipe.sink");
        bool HasJoint => built.Contains("main") || built.Contains("coupling");
        bool CanBeAsked(int i) => FitForDuty(i) && i != keeper && !BrokeWord(i) && !done.Contains("declined." + i);

        bool Ready(int i) => CanBeAsked(i) && fatigue[i] < 2 && hunger[i] < 2 && Willingness(i) >= SupportNeeded;
        int[] Hands() => Living.Where(Ready).OrderByDescending(i => !Restoring && i == fedHand)
            .ThenByDescending(KeptWord).ThenByDescending(Willingness).ToArray();

        // The far worker misses breakfast. A man you kept faith with will
        // volunteer on an empty shelf. Never charge twice for a meal already given.
        int SecondHand()
        {
            var hands = Hands();
            if (hands.Length < (NeedsRelief ? 2 : 1)) return 0;
            int far = hands[0];
            return Restoring || food > 0 || far == fedHand || KeptWord(far) ? far : 0;
        }

        // A warm meal can get one willing pair of hands back. It cannot buy out a refusal.
        int BreakfastVolunteer() => food == 0 || water == 0 || fedHand != 0 || NeedsRelief && !Living.Any(Ready) ? 0 :
            Living.Where(i => CanBeAsked(i) && (!NeedsRelief || !Ready(i)) &&
                (hunger[i] > 0 || fatigue[i] > 0) && trust[i] >= SupportNeeded)
                .OrderByDescending(i => trust[i]).FirstOrDefault();

        void CountOffers()
        {
            if (here == "generator") { SoundOffers(); return; }
            if (here == "sleeping_quarters") { SlipOffers(); return; }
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
                    See("A sketch in the margin. Two turns of copper wire to hold the near wheel if a man has to work alone.");
                    if (done.Contains("chart.drum")) See("No date. The drum up the hill ran twice over the same paper. You can't put either knock on that chart.");
                    See("Old instructions. Somebody could have followed them. Somebody could have counted on you following them.");
                    Note(-1, "Pouch 06", "Two knocks can mean the pump. Two men, or wire the near wheel and send one." +
                        (done.Contains("pipe.sink") ? " The note in the infirmary left that part out." : ""));
                    if (ReadBoth && SecondHand() != before) CallForHands();
                }, 0, "pouch", "Check the pump instructions");

            if (!ReadBoth && !Restoring) return;
            if (ReadBoth)
            {
                // Once a breakfast has been served the pair have already agreed.
                if (station && fedHand == 0 && listener > 0 && FitForDuty(listener) && !done.Contains("echo.closed"))
                    Offer("PIPE:ask", "Check the knocks with " + Names[listener], StormKind.Say, AskToListen,
                        0, Id[listener], "Try both sounds. No water spent");
                int other = SecondHand();
                if (other > 0)
                {
                    int near = NeedsRelief ? Hands().First(i => i != other) : keeper;
                    string meal = fedHand == other ? "Already fed" : food > 0 ? "1 tin" : Names[other] + " goes hungry";
                    Offer("KEY:pair", near == Mac ? "Work with " + Names[other] : "Ask " + Names[near] + " and " + Names[other],
                        StormKind.Next, () => EndLine(other, near),
                        0, Id[other], meal + (HasJoint ? ". Both wheels. +2 water" : ". Both wheels. +1 water"));
                }
                else
                {
                    int tired = BreakfastVolunteer();
                    if (tired > 0)
                        Offer("BREAK:share", "Feed " + Names[tired], StormKind.Say, () =>
                        {
                            fedHand = tired;
                            food--;
                            water--;
                            hunger[tired] = 0;
                            fatigue[tired] = Math.Min(1, fatigue[tired]);
                            Trust(tired, 1);
                            See("You pour hot water over the beans. " + Names[tired] + " eats them with the handle of a spoon.");
                            Note(tired, "Breakfast", "One tin and a pot of water got " + Names[tired] + " back on his feet.");
                            Speak(tired, done.Contains("rope.no." + tired) ?
                                "\"I said no to that hill. I can manage a wheel.\"" :
                                "\"All right. I'll take the second wheel.\"");
                        }, 0, Id[tired], "1 tin and 1 water for a second hand");
                }
            }
            if (KeeperCanTurn)
                Offer("KEY:alone", keeper == Mac ? "Go down alone" : "Back " + Names[keeper], StormKind.Next,
                    () => EndLine(0, keeper), 0, Id[keeper], HasJoint && CanBrace ?
                        "Brace it. Risk the line for 2 water" : "Alone. Risk the line for 1 water");
            Offer("KEY:drain", "Pocket the key", StormKind.Next, () => EndLine(-1),
                hint: "Keep everyone here. No fresh water");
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
                See("You put the wet note beside the wire. Two knocks to open red. Two turns to hold it while one man walks the length of the pipe.");
            if (HasJoint && !CanBrace)
                See("The joint will hold. But leave the near wheel loose and it shuts after one pot.");
            if (built.Contains("alarm")) See("The cans rang after the knocks. Whoever moved in the hall may have been answering them.");
            VolunteerForWheel();
        }

        void VolunteerForWheel()
        {
            int who = SecondHand();
            if (who == 0)
            {
                int tired = BreakfastVolunteer();
                if (tired > 0) Speak(tired, supperTin == Mac ?
                    "\"My turn to eat. Hot, Mac. Then you get your second man.\"" :
                    "\"Get something hot into me and I'll take the other wheel. I can't do it like this.\"");
                else if (NeedsRelief && Hands().Length < 2) See("You need two men to take over. Nobody else can stand a shift.");
                else if (food == 0 && Living.Any(Ready)) See("The far man will miss breakfast. With the shelf empty, nobody owes you that much.");
                else See("Nobody offers to take the far wheel. A man needs a reason to trust you and enough strength left to turn it.");
            }
            else if (who != fedHand) Speak(who, FarWheelOffer(who));
        }

        // Speak for the volunteer selected by the work rules. The tin at
        // supper and the breakfast he needs to take with him are separate.
        string FarWheelOffer(int who)
        {
            if (food == 0) return "\"You kept your word. I'll go without. Keep that door open, Mac.\"";
            if (who == listener && done.Contains("echo.private"))
                return "\"I'll take the far wheel. Put a tin in my coat. Inside pocket, the paper's in the other one.\"";
            if (done.Contains("rope.no." + who))
                return "\"I said no to the climb, Mac. I can turn a wheel. Put my breakfast in my coat.\"";
            if (who == supperTin)
            {
                switch (who)
                {
                    case Childs: return "\"You looked after me. My turn. Pack me a tin and get out of my way.\"";
                    case Blair: return "\"I worked it out. I owe you a shift. Put breakfast in my pocket.\"";
                    case Garry: return "\"One tin for breakfast. Put me down for the far end. Here, use my pencil.\"";
                    case Copper: return "\"Still got that napkin? Wrap my breakfast in it. I'll take the far end.\"";
                    case Norris: return "\"You pack my breakfast for a change. I'll take the wheel.\"";
                    case Fuchs: return "\"I'll take my tin down there. Save my seat, Mac. The one next to yours.\"";
                }
            }
            if (KeptWord(who)) return "\"You kept your word. Pack my breakfast in my coat. I'll take the far end.\"";
            if (who == accused || Pressed(who)) return "\"I'm doing it for them, Mac. Hand me my tin.\"";
            if (supperTin == Mac) return "\"This time I get the tin. Put it in my hand and I'll go.\"";
            if (done.Contains("cover." + Id[who]) || who == nextPartner && done.Contains("covered.partner"))
                return "\"You let me sleep. I'll take this one. Just pack me something to eat.\"";
            return "\"Leave the door open. And give me a tin to take down there. I'll miss breakfast.\"";
        }

        // The only second-day decision allowed to depend on the private timeline is
        // the outcome, after all player-facing investigation and voting have closed.
        void EndLine(int other, int near = -1)
        {
            Part = StormPart.End;
            bool paired = other > 0, drained = other < 0;
            bool cut = !paired && !drained && thing[keeper];
            bool running = !drained && !cut && HasJoint && (paired || CanBrace || Restoring);
            if (drained)
            {
                Trust(keeper, -2);
                See("You put the key in your pocket. The line empties into the snow. Everybody stays where you can count them.");
            }
            else
            {
                fatigue[near] = 2;
                if (paired)
                {
                    if (!Restoring && other != fedHand)
                    {
                        if (food > 0)
                        {
                            food--;
                            fedHand = other;
                            hunger[other] = 0;
                            See(other == Copper && supperTin == Copper ?
                                "You wrap Copper's tin in last night's napkin. He nods." :
                                "You slip a tin into " + Poss(other) + " pocket. One less place to set at the table.");
                            Note(other, "Breakfast", "One tin for the long shift at the far wheel.");
                        }
                        else
                        {
                            hunger[other]++;
                            See(Names[other] + " puts the opener down. You owe him a breakfast.");
                            Note(other, "Breakfast", Names[other] + " went hungry to take the far wheel.");
                        }
                    }
                    fatigue[other] = 2;
                    Trust(other, 2);
                    See((near == Mac ? "You take" : Names[near] + " takes") + " the near wheel. " + Names[other] +
                        " calls down the pipe. " + (near == Mac ? "You" : "They") + " turn together on three.");
                }
                else
                {
                    if (HasJoint && CanBrace) See("You bind the near wheel open with two turns of wire.");
                    See(keeper == Mac ? "You walk the length of the line alone. Nobody calls after you." :
                        Names[keeper] + " takes the key. You can hear each footstep until the last door closes.");
                }
                if (cut)
                {
                    water = Math.Max(0, water - 1);
                    See("One clean knock, then a rush. By the time you get there the hose is whipping round an empty tank.");
                }
                else
                {
                    if (built.Remove("coupling")) built.Add("main");
                    int fresh = running ? 2 : 1;
                    water += fresh;
                    See(fresh == 2 ? "The brass joint holds. Two more pots, then a steady stream. For a moment nobody can think what to put under it." :
                        HasJoint ? "One pot. The near wheel spins shut before anybody can reach it. The joint is sound, but the flow has stopped." :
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
            CountAftermath(running);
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
            else if (food < Mouths - (fedHand == 0 ? 0 : 1))
                See("You set out a tin at each place until you run out. You move yours to the other end of the table.");
            else if (crew.Count(i => fatigue[i] == 2) * 2 >= Mouths)
                See("A spoon hits the floor. Half the table wakes up.");
            else if (running)
                See("For the first time in two days the men are arguing about who left the tap running.");
        }
    }
}
