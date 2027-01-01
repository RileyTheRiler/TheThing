using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    internal sealed partial class Storm
    {
        void StayInside()
        {
            See("You take your coat off. Outside, the flags on the weather wire disappear one by one.");
            ReturnToStation();
        }

        void ReturnToStation()
        {
            Part = StormPart.Rounds;
            step = 0;
            Gather();
            if (nextPartner > 0)
            {
                fatigue[Mac] = fatigue[nextPartner] = 2;
                if (!done.Contains("weather.split"))
                {
                    Trust(nextPartner, 1);
                    Note(nextPartner, "Together", "We stayed on one rope. We can both account for the whole trip.");
                }
                if (done.Contains("chart.pouch"))
                {
                    See("The blue pouch leaves a wet rectangle on the table. You stand the papers on edge to dry. The top one is a pump diagram.");
                    Note(-1, "Pouch 06", "The papers will be dry enough to read at the morning count.");
                }
            }
            if (Owed("pouch"))
            {
                bool kept = done.Contains("chart.pouch");
                Settle("pouch", kept);
                Speak(Palmer, kept ? "\"There's the tear. Let me get the thread and I'll show you how it fits.\"" :
                    "\"I let myself think you'd bring it. My mistake.\"");
            }
            if (AnyoneHurt && !SafeBeds)
                See("Ice on the sickbeds. The injured need a kit, a body beside them or hot water in the radiator.");
            See(nextPartner > 0 ? "You've missed the start of the watch. One job before the wind turns." :
                PotWillFreeze ? "The pot beside the tap is icing over. You can stand watch at the valve." :
                "There's time for one job before the wind turns. You can stand watch at the valve.");
        }

        int[] Exposed => SafeBeds ? Array.Empty<int>() : Living.Prepend(Mac).Where(i => hurt[i] && !done.Contains("warm." + i)).ToArray();

        void RoundsOffers()
        {
            if (step == 1)
            {
                BypassOffers();
                return;
            }

            void Watch(string id, string label, string hint, Action job)
            {
                Offer("WATCH:" + id, label, StormKind.Work, () =>
                {
                    job();
                    Knocks();
                }, hint: hint);
            }

            if (built.Contains("coupling"))
                Watch("fit", "Fit the brass coupling", "Restore the main. +2 water", () =>
                {
                    built.Remove("coupling");
                    built.Add("main");
                    water += 2;
                    See("The threads catch on the second try. Two pots before you can get the tap shut. You put your ear to the pipe.");
                });
            foreach (int i in Living.Prepend(Mac).Where(i => hurt[i]))
            {
                if (kits > 0)
                    Watch("treat." + Id[i], "Treat " + Names[i], "1 kit. Close the wound", () => DressWound(i));
                if (!SafeBeds)
                    Watch("warm." + Id[i], i == Mac ? "Wrap your hand" : "Sit with " + Names[i], "Keep one patient warm. Lose sleep", () =>
                    {
                        done.Add("warm." + i);
                        fatigue[Mac] = 2;
                        Trust(i, 2);
                        See(i == Mac ? "You spend the watch with your hand under your shirt." :
                            Names[i] + " falls asleep against your shoulder. Everything you came to ask can wait.");
                    });
            }
            if (nextPartner < 0)
                Watch("guard", "Keep the valve in sight", PotWillFreeze ? "Save the water. Witness the knocks" : "Watch the door. Lose sleep", () =>
                {
                    done.Add("watched");
                    fatigue[Mac] = 2;
                    See((water > 0 ? "You move the pot away from the tap and stretch" : "You stretch") +
                        " sewing thread across the door. Nobody crosses it. At two the thread starts singing.");
                });
            else
                Watch("cover", "Stand in for " + Names[nextPartner], "He gets to sleep. You stay up", () =>
                {
                    done.Add("covered.partner");
                    fatigue[Mac] = 2;
                    Trust(nextPartner, 2);
                    Speak(nextPartner, "\"You're going to hang up all that wet rope by yourself?\"");
                    See("You nod. Halfway through the first coil you can hear him snoring.");
                    Note(nextPartner, "Rest", "I took over the work after the climb so " + Names[nextPartner] + " could sleep.");
                });
            if (keeper != Mac)
                Watch("rest", "Give the keeper the room", "Rest. Nobody checks the valve", () =>
                {
                    done.Add("off.duty");
                    fatigue[Mac] = Math.Max(0, fatigue[Mac] - (warmBeds ? 2 : 1));
                    Trust(keeper, 1);
                    See("You leave " + Names[keeper] + " the lamp. The first time you close your eyes it's still there, a green circle.");
                });
        }

        bool PotWillFreeze => water > 0 && !warmWard && !built.Contains("main") && !done.Contains("watched");

        void Knocks()
        {
            step = 1;
            here = "generator";
            foreach (int i in Living) place[i] = i == keeper ? here : hurt[i] || Splinted(i) ? "infirmary" : "sleeping_quarters";
            var cold = Exposed;
            bool urgent = cold.Length > 0 || PotWillFreeze;
            See(urgent ? "Two ten. Two knocks. You remember what Palmer said about the shed. This time they come up through your feet." :
                "Two knocks come up through your boots.");
            if (keeper != Mac)
                Speak(keeper, water == 0 && fuel == 0 ? "\"Nothing left to prime it with, Mac.\"" :
                    urgent ? "\"Red wheel. Now. If that pump locks up we're done.\"" :
                    keeper == supperTin ? "\"That supper got me through the watch. Take a minute.\"" :
                    "\"Easy, Mac. I'll hold the light.\"");
            else See("Your own pencil marks on the wheel have moved half an inch. Nobody else is in here.");
            if (built.Contains("alarm"))
            {
                See("A single tin rings in the hall. Then another. The string is still swinging when you look.");
                Note(-1, "Hall", "The alarm cans rang after the knocks. A man passing, or the pump shaking the wall?");
            }
            if (done.Contains("watched"))
                Note(-1, "Watch", "I saw the closed door. Nobody went through. The noise came up the line.");
            string patients = List(cold.Where(i => i != Mac));
            string ward = patients.Length > 0 ? patients + " could freeze to death. " : "";
            if (cold.Contains(Mac)) ward += "Your fingers are going numb. ";
            if (cold.Length == 0)
                ward = warmWard ? "The radiator is already hot. " :
                    done.Contains("wrap") ? "The lining under the beds is holding. " :
                    done.Contains("warm." + Mac) ? "You can still feel your fingers. " :
                    AnyoneHurt ? "Your body heat was enough. " : "The sickbeds are safe for tonight. ";
            string prime = water == 0 ? fuel > 0 ? "The spare burner could melt enough snow to prime the pump." :
                "No water to prime the pump. No fuel to melt snow." :
                PotWillFreeze ? "The pot by the tap will freeze unless you use it now." :
                cold.Length > 0 ? "One pot through the red pipe will bring the heat back." :
                "One pot would prime the pump.";
            See(ward + prime);
        }

        void BypassOffers()
        {
            // Keep the forecast through dawn. Opening the valve clears Exposed.
            var cold = Exposed;
            bool hand = cold.Contains(Mac);
            int beds = cold.Length - (hand ? 1 : 0);
            string protect = cold.Length == 0 ? "" : cold.Length > 1 ? "Heat ward. " :
                hand ? "Warm hand. " : "Save " + Names[cold[0]] + ". ";
            string cost = protect + (warmBeds ? "Bunks go cold" : "Wake the bunks");
            if (water > 0)
                Offer("KNOCK:open", "Open the red bypass", StormKind.Say, () => Dawn(true, cold),
                    hint: (water == 1 ? "Last pot. " : "1 pot. ") + cost);
            else if (fuel > 0)
                Offer("KNOCK:burn", "Fire the spare burner", StormKind.Say, () =>
                {
                    fuel--;
                    water++;
                    See("The burner roars. One kettle of melted snow goes straight into the pump.");
                    Dawn(true, cold);
                }, hint: "1 fuel. " + cost);

            string risk = hand ? beds > 0 ? "Death and frostbite" : "Frostbite. No grip" :
                beds > 1 ? "Risk " + beds + " lives" : beds == 1 ? "Risk losing " + Names[cold[0]] : "";
            if (PotWillFreeze) risk += (risk.Length > 0 ? ". " : "") + "1 pot freezes";
            if (risk.Length == 0)
            {
                risk = water > 0 ? "Keep the water" : fuel > 0 ? "Keep the fuel" : "The pump stays dry";
                if (warmBeds) risk += ". Bunks stay warm";
            }
            Offer("KNOCK:hold", "Keep the wheel shut", StormKind.Say, () => Dawn(false, cold), hint: risk);
        }

        void Dawn(bool opened, int[] cold)
        {
            if (opened)
            {
                water--;
                warmWard = true;
                warmBeds = false;
                done.Add("bypass");
                See("The sickbay pipe ticks. Down the hall, bedsprings creak.");
            }
            else
            {
                See("You hold the wheel still. A shudder runs down the line. Somewhere a glass breaks.");
                if (PotWillFreeze)
                {
                    water--;
                    See("The pot beside the tap freezes solid before you think to move it. One less for morning.");
                }
                foreach (int i in cold) Freeze(i);
            }
            foreach (int i in Living.Prepend(Mac))
            {
                if (i == keeper) fatigue[i] = 2;
                else if (i == nextPartner)
                    fatigue[i] = !done.Contains("covered.partner") ? 2 : warmBeds ? 0 : 1;
                else if (i != Mac) fatigue[i] = warmBeds && !tied[i] ? 0 : Math.Min(2, fatigue[i] + 1);
                if (water == 0)
                {
                    Trust(i, -1);
                    fatigue[i] = Math.Min(2, fatigue[i] + 1);
                }
            }
            BeginCount(cold);
        }

        void Freeze(int i)
        {
            if (i == Mac)
            {
                fatigue[Mac] = 2;
                done.Add("numb");
                See("You can't close your fingers around the wheel any more.");
                return;
            }
            alive[i] = false;
            place[i] = null;
            See("Before dawn you find " + Names[i] + " cold under three blankets. You can't find a pulse.");
            Note(i, "Loss", Names[i] + " died in the cold without heat or care.");
            events.Add(Names[i] + " died on the second night. The sickbed froze.");
        }
    }
}
