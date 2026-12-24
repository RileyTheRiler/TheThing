using Rose.Public;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        void CrisisPause(float h,float x,float width)
        {
            if (confirm)
            {
                Caption(new Rect(x,60,width,h-190),"Try this crisis again? Only this case and its notes will start over.");
                if (Key(new Rect(x,h-112,width,46),"Retry this crisis","R",warning:true)) Restart();
                if (Key(new Rect(x,h-58,width,45),"Keep playing  [Esc]")) confirm = false;
                return;
            }
            Caption(new Rect(x,56,width,h-390),heldWatch == null ?
                "Switching keeps your place in each case. Retry starts this one over. The cases last until you quit." :
                "Switching keeps your place in each case. Returning to your watch ends all four cases.");
            if (Key(new Rect(x,h-324,width,46),"Next crisis","N")) { NextCrisis(); return; }
            if (Key(new Rect(x,h-271,width,46),"Return to the ropes","I")) { BackToRopes(); return; }
            float half = (width-10)/2;
            if (Key(new Rect(x,h-218,half,46),large ? "Large" : "Standard","L")) large = !large;
            if (Key(new Rect(x+half+10,h-218,half,46),"Journal","J")) { OpenJournal(); return; }
            if (heldWatch != null && Key(new Rect(x,h-165,width,46),"Return to watch","K"))
            { SwitchCrisis(); return; }
            if (Key(new Rect(x,h-112,half,46),"Retry","R")) { Restart(); return; }
            if (Key(new Rect(x+half+10,h-112,half,46),"Menu","Q")) { LeaveGame(); return; }
            if (Key(new Rect(x,h-58,width,45),"Resume [Space]")) Toggle();
        }

        void RopesBoard(float w,float h,bool tall)
        {
            var scene = watch.Ropes;
            float left = tall ? w-36 : w-426, bottom = tall ? 434 : h;
            Box(0,0,w,h,Panel);
            Box(18,9,4,34,Gold);
            string title = watch.CutLoose ? $"CUT LOOSE {watch.Crisis}/{LiveWatch.Crises}" : "CUT LOOSE";
            Label(new Rect(30,0,left-216,52),title,16,Mint);
            Label(new Rect(left-184,0,50,52),$"T{watch.Turn:00}",16,Gold,true);
            if (Key(new Rect(left-130,4,74,44),"Log [J]")) { OpenJournal(); return; }
            if (Key(new Rect(left-50,4,68,44),"Pause")) { Toggle(); return; }

            float face = tall ? 110 : 150;
            if (RopesPortrait(18,55,left,face)) return;
            float top = 63+face, row = (bottom-top-14)/2;
            if (RopesReceipt(new Rect(18,top,left,row),scene.Top,1)) return;
            if (RopesReceipt(new Rect(18,top+row+6,left,row),scene.Bottom,2)) return;
            float y = tall ? bottom : 0;
            RopesPanel(w-372,y,354,h-y);
        }

        bool RopesPortrait(float x,float y,float width,float face)
        {
            var map = watch.Map;
            var scene = watch.Ropes;
            string place = map.Located ? map.Here.Place : "Station";
            int panel = place == "Generator" ? (map.Offer("REPAIR_GENERATOR") >= 0 || map.PowerReport == "Power out" ?
                0 : map.PowerReport == "Power back" ? 1 : -1) :
                place == "Rec Room" ? 2 : place.StartsWith("Corridor") ? 3 : -1;
            var view = new Rect(x+face+4,y,width-face-4,face);
            if (panel >= 0) CrisisStill(view,panel);
            else
            {
                Box(view.x,y,view.width,face,Slate);
                CrewPortrait(new Rect(view.center.x-face/2,y,face,face),"macready");
            }
            CrewPortrait(new Rect(x,y,face,face),scene.Subject);
            Box(x,y+face-24,face,24,Ink);
            Label(new Rect(x,y+face-24,face,24),CrewName(scene.Subject),17,Gold,true);
            Box(view.x,y+face-24,view.width,24,Ink);
            Label(new Rect(view.x,y+face-24,view.width,24),place.ToUpperInvariant(),15,Copy,true);
            if (scene.Tied)
            {
                Box(x,y,54,23,Gold);
                Label(new Rect(x,y,54,23),"TIED",15,Ink,true);
            }
            if (watch.Frame.Actions.Count == 0) return false;
            if (!scene.Tied && !watch.Investigation.InReach(scene.Subject) &&
                !watch.Investigation.InSight(scene.Subject) && scene.Threat != scene.Subject)
            {
                Box(x,y,78,23,Ink);
                Label(new Rect(x,y,78,23),"ON FILE",15,Muted,true);
            }
            Box(view.xMax-84,y,84,24,Ink);
            Label(new Rect(view.xMax-84,y,84,24),"Crew [I]",15,Mint,true);
            if (!PortraitButton(new Rect(x,y,width,face))) return false;
            LeaveRopes();
            return true;
        }

        bool RopesReceipt(Rect box,Perception item,int number)
        {
            float x = box.x+12, y = box.y+3, width = box.width-24;
            Box(box.x,box.y,box.width,box.height,Ink);
            if (item == null)
            {
                Caption(new Rect(x,y,width,box.height-6),number == 1 ?
                    "Nothing on file yet." : "Check the crew file for other accounts. Reading takes no time.");
                return false;
            }
            Box(box.x,box.y,3,box.height,number == 1 ? Gold : Edge);
            string when = item.Occurred == item.Observed ? $"T{item.Observed:00}" :
                $"T{item.Occurred:00}  Noted T{item.Observed:00}";
            Label(new Rect(x,y,width-48,23),$"{item.Source}  /  {when}",15,number == 1 ? Gold : Mint);
            Label(new Rect(x+width-44,y,44,23),$"[{number}]",15,Muted,true);
            string text = item.Caption;
            if (text.StartsWith(item.Source+": \"",System.StringComparison.Ordinal)) text = text.Substring(item.Source.Length+2);
            Caption(new Rect(x,y+24,width,box.height-32),text);
            if (!PortraitButton(box)) return false;
            RopesNote(item);
            return true;
        }

        string RopesPrompt(out string heading)
        {
            var scene = watch.Ropes;
            var map = watch.Map;
            string name = CrewName(scene.Subject);
            if (watch.Frame.Actions.Count == 0)
            {
                if (scene.Reviewing)
                {
                    heading = "Before you acted";
                    return "These notes show what you knew before the last turn. The watch has ended.";
                }
                heading = scene.LastAction == "RELEASE:"+scene.Subject ? $"You freed {name}." :
                    scene.LastAction == "WAIT" ? "You waited." : "Watch ended";
                return map.Outcome ?? map.Notice?.Caption ?? "Read the final reports in the journal.";
            }
            if (scene.Threat != null)
            {
                heading = CrewName(scene.Threat)+" is loose.";
                if (scene.Quiet) return "Nothing stands out from that look. You still have a fight on your hands.";
                if (scene.Subject == scene.Threat) return "Fight back or get out. Open the map to plan a way through.";
                if (scene.Tied && map.Signal != null)
                    return $"A flight is coming. Do you trust {name} to fight beside you? Check the dates.";
                return scene.Tied ? $"Fight alone or free {name} to help. You may only get one chance." :
                    "Fight back or open the map to get out of here.";
            }
            if (map.Offer("REPAIR_GENERATOR") >= 0)
            {
                heading = scene.Cold ? "Severe cold" : "Power’s out.";
                if (scene.Quiet) return "Nothing stands out. The generator is still down. Try the starter?";
                if (!scene.Tied) return "The engine is still silent. You can try the starter yourself.";
                if (scene.Cold) return $"The cold is killing us. Try the starter now or cut {name} loose.";
                if (scene.BreathChanged)
                {
                    heading = "His breath changed.";
                    return "Read both observations. Do you still want him at the starter?";
                }
                if (scene.LastBreath != null && watch.Turn-scene.LastBreath.Observed >= 2)
                    return $"A few turns have passed. Look at {name} again or put him to work?";
                if (scene.LastBreath != null)
                    return "Wait and look again, or give him a chance at the starter?";
                return $"Try the starter yourself or free {name}. Watch his breath in the cold.";
            }
            if (scene.Quiet)
            {
                heading = "Nothing stands out.";
                return "A look only tells you what you saw at the time. Your earlier notes are still here.";
            }
            if (map.Signal != null)
            {
                heading = "McMurdo answered.";
                return scene.Tied ? $"The flight is on its way. Will you let {name} go before it lands?" :
                    "The flight is on its way. Keep watch over the crew until it arrives.";
            }
            if (map.PowerReport == "Power back" && map.Located && map.Here.Place == "Generator")
            {
                heading = "Power restored";
                return scene.Tied ? $"The generator is running. What will you do with {name}?" :
                    "The generator is running. Check on the crew or head for the radio room.";
            }
            heading = scene.Tied ? $"Trust {name}?" : "On watch";
            return scene.Tied ? "Check the reports before you cut the ropes. He could act as soon as his hands are free." :
                "Open the crew file to follow up or use the map to move on.";
        }

        void RopesPanel(float x,float y,float width,float height)
        {
            var scene = watch.Ropes;
            bool ended = watch.Frame.Actions.Count == 0;
            float half = (width-8)/2;
            Box(x-18,y,width+36,height,Ink);
            string prompt = RopesPrompt(out string heading);
            float start = y+height-(watch.CutLoose ? 265 : 212);
            Label(new Rect(x,y+4,width,36),heading,23,Gold);
            Caption(new Rect(x,y+43,width,start-y-76),prompt);
            Label(new Rect(x,start-32,width,27),ended ? "Open a note to read the original." :
                watch.CanStandBy ? "V waits up to 3 turns or until news." :
                "Reading is free. Acting takes a turn.",15,Muted,true);

            Rect Slot(int col,int row) => new Rect(x+col*(half+8),start+row*52,half,46);
            bool Act(int col,int row,KeyCode key,string label,string badge,bool risk = false)
            {
                int offer = RopesOffer(key);
                if (offer < 0 || !Key(Slot(col,row),label,badge,warning:risk)) return false;
                ChooseWatchAction(offer);
                return true;
            }

            if (!ended)
            {
                if (CanPlanRadio && Key(new Rect(x,start,width,46),"Plan route to Radio Room","P"))
                { PlanRadio(); return; }
                if (Act(0,0,KeyCode.U,"Untie","U",true)) return;
                if (scene.Threat != null)
                {
                    if (Act(1,0,KeyCode.X,"Fight "+CrewName(scene.Threat),"X",true)) return;
                    if (!scene.Tied && Act(0,0,KeyCode.F,"Starter","F")) return;
                }
                else if (Act(1,0,KeyCode.F,"Starter","F")) return;
                if (Act(0,1,KeyCode.O,"Observe","O") || Act(1,1,KeyCode.Q,"Question","Q")) return;
                int test = RopesOffer(KeyCode.B);
                if (test >= 0 && Act(0,2,KeyCode.B,watch.SampleInProgress ?
                    ActionLabel(watch.Frame.Actions[test]) : "Test","B")) return;
                if (Act(1,2,KeyCode.Period,"Wait",".")) return;
                if (watch.CanStandBy)
                {
                    if (Key(Slot(0,3),"Stand by","V")) { watch.StandBy(); return; }
                }
                else if (scene.Tied && scene.Threat != null && RopesOffer(KeyCode.F) >= 0)
                {
                    if (Act(0,3,KeyCode.F,"Starter","F")) return;
                }
                else if (Key(Slot(0,3),"Crew","I")) { LeaveRopes(); return; }
                if (Key(Slot(1,3),"Map","M")) { LeaveRopes(true); return; }
            }
            else
            {
                if (scene.CanReview && Key(new Rect(x,start,width,46),
                    scene.Reviewing ? "Return to final reports" : "Before the last turn","E"))
                { scene.ToggleReview(); return; }
                if (Key(new Rect(x,start+52,width,46),"Read Field Notes","J")) { OpenJournal(); return; }
                if (Key(new Rect(x,start+104,width,46),"Leave scene  [Esc]")) { LeaveRopes(); return; }
            }
            if (!watch.CutLoose) return;
            if (Key(Slot(0,4),"Retry","R")) { Restart(); return; }
            if (Key(Slot(1,4),"Next","N")) NextCrisis();
        }
    }
}
