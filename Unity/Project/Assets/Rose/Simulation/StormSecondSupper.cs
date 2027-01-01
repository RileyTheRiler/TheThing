using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    internal sealed partial class Storm
    {
        int nextPartner = -1;
        // Recreated by EXTRA on replay. The table remembers the choice, even
        // after another meal changes hunger. It never guarantees a volunteer.
        int supperTin = -1;
        int Mouths => Living.Count() + 1;
        bool BrokeReserve => promises.Any(p => p.Key == "reserve" && p.State == "Broken");

        void Gather()
        {
            talking = -1;
            here = "mess_hall";
            foreach (int i in Living) place[i] = here;
        }

        void SecondSupper()
        {
            if (OnBuckets) CallOffBuckets();
            Part = StormPart.SecondSupper;
            hours = step = 0;
            Gather();
            See("Somebody's laid the table. " + Mouths + " spoons this time. A single tin in the middle, with the opener balanced across it.");
            if (Able(Norris) && mug == SupperMug.Norris)
                Speak(Norris, "\"I washed out that blue mug. Let somebody else have it tonight.\"");
            else if (Able(Palmer) && done.Contains("dog.tin"))
                See("Palmer sets the dog's washed tin under the drip from the ceiling. Everybody counts the drops for a while.");
            if (Able(Garry)) Speak(Garry, (station ? BrokeReserve : BrokeWord(Garry)) ?
                "\"Eight tins, you said. I put the eight places out on the strength of that. You do the counting today.\"" :
                "\"Do me a favour. Say what we're leaving for tomorrow before you open anything.\"");
            See(food + " tins for " + Mouths + ". " + (water == 0 ? "No water. Everybody will be tired before the watch starts." :
                water == 1 ? "One pot. Enough to drink, nothing to cook with." : water + " pots. Soup takes two including drinks."));
            if (Owed("buckets"))
                Speak(Norris, "\"I kept " + Poss(hauler) + " place. A full plate or the extra tin, remember?\"");
        }

        void SecondSupperOffers()
        {
            switch (step)
            {
                case 0:
                    int full = Mouths, half = (full + 1) / 2, soup = full - 2;
                    if (water >= 2 && food >= soup)
                        SupperDish("stew", "Stretch it with soup", soup, 2, true);
                    if (food >= full)
                        SupperDish("cold", "Full cold plates", full, Math.Min(1, water), true);
                    if (food >= half)
                        SupperDish("half", "Half a plate each", half, Math.Min(1, water), false);
                    SupperDish("save", "Hold the tins back", 0, Math.Min(1, water), false);
                    break;
                case 1: HeatOffers(LeaveTable); break;
                case 2: RopeOffers(); break;
                case 3:
                    // A v3 checkpoint may already have him clipped in. Let him
                    // back out before departure, or return safely if already out.
                    bool canClimb = FitForDuty(nextPartner);
                    if (canClimb)
                        Offer("DEPART", "Go to the weather station", StormKind.Next, () =>
                        {
                            int heat = OutsideHeat(nextPartner);
                            done.Add("uphill");
                            BeginWeather(nextPartner, heat);
                        }, hint: OutsideHeat(nextPartner) + " warmth. Save 2 to get home");
                    Offer("RETHINK", canClimb ? "Go back to the table" : "Unclip Palmer. His leg won't hold", StormKind.Say, () =>
                    {
                        nextPartner = -1;
                        step = 2;
                        See("You leave the hook on the nail. The door stays shut.");
                    });
                    break;
                case 4:
                    // Keep the promise within reach on the first sheet, beside
                    // keeping the tin sealed or eating it yourself.
                    foreach (int i in Living.OrderByDescending(i => i == hauler).Prepend(Mac))
                        Offer("EXTRA:" + Id[i], i == Mac ? "Eat it yourself" : "Feed " + Names[i], StormKind.Say,
                            () => LastTin(i), 0, Id[i], Owed("buckets") && i == hauler ? "1 tin. Owed" : "1 tin");
                    Offer("EXTRA:none", "Leave it sealed", StormKind.Next, () => LastTin(-1), hint: "For morning");
                    break;
            }
        }

        void SupperDish(string id, string label, int tins, int pots, bool full)
        {
            string price = tins + " tins, " + pots + " water. " + (food - tins) + " tins left";
            if (station && !full && food > tins)
                label = tins == 0 ? "Save all or feed one" : "Half each, then one spare";
            Offer("DISH:" + id, label, StormKind.Say, () =>
            {
                food -= tins;
                water -= pots;
                if (tins == 0) done.Add("no.supper");
                foreach (int i in Living.Prepend(Mac))
                {
                    hunger[i] = full ? 0 : Math.Min(2, hunger[i] + (tins == 0 ? 2 : 1));
                    if (pots == 0) fatigue[i] = Math.Min(2, fatigue[i] + 1);
                    Trust(i, full ? 1 : tins == 0 ? -2 : -1);
                }
                See(id == "stew" ? "For a minute it's just steam and the sound of spoons. You scrape the pot clean and pass the burnt bit round." :
                    full ? "The fat comes off the meat in one cold disc. You eat yours first, so they can see you do it." :
                    tins == 0 ? "Nobody reaches for the opener. You can hear somebody grinding his teeth." :
                    "You run the knife down the middle of every tin. The men watch the knife.");
                if (pots == 0) See("Nobody can get the salt taste out of his mouth. The watch will start tired.");
                Note(-1, "Supper", price + ". " + water + " water left.");
                if (!full && food > 0)
                {
                    step = 4;
                    See(Owed("buckets") ? Names[hauler] + " looks at the tin. You promised him a full supper for the snow." :
                        "One tin by your elbow. Enough to get somebody through a shift. Every eye follows your hand.");
                }
                else PassKey();
            }, hint: price);
        }

        void LastTin(int who)
        {
            supperTin = who;
            if (who >= 0)
            {
                food--;
                hunger[who] = 0;
                Trust(who, 3);
                foreach (int i in Living.Where(i => i != who)) Trust(i, -1);
                See(TinAtSupper(who));
                Note(who, "Supper", Names[who] + " got an extra tin while the others went hungry.");
            }
            else See("You put it back on the shelf yourself. The opener stays on the table.");
            PassKey();
        }

        string TinAtSupper(int who)
        {
            if (tied[who]) return "You feed " + Names[who] + " a forkful at a time. The cord stays on his wrists.";
            switch (who)
            {
                case Mac: return "You eat standing up. Someone slides an empty plate in front of you to catch the drips.";
                case Childs: return "Childs wipes the grease off his fingers before he shakes your hand.";
                case Blair: return "Blair counts the mouthfuls. Halfway through he catches you counting too.";
                case Garry: return "Garry writes his own name beside the tin in the book. He hands you the pencil to initial it.";
                case Copper: return "Copper folds his napkin under the tin. It takes the sound out of the scraping.";
                case Palmer: return "Palmer pushes the tin out like a bet. Nobody calls. He pulls it back and eats.";
                case Norris: return "Norris sits down to eat. You can't remember the last time you saw your cook do that.";
                default: return "Fuchs eats fast, one hand cupped round the tin. He leaves his chair close to yours.";
            }
        }

        void PassKey()
        {
            SettleBuckets();
            step = 1;
            See("A match flares. Somebody draws the two heating pipes in the grease on the table. One drum to each branch.");
            if (AnyoneHurt && !done.Contains("wrap"))
            {
                string patients = List(Living.Where(i => hurt[i]));
                if (patients.Length > 0) See("No insulation under the sickbeds. Without heat or care, " + patients + " could die before dawn.");
                if (hurt[Mac]) See("Your hand is going white. You'll lose the use of it if it stays cold.");
            }
            else if (done.Contains("wrap")) See("The sickbeds are lined. They'll hold even if the infirmary goes cold.");
            See("The infirmary line keeps the tap clear. Warm bunks let the others sleep. " +
                (fuel == 1 ? "One drum left." : fuel + " drums left."));
            if (Owed("ward")) Speak(Copper, "\"You promised me heat in there, Mac.\"");
            if (Owed("bunks")) Speak(Fuchs, "\"You said I could take my boots off tonight.\"");
        }

        void LeaveTable()
        {
            step = 2;
            if (keeper == Mac) See("The key digs into your thigh. Ask someone to relieve you or stay here and guard the pipe.");
            else Speak(keeper, "\"I'll stay with the pump. You going up the wire?\"");
            See("Uphill there's a coupling, food, fuel and a kit. Take one partner and a four-space bag. Stay here and you can keep the tap from freezing.");
            if (Owed("pouch")) Speak(Palmer, "\"Don't forget the pouch. The one the dog lost.\"");
        }

        void RopeOffers()
        {
            foreach (int who in Living.Where(i => FitForDuty(i) && i != keeper))
            {
                if (keeper == Mac)
                {
                    if (!done.Contains("declined." + who))
                        Offer("RELIEVE:" + Id[who], "Key to " + Names[who], StormKind.Say, () => AskRelief(who), 0, Id[who],
                            "Ask him to stand your watch");
                    continue;
                }
                if (done.Contains("rope.no." + who)) continue;
                string skill = who == Childs ? "Hauls a full bag" : who == Garry ? "Fast in the hut" :
                    who == Palmer ? "Knows the rack" : Condition(who);
                Offer("INVITE:" + Id[who], "Ask " + Names[who], StormKind.Say, () => InviteOut(who), 0, Id[who],
                    skill + ". " + OutsideHeat(who) + " warmth");
            }
            Offer("STAY", "Stay and keep watch", StormKind.Next, StayInside,
                hint: Owed("pouch") ? "Break your word to Palmer" : "Protect the water. No new supplies");
        }

        int OutsideHeat(int who)
        {
            int prep = (built.Contains("liners") ? 2 : 0) + (done.Contains("bearing") ? 1 : 0);
            int exposure = fatigue[Mac] + hunger[Mac] + (hurt[Mac] ? 1 : 0) + (hunger[who] + fatigue[who]) / 2;
            return Math.Max(5, 8 + prep - exposure);
        }

        // Relief and the climb have different physical demands. Declining
        // one job is not a blanket refusal to help with the other.
        string ObjectionToWatch(int who, bool climb)
        {
            if (climb && who == Norris) return "\"Not with this chest. I'd get halfway up and you'd have to cut me loose.\"";
            if (BrokeWord(who))
            {
                if (who == hauler && promises.Any(p => p.Key == "buckets" && p.State == "Broken"))
                    return "\"I carried the water. You couldn't fill one bowl. No, Mac.\"";
                if (promises.Any(p => p.Who == who && p.Key == "bunks" && p.State == "Broken"))
                    return "\"You said I could take my boots off. Find somebody else.\"";
                if (promises.Any(p => p.Who == who && p.Key == "ward" && p.State == "Broken"))
                    return "\"You promised me a warm infirmary. I'll be in there finding blankets.\"";
                return "\"I took your word once, Mac. Ask somebody else.\"";
            }
            if (fatigue[who] == 2) return who == supperTin ? "\"I needed that tin, Mac. I still need sleep.\"" :
                climb ? "\"I haven't slept. I'd take us both down.\"" : "\"I'd fall asleep on that switch. No.\"";
            if (climb && hunger[who] == 2) return supperTin == Mac ? "\"I watched you eat, Mac. I can't climb on that.\"" :
                done.Contains("no.supper") ? "\"I can't do that climb on an empty stomach.\"" : "\"Half a plate won't get me up that hill.\"";
            if (Willingness(who) >= 4) return null;
            if (who == accused) return "\"This morning you wanted them to believe I was dangerous. Let them.\"";
            if (Pressed(who)) return "\"I said no last night. This time it sticks.\"";
            if (supperTin == Mac) return climb ? "\"You kept the tin. Keep your rope.\"" : "\"You had the extra tin. You take the shift.\"";
            if (supperTin > 0 && who != supperTin) return "\"You found a tin for " + Names[supperTin] + ". Find somebody else for this.\"";
            return climb ? "\"No. I want to come home tonight. Ask somebody else.\"" :
                "\"No. I can't take that switch for you. You'll have to ask somebody else.\"";
        }

        void InviteOut(int who)
        {
            string refusal = ObjectionToWatch(who, true);
            if (refusal != null)
            {
                done.Add("rope.no." + who);
                Speak(who, refusal);
                Note(who, "Refusal", Names[who] + " refused the trip to the weather station.");
                return;
            }
            nextPartner = who;
            step = 3;
            Speak(who, done.Contains("declined." + who) ? "\"I said no to the switch. Out there I can keep an eye on you.\"" :
                who == supperTin ? "\"I ate. I walk. Let me tie my own knot.\"" :
                who == companion ? "\"Same ends of the rope as last night?\"" :
                who == Palmer ? "\"I owe you a walk back.\"" : "\"You and me, all the way back. All right.\"");
            See("You clip on beside " + Names[who] + ". " + Names[keeper] + " keeps the pump key. The others will have to manage until you're back.");
        }
    }
}
