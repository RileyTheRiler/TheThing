using System;
using System.Linq;
using Rose.Presentation;
using Rose.Public;

namespace Rose.Shell
{
    sealed partial class LiveWatch
    {
        // Consent covers one walk or one wait on this exact watch. Neither
        // order is saved. Waiting uses no route and can only submit WAIT.
        Frame approved;
        int[] course;
        int step;
        public bool Advancing => approved != null;
        public bool Walking => Advancing && course != null;
        public bool WaitingForNews => Advancing && course == null;
        public bool CanWaitForNews => Mapping && !Advancing && !Investigating && !Facing && !Calling && !Deciding &&
            Encounter == null && !Map.Plan.Open && !SampleInProgress && Map.CanListen;
        public string WalkNote { get; private set; }
        public string WalkContact { get; private set; }
        public string WalkAction { get; private set; }
        public bool SampleInProgress => Map.Offer("BLOOD_TEST_HEAT") >= 0 || Map.Offer("BLOOD_TEST_APPLY") >= 0;
        public bool PlanningCall => RadioRun && Map.Signal == null && Map.Plan.Destination == StationPlan.Radio;
        public bool TightCall => PlanningCall && Map.Plan.Steps > 0 && SpareTurns(Map.Plan.Steps) == 0;
        // Count the turn spent transmitting as well as the estimated walking time.
        long SpareTurns(int steps) => CallBy-Turn-steps-1;

        public void StopWalk(string note = null, string contact = null, string action = null)
        {
            approved = null;
            course = null;
            WalkNote = note;
            WalkContact = contact;
            WalkAction = action;
        }

        public bool WaitForNews()
        {
            if (!CanWaitForNews) return false;
            StopWalk();
            approved = Frame;
            return true;
        }

        public void AdvanceWait()
        {
            if (!WaitingForNews) return;
            var before = approved;
            approved = null;
            if (Frame != before || !CanWaitForNews || !Submit(Map.Offer("WAIT"))) return;
            var after = Frame;
            if (CanWaitForNews && before.Events.Count == after.Events.Count &&
                before.Actions.SequenceEqual(after.Actions) && before.Objects.SequenceEqual(after.Objects) &&
                before.Route.SequenceEqual(after.Route)) approved = after;
        }

        public bool StartWalk(bool continuous)
        {
            var plan = Map.Plan;
            if (Advancing || !Mapping || Investigating || Calling || Encounter != null || !plan.Open || plan.Steps < 1 ||
                (continuous && SampleInProgress)) return false;
            course = new int[plan.Steps+1];
            for (int i=0; i<course.Length; i++) course[i] = plan.Tile(i);
            step = 0;
            approved = Frame;
            bool moved = AdvanceWalk();
            if (Walking && !continuous) StopWalk();
            return moved;
        }

        public bool AdvanceWalk()
        {
            if (!Walking) return false;
            var plan = Map.Plan;
            var before = approved;
            approved = null;
            if (!Mapping || Investigating || Calling || !plan.Open || Frame != before ||
                plan.Steps < 1 || plan.Steps != course.Length-1-step || plan.Tile(0) != course[step] ||
                plan.Tile(1) != course[step+1] || plan.Tile(plan.Steps) != course[course.Length-1])
            {
                StopWalk("Route changed");
                return false;
            }
            int index = Map.Offer(plan.Next);
            if (index < 0 || index >= before.Actions.Count || before.Actions[index] != plan.Next || !Submit(index))
            {
                StopWalk("Way blocked");
                return false;
            }

            step++;
            var after = Frame;
            string contact = after.Objects.FirstOrDefault(id => id != "macready" && !before.Objects.Contains(id));
            string question = after.Actions.FirstOrDefault(action =>
                action.StartsWith("INTERROGATE:", StringComparison.Ordinal) && !before.Actions.Contains(action));
            // A normal step produces just one public receipt. Never run past an
            // additional discovery, new person or newly available station task.
            if (!plan.Open || plan.Arrived) StopWalk();
            else if (plan.Steps < 1 || plan.Tile(0) != course[step]) StopWalk("Route changed");
            else if (Encounter != null || after.Events.Count != before.Events.Count+1) StopWalk("New report");
            else if (question != null) StopWalk("Within reach", question.Substring("INTERROGATE:".Length));
            else if (contact != null) StopWalk("Crew in sight", contact);
            else if (after.Actions.FirstOrDefault(IsOpportunity) is string option) StopWalk(action:option);
            else if (RadioRun && Map.Signal == null && SpareTurns(0) == 0) StopWalk("Call window closing");
            else if (Map.Offer(plan.Next) < 0) StopWalk("Way blocked");
            else approved = after;
            return true;

            bool IsOpportunity(string action) => (action == "CALL_RESCUE" || action == "REPAIR_RADIO" || action == "FETCH_FUEL" ||
                action == "REPAIR_GENERATOR" || action == "REFUEL") && !before.Actions.Contains(action);
        }

        public string DoorEstimate(int number)
        {
            var door = Map.Plan.Door(number);
            string label = $"{door.Side}   {door.Steps}";
            if (!PlanningCall) return label;
            long spare = SpareTurns(door.Steps);
            return label + "\n" + (spare < 0 ? "Too late" : spare == 0 ? "Just fits" : $"{spare} spare");
        }

        public string WalkingEstimate()
        {
            var plan = Map.Plan;
            if (plan.Arrived) return "You are here";
            if (plan.Steps < 1 || Map.Offer(plan.Next) < 0) return "Way blocked";
            if (PlanningCall)
            {
                long spare = SpareTurns(plan.Steps);
                if (Turn >= CallBy) return "Call window closed";
                if (spare < 0) return "Too late on foot";
                if (spare == 0) return "Call on arrival";
                return spare == 1 ? "Time for one more action" : $"Time for {spare} more actions";
            }
            return plan.Steps == 1 ? "One step away" : $"Arrive around T{Turn+plan.Steps:00}";
        }
    }
}
