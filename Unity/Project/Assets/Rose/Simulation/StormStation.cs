using Rose.Public;

namespace Rose.Simulation
{
    internal sealed partial class Storm
    {
        // Work and building share this clock. A walk, a conversation, or
        // another look at the room can never advance somebody else's day.
        void FinishWork(string task)
        {
            if (Part == StormPart.Morning && hours == 0) See("Somewhere behind you Garry rings the bell for breakfast.");
            if (Part != StormPart.Evening) return;
            if (station) ChangePosts(task);
            if (hours == 0) See("Norris bangs a pan. Supper.");
        }

        void ChangePosts(string task)
        {
            // Childs stays for the last bet, including Palmer's reply.
            if (done.Contains("cards") && task != "cards") place[Childs] = "generator";
            if (hours == 3)
            {
                place[Fuchs] = "mess_hall";
                See(here == "mess_hall" ? "Fuchs comes in for the coffee tray. Norris makes him sit down first." :
                    "Fuchs calls down the passage. \"Going for coffee. Who wants one?\"");
            }
            else if (hours == 2)
            {
                place[Fuchs] = "radio_room";
                if (here == "radio_room") See("Fuchs comes in with the tray. Garry lifts the headphones off one ear.");
            }
            else if (hours == 1)
            {
                place[Fuchs] = "lab";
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
            else place[Garry] = "mess_hall";
        }

        string AfternoonJob(int who)
        {
            string room = place[who];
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
                default: return here == "mess_hall" ? "\"He always saves me the cup without a handle. Warm both hands that way.\"" :
                    "\"Garry lets me listen for a minute. Sometimes you can hear somebody else making coffee.\"";
            }
        }
    }
}
