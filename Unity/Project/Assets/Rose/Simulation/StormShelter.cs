using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // Pots of drinkable water. The infirmary radiator and the tap share one branch.
    internal sealed partial class Storm
    {
        int water;
        bool warmBeds, warmWard;

        void FrozenTap()
        {
            water = power ? 1 : 0;
            See("At noon you turn the tap. A white plug of ice drops into the sink. Somewhere under the floor a pipe gives a long, low whistle.");
            See(power ? "The stove kept one pot liquid. That's the whole station's drinking water." :
                "With the heat off, even the pot on the stove froze solid. No drinking water.");
            See("Four hours of light. Melt snow in the Mess or sleeve the split pipe in the Hangar. The proper fitting is up at the weather station.");
            Note(-1, "Water", "One pot for drinks at supper. A second stretches the food. Save one for morning. The infirmary shares heat with the tap.");
        }

        void ShelterLook()
        {
            void Inspect(string spot, string label, string line, string record)
            {
                string key = "pipe." + spot;
                if (done.Contains(key)) return;
                Offer("LOOK:" + spot, label, StormKind.Look, () =>
                {
                    done.Add(key);
                    See(line);
                    Note(-1, "The line", record);
                }, 0, spot);
            }

            switch (here)
            {
                case "generator":
                    Inspect("belt", "Feel the red wheel",
                        "The wheel is wired open towards the infirmary. Two turns of copper, neat as a parcel. You have to cut them to turn it back.",
                        "Somebody wired the bypass open. It warms the sick bay but starves the feed pipe. A way to stop the pump shaking itself loose?");
                    break;
                case "infirmary":
                    Inspect("sink", "Touch the radiator",
                        "A pair of mittens hangs on it. One is wet. Inside the other is a note in pencil. TWO KNOCKS. OPEN RED.",
                        "Two knocks, open red. An instruction for a patient, or for whoever was on watch?");
                    break;
                case "radio_room":
                    Inspect("radio", "Try the weather channel",
                        "Six seconds of carrier, then a little triplet of brass clicks. The weather station reports on the hour, even when it's empty.",
                        "The automatic station has a supply hut and a rack of spares. The weather charts used to come down by dog.");
                    break;
                case "kennel":
                    Inspect("bowls", "Look in the run",
                        "An empty bowl, still sliding back and forth on the boards. You steady it. The floor moves every time the pump kicks.",
                        "The pump knocks right through the floor. You could hear it almost anywhere.");
                    break;
                case "hangar":
                    Inspect("bench", "Check the parts bin",
                        "A split collar, a strip of inner tube and some wire. A sleeve would hold for an hour. The fitting we need is a brass union.",
                        "The sleeve buys two pots today. Only a coupling from the weather station will mend the break for good.");
                    break;
            }
        }

        bool QuickSleeve => done.Contains("aid.childs") || done.Contains("belt.fitted") || done.Contains("tuned");

        void ShelterWork()
        {
            switch (here)
            {
                case "mess_hall":
                    if (OnBuckets)
                    {
                        Offer("BUCKETS:stop", "Take the buckets back", StormKind.Say, CallOffBuckets,
                            hint: "Call off the job. No plate owed");
                        break;
                    }
                    bool help = done.Contains("aid.norris");
                    Work("melt", StoveReady ? "Haul the snow yourself" : "Melt clean snow", help ? "Norris helps. +2 water" :
                        Able(Norris) && !done.Contains("no.norris") ? "+1 water. Ask Norris for a hand" : "+1 water", () =>
                    {
                        water += help ? 2 : 1;
                        See("It takes a whole drift to fill one pot. You keep thinking of all the water you let run while you shaved.");
                        if (help) Speak(Norris, "\"Pour it over the next lot. See? Two for the price of one.\"");
                    });
                    break;
                case "hangar":
                    if (parts == 0) break;
                    bool quick = QuickSleeve;
                    Work("sleeve", "Sleeve the pipe", "1 part. +2 water. Temporary", () =>
                    {
                        parts--;
                        water += 2;
                        if (done.Contains("aid.childs")) Speak(Childs, "\"Hold that steady. Now don't let go when she starts to buck.\"");
                        else if (quick) See("Yesterday's work on the engine pays off. A steady idle saves an hour.");
                        See("You catch two pots before the rubber starts to balloon. You shut the feed. Two pots will have to do.");
                    }, quick ? 1 : 2);
                    break;
                case "lab":
                    if (done.Contains("aid.blair"))
                        Work("distil", "Run the still", "+1 water. Blair loses the samples", () =>
                        {
                            water++;
                            See("Blair tips three days of cultures down the drain. You boil the last clean ice in his still.");
                            Speak(Blair, "\"I could have told you what was in those by tomorrow.\"");
                            Trust(Blair, -1);
                        });
                    break;
                case "storage":
                    if (!done.Contains("shelves"))
                        Work("shelves", "Open the reserve", Able(Garry) && !done.Contains("aid.garry") ?
                            "+2 tins, +1 part. Garry will mind" : "+2 tins, +1 part", () =>
                        {
                            food += 2;
                            parts++;
                            See("Two tins of peaches and a box of fittings behind the paint. A piece of masking tape on the lid reads LAST DAY.");
                            if (Able(Garry) && !done.Contains("aid.garry"))
                            {
                                Trust(Garry, -2);
                                Note(Garry, "Reserve", "I took two tins out of Garry's reserve without asking.");
                            }
                        });
                    break;
                case "radio_room":
                    Work("bearing", "Plot the return", "+1 warmth outside. Leave the radio off", () =>
                    {
                        See("You take the set off the air and lay the chart out flat on the desk. This way the wind will be at your back coming home.");
                        if (Able(Garry)) Trust(Garry, -1);
                        Note(-1, "Radio", "I missed a listening watch to plot the wire back from the weather station.");
                    });
                    break;
                case "infirmary":
                    if (AnyoneHurt && (parts > 0 || done.Contains("bandage") || done.Contains("aid.copper")))
                    {
                        bool spare = done.Contains("bandage") || done.Contains("aid.copper");
                        Work("wrap", "Line the sickbeds", (spare ? "Use the dressings" : "1 part") + ". Protect the injured", () =>
                        {
                            if (!spare) parts--;
                            See("Layers of gauze under the sheets. You can feel the difference with the back of your hand.");
                            Note(-1, "Care", "The sickbeds are insulated. The injured can get through a cold night.");
                            foreach (int i in Living.Where(i => hurt[i])) Trust(i, 1);
                        });
                    }
                    break;
            }
        }

        bool AnyoneHurt => hurt[Mac] || Living.Any(i => hurt[i]);
        bool SafeBeds => warmWard || done.Contains("wrap");

        void HeatOffers(Action then)
        {
            void Route(string id, string label, bool ward, bool beds, string hint)
            {
                int drums = (ward ? 1 : 0) + (beds ? 1 : 0);
                if (fuel < drums) return;
                Offer("HEAT:" + id, label, StormKind.Say, () =>
                {
                    warmWard = ward;
                    warmBeds = beds;
                    fuel -= drums;
                    power = drums > 0;
                    Settle("ward", ward);
                    Settle("bunks", beds);
                    string choice = ward && beds ? "Both pipes knock, one after the other." : ward ?
                        "The sickbay radiator ticks. Down in Quarters they start pushing the bunks together." :
                        beds ? "A rush of hot water under the bunks. The tap in the infirmary goes white." :
                        "You keep the drum valve shut. Somebody starts tearing the curtains into blankets.";
                    See(choice);
                    Note(-1, "Heat", choice + " " + drums + " fuel used.");
                    then();
                }, hint: drums + " fuel. " + hint);
            }

            Route("ward", "Heat the infirmary", true, false, "Protect the injured and the tap");
            Route("bunks", "Heat the bunks", false, true, "Let the sleepers recover");
            Route("both", "Open both valves", true, true, "Protect both rooms");
            Route("off", "Go without heat", false, false, "Save fuel. Nobody sleeps well");
        }
    }
}
