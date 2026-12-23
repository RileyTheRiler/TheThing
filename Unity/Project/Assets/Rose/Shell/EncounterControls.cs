using Rose.Public;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        void ToggleInterruptions()
        {
            if (!watch.Living || watch.CrewCase) return;
            watch.Interruptions = !watch.Interruptions;
            if (!watch.Interruptions) watch.LeaveEncounter();
        }

        void EncounterNote(Perception item)
        {
            var events = watch.Frame.Events;
            for (int i=0; i<events.Count; i++)
            {
                if (events[i].Number != item.Number) continue;
                journal.Select(i);
                OpenJournal();
                return;
            }
        }

        void EncounterFile()
        {
            var scene = watch.Encounter;
            watch.LeaveEncounter();
            watch.Investigating = true;
            watch.Record.Follow(scene.Lead,scene.Alongside);
            ResetWatchFocus();
        }

        void EncounterMap()
        {
            var preview = watch.Map.Preview;
            watch.LeaveEncounter();
            watch.Mapping = true;
            watch.Investigating = false;
            ResetWatchFocus();
            if (preview != null) OpenPlan(preview.Destination);
        }

        void EncounterPlan()
        {
            if (watch.CanPlotReport) watch.ToggleReportPlan();
            else EncounterMap();
        }

        void WalkToReport()
        {
            if (Controls.Paused || !watch.CanWalkToReport) return;
            EncounterMap();
            BeginWalk(true);
        }

        void EncounterKeys()
        {
            var scene = watch.Encounter;
            var file = watch.Investigation;
            var map = watch.Map;
            bool Hit(KeyCode key) => Input.GetKeyDown(key);
            if (Hit(KeyCode.Tab) || Hit(KeyCode.LeftArrow) || Hit(KeyCode.RightArrow))
            {
                if (scene.Second != null) file.Select(file.Subject == scene.First ? scene.Second : scene.First);
            }
            else if (Hit(KeyCode.E)) EncounterNote(scene.Lead);
            else if (Hit(KeyCode.R) && scene.Alongside != null) EncounterNote(scene.Alongside);
            else if (Hit(KeyCode.I)) EncounterFile();
            else if (Hit(KeyCode.M)) EncounterMap();
            else if (Hit(KeyCode.P)) EncounterPlan();
            else if (Hit(KeyCode.G)) WalkToReport();
            else if (Hit(KeyCode.Q)) ChooseWatchAction(file.Question);
            else if (Hit(KeyCode.O)) ChooseWatchAction(file.Observe);
            else if (Hit(KeyCode.X)) ChooseWatchAction(Confrontation());
            else if (Hit(KeyCode.B)) ChooseWatchAction(SampleAction());
            else if (Hit(KeyCode.U)) ChooseWatchAction(map.Offer("RELEASE:"+file.Subject));
            else if (Hit(KeyCode.C)) ChooseWatchAction(map.Offer("ACCUSE:"+file.Subject));
            else if (Hit(KeyCode.Period)) ChooseWatchAction(map.Offer("WAIT"));
        }
    }
}
