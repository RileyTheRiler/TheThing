using System;

namespace Rose.Simulation
{
    public enum SceneBeat
    {
        Favor, Cover, Quiet, Switch, Check, Confidence, Buzz, Question,
        Cue, Answer, Door, Passage, Return, Offering, Glove, Last
    }

    // A named source is a public observation. Portraits never infer it from text.
    public enum Source { Palmer, Norris, Mac, Garry, Recorder, Door, Tag, Glove }

    public sealed class Rehearsal
    {
        public const int Palmer = -7, Norris = 7, Exit = -17, Intercom = 17;
        public string History { get; private set; } = "R1";
        public int X { get; private set; }
        public string Caption { get; private set; }
        public string[] Offers { get; private set; }
        public int[] Targets { get; private set; }
        public Source Speaker { get; private set; }
        public SceneBeat Beat { get; private set; }
        public bool Outside => Beat == SceneBeat.Passage;
        public bool CoverHeld { get; private set; }
        public bool Recording => Beat == SceneBeat.Quiet || (Beat == SceneBeat.Switch && take);
        public bool Ring => Beat == SceneBeat.Buzz;
        public bool Glove => Beat == SceneBeat.Glove;
        public bool Flash => Beat == SceneBeat.Switch || Beat == SceneBeat.Offering ||
            (Beat == SceneBeat.Check && skipped);
        bool skipped;
        public bool TurnAway => Beat == SceneBeat.Last && reply == 0;
        public bool Signed => Beat == SceneBeat.Last && reply == 1;
        public bool OnLine => Beat == SceneBeat.Question || Beat == SceneBeat.Cue || Beat == SceneBeat.Answer;
        public bool Playback => Beat == SceneBeat.Answer && reply == 0;

        int reply;
        bool promise, take;

        public Rehearsal(string history = "R1")
        {
            Show(SceneBeat.Favor, Source.Palmer,
                "Mac, got a thumb to spare? This battery cover keeps popping open.",
                Palmer, "Hold the cover for Palmer", "Test lamp without tape", "Ask about the tape");
            Targets[1] = Norris;
            if (history == null || !history.StartsWith("R1", StringComparison.Ordinal) || history.Length > 8192)
                throw new FormatException("Invalid rehearsal history");
            for (int i = 2; i < history.Length; i++)
            {
                int command = history[i] - '0';
                // Original M19 accepted Hang up at the door. Only replay may use that position.
                if (Beat == SceneBeat.Answer && command == 0 && X == Exit) Targets[0] = Exit;
                if (!Step(command)) throw new FormatException("Invalid rehearsal command");
            }
        }

        void Show(SceneBeat beat, Source speaker, string line, int target, params string[] choices)
        {
            Beat = beat;
            Speaker = speaker;
            Caption = line;
            Offers = choices;
            Targets = new int[choices.Length];
            for (int i = 0; i < choices.Length; i++) Targets[i] = target;
        }

        public bool Step(int action)
        {
            if (History.Length >= 8192) return false;
            if (action == 8 || action == 9)
            {
                int next = X + (action == 8 ? -1 : 1);
                if (Outside || next < Exit || next > Intercom) return false;
                X = next;
                if (History[History.Length - 1] == (action == 8 ? '9' : '8'))
                {
                    History = History.Substring(0, History.Length - 1);
                    return true;
                }
            }
            else
            {
                if (action < 0 || action >= Offers.Length || X != Targets[action]) return false;
                bool backingOut = Beat == SceneBeat.Cue && action == 1;
                Advance(action);
                // Repeated previews cannot grow a valid save beyond its limit.
                if (backingOut && History[History.Length - 1] == '0')
                {
                    History = History.Substring(0, History.Length - 1);
                    return true;
                }
            }
            History += (char)('0' + action);
            return true;
        }

        void Advance(int a)
        {
            switch (Beat)
            {
                case SceneBeat.Favor:
                    CoverHeld = a == 0;
                    skipped = a == 1;
                    if (skipped)
                        Show(SceneBeat.Check, Source.Norris,
                            "[Switch sticks] It passed this morning. Here, try it with these mitts on.",
                            Norris, "Ask who tested it");
                    else
                        Show(SceneBeat.Cover, a == 2 ? Source.Palmer : Source.Recorder,
                            a == 2 ? "My kid wants a minute of Antarctica. Sent her a picture. She says pictures don't make any noise."
                                   : "[Tape tears] Palmer binds the cover under your thumb. A little girl's writing fills the label. ONE MINUTE, DAD.",
                            Palmer, a == 2 ? "Hold cover and record" : "Press record", a == 2 ? "Ask about his daughter" : "Ask about the label");
                    break;
                case SceneBeat.Cover:
                    if (a == 0) CoverHeld = true;
                    if (a == 1)
                        Show(SceneBeat.Cover, Source.Palmer,
                            "Six on Sunday. She thinks the wind here ought to sound different. Let's find out.",
                            Palmer, CoverHeld ? "Press record" : "Hold cover and record");
                    else
                        Show(SceneBeat.Quiet, Source.Recorder,
                            "[Reels turn] Wind in the seams. Eleven seconds in, Norris coughs. Palmer bows without making a sound.",
                            Palmer, "Keep rolling", "Stop the tape");
                    break;
                case SceneBeat.Quiet:
                    take = a == 0;
                    Show(SceneBeat.Switch, Source.Norris, take
                        ? "[Two clicks on tape] Both thumbs on TEST. A thin flash, then dark. “I signed it off.”"
                        : "[Reels stop] Norris braces the lamp. Both thumbs on TEST. Two clicks, a thin flash, then dark.",
                        Norris, "Go over to Norris");
                    break;
                case SceneBeat.Switch:
                    if (take)
                        Show(SceneBeat.Confidence, Source.Palmer,
                            "[Reels stop] Mac, that's for her. Just us in here. Promise?",
                            Norris, "Promise to keep it private", "Decline and ask Norris");
                    else
                        Show(SceneBeat.Check, Source.Norris, "Not a word of that on there, is there?",
                            Norris, "Ask who tested it");
                    break;
                case SceneBeat.Check:
                case SceneBeat.Confidence:
                    promise = Beat == SceneBeat.Confidence && a == 0;
                    Show(SceneBeat.Buzz, promise ? Source.Mac : Source.Norris, promise
                        ? "Stays here.  [Intercom buzzes on the right]"
                        : "You ask who cleared the lamp. “I did.”  [Intercom buzzes on the right]",
                        Intercom, "Lift the handset");
                    break;
                case SceneBeat.Buzz:
                    Question();
                    break;
                case SceneBeat.Question:
                    reply = a + (take ? 0 : 1);
                    if (reply == 0)
                        Show(SceneBeat.Cue, Source.Recorder, promise
                            ? "Garry is on the line. You told Palmer this take would stay private. Your thumb rests on PLAY."
                            : "Palmer holds out the recorder. Garry is on the line. Your thumb rests on PLAY.",
                            Intercom, "Play the tape to Garry", "Back to replies");
                    else FinishCall();
                    break;
                case SceneBeat.Cue:
                    if (a == 1) Question();
                    else FinishCall();
                    break;
                case SceneBeat.Answer:
                    Show(SceneBeat.Door, Source.Door,
                        "[Line goes dead] Palmer peels a curl of tape off his wrist. The wind catches the door.",
                        Exit, "Step outside");
                    break;
                case SceneBeat.Door:
                    Show(SceneBeat.Passage, Source.Door,
                        "[Wind through the door seal] Behind you the table goes quiet.",
                        Exit, "Return to the Rec Room");
                    break;
                case SceneBeat.Passage:
                    if (reply == 0)
                        Show(SceneBeat.Return, Source.Palmer, promise
                            ? "Just us, huh? Tell me how I cut Garry out of her birthday now."
                            : "You did say you wouldn't promise. Next take, you stand outside.",
                            Palmer, "Give Palmer the recorder");
                    else if (reply == 1)
                        Show(SceneBeat.Return, Source.Norris,
                            "You left my name out. Hold the tag while I write it in.", Norris, "Hold the tag");
                    else
                        Show(SceneBeat.Return, Source.Norris,
                            "Mac. Come here a second. Watch it this time.", Norris, "Watch the test");
                    break;
                case SceneBeat.Return:
                    if (reply == 2)
                        Show(SceneBeat.Offering, Source.Norris,
                            "[Switch clicks] Norris slips one glove off and tries again. “You tell me if that's too thick.”",
                            Norris, "Take the glove", "Leave it");
                    else if (reply == 1)
                        Show(SceneBeat.Last, Source.Tag, "[Pencil scratches] N. NORRIS  /  DO NOT ISSUE", Norris);
                    else
                        Show(SceneBeat.Last, Source.Recorder, "[Rewind] Palmer turns his back to you.", Palmer);
                    break;
                case SceneBeat.Offering:
                    if (a == 0) Show(SceneBeat.Glove, Source.Glove, "The wool is still warm in your hand.", Norris);
                    else Show(SceneBeat.Last, Source.Glove, "Norris folds the glove into his pocket.", Norris);
                    break;
                default:
                    throw new InvalidOperationException("No action here");
            }
        }

        void Question()
        {
            if (take)
                Show(SceneBeat.Question, Source.Garry,
                    "Generator crew's heading out. Can I send that lamp with them? Who ran the check?",
                    Intercom, "Cue the recording", "Report the fault only", "Let Norris answer");
            else
                Show(SceneBeat.Question, Source.Garry,
                    "Can I send that lamp out? Who ran the check?  [No switch test on tape]",
                    Intercom, "Report the fault only", "Let Norris answer");
        }

        void FinishCall()
        {
            if (reply == 0)
                Show(SceneBeat.Answer, Source.Garry,
                    "[Playback] Click, click. “I signed it off.”  [Garry] Norris, bring me your sheet.",
                    Intercom, "Hang up");
            else if (reply == 1)
                Show(SceneBeat.Answer, Source.Garry,
                    "[Mac] Switch sticks. Hold the lamp.  [Garry] Right. Send me a signed tag.",
                    Intercom, "Hang up");
            else
                Show(SceneBeat.Answer, Source.Norris,
                    "Garry? My check. Pull it. I'll run it again barehanded.", Intercom, "Hang up");
        }
    }
}
