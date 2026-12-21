using System;

namespace Rose.Simulation
{
    // Commands are indices into the current public offers. Replay rebuilds all memories.
    public sealed class Rehearsal
    {
        public string History { get; private set; } = "R1";
        public int X { get; private set; }
        public string Caption { get; private set; }
        public string[] Offers { get; private set; }
        public int[] Targets { get; private set; }
        public bool Outside => beat == 12;
        public bool Recording => beat == 2 || beat == 3;
        public bool Ring => beat == 6;
        public bool Glove => beat == 15;
        public bool Removed => beat == 14 || Glove;
        public bool Flash => beat == 3 || beat == 14;
        int beat, reply;
        bool promise, take;

        public Rehearsal(string history = "R1")
        {
            Show(0,"PALMER   /   Mac, got a thumb to spare? This battery door keeps popping open.",
                "Help Palmer","Check lamp", "Ask about tape");
            if (!history.StartsWith("R1",StringComparison.Ordinal) || history.Length > 8192)
                throw new FormatException();
            foreach (char c in history.Substring(2))
                if (!Step(c-'0')) throw new FormatException();
        }

        void Show(int id,string line,params string[] choices)
        {
            beat=id;
            Caption=line;
            Offers=choices;
            Targets=new int[choices.Length];
            for(int i=0;i<choices.Length;i++)
                Targets[i]= id==0 && i==1 ? 7 : id<=2 ? -7 : id<=5 ? 7 :
                    id<=9 ? 17 : id<=12 ? -17 : reply==0 ? -7 : 7;
        }

        public bool Step(int action)
        {
            if(History.Length>=8192) return false;
            if(action==8 || action==9)
            {
                if(Outside || Math.Abs(X+(action==8?-1:1))>17) return false;
                X+=action==8?-1:1;
            }
            else
            {
                if(action<0 || action>=Offers.Length || X!=Targets[action]) return false;
                Advance(action);
            }
            if(action>=8 && History.EndsWith(action==8?"9":"8",StringComparison.Ordinal))
                History=History.Substring(0,History.Length-1);
            else History+=(char)('0'+action);
            return true;
        }

        void Advance(int a)
        {
            switch(beat)
            {
                case 0:
                    if(a==1) Show(4,"NORRIS   /   It passed this morning. Here, try it with these mitts on.  [Switch sticks]","Ask who tested it");
                    else Show(1,a==2?"PALMER   /   My kid wants a minute of Antarctica. Sent her a picture. She says pictures don't make any noise.":"[Tape tears]   Palmer binds the cover under your thumb. A little girl's handwriting fills the label.   ONE MINUTE, DAD.","Press record","Ask about her");
                    break;
                case 1:
                    if(a==1) Show(1,"PALMER   /   Six on Sunday. She thinks the wind here ought to sound different. Let's find out.","Press record");
                    else Show(2,"[Reels turning]   Wind in the seams. Eleven seconds in, Norris coughs. Palmer bows without making a sound.","Keep rolling","Stop tape");
                    break;
                case 2:
                    take=a==0;
                    Show(3,(take?"[Recording]":"[Reels stop]")+"   Norris braces the emergency lamp against his ribs. Both thumbs on TEST. A thin flash, then dark.","Watch his hands");
                    break;
                case 3:
                    if(take) Show(5,"[Click, click. Reels stop]   NORRIS   /   I signed it off.   PALMER   /   Mac, that's for her. Just us in here. Promise?","Promise privacy","Decline and ask");
                    else Show(4,"NORRIS   /   Not a word of that on there, is there?","Ask who tested it");
                    break;
                case 4: case 5:
                    promise=beat==5 && a==0;
                    Show(6,(promise?"MACREADY   /   Stays here.":"MACREADY   /   Who cleared it?   NORRIS   /   I did.")+"   [Intercom buzz cuts in]","Lift handset");
                    break;
                case 6:
                    if(take) Show(7,"GARRY   /   Generator crew's heading out. Can I send that lamp with them? Who ran the check?","Cue tape","Fault only","Let Norris answer");
                    else Show(7,"GARRY   /   Can I send that lamp out? Who ran the check?   [No switch test on tape]","Fault only","Let Norris answer");
                    break;
                case 7:
                    reply=a+(take?0:1);
                    if(reply==0) Show(8,"[Channel open to Garry]   Palmer holds out the recorder. Your thumb rests on PLAY.","Play to Garry","Back");
                    else FinishCall();
                    break;
                case 8:
                    if(a==1) AdvanceCallBack();
                    else FinishCall();
                    break;
                case 10: Show(11,"[Line goes dead]   Palmer peels a curl of tape off his wrist. The wind catches the door.","Step outside"); break;
                case 11: Show(12,"PASSAGE   /   [Wind through the door seal]   Behind you the table goes quiet.","Return"); break;
                case 12:
                    Show(13,reply==0?(promise?"PALMER   /   Just us, huh? Tell me how I cut Garry out of her birthday now.":"PALMER   /   You did say you wouldn't promise. Next take, you stand outside."):
                        reply==1?"NORRIS   /   You left my name out. Hold the tag while I write it in.":"NORRIS   /   Mac. Come here a second. Watch it this time.",reply==0?"Give him space":reply==1?"Hold the tag":"Watch the test");
                    break;
                case 13:
                    if(reply==2) Show(14,"[Switch clicks]   Norris slips one glove off and tries again.   NORRIS   /   You tell me if that's too thick.","Take glove","Leave it");
                    else Show(16,reply==1?"[Pencil scratches]   N. NORRIS  /  DO NOT ISSUE":"[Rewind]   Palmer turns his chair away from you.");
                    break;
                case 14: Show(a==0?15:16,a==0?"The wool is still warm in your hand.":"Norris folds the glove into his pocket."); break;
            }
        }

        void AdvanceCallBack() { beat=6; Advance(0); }
        void FinishCall() => Show(10,reply==0?"[Playback]   Click, click. I signed it off.   GARRY   /   Norris, bring me your sheet.":
            reply==1?"MACREADY   /   Switch sticks. Hold the lamp.   GARRY   /   Right. Send me a signed tag.":
            "NORRIS   /   Garry? My check. Pull it. I'll run it again barehanded.","Hang up");
    }
}
