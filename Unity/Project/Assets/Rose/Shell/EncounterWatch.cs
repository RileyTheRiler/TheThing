using System.Linq;
using Rose.Presentation;
using Rose.Public;
using Rose.Simulation;

namespace Rose.Shell
{
    sealed partial class LiveWatch
    {
        public bool ThinIce { get; private set; }
        public bool CrewCase => ThinIce || Hearing;
        public CrewEncounter Encounter { get; private set; }
        public bool Interruptions { get; set; } = true;
        public bool CanPlotReport => Encounter?.ReportedRoom >= 0 && Map.Located;
        public bool CanWalkToReport => Map.Preview?.Steps > 0 && Map.Offer(Map.Preview.Next) >= 0 && !SampleInProgress;

        // Looking at the scene of an incident must not replace an interrupted walk.
        public void ToggleReportPlan()
        {
            if (Map.Preview != null) Map.ClosePreview();
            else if (CanPlotReport) Map.PreviewRoom(Encounter.ReportedRoom);
        }

        public void BackFromEncounter()
        {
            if (Map.Preview != null) Map.ClosePreview();
            else LeaveEncounter();
        }

        // Join a guest watch just after a vent trip. The witnesses, their
        // accounts and whether they stick around all come from the session.
        public static LiveWatch ThinIceCase(bool second = false)
        {
            var session = ClassicSession.WithLivingCrew(second ? 94u : 77u);
            ISession source = session;
            var trip = second ? new[] { "MOVE:S", "VENT_MOVE:v_cw", "VENT_MOVE:v_cc" } :
                new[] { "MOVE:S", "VENT_MOVE:v_ce_in", "VENT_MOVE:v_se_in" };
            int start = 0;
            foreach (string action in Enumerable.Repeat("WAIT",second ? 1 : 6).Concat(trip))
            {
                var before = source.Read();
                start = before.Events.Count;
                if (!before.Actions.Contains(action) || !source.TrySubmit(session.Prepare(action),out _)) break;
            }
            var watch = new LiveWatch(session,null) { ThinIce = true, SecondCase = second };
            watch.UpdateEncounter(start);
            return watch;
        }

        // Reopening a saved watch never replays an interruption. Only new
        // receipts can begin an exchange. Leaving it is free.
        public void LeaveEncounter()
        {
            Map.ClosePreview();
            Encounter = null;
        }

        void UpdateEncounter(int start, string target = null)
        {
            // The ropes already show the reaction. A second encounter behind
            // that view would steal focus and intercept the next map command.
            if (!Living || Hearing || Facing || !Interruptions) return;
            var previous = Encounter;
            Encounter = CrewEncounter.Read(Frame,start,previous,Response);
            if (Encounter == null) return;
            // A different pair speaking up cannot take control of a test or
            // silently retarget the player's next question.
            if (target != null && !Encounter.Includes(target))
            {
                LeaveEncounter();
                return;
            }
            if (target != null) return;
            if (previous == null || !Encounter.Includes(Investigation.Subject))
                Investigation.Select(Encounter.First);
        }
    }
}
