using Rose.Public;

namespace Rose.Simulation
{
    internal sealed partial class Storm
    {
        // The witness writes before seeing the order. Both sources shake the
        // same loose clip. The experiment can test a claim about sound, never identity.
        string firstSound;

        void AskToListen()
        {
            if (BrokeWord(listener) || listener == accused || trust[listener] <= 1)
            {
                done.Add("echo.closed");
                Speak(listener, listener == accused ? "\"You had me up in front of them yesterday. Once was plenty.\"" :
                    BrokeWord(listener) ? "\"I'd have to trust you with what I write. I tried that.\"" :
                    "\"Two shut doors between me and everybody else? No, Mac.\"");
                Note(listener, "Refusal", Names[listener] + " wouldn't go back to the bunks to listen.");
                return;
            }
            Speak(listener, "\"Don't tell me which you try first. I'll write down what I hear. Just between us, Mac.\"");
            here = "generator";
            place[listener] = "sleeping_quarters";
            See(Names[listener] + " takes a pencil to the bunks. You shut both doors. There's play in the pipe where it meets the wall.");
        }

        void SoundOffers()
        {
            if (firstSound != "wall")
                Offer("LOOK:wall", "Tap the wall with a spoon", StormKind.Look, () => Sound("wall"), 0, "wall", "Two strokes on the steel");
            if (firstSound != "return")
                Offer("LOOK:return", "Rock the return pipe", StormKind.Look, () => Sound("return"), 0, "return", "Let it knock twice in its clip");
            Offer("PIPE:back", "Go back to the table", StormKind.Next, () =>
            {
                firstSound = null;
                Gather();
                See("You call " + Names[listener] + " back. The key is still where you left it.");
            }, hint: "Stop the check. You can try again");
        }

        void Sound(string source)
        {
            if (firstSound == null)
            {
                firstSound = source;
                See(source == "wall" ? "Two sharp taps. The spoon hardly touches the steel, but the pipe hums under your hand." :
                    "You lift the pipe and let it settle. Twice. The clip gives a little metallic tick before you feel the weight come down.");
                See("You wait long enough for " + Names[listener] + " to write.");
                return;
            }

            here = "sleeping_quarters";
            string order = source == "wall" ? "Pipe first, then spoon." : "Spoon first, then pipe.";
            See(order + " At the bunks " + Names[listener] + " shows you two lines in pencil. Both say RING ON WALL. THEN PIPES.");
            Speak(listener, "\"I'd have sworn there was a man standing right here. Mac, my name's on that slip.\"");
            Note(listener, "Sound check", order + " From the bunks both sounded like a ring on the wall. The pump could do it. So could a person.");
        }

        void SlipOffers()
        {
            Offer("SLIP:private", "Give the slip back", StormKind.Say, () => Report(false),
                hint: "Keep it between you and " + Names[listener]);
            Offer("SLIP:show", "Read it to the crew", StormKind.Say, () => Report(true),
                hint: Names[listener] + " sits out. Others may help");
            if (done.Contains("coffee") && listener != Garry && FitForDuty(Garry) && !done.Contains("echo.no"))
                Offer("SLIP:coffee", "Try the coffee call", StormKind.Say, CoffeeCall, hint: "Ask Garry to back you. No names");
        }

        void CoffeeCall()
        {
            if (BrokeWord(Garry) || trust[Garry] <= 2)
            {
                done.Add("echo.no");
                See("Two taps on the bunk pipe. Garry sticks his head round the door.");
                Speak(Garry, BrokeReserve ? "\"Remember those eight tins? Find somebody else to vouch for you.\"" :
                    BrokeWord(Garry) ? "\"I never got that log, Mac. Don't ask me to sign anything else.\"" :
                    "\"You want me to put my name to something? No, thank you.\"");
                Note(Garry, "Refusal", "Garry wouldn't repeat the coffee call for the table.");
                return;
            }
            Report(true, coffee: true);
        }

        void Report(bool share, bool coffee = false)
        {
            int before = SecondHand(), hungry = BreakfastVolunteer();
            done.Add("echo.closed");
            if (share) done.Add("echo.shared");
            Gather();
            if (coffee)
            {
                See("Two taps on the bunk pipe. One comes back. When you get to the Mess, Garry is holding his cup out.");
                Speak(Garry, "\"From the bunks? I'd have bet a week's pay you were right behind that wall.\"");
                Note(Garry, "Coffee", "Garry backed the sound check in front of the crew. The slip stayed folded.");
            }
            else if (share)
            {
                done.Add("declined." + listener);
                Trust(listener, -2);
                See("You read both lines. The slip goes round the table. Somebody turns it over to see the name.");
                Speak(listener, "\"You've got my signature. Get somebody else to turn that wheel.\"");
                Note(listener, "Refusal", "I showed the crew the signed slip. " + Names[listener] + " won't go to the wheel.");
            }
            else
            {
                done.Add("echo.private");
                Trust(listener, 2);
                See(Names[listener] + " folds the slip twice and pockets it. Back at the table he makes room for you.");
                Note(listener, "Confidence", "I gave the slip back to " + Names[listener] + ". Nobody else saw it.");
            }
            // Only repeat the offer if someone new steps forward or withdraws.
            if (before != SecondHand() || before == 0 && hungry != BreakfastVolunteer()) VolunteerForWheel();
        }
    }
}
