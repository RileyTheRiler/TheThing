using System.Linq;
using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        bool comparing;
        float walkDelay;
        const float WalkInterval = .32f;

        void ClosePlan()
        {
            watch.StopWalk();
            watch.Map.Plan.Close();
            comparing = false;
        }

        void BackFromPlan()
        {
            if (watch.Walking) watch.StopWalk("Stopped");
            else if (comparing) comparing = false;
            else ClosePlan();
        }

        void TogglePlan()
        {
            if (watch.Map.Plan.Open)
            {
                if (watch.Investigating) ToggleInvestigation();
                else ClosePlan();
                return;
            }
            var map = watch.Map;
            if (watch.Blackout && !map.HasDrum && map.Refuel == null) OpenPlan(StationPlan.Storage);
            else if (watch.Blackout || map.HasDrum || (!watch.RadioRun && map.PowerReport == "Power out"))
                OpenPlan(StationPlan.Generator);
            else OpenPlan(StationPlan.Radio);
        }

        void OpenPlan(int roomIndex)
        {
            if (Controls.Paused || watch.Calling || watch.Advancing || !watch.Map.Located ||
                watch.Frame.Actions.Count == 0) return;
            watch.Mapping = true;
            watch.Investigating = false;
            watch.StopWalk();
            watch.Map.Plan.Select(watch.Map,roomIndex);
            ResetWatchFocus();
        }

        void CycleRoom(int delta)
        {
            int count = StationPlan.Rooms.Count;
            OpenPlan((watch.Map.Plan.Destination+count+delta)%count);
        }

        void ChooseDoor(int number)
        {
            var plan = watch.Map.Plan;
            if (watch.Walking || !comparing || number < 0 || number >= plan.Count) return;
            plan.Choose(number);
            comparing = false;
            watch.StopWalk();
        }

        void BeginWalk(bool continuous)
        {
            if (Controls.Paused || comparing || !watch.StartWalk(continuous)) return;
            ResetWatchFocus();
            walkDelay = WalkInterval;
            CheckArrival();
        }

        void CheckArrival()
        {
            if (!watch.Map.Plan.Arrived) return;
            ClosePlan();
            mapFeedback = "Arrived";
        }

        void WalkingKeys()
        {
            // Leave mouse up to the button that received mouse down.
            if (Input.GetMouseButton(0) || Input.GetMouseButtonUp(0)) return;
            if (Input.anyKeyDown) watch.StopWalk("Stopped");
            else PaceWalk(Time.deltaTime);
        }

        // Pace already requested steps, never simulate elapsed time. A slow frame
        // cannot commit a batch, and a pause discards the rest of the order.
        void PaceWalk(float elapsedSeconds)
        {
            if (Controls.Paused || !watch.Advancing) return;
            walkDelay -= elapsedSeconds;
            if (walkDelay > 0) return;
            walkDelay = WalkInterval;
            if (watch.WaitingForNews)
            {
                var before = watch.Frame;
                watch.AdvanceWait();
                if (!watch.Advancing && watch.Frame != before)
                    mapFeedback = watch.Frame.Events.Count > before.Events.Count ? "News" :
                        !watch.Frame.Objects.SequenceEqual(before.Objects) ? "In sight" : "Choices";
                return;
            }
            watch.AdvanceWalk();
            CheckArrival();
        }

        void PlanKeys()
        {
            if (Input.GetKeyDown(KeyCode.LeftArrow)) CycleRoom(-1);
            else if (Input.GetKeyDown(KeyCode.RightArrow) || Input.GetKeyDown(KeyCode.Tab)) CycleRoom(1);
            else if (Input.GetKeyDown(KeyCode.V) && watch.Map.Plan.Count > 0) comparing = !comparing;
            else if (comparing)
            {
                for (int i=0; i<watch.Map.Plan.Count; i++)
                    if (Input.GetKeyDown(KeyCode.Alpha1+i) || Input.GetKeyDown(KeyCode.Keypad1+i))
                    {
                        ChooseDoor(i);
                        return;
                    }
            }
            else if (Input.GetKeyDown(KeyCode.G)) BeginWalk(true);
            else if (Input.GetKeyDown(KeyCode.E)) BeginWalk(false);
        }

        bool PickRoom(Rect area)
        {
            if (smoke || !watch.Map.Located || watch.Advancing || watch.Frame.Actions.Count == 0) return false;
            for (int i=0; i<StationPlan.Rooms.Count; i++)
            {
                var room = StationPlan.Rooms[i];
                float dx = area.width/StationPlan.Size, dy = area.height/StationPlan.Size;
                var target = new Rect(area.x+room.X*dx,area.y+room.Y*dy,room.Width*dx,room.Height*dy);
                if (!GUI.Button(target, GUIContent.none, GUIStyle.none)) continue;
                OpenPlan(i);
                return true;
            }
            return false;
        }

        void PlanBoard(float x,float y,float width,float height)
        {
            var map = watch.Map;
            var plan = map.Plan;
            var room = StationPlan.Rooms[plan.Destination];
            bool walking = watch.Walking;
            bool blocked = !plan.Arrived && (plan.Next == null || map.Offer(plan.Next) < 0);
            float foot = y+height-116;
            float half = (width-8)/2;
            Box(x-18,y,width+36,height,Ink);

            if (Key(new Rect(x,y+4,48,46),"<",disabled:walking)) { CycleRoom(-1); return; }
            if (Key(new Rect(x+width-48,y+4,48,46),">",disabled:walking)) { CycleRoom(1); return; }
            Label(new Rect(x+50,y+4,width-100,46),room.Name,20,Copy,true);
            Label(new Rect(x,y+54,width,38),watch.WalkingEstimate(),18,Gold,true);

            if (comparing && plan.Count > 0)
            {
                Label(new Rect(x,y+94,width,32),watch.PlanningCall ?
                    "DOOR   /   WALK   /   CALL WINDOW" : "ENTRANCE   /   WALKING TURNS",15,Mint,true);
                for (int i=0; i<plan.Count; i++)
                {
                    var button = new Rect(x+i%2*(half+8),y+132+i/2*56,half,50);
                    if (Key(button,watch.DoorEstimate(i),(i+1).ToString(),selected:i==plan.Selected))
                    {
                        ChooseDoor(i);
                        return;
                    }
                }
                Label(new Rect(x,y+246,width,foot-y-247),"Estimates assume a clear walk.\nPick a door to preview its route.",16,Muted,true);
                if (Key(new Rect(x,foot,width,48),"Keep current route  [Esc]")) comparing = false;
                if (Key(new Rect(x,foot+54,width,48),"Local actions","P")) ClosePlan();
                return;
            }

            if (plan.Count > 0)
            {
                var door = plan.Door(plan.Selected);
                Label(new Rect(x,y+96,half,46),"Via "+door.Side.ToLowerInvariant()+" door",16,Mint);
                if (Key(new Rect(x+half+8,y+96,half,46),"Routes [V]",disabled:walking))
                { comparing = true; return; }
            }
            else Label(new Rect(x,y+96,width,46),plan.Arrived ? "Select a different room or return to local actions." :
                "No walk marked on the plan.",16,Mint,true);

            TravelReport(x,y+151,width,foot-y-158,blocked);
            if (walking)
            {
                Label(new Rect(x,foot,width,48),"Walking   /   Esc to stop",17,Mint,true);
                if (Key(new Rect(x,foot+54,width,48),"Stop walking","G")) watch.StopWalk("Stopped");
                return;
            }
            if (Key(new Rect(x,foot,half,48),"Local","P")) { ClosePlan(); return; }
            if (Key(new Rect(x+half+8,foot,half,48),"Crew","I")) { ToggleInvestigation(); return; }
            if (plan.Arrived || blocked)
            {
                if (Key(new Rect(x,foot+54,width,48),"All actions","M")) ToggleMap();
                return;
            }
            float stepWidth = 150;
            if (Key(new Rect(x,foot+54,stepWidth,48),"One step","E")) { BeginWalk(false); return; }
            if (Key(new Rect(x+stepWidth+8,foot+54,width-stepWidth-8,48),"Walk","G",
                warning:true,disabled:watch.SampleInProgress)) BeginWalk(true);
        }

        void TravelReport(float x,float y,float width,float height,bool blocked)
        {
            var item = watch.Map.Notice;
            string heading = "ON FOOT";
            string report = "Walk until news, contact or arrival. Each step takes a turn. Esc stops the walk.";
            if (item != null && item.Observed == watch.Turn)
            {
                heading = $"T{item.Observed:00}   /   {item.Source}";
                report = item.Caption;
            }
            else if (watch.Map.Plan.Arrived)
            {
                heading = "AT DESTINATION";
                report = "Check local actions or look around. Reading the journal costs no turns.";
            }
            else if (watch.WalkContact != null)
            {
                heading = watch.WalkNote.ToUpperInvariant();
                string name = CrewName(watch.WalkContact);
                if (watch.Map.Offer("INTERROGATE:"+watch.WalkContact) < 0)
                    report = $"{name} is in sight. Open Crew to check the file, or keep walking.";
                else report = watch.TightCall ?
                    $"You can question {name} in Crew. If you do, this walk will miss the call." :
                    $"You can question {name} here. Open Crew to talk, or keep walking.";
            }
            else if (watch.WalkAction != null)
            {
                heading = "NEW LOCAL ACTION";
                report = $"Open Local to choose “{ActionLabel(watch.WalkAction)}” or keep walking.";
            }
            else if (watch.Walking) heading = "EN ROUTE";
            else if (watch.WalkNote != null) heading = watch.WalkNote.ToUpperInvariant();
            if (blocked)
            {
                heading = "WALK STOPPED";
                report = "The next step is unavailable. Check local doors or try another entrance.";
            }
            else if (watch.SampleInProgress && !watch.Map.Plan.Arrived)
            {
                heading = "SAMPLE IN PROGRESS";
                report = "Moving away may abandon the test. Return to actions or move one step at a time.";
            }
            Box(x,y,width,1,Edge);
            Label(new Rect(x,y+3,width,28),heading,15,Mint);
            Caption(new Rect(x,y+32,width,height-32),report);
        }
    }
}
