using System;
using System.Linq;
using Rose.Public;

namespace Rose.Simulation
{
    // Noon on the second day. Nothing here deals a new crew or replenishes the stores.
    internal sealed partial class Storm
    {
        static readonly string[] AfternoonPosts =
        {
            null, "generator", "lab", "storage", "infirmary", "rec_room", "mess_hall", "sleeping_quarters"
        };

        void BeginFrozenLine()
        {
            Part = StormPart.Thaw;
            hours = 4;
            step = 0;
            here = "mess_hall";
            foreach (int i in Living)
                place[i] = hurt[i] || (Splinted(i) && !Restoring) ? "infirmary" : tied[i] ? "rec_room" : AfternoonPosts[i];
            if (bag.Count != 0)
            {
                Note(-1, "Storage", "Emptied the bag into Storage. " + string.Join(", ", bag.Select(b => ItemNames[b])) + ".");
                foreach (string item in bag) done.Add("stored." + item);
                bag.Clear();
            }
            if (treated && alive[Palmer] && !fled[Palmer] && !hurt[Palmer])
                Note(Palmer, "Care", "I splinted Palmer's leg at breakfast. He can't climb. Ask him about the chart rack.");
            See(keeper == Mac ? "You put the pump key in your pocket. If you're going out tonight, ask someone to relieve you before supper." :
                Names[keeper] + " takes the key for tonight. You make a point of saying thank you.");
            Note(keeper, "Watch", Names[keeper] + " took the pump key for the second night.");
            FrozenTap();
            if (hurt[Palmer] && alive[Palmer] && !fled[Palmer])
                See("Palmer is alive. He still needs that leg seen to. A warm infirmary or insulated sickbeds will get him through tonight.");
            else if (Able(Palmer) && treated)
                See("Palmer sends a message from the " + RoomName(place[Palmer]) + ". He can't climb on that leg, but he can draw you a map.");
            else if (!alive[Palmer]) See("There's a mark on the sink where Palmer used to knock the grounds out of his coffee pot.");
            if (Able(Norris)) Speak(Norris, "\"You want soup, bring me two pots. One to drink and one to put the end of yesterday's stew in.\"");
        }

        string AfternoonRoom(string room)
        {
            switch (room)
            {
                case "mess_hall": return OnBuckets ? "Norris lays a match across the stove. " + Names[hauler] + " pulls a glove on with his teeth." :
                    StoveReady ? "Two buckets by the stove. Carry them yourself or talk to a free hand in another room." :
                    done.Contains("melt") ? "The stove is down to embers. The empty pot is still steaming." :
                    "The stove has one good burn left. You could have a pot of snow melted in an hour.";
                case "generator": return "There are two red wheels. The one down by the belt is furred with frost.";
                case "hangar": return done.Contains("sleeve") ? "The temporary sleeve bulges each time the pump turns." :
                    parts == 0 ? "No parts left for a sleeve. Check Storage or the stove in the Mess." :
                    QuickSleeve ? "The feed pipe split behind the tool bench. You can fit a sleeve in an hour." :
                    Able(Childs) && !done.Contains("no.childs") ? "Two hours to sleeve the pipe. A hand from Childs would cut that in half." :
                    "The split is just behind the bench. Two hours' work on your own.";
                case "infirmary": return AnyoneHurt ? "The blankets are cold underneath. Without heat or insulation the injured are in danger." :
                    place[Palmer] == room && Splinted(Palmer) ? "Palmer has a pencil and the back of a cigarette packet. His splint sticks out from under the blankets." :
                    "Somebody's made the beds. The man in the mirror could use one.";
                case "lab": return done.Contains("distil") ? "The still is empty. The lab smells of bleach." :
                    "A glass still and a block of clean ice. Blair's cultures have the best seat in the house.";
                case "radio_room": return "The set runs on batteries. A survey chart under the set shows the wire up to the weather station.";
                case "storage": return done.Contains("shelves") ? "The rings in the dust are the exact size of two tins of peaches." :
                    "Behind the paint tins, a box with LAST DAY written on it.";
                case "kennel": return done.Contains("gate") ? "The latch you fixed still holds. The run is empty." :
                    "The empty run smells of wet wool. The gate swings in the draft.";
                case "sleeping_quarters": return done.Contains("sleep") || hours == 0 ? "The beds are still in their morning tangle." :
                    "Four pairs of boots under eight bunks. You can get an hour's sleep here, if you dare.";
                default: return done.Contains("cards") ? "Three of clubs under the table. That's how he did it." :
                    "The couch has a split down the middle. Somebody's stitched it up with the red cord from a parachute.";
            }
        }

        void ThawOffers()
        {
            if (talking > 0)
            {
                AfternoonTalk(talking);
                if (talking == Norris && here == "mess_hall" && StoveReady) StoveOffers();
                else Offer("LEAVE", "Leave " + Names[talking] + " to it", StormKind.Next, Leave);
                return;
            }
            foreach (int i in Living.Where(i => place[i] == here))
            {
                string hint = CanAskForSnow(i) ? "Ask about the buckets" :
                    station && i == Norris && FitForDuty(i) && hours > 0 && !done.Contains("melt") &&
                    !done.Contains("aid.norris") && !done.Contains("no.norris") ? "Share the stove or find a hauler" : null;
                Offer("TALK:" + Id[i], "Talk to " + Names[i], StormKind.Talk, () => AfternoonHello(i), 0, Id[i], hint);
            }
            ShelterLook();
            if (hours > 0)
            {
                ShelterWork();
                if (here == "infirmary" && kits > 0)
                    foreach (int i in Living.Prepend(Mac).Where(i => hurt[i]))
                        Work("dress." + Id[i], "Treat " + Names[i], i == Palmer ? "1 kit. Splint the leg. No climbing" : "1 kit. Fit for work", () => DressWound(i));
                if (here == "sleeping_quarters")
                    Work("sleep", "Take a bunk", done.Contains("aid.fuchs") ? "Fuchs keeps watch. Full rest" : "Rest, alone. The crew will notice", () =>
                    {
                        bool guarded = done.Contains("aid.fuchs");
                        fatigue[Mac] = guarded ? 0 : Math.Max(0, fatigue[Mac] - 1);
                        if (guarded) Speak(Fuchs, "\"I stayed right here, like I said. You called out a name. I won't ask.\"");
                        else
                        {
                            See("You wake with your fist around a cold doorknob. There's a chair against the other side of the door.");
                            foreach (int i in Living) Trust(i, -1);
                        }
                    });
            }
            TravelOffers();
            Offer("SERVE", OnBuckets ? "Call off the run and eat" : hours == 0 ? "Call the crew to supper" : "Call supper early",
                StormKind.Next, SecondSupper, hint: OnBuckets ? "Lose " + hours + "h. No pots or debt" :
                hours == 0 ? "Take stock at the table" : "Give up " + hours + (hours == 1 ? " hour" : " hours") + " of work");
        }

        void DressWound(int i)
        {
            kits--;
            hurt[i] = false;
            Trust(i, 3);
            if (i == Palmer)
            {
                treated = true;
                See("You tie off the last bandage. Palmer tries to sit up. The leg stays right where you put it.");
                Note(i, "Care", "The kit will get Palmer through the cold. The leg still won't take his weight.");
                return;
            }
            See(i == Mac ? "You peel back the dressing. You can feel all five fingers now. The last one hurts like hell." :
                Names[i] + " tests the bandage, then takes your hand to get up.");
            Note(i, "Care", "One kit used to treat " + Names[i] + ".");
        }

        bool BrokeWord(int i) => promises.Any(p => p.Who == i && p.State == "Broken");
        bool KeptWord(int i) => promises.Any(p => p.Who == i && p.State == "Kept");
        bool Pressed(int i) => done.Any(key => key.StartsWith("insist." + i + ".", StringComparison.Ordinal));

        static readonly string[] Worry =
        {
            null,
            "\"I wired a bypass once to stop a pump hammering. I took the wire off after. You leave it on, something else freezes.\"",
            "\"Every time I clear a shelf for food I throw away another answer. I can give you water. Don't ask me what it costs.\"",
            "\"There's always a day after the last day in the book. What do I feed them then?\"",
            "\"A man can freeze in a bed. The sheet's warm where you put your hand. Under him it's a board.\"",
            "\"I keep thinking I heard the dog scratching. Hell, I can show you where they keep his charts. Just bring one back.\"",
            "\"You can't taste the difference between six tins and eight when there's enough water. I lie to you boys all the time.\"",
            "\"I've been sleeping in my boots. It's the time it takes to lace them up that scares me.\""
        };

        void AfternoonHello(int who)
        {
            talking = who;
            if (OnBuckets && (who == Norris || who == hauler))
            {
                Speak(who, who == Norris ? "\"Two pots by the time you finish your next job.\"" : "\"Go on, Mac. I'll bring the snow.\"");
                return;
            }
            if (tied[who])
            {
                Speak(who, "\"You've got my word and you've got my wrists. Which one do you need?\"");
                return;
            }
            if (done.Add("noon." + who))
            {
                if (BrokeWord(who)) Speak(who, "\"You gave me your word yesterday. I'm still waiting for it to be worth something.\"");
                else if (who == accused) Speak(who, "\"You had everybody looking at me over breakfast. Now you want my help?\"");
                else if (Pressed(who)) Speak(who, "\"I said no once and you put my name down anyway. Remember?\"");
                else if (KeptWord(who)) Speak(who, "\"You did what you said you'd do. That counts for a lot in here.\"");
                else if (done.Contains("heard." + who)) Speak(who, "\"You listened when I asked for a different job. Most people wouldn't.\"");
                else if (who == companion) Speak(who, "\"I can still feel last night's rope dragging through my gloves.\"");
                else if (tests.Contains(who)) Speak(who, "\"I can't get the smell of that wire out of my nose.\"");
            }
            Speak(who, Worry[who]);
        }

        void AfternoonTalk(int who)
        {
            if (OnBuckets && (who == Norris || who == hauler)) return;
            if (tied[who])
            {
                Offer("UNTIE", "Cut the cord", StormKind.Say, () =>
                {
                    tied[who] = false;
                    Trust(who, 3);
                    foreach (int i in Living.Where(i => i != who)) Trust(i, -1);
                    Speak(who, "\"You did it yourself. That's what I asked.\"");
                    Note(who, "Released", "I cut " + Poss(who) + " bonds. The others saw.");
                    Speak(who, Worry[who]);
                }, hint: hurt[who] || Splinted(who) ? "Free him. He still needs rest" : "He can work. The others object");
                return;
            }
            if (CanAskForSnow(who))
                Offer("BUCKETS:ask", "Haul snow for a full plate?", StormKind.Say, () => AskForSnow(who),
                    hint: fatigue[who] == 2 ? "Exhausted. Needs rest first" :
                    fatigue[who] == 1 ? "+2 water. Too tired to climb after" : "+2 water while you work. He'll tire");
            if (who == Copper && !Owed("ward"))
                Pledge(who, "ward", "Promise heat for the sickbeds", "Heat the infirmary tonight.");
            if (who == Fuchs && !Owed("bunks"))
                Pledge(who, "bunks", "Promise heat for the bunks", "Heat Quarters tonight.");
            if (who == Palmer && !Owed("pouch"))
                Pledge(who, "pouch", "Promise to fetch the pouch", "Bring back the dog's chart pouch.");

            if (hours > 0 && fatigue[who] > 0 && FitForDuty(who))
                Work("cover." + Id[who], "Cover his hour", "He rests. Helps him take a job", () =>
                {
                    fatigue[who] = 0;
                    Trust(who, 1);
                    done.Remove("snow.no." + who);
                    Speak(who, "\"You did the whole hour? I just put my head down.\"");
                });
            if (keeper == Mac && FitForDuty(who) && !done.Contains("declined." + who))
                Offer("RELIEVE", "Ask him to take the key", StormKind.Say, () => AskRelief(who),
                    hint: "Free yourself for the weather trip");
            if (hours == 0 || done.Contains("aid." + Id[who]) || done.Contains("no." + Id[who])) return;
            switch (who)
            {
                case Childs:
                    if (!done.Contains("sleeve") && !done.Contains("tuned") && !done.Contains("belt.fitted"))
                        AskAid(who, "Help fit the sleeve", "Hangar repair takes one hour");
                    break;
                case Blair:
                    if (!done.Contains("distil")) AskAid(who, "Ask for the still", "Boil ice in the lab");
                    break;
                case Garry:
                    if (!done.Contains("shelves")) AskAid(who, "Ask to open the reserve", "Use the peaches without a fight");
                    break;
                case Copper:
                    if (AnyoneHurt && !done.Contains("wrap") && !done.Contains("bandage"))
                        AskAid(who, "Ask for dressings", "Line the beds without a part");
                    break;
                case Palmer:
                    if (!done.Contains("strap")) AskAid(who, "Ask where the charts are", "Find the rack for 2 warmth");
                    break;
                case Norris:
                    if (!done.Contains("melt")) AskAid(who, "Share the stove", station && FitForDuty(who) ?
                        "+2 water. You haul or ask a hand" : "Melt two pots in one hour");
                    break;
                case Fuchs:
                    if (!done.Contains("sleep")) AskAid(who, "Watch while I sleep", "Full rest in Quarters");
                    break;
            }
        }

        void Pledge(int who, string key, string label, string text)
        {
            Offer("PROMISE:" + key, label, StormKind.Say, () =>
            {
                Vow(who, key, text);
                Speak(who, "\"I'll hold you to that, Mac.\"");
            }, hint: key == "pouch" ? "One bag space on the ice" : "One fuel at supper");
        }

        void AskAid(int who, string label, string hint)
        {
            Offer("AID", label, StormKind.Say, () =>
            {
                if (Willingness(who) < 3 || BrokeWord(who) || Pressed(who) && !done.Contains("cover." + Id[who]))
                {
                    done.Add("no." + Id[who]);
                    Speak(who, BrokeWord(who) ? "\"Ask somebody you kept your word to.\"" :
                        "\"You'll have to find another way. I'm done doing you favours.\"");
                    Note(who, "Refusal", Names[who] + " refused to help. " + label + ".");
                    return;
                }
                done.Add("aid." + Id[who]);
                Speak(who, who == Norris && StoveReady ? "\"I can keep two pots going. You bring the snow, or find somebody who'll haul for a full plate.\"" :
                    who == Palmer ? "\"Sixth rack. Under the little wooden house on legs. Count from the left.\"" :
                    who == Fuchs && done.Contains("tray") ? "\"You took my round. Give me your watch, I'll wake you in an hour.\"" :
                    who == Garry ? "\"All right. You and I will sign for it together.\"" : "\"Okay, Mac. You've got me.\"");
                if (who == Palmer)
                    Note(Palmer, "Map", "Palmer drew me the sixth rack from the left. His directions save one warmth on the climb.");
            }, hint: hint);
        }

        void AskRelief(int who)
        {
            string refusal = ObjectionToWatch(who, false);
            if (refusal != null)
            {
                done.Add("declined." + who);
                Speak(who, refusal);
                Note(who, "Refusal", Names[who] + " refused to relieve me on the engine.");
                return;
            }
            keeper = who;
            Note(who, "Watch", Names[who] + " took over my watch. I'm free to go out.");
            Speak(who, who == supperTin ? "\"I was hoping you'd ask. You fed me. I'll sit with the pump.\"" :
                "\"Give me the key. You bring the line back in one piece.\"");
        }
    }
}
