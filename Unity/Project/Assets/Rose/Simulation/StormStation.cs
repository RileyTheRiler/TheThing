using Rose.Public;

namespace Rose.Simulation
{
    internal sealed partial class Storm
    {
        // Work and building share this clock. A walk, a conversation, or
        // another look at the room can never advance somebody else's day.
        void FinishWork(string task)
        {
            if (Part == StormPart.Thaw) FinishBuckets();
            if (Part == StormPart.Morning && hours == 0) See("Somewhere behind you Garry rings the bell for breakfast.");
            if (Part != StormPart.Evening) return;
            if (station) ChangePosts(task);
            if (hours == 0) See("Norris bangs a pan. Supper.");
        }

        void ChangePosts(string task)
        {
            // Childs stays for the last bet, including Palmer's reply.
            if (done.Contains("cards") && task != "cards") place[Childs] = "generator";
            if (task == "nap" || task == "tray")
                place[Fuchs] = "sleeping_quarters";
            else if (hours == 3)
            {
                place[Fuchs] = "mess_hall";
                See(here == "mess_hall" ? "Fuchs comes in for the coffee tray. Norris makes him sit down first." :
                    "Fuchs calls down the passage. \"Going for coffee. Who wants one?\"");
            }
            else if (hours == 2)
            {
                place[Fuchs] = done.Contains("tray") ? "lab" : "radio_room";
                if (here == "radio_room" && place[Fuchs] == here)
                    See("Fuchs comes in with the tray. Garry lifts the headphones off one ear.");
            }
            if (hours == 1)
            {
                if (task != "nap") place[Fuchs] = "lab";
                place[Garry] = "storage";
                if (done.Contains("bandage")) place[Copper] = "mess_hall";
                // Garry goes back over his figures if you agreed to keep a reserve.
                // These are the very same two tins Mac can find on either day.
                if (Owed("reserve") && done.Add("shelves"))
                {
                    food += 2;
                    parts++;
                    See("Garry calls from Storage. \"Found two tins of peaches behind the paint. And a box of fittings. Still counting on those eight, Mac.\"");
                    Note(Garry, "Reserve", "Garry checked the shelves himself. Two more tins and one box of fittings.");
                }
                else if (here == "storage") See("Garry comes in with a stub of pencil behind each ear.");
            }
            else if (hours == 0) place[Garry] = "mess_hall";
        }

        string AfternoonJob(int who)
        {
            string room = place[who];
            if (who == Fuchs && room == "sleeping_quarters") return "Off duty";
            if (who == Fuchs && room != "lab") return "Coffee round";
            if (who == Garry && room != "radio_room") return "Counting tins";
            if (who == Childs && room == "generator") return "Checking belt";
            if (who == Copper && room == "mess_hall") return "With Norris";
            return "";
        }

        string OnRounds(int who)
        {
            switch (who)
            {
                case Garry: return "\"Count eight, put a match down. If I lose my place, I count the matches.\"";
                case Childs: return "\"Put your hand there. Feel that little kick? Every time the belt goes round.\"";
                case Copper: return "\"I came to look in on the cook. He's got me peeling onions.\"";
                default: return here == "sleeping_quarters" ? "\"You can hear every bedspring on this side of the wall.\"" :
                    here == "mess_hall" ? "\"He always saves me the cup without a handle. Warm both hands that way.\"" :
                    "\"Garry lets me listen for a minute. Sometimes you can hear somebody else making coffee.\"";
            }
        }

        bool CoffeeReady => station && Part == StormPart.Evening && here == "mess_hall" && hours >= 3 && !done.Contains("coffee");

        void Coffee()
        {
            done.Add("coffee");
            step = 1;
            See("You tap twice on the pipe. One knock comes back through the wall.");
            Speak(Norris, "\"That's Garry. Leave his outside Radio. The blue cup's for Fuchs. He was up all night.\"");
            Note(-1, "Coffee", "Two taps on the pipe for coffee. Garry's answer sounded like a knock on the wall.");
        }

        void CoffeeOffers()
        {
            Work("tray", "Take Fuchs's round", "Fuchs gets an hour in a bunk", () =>
            {
                step = 0;
                fatigue[Fuchs] = 0;
                Trust(Fuchs, 2);
                here = "sleeping_quarters";
                See("You carry the tray round. When you come to wake Fuchs, his book is still open to the first page.");
                Speak(Fuchs, "\"I had a whole dream, Mac. Right to the end.\"");
                Note(Fuchs, "Coffee", "I took the coffee round so Fuchs could sleep.");
            });
            Work("nap", "Take the bunk yourself", "Fuchs works. +1 warmth on the ice", Nap);
            Offer("COFFEE:leave", "Finish your cup", StormKind.Next, () =>
            {
                step = 0;
                See("You wash your cup. Norris hands you another one to dry.");
            }, hint: "Leave the round to Fuchs. Free");
        }

        void Nap()
        {
            step = 0;
            here = "sleeping_quarters";
            done.Add("rested");
            See("You sleep like a dropped coat. When you wake, the wind is still on the same note.");
            if (legacy) return;
            Trust(Fuchs, -1);
            Speak(Fuchs, done.Contains("tray") ? "\"There. An hour each. We're square.\"" :
                "\"An hour to the minute. One of these days I'd like a turn.\"");
        }
    }
}
