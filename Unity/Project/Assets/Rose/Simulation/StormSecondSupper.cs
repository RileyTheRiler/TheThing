using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    internal sealed partial class Storm
    {
        int nextPartner = -1;
        int Mouths => Living.Count() + 1;

        void Gather()
        {
            talking = -1;
            here = "mess_hall";
            foreach (int i in Living) place[i] = here;
        }

        void SecondSupper()
        {
            Part = StormPart.SecondSupper;
            hours = step = 0;
            Gather();
            See("Somebody's laid the table. " + Mouths + " spoons this time. A single tin in the middle, with the opener balanced across it.");
            if (Able(Norris) && mug == SupperMug.Norris)
                Speak(Norris, "\"I washed out that blue mug. Let somebody else have it tonight.\"");
            else if (Able(Palmer) && done.Contains("dog.tin"))
                See("Palmer sets the dog's washed tin under the drip from the ceiling. Everybody counts the drops for a while.");
            if (Able(Garry)) Speak(Garry, BrokeWord(Garry) ?
                "\"Eight tins, you said. I put the eight places out on the strength of that. You do the counting today.\"" :
                "\"Do me a favour. Say what we're leaving for tomorrow before you open anything.\"");
            See(food + " tins for " + Mouths + ". " + (water == 0 ? "No water. Everybody will be tired before the watch starts." :
                water == 1 ? "One pot. Enough to drink, nothing to cook with." : water + " pots. Soup takes two including drinks."));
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
                    foreach (int i in Living.Prepend(Mac))
                        Offer("EXTRA:" + Id[i], i == Mac ? "Eat it yourself" : "Feed " + Names[i], StormKind.Say,
                            () => LastTin(i), 0, Id[i], "1 tin. " + Condition(i));
                    Offer("EXTRA:none", "Leave it sealed", StormKind.Next, () => LastTin(-1), hint: "Save it for morning");
                    break;
            }
        }

        void SupperDish(string id, string label, int tins, int pots, bool full)
        {
            string price = tins + " tins, " + pots + " water. " + (food - tins) + " tins left";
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
                    See("One tin is still on the table. It could put one man back on his feet. That's what they're all waiting for.");
                }
                else PassKey();
            }, hint: price);
        }

        void LastTin(int who)
        {
            if (who >= 0)
            {
                food--;
                hunger[who] = 0;
                Trust(who, 3);
                foreach (int i in Living.Where(i => i != who)) Trust(i, -1);
                See(who == Mac ? "You open it and eat standing up. Nobody looks away." :
                    Names[who] + " eats very slowly, eyes down. Each scrape of the fork sounds louder than the last.");
                Note(who, "Supper", Names[who] + " got an extra tin while the others went hungry.");
            }
            else See("You put it back on the shelf yourself. The opener stays on the table.");
            PassKey();
        }

        void PassKey()
        {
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

        void InviteOut(int who)
        {
            if (who == Norris || fatigue[who] == 2 || hunger[who] == 2 || Willingness(who) < 4 || BrokeWord(who))
            {
                done.Add("rope.no." + who);
                Speak(who, who == Norris ? "\"Not with this chest. I'd get halfway up and you'd have to cut me loose.\"" :
                    fatigue[who] == 2 ? "\"I haven't slept. I'd take us both down.\"" :
                    hunger[who] == 2 ? "\"I can't do that climb on an empty stomach.\"" :
                    BrokeWord(who) ? "\"Trust you at the end of a rope? After you broke your word?\"" :
                    "\"No. I want to come home tonight. Ask somebody else.\"");
                Note(who, "Refusal", Names[who] + " refused the trip to the weather station.");
                return;
            }
            nextPartner = who;
            step = 3;
            Speak(who, who == companion ? "\"Same ends of the rope as last night?\"" :
                who == Palmer ? "\"I owe you a walk back.\"" : "\"You and me, all the way back. All right.\"");
            See("You clip on beside " + Names[who] + ". " + Names[keeper] + " keeps the pump key. The others will have to manage until you're back.");
        }
    }
}
