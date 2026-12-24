using System;
using System.Linq;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        const int Rows = 7;
        int FirstAction => Math.Max(focus, 0) / Rows * Rows;

        static uint WatchSeed() => BitConverter.ToUInt32(Guid.NewGuid().ToByteArray(), 0);

        bool ChooseWatchAction(int index)
        {
            var offers = watch.Frame.Actions;
            if (Controls.Paused || !watch.Submit(index)) return false;
            ResetWatchFocus();
            mapFeedback = StepFeedback(offers[index]);
            return true;
        }

        void WatchKeys()
        {
            if (Controls.Paused)
            {
                if (!confirm && Input.GetKeyDown(KeyCode.K)) { SwitchCrisis(); return; }
                if (!confirm && watch.CutLoose) { CrisisPauseKeys(); return; }
                if (Input.GetKeyDown(KeyCode.R)) Restart();
                else if (!confirm && Input.GetKeyDown(KeyCode.L)) large = !large;
                else if (!confirm && Input.GetKeyDown(KeyCode.V)) SwitchThinIce();
                else if (!confirm && Input.GetKeyDown(KeyCode.H)) SwitchHearing();
                else if (!confirm && Input.GetKeyDown(KeyCode.N))
                {
                    if (watch.CrewCase) OtherCase();
                    else ToggleInterruptions();
                }
                else if (!confirm && Input.GetKeyDown(KeyCode.T)) SwitchDrill(false);
                else if (!confirm && Input.GetKeyDown(KeyCode.B)) SwitchDrill(true);
                return;
            }
            if (watch.Deciding)
            {
                if (Input.GetKeyDown(KeyCode.Y)) CommitDecision();
                return;
            }
            if (watch.Facing) { RopesKeys(); return; }
            if (watch.Calling)
            {
                if (Input.GetKeyDown(KeyCode.Y)) Transmit();
                return;
            }
            if (watch.Advancing) { WalkingKeys(); return; }
            if (watch.Encounter != null) { EncounterKeys(); return; }
            if (Input.GetKeyDown(KeyCode.P)) { TogglePlan(); return; }
            if (Input.GetKeyDown(KeyCode.M)) { ToggleMap(); return; }
            if (Input.GetKeyDown(KeyCode.I)) { ToggleInvestigation(); return; }
            if (watch.Living && watch.Investigating) { CrewKeys(); return; }
            if (watch.Investigating) { InvestigationKeys(); return; }
            if (watch.Mapping) { MapKeys(); return; }
            if (watch.Map.Ending != null)
            {
                if (Input.GetKeyDown(KeyCode.R)) Restart();
                else EndingKeys(watch.Map.Ending);
                return;
            }
            int count = watch.Frame.Actions.Count;
            if (count == 0) return;
            if (WalkKey(false)) return;
            if (Input.GetKeyDown(KeyCode.Tab) || Input.GetKeyDown(KeyCode.DownArrow)) focus = (focus+1) % count;
            else if (Input.GetKeyDown(KeyCode.UpArrow)) focus = focus <= 0 ? count-1 : focus-1;
            else if (Input.GetKeyDown(KeyCode.LeftArrow) && FirstAction > 0) focus = FirstAction-Rows;
            else if (Input.GetKeyDown(KeyCode.RightArrow) && FirstAction+Rows < count) focus = FirstAction+Rows;
            else if (Input.GetKeyDown(KeyCode.Return) || Input.GetKeyDown(KeyCode.E)) ChooseWatchAction(focus);
            else for (int i=0; i<Rows && FirstAction+i<count; i++)
                if (Input.GetKeyDown(KeyCode.Alpha1+i) || Input.GetKeyDown(KeyCode.Keypad1+i))
                {
                    ChooseWatchAction(FirstAction+i);
                    return;
                }
        }

        static string Title(string word) => char.ToUpperInvariant(word[0])+word.Substring(1);
        static string CrewName(string id) => id == "macready" ? "MacReady" : Title(id);

        // Labels are for display only. The original offer at this index goes to Prepare.
        static string ActionLabel(string action, bool compact = false)
        {
            string gap = compact ? "\n" : " ";
            int colon = action.IndexOf(':');
            string verb = colon < 0 ? action : action.Substring(0,colon);
            string target = colon < 0 ? "" : action.Substring(colon+1);
            switch (verb)
            {
                case "OBSERVE": return "Observe " + CrewName(target);
                case "INTERROGATE": return "Question " + CrewName(target);
                case "ACCUSE": return "Accuse " + CrewName(target);
                case "RELEASE": return "Untie " + CrewName(target);
                case "ATTACK": return "Attack " + CrewName(target);
                case "BLOOD_TEST_START": return "Test " + CrewName(target);
                case "BLOOD_TEST_HEAT": return "Heat wire";
                case "BLOOD_TEST_APPLY": return "Apply wire";
                case "CALL_RESCUE": return "Call" + gap + "McMurdo";
                case "REPAIR_RADIO": return "Repair" + gap + "radio";
                case "REPAIR_GENERATOR": return "Restart" + gap + "generator";
                case "FETCH_FUEL": return "Pick up" + gap + "fuel drum";
                case "REFUEL": return "Refuel" + gap + "generator";
                case "VENT_MOVE": return "Vent to" + gap + Rose.Presentation.StationMap.VentLabel(target);
                case "MOVE": return "Move " + (target == "N" ? "north" : target == "S" ? "south" :
                    target == "E" ? "east" : target == "W" ? "west" : target);
                default: return Title(verb.ToLowerInvariant().Replace('_',' ')) +
                    (target.Length == 0 ? "" : " " + target.ToUpperInvariant().Replace('_',' '));
            }
        }

        void WatchBoard(float w, float h, bool tall)
        {
            bool paused = Controls.Paused;
            if (!paused && watch.Facing && !watch.Deciding) { RopesBoard(w,h,tall); return; }
            if (!paused && watch.Deciding) { DecisionBoard(w,h,tall); return; }
            if (!paused && watch.Encounter != null) { EncounterBoard(w,h,tall); return; }
            if (!paused && watch.Living && watch.Investigating) { CrewBoard(w,h,tall); return; }
            if (!paused && watch.Calling) { RadioDecision(w,h,tall); return; }
            if (!paused && watch.Mapping && !watch.Investigating) { MapBoard(w,h,tall); return; }
            if (!paused && !watch.Investigating && watch.Map.Ending != null)
            {
                EndingBoard(w,h,tall,watch.Map.Ending);
                return;
            }
            float m = paused && !tall ? 132 : 18;
            float span = w - 2*m - (tall || paused ? 0 : 390);
            bool investigating = !paused && watch.Investigating;
            float bottom = tall && !paused ? (investigating ? 438 : 390) : h;
            Box(0,0,w,h,Panel);
            if (paused && !confirm && !reviewing && CanTryCrisis)
            {
                if (Key(new Rect(m,4,span-124,44),"Cut Loose","K")) { SwitchCrisis(); return; }
            }
            else Label(new Rect(m,0,span-122,52),watch.CutLoose ? $"CUT LOOSE  /  {watch.Crisis}" : watch.Living ? CrewTitle :
                investigating ? "31  /  INVESTIGATE" : "31  /  CLASSIC WATCH",18,Mint);
            bool ended = watch.Frame.Actions.Count == 0;
            string state = paused ? "PAUSED" : ended ? "END" : watch.Drill ? "RUN" :
                watch.Practice ? "CASE" : watch.Guest ? "GUEST" : "LIVE";
            Box(m+span-118,12,118,28,Slate);
            Label(new Rect(m+span-118,12,118,28),$"T{watch.Turn:00}  {state}",15,Gold,true);
            Box(m,52,span,1,Edge);
            if (paused)
            {
                if (reviewing) JournalBoard(h,52,m,span);
                else if (watch.CutLoose) CrisisPause(h,m,span);
                else WatchPause(h,m,span);
                return;
            }

            if (investigating) InvestigationReport(m,span,bottom);
            else WatchReport(m,span,bottom,ended);
            string feedback = ended ? "Watch ended." : watch.Feedback ??
                (investigating ? "Reading costs no turns." : "Each action takes one turn.");
            if (!ended && watch.QuietTarget != null) feedback = CrewName(watch.QuietTarget) + "   /   " + feedback;
            else if (!ended && !investigating && watch.Response != null && watch.Response != watch.Frame.Events.Last())
                feedback += watch.Response == watch.Map.Signal ? "   More [J]" : "   Details [I]";
            string hint = watch.PracticeHint();
            Label(new Rect(m,bottom-104,span,42),hint ?? feedback,17,hint == null ? Copy : Gold,true);
            float half = (span-10)/2;
            if (Key(new Rect(m,bottom-58,half,45),$"Journal [J]  {journal.Count}")) OpenJournal();
            if (Key(new Rect(m+half+10,bottom-58,half,45),"Pause [Space]")) Toggle();
            float y = tall ? bottom : 0;
            if (investigating) InvestigationChoices(w-372,y,354,h-y);
            else WatchChoices(w-372,y,354,h-y);
        }

        void WatchReport(float m,float span,float bottom,bool ended)
        {
            var frame = watch.Frame;
            Label(new Rect(m,53,span,24),"IN SIGHT",15,Muted);
            Caption(new Rect(m,77,span,52),string.Join(", ",frame.Objects.Select(CrewName)));
            Box(m,132,span,bottom-238,Ink);
            if (frame.Events.Count == 0)
                Label(new Rect(m+10,132,span-20,bottom-238),"No reports yet.",18,Muted);
            else
            {
                // Keep the result of a deliberate action in view through later station reports.
                // The closing report always takes precedence.
                var response = ended ? null : watch.Response;
                var item = response ?? frame.Events[frame.Events.Count-1];
                string kind = response == null ? "Latest" : "Result";
                Label(new Rect(m+10,132,span-20,28),$"{kind}   /   {item.Source}   T{item.Observed:00}",16,Gold);
                Caption(new Rect(m+10,160,span-20,bottom-270),ended && watch.Living ? watch.Map.Outcome ?? item.Caption : item.Caption);
            }
        }

        void WatchChoices(float x,float y,float width,float height)
        {
            var choices = watch.Frame.Actions;
            int first = FirstAction;
            Box(x-18,y,width+36,height,Ink);
            if (Key(new Rect(x,y+4,width-186,44),"Map","M")) { ToggleMap(); return; }
            if (Key(new Rect(x+width-178,y+4,178,44),"Investigate","I"))
            {
                ToggleInvestigation();
                return;
            }
            if (choices.Count == 0)
            {
                Caption(new Rect(x,y+60,width,140),"Review the journal or pause to start a new watch.");
                return;
            }
            float step = (height-108)/Rows;
            for (int row=0; row<Rows && first+row<choices.Count; row++)
            {
                int index = first+row;
                if (Key(new Rect(x,y+52+step*row,width,step-5),ActionLabel(choices[index]),(row+1).ToString(),focus == index))
                {
                    ChooseWatchAction(index);
                    return;
                }
            }
            if (choices.Count <= Rows) return;
            float foot = y+height-54;
            if (Key(new Rect(x,foot,118,44),"< Prev",disabled:first == 0)) focus = first-Rows;
            Label(new Rect(x+118,foot,width-236,44),$"{first/Rows+1} / {(choices.Count+Rows-1)/Rows}",16,Muted,true);
            if (Key(new Rect(x+width-118,foot,118,44),"Next >",disabled:first+Rows >= choices.Count)) focus = first+Rows;
        }

        void WatchPause(float h,float m,float span)
        {
            string instructions = watch.Guest ? "Guest watch. Your previous save is protected. Progress here is temporary." :
                "Press P to pick a room. G walks until news or arrival. WASD moves one step. Both drills are temporary. Your watch waits here.";
            if (watch.Practice) instructions = "Practice case. Check two accounts of the same shift. You can try another path at any time. Nothing is saved.";
            if (watch.RadioRun) instructions = "Radio Run. Reach the Radio Room and decide by turn 10. A call takes one turn. Your goal is survival. This run is temporary.";
            if (watch.Blackout) instructions = "Blackout. Take fuel from Storage to the Generator. Restart it if the power goes out. A failed attempt takes a turn. Nothing is saved.";
            if (watch.Living) instructions = "The crew investigate and accuse each other. Alerts bring an encounter to you. Turn them off to read the reports later in your journal." +
                (watch.Guest ? " This watch is temporary." : "");
            if (watch.Hearing) instructions = "The Chair. You joined mid-shift. Compare accounts before acting. Switch cases to try the other hearing. Both are temporary.";
            if (watch.ThinIce) instructions = watch.SecondCase ?
                "Garry saw you come through the vent. Find out what he has to say or risk an accusation. Switch cases to go back to Childs and Palmer." :
                "You came out of a vent near the Generator. Compare both accounts. Switch cases to face Garry. Both cases are temporary.";
            if (confirm) instructions = "Replace this watch and its journal? Press Esc to keep it.";
            Caption(new Rect(m,60,span,h-395),instructions);
            if (confirm)
            {
                if (Key(new Rect(m,h-112,span,46),"Replace watch","R",warning:true)) Restart();
                if (Key(new Rect(m,h-58,span,45),"Keep watch  [Esc]")) confirm = false;
                return;
            }
            float half = (span-10)/2;
            if (watch.CrewCase)
            {
                if (Key(new Rect(m,h-324,span,46),"Switch cases","N")) { OtherCase(); return; }
                if (heldWatch != null && Key(new Rect(m,h-271,span,46),"Leave cases and return",watch.ThinIce ? "V" : "H"))
                { SwitchCrewCase(watch.ThinIce); return; }
            }
            else if (!watch.Drill)
            {
                if (Key(new Rect(m,h-324,half,46),"The Chair","H")) { SwitchHearing(); return; }
                if (Key(new Rect(m+half+10,h-324,half,46),"Thin Ice","V")) { SwitchThinIce(); return; }
                if (Key(new Rect(m,h-271,half,46),"Radio Run","T")) { SwitchDrill(false); return; }
                if (Key(new Rect(m+half+10,h-271,half,46),"Blackout","B")) { SwitchDrill(true); return; }
            }
            else if (heldWatch != null && Key(new Rect(m,h-271,span,46),"Leave run and return to watch",watch.Blackout ? "B" : "T"))
            {
                SwitchDrill(watch.Blackout);
                return;
            }
            if (Key(new Rect(m,h-218,span,46),large ? "Text   Large" : "Text   Standard","L")) large = !large;
            bool alerts = watch.Living && !watch.CrewCase;
            if (Key(new Rect(m,h-165,alerts ? half : span,46),"Journal","J")) { OpenJournal(); return; }
            if (alerts && Key(new Rect(m+half+10,h-165,half,46),watch.Interruptions ? "Alerts on" : "Alerts off","N"))
                ToggleInterruptions();
            if (Key(new Rect(m,h-112,span,46),watch.Drill ? "Restart run" :
                watch.Practice || watch.CrewCase ? "Restart case" : "New watch","R")) Restart();
            if (Key(new Rect(m,h-58,span,45),"Resume [Space]")) Toggle();
        }
    }
}
