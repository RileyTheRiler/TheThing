using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        bool EndingKeys(WatchEnding ending)
        {
            if (Input.GetKeyDown(KeyCode.Alpha1) || Input.GetKeyDown(KeyCode.Keypad1)) OpenReceipt(ending.First);
            else if (Input.GetKeyDown(KeyCode.Alpha1+1) || Input.GetKeyDown(KeyCode.Keypad1+1)) OpenReceipt(ending.Second);
            else return false;
            return true;
        }

        // Reading the report, its original entries or the final map never submits
        // a command. Starting over still uses the normal replacement confirmation.
        void EndingBoard(float w, float h, bool tall, WatchEnding ending)
        {
            bool alien = night != null;
            float left = tall ? w : 464;
            float foot = tall ? 412 : h;
            float width = left-36;
            Box(0,0,left,foot,Panel);
            Box(18,9,4,30,Gold);
            Label(new Rect(30,0,width-108,48),alien ? "PALMER  /  NIGHT OVER" : "MACREADY  /  WATCH OVER",16,Mint);
            Label(new Rect(left-110,0,92,48),$"TURN {night?.Turn ?? watch.Turn}",16,Gold,true);

            float edge = tall ? 214 : 278;
            DrawStill(new Rect(18,48,width,edge-48),(int)ending.Still,ref endingArt,"last-watch");
            Box(18,edge,width,2,Gold);
            Label(new Rect(18,edge+3,width,44),ending.Title,large ? 30 : 27,Gold,false,true);
            float divider = foot-(tall ? 85 : 103);
            Caption(new Rect(18,edge+46,width,divider-edge-49),ending.Outcome);
            Box(18,divider,width,1,Edge);
            Label(new Rect(18,divider+2,width,22),"NEXT TIME",14,Mint);
            Caption(new Rect(18,divider+24,width,foot-divider-29),ending.Next);

            float x = tall ? 18 : left+18, top = tall ? foot+2 : 0;
            float span = w-x-18, half = (span-8)/2;
            Label(new Rect(x,top,span-128,54),"FIELD NOTES",18,Mint);
            if (Key(new Rect(x+span-124,top+5,124,44),$"All {journal.Count} [J]")) { OpenJournal(); return; }
            float bottom = h-116;
            float notes = bottom-top-62;
            if (ending.First == null)
                Caption(new Rect(x,top+54,span,notes),"No earlier reports. Open the journal for the closing entry.");
            else
            {
                float row = ending.Second == null ? notes : (notes-8)/2;
                if (FieldReceipt(new Rect(x,top+54,span,row),ending.First,1)) return;
                if (ending.Second != null && FieldReceipt(new Rect(x,top+62+row,span,row),ending.Second,2)) return;
            }

            Rect Slot(int col,int row) => new Rect(x+col*(half+8),bottom+row*54,half,48);
            if (Key(Slot(0,0),"Map","M"))
            {
                if (alien) night.Show(NightPage.FinalMap);
                else ToggleMap();
                return;
            }
            if (Key(Slot(1,0),alien ? "Case file" : "Crew",alien ? "C" : "I"))
            {
                if (alien) night.Show(NightPage.Case);
                else ToggleInvestigation();
                return;
            }
            if (Key(Slot(0,1),"Pause [Space]")) { Pause(); return; }
            bool retry = !alien && (watch.Practice || watch.Drill || watch.CrewCase || watch.CutLoose);
            if (Key(Slot(1,1),retry ? "Retry" : alien ? "New night" : "New watch","R",selected:true)) Restart();
        }
    }
}
