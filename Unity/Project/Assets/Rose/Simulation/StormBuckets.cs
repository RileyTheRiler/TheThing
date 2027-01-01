using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // Norris has one burn left. Mac can carry the snow himself or ask a
    // crewmate in person. Only a paid hour can finish the second man's work.
    internal sealed partial class Storm
    {
        int hauler;
        string haulerPost;
        bool OnBuckets => hauler > 0 && !done.Contains("melt");
        bool StoveReady => station && hours > 0 && hauler == 0 && !done.Contains("melt") &&
            done.Contains("aid.norris") && FitForDuty(Norris);

        void MeltSnow()
        {
            bool help = done.Contains("aid.norris");
            Work("melt", StoveReady ? "Haul the snow yourself" : "Melt clean snow", help ? "Norris helps. +2 water" :
                Able(Norris) && !done.Contains("no.norris") ? "+1 water. Ask Norris for a hand" : "+1 water", () =>
            {
                talking = -1;
                water += help ? 2 : 1;
                See("It takes a whole drift to fill one pot. You keep thinking of all the water you let run while you shaved.");
                if (help) Speak(Norris, "\"Pour it over the next lot. See? Two for the price of one.\"");
            });
        }

        void StoveOffers()
        {
            // Point to someone Mac knows is free, never predict an answer.
            int ask = Living.Where(CanAskForSnow).OrderBy(i => fatigue[i]).ThenByDescending(i => i == Fuchs).FirstOrDefault();
            MeltSnow();
            Offer("LEAVE", ask > 0 ? "Find a hauler" : "Leave the buckets here", StormKind.Next, Leave,
                hint: ask > 0 ? "Try " + Names[ask] + " in " + RoomName(place[ask]) : "Come back before supper");
        }

        bool CanAskForSnow(int who)
        {
            if (!StoveReady || who == Norris || who == keeper || !FitForDuty(who) || done.Contains("snow.no." + who))
                return false;
            // Someone who has already agreed to stand beside Mac can't also
            // work at the stove. A map or a box of dressings costs no hands.
            switch (who)
            {
                case Fuchs: return !done.Contains("aid.fuchs") || done.Contains("sleep");
                case Childs: return !done.Contains("aid.childs") || done.Contains("sleeve");
                case Garry: return !done.Contains("aid.garry") || done.Contains("shelves");
                case Blair: return !done.Contains("aid.blair") || done.Contains("distil");
                default: return true;
            }
        }

        void AskForSnow(int who)
        {
            string objection = BrokeWord(who) ? "\"You offered me your word once already.\"" :
                fatigue[who] == 2 ? "\"I'd spill half of it. Let me get my head down first.\"" :
                hunger[who] == 2 ? "\"All the way from the drift on an empty stomach? No.\"" :
                Pressed(who) && !done.Contains("cover." + Id[who]) ? "\"I said no last night. Did you hear it this time?\"" :
                Willingness(who) < 4 ? "\"Ask somebody who trusts you to dish it out.\"" : null;
            if (objection != null)
            {
                done.Add("snow.no." + who);
                Speak(who, objection);
                Note(who, "Refusal", Names[who] + " turned down the bucket run.");
                return;
            }

            hauler = who;
            talking = -1;
            haulerPost = place[who];
            // Norris may have started the day in the infirmary or in bonds.
            place[who] = place[Norris] = "mess_hall";
            Speak(who, who == Fuchs && done.Contains("tray") ? "\"You took my coffee round. I'll take your buckets. Save me a full plate.\"" :
                who == Garry ? "\"A full plate. You write it in the book this time.\"" :
                "\"One full plate. You can put mine by the stove.\"");
            See(Names[who] + " takes both buckets. You'll have two pots by the time you finish your next job.");
            Note(who, "Buckets", Names[who] + " and Norris start when I work. A full supper for two pots.");
        }

        void FinishBuckets()
        {
            if (!OnBuckets) return;
            done.Add("melt");
            water += 2;
            fatigue[hauler]++;
            Vow(hauler, "buckets", "Give " + Names[hauler] + " a full supper for hauling snow. A full plate or the extra tin.");
            See("Two taps on the pipe. Norris comes on the intercom. \"Two pots, Mac. " +
                Names[hauler] + (fatigue[hauler] == 2 ? " is asleep in my chair.\"" : " left his gloves in the oven to dry.\""));
        }

        void CallOffBuckets()
        {
            See(Names[hauler] + " puts the buckets back. The stove is still cold.");
            Note(hauler, "Buckets", "I called off the run before it started. No supper owed.");
            place[hauler] = haulerPost;
            hauler = 0;
        }

        void SettleBuckets()
        {
            if (!Owed("buckets")) return;
            // Full rations or the one spare tin already did the feeding.
            // Never take a second tin from the shared shelf.
            bool full = hunger[hauler] == 0;
            Settle("buckets", full);
            See(full ? Names[hauler] + " sits on an upturned bucket by the stove. He tips the last spoonful into his mouth and holds on to the warm bowl." :
                Names[hauler] + " turns his bowl over. The bucket handles left red lines across his palms.");
        }
    }
}
