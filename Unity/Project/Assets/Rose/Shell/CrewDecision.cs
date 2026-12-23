using System.Linq;
using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        void DecisionBoard(float w, float h, bool tall)
        {
            string action = watch.PendingAction;
            int colon = action.IndexOf(':');
            string target = action.Substring(colon+1);
            string caution;
            switch (action.Substring(0,colon))
            {
                case "ACCUSE":
                    caution = "A charge can get them tied up. If nobody believes you, you risk losing the crew’s trust.";
                    break;
                case "RELEASE":
                    caution = watch.Facing ?
                        $"You’ll be within reach when {CrewName(target)} gets his hands free. He can help or turn on you at once." :
                        "They’ll be free to act. Whoever accused them may hold it against you.";
                    break;
                case "ATTACK":
                    caution = "You could kill them. Attacking someone who hasn’t been exposed can turn the crew against you.";
                    break;
                default:
                    caution = "A test takes several turns. Moving away can abandon it. An exposed threat may strike at once.";
                    break;
            }

            float x = tall ? 18 : 140, width = w-2*x;
            float height = tall ? 600 : h-16, y = (h-height)/2;
            Box(0,0,w,h,Ink);
            Box(x,y,width,height,Panel);
            Box(x,y,width,3,Gold);
            x += 12;
            width -= 24;
            CrewPortrait(new Rect(x,y+14,70,70),target);
            Label(new Rect(x+84,y+10,width-84,30),$"T{watch.Turn:00}   /   ONE TURN",15,Muted);
            Label(new Rect(x+84,y+40,width-84,46),ActionLabel(action)+"?",22,Gold);
            float divider = y+(tall ? 236 : 194);
            Caption(new Rect(x,y+90,width,divider-y-94),caution);

            var warning = watch.Record.Warning;
            var last = CrewHistory.LastContact(watch.Frame,target);
            var report = watch.Frame.Events.LastOrDefault(item => item.Participants.Contains(target));
            // A fresh development still matters more than an older encounter.
            var evidence = warning ?? (report?.Observed == watch.Turn ? report : last ?? report);
            Box(x,divider,width,1,Edge);
            if (evidence != null)
            {
                string header = warning != null ? "CREW WARNING" : evidence == last ? "YOUR HISTORY" : evidence.Source;
                Label(new Rect(x,divider+4,width,24),$"{header}   /   Noted T{evidence.Observed:00}",15,
                    warning == null ? Mint : Gold);
                Caption(new Rect(x,divider+30,width,y+height-divider-153),evidence.Caption);
            }
            else Caption(new Rect(x,divider+4,width,y+height-divider-127),"You have no reports about this person.");

            if (Key(new Rect(x,y+height-114,width,48),"Hold off  [Esc]")) { watch.CancelDecision(); return; }
            if (Key(new Rect(x,y+height-58,width,48),ActionLabel(action),"Y",warning:true)) CommitDecision();
        }
    }
}
