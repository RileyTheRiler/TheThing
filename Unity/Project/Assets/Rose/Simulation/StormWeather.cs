using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // One trip to the weather station. An unhooked rope buys time at the cost of a witness.
    internal sealed partial class Storm
    {
        const int WalkHome = 2;
        static readonly string[] Locker = { "diesel", "kit", "tins" };
        static readonly string[] Rack = { "coupling", "pouch" };

        void BeginWeather(int who, int heat)
        {
            companion = who;
            Part = StormPart.Ice;
            talking = -1;
            warmth = heat;
            foreach (int i in Everyone) place[i] = null;
            GoIce("weather");
            See("The Frozen Line. You and " + Names[who] + " follow the wire uphill. The little cups on the mast turn in a wind you can't feel.");
            See("Food, fuel and medicine in the hut. Pipe fittings by the recorder. You need two warmth to get home.");
            if (done.Contains("strap"))
                See("There. The same 06 you read on the dog's tag. You know which rack to dig out.");
            else if (done.Contains("aid.palmer"))
                See("Sixth from the left. You unfold Palmer's drawing and hold it up against the drift. Even the lean is right.");
            if (who == Childs) Speak(who, "\"Fill the bag. I'll take the weight on the walk back.\"");
        }

        int RackCost => done.Contains("strap") || done.Contains("aid.palmer") || companion == Palmer ? 2 : 3;
        int LockerCost => companion == Garry ? 2 : 3;
        int ReturnCost(int space) => WalkHome + (space == 0 && companion != Childs ? 1 : 0);
        string WeatherGoal => "Weather station  /  Home costs " + ReturnCost(BagRoom);

        void WeatherOffers(int willingness, Action returnHome)
        {
            if (!done.Contains("chart.drum"))
                Offer("LOOK:recorder", "Read the drum", StormKind.Look, () =>
                {
                    done.Add("chart.drum");
                    See("The pen's gone round twice on yesterday's paper. Two little falls, a pin's width apart. You can't tell which came first.");
                    Speak(companion, "\"That clock stops every time the oil goes thick. Could be two days. Could be two minutes.\"");
                    Note(-1, "Weather station", "Two dips on the chart. The clock may have stuck. I can't date either one.");
                }, 0, "recorder");
            if (!done.Contains("weather.word"))
                Offer("TALK:" + Id[companion], "Talk to " + Names[companion], StormKind.Talk, () =>
                {
                    done.Add("weather.word");
                    Speak(companion, done.Contains("weather.split")
                        ? "\"At the table they'll ask what I did while you couldn't see me. They're going to ask me the same thing about you.\""
                        : "\"I used to come up here to get away from you fellas. Whole place to myself. Now I can't even go round the corner.\"");
                }, 0, Id[companion]);

            bool rack = done.Contains("weather.rack"), hut = done.Contains("weather.hut");
            if (!rack && warmth >= RackCost + ReturnCost(BagRoom))
                Offer("SEARCH:rack", "Dig out the rack", StormKind.Work, () => SearchWeather(true, false, RackCost), RackCost,
                    hint: "Spare coupling. Check the charts");
            if (!hut && warmth >= LockerCost + ReturnCost(BagRoom))
                Offer("SEARCH:locker", "Open the hut", StormKind.Work, () => SearchWeather(false, true, LockerCost), LockerCost,
                    hint: "Fuel, four tins and a kit");
            if (!rack && !hut && warmth >= 3 + WalkHome && !done.Contains("weather.no"))
            {
                if (!done.Contains("weather.yes"))
                    Offer("SPLIT:ask", "Ask to split up", StormKind.Say, () =>
                    {
                        if (willingness >= 5 && companion != Fuchs)
                        {
                            done.Add("weather.yes");
                            Speak(companion, "\"I'll take the rack if you want. But you'll have to take my word for what I find.\"");
                            return;
                        }
                        done.Add("weather.no");
                        Speak(companion, "\"No. When I get back I want somebody who can say where I was.\"");
                        Note(companion, "Refusal", Names[companion] + " refused to unclip at the weather station.");
                    }, hint: "Both searches for 3, no witness");
                else
                    Offer("SPLIT:go", "Unclip and search", StormKind.Work, () =>
                    {
                        done.Add("weather.split");
                        Speak(companion, "\"All right. See you on the steps.\"");
                        See("You unclip. For a moment the only sound is the little snap of the hook closing on nothing.");
                        SearchWeather(true, true, 3);
                        Note(companion, "Alone", "I took the hut. " + Names[companion] + " went round the back alone to fetch the coupling.");
                    }, 3, hint: "Both searches. No witness");
            }

            if (rack) WeatherGoods(Rack);
            if (hut) WeatherGoods(Locker);
            int walk = ReturnCost(BagRoom);
            Offer("WEATHER:home", "Take the line home", StormKind.Next, () =>
            {
                Chill(walk);
                See(bag.Count == 0 ? "The empty bag slaps against your back all the way down." :
                    "You tip the bag onto the table. " + string.Join(". ", bag.Select(item => ItemNames[item])) + ".");
                if (bag.Contains("diesel")) fuel++;
                if (bag.Contains("kit")) kits++;
                if (bag.Contains("tins")) food += 4;
                if (bag.Contains("coupling")) built.Add("coupling");
                if (bag.Contains("pouch")) done.Add("chart.pouch");
                bag.Clear();
                returnHome();
            }, walk, hint: bag.Count == 0 ? "Leave empty-handed" : "No going back tonight");
        }

        void SearchWeather(bool rack, bool hut, int cost)
        {
            if (hut)
            {
                done.Add("weather.hut");
                See("The emergency stove is stone cold. Under the bench, a full can of diesel, four tins and a sealed kit.");
            }
            if (rack && done.Contains("weather.split"))
            {
                done.Add("weather.rack");
                Speak(companion, "\"Coupling's good. This pouch was frozen to it. See the blue threads? I had to cut it free.\"");
                See("06 on the flap. The cut is clean. You didn't see who made it.");
                Note(companion, "Heard", Names[companion] + " says he cut pouch 06 free of the rack. I was inside the hut.");
            }
            else if (rack)
            {
                done.Add("weather.rack");
                See("A brass coupling the right size for the break. A blue pouch frozen to it, still buckled shut. 06.");
                if (done.Contains("strap")) See("The webbing ends in a fringe. The same blue threads you saw on the harness.");
                Note(-1, "Weather station", "A torn pouch marked 06 was frozen to the spare coupling. Cut free, or caught on the rack?");
            }
            Chill(cost);
            if (companion != Childs)
                See(warmth == WalkHome ? "Only enough heat to bring three spaces home. Leave the last one empty." :
                    "A full bag costs one extra warmth on the way home.");
        }

        void WeatherGoods(string[] goods)
        {
            foreach (string item in goods)
            {
                if (bag.Contains(item))
                {
                    Offer("DROP:" + item, "Put back " + ItemNames[item].ToLowerInvariant(), StormKind.Work, () =>
                    {
                        bag.Remove(item);
                        See("You leave " + Article(item) + " by the steps.");
                    }, hint: "Make room. You can take it again");
                    continue;
                }
                int space = BagRoom - Size(item);
                if (space < 0 || warmth < ReturnCost(space)) continue;
                string use = item == "coupling" ? "Fix the water main" : item == "pouch" ? "Thaw the papers at home" :
                    item == "diesel" ? "One more fuel" : item == "kit" ? "Treat one injury" : "Four tins to share";
                Offer("TAKE:" + item, "Pack " + ItemNames[item].ToLowerInvariant(), StormKind.Work, () =>
                {
                    bag.Add(item);
                    See(ItemNames[item] + " in the bag. " + (space == 0 ? "That's it full." : space + " free.") +
                        " Getting home will take " + ReturnCost(space) + " warmth.");
                }, 0, item, (Size(item) == 1 ? "1 space" : "2 spaces") + ". " + use);
            }
        }
    }
}
