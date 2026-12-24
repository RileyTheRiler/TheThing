using Rose.Presentation;
using Rose.Public;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        bool CanTryCrisis => heldWatch == null && !watch.CutLoose && !watch.CrewCase &&
            !watch.Practice && !watch.Drill;

        void SwitchCrisis()
        {
            if (!Controls.Paused || reviewing || confirm) return;
            if (watch.CutLoose)
            {
                if (heldWatch == null) return;
                watch = heldWatch;
                heldWatch = null;
            }
            else
            {
                if (!CanTryCrisis) return;
                var first = LiveWatch.CutLooseCase();
                heldWatch = watch;
                watch = first;
            }
            ResetWatchFocus();
            Toggle();
        }

        void NextCrisis()
        {
            if (!watch.CutLoose || reviewing || confirm || watch.Deciding) return;
            watch = watch.ChangeCrisis(false);
            ResetWatchFocus();
            if (Controls.Paused) Toggle();
        }

        void BackToRopes()
        {
            watch.Revisit();
            ResetWatchFocus();
            Toggle();
        }

        void CrisisPauseKeys()
        {
            if (Input.GetKeyDown(KeyCode.R)) Restart();
            else if (Input.GetKeyDown(KeyCode.L)) large = !large;
            else if (Input.GetKeyDown(KeyCode.N)) NextCrisis();
            else if (Input.GetKeyDown(KeyCode.I)) BackToRopes();
        }

        void FaceSelected()
        {
            if (watch.Face(watch.Investigation.Subject)) ResetWatchFocus();
        }

        void LeaveRopes(bool map = false)
        {
            watch.LeaveRopes();
            if (map)
            {
                watch.Investigating = false;
                watch.Mapping = true;
            }
            ResetWatchFocus();
        }

        bool CanPlanRadio => !watch.Ropes.Tied && watch.Ropes.Threat == null && watch.Map.Located &&
            watch.Map.Here.Place == "Generator" && watch.Map.PowerReport == "Power back" &&
            watch.Map.Signal == null && watch.Frame.Actions.Count != 0 && watch.Map.Offer("REPAIR_GENERATOR") < 0;

        void PlanRadio()
        {
            if (!CanPlanRadio) return;
            LeaveRopes(true);
            OpenPlan(StationPlan.Radio);
        }

        void OpenReceipt(Perception item)
        {
            if (item == null) return;
            var events = (night?.Frame ?? watch.Frame).Events;
            for (int i=0; i<events.Count; i++)
            {
                if (events[i] != item) continue;
                journal.Select(i);
                OpenJournal();
                return;
            }
        }

        // All buttons and shortcuts use the same live offer and the normal
        // confirmation path. A test never moves to a different person.
        int RopesOffer(KeyCode key)
        {
            var map = watch.Map;
            var scene = watch.Ropes;
            switch (key)
            {
                case KeyCode.U: return map.Offer("RELEASE:"+scene.Subject);
                case KeyCode.O: return map.Offer("OBSERVE:"+scene.Subject);
                case KeyCode.Q: return map.Offer("INTERROGATE:"+scene.Subject);
                case KeyCode.X: return scene.Threat == null ? -1 : map.Offer("ATTACK:"+scene.Threat);
                case KeyCode.B: return watch.Investigation.Subject == scene.Subject ? SampleAction() : -1;
                case KeyCode.F: return map.Offer("REPAIR_GENERATOR");
                case KeyCode.Period: return map.Offer("WAIT");
                default: return -1;
            }
        }

        static readonly KeyCode[] RopesActions = { KeyCode.U, KeyCode.O, KeyCode.Q, KeyCode.X, KeyCode.B,
            KeyCode.F, KeyCode.Period };

        void RopesKeys()
        {
            bool Hit(KeyCode key) => Input.GetKeyDown(key);
            if (Hit(KeyCode.I) && watch.Frame.Actions.Count > 0) LeaveRopes();
            else if (Hit(KeyCode.M) && watch.Frame.Actions.Count > 0) LeaveRopes(true);
            else if (Hit(KeyCode.P)) PlanRadio();
            else if (Hit(KeyCode.N)) NextCrisis();
            else if (Hit(KeyCode.R) && watch.CutLoose) Restart();
            else if (Hit(KeyCode.E)) watch.Ropes.ToggleReview();
            else if (Hit(KeyCode.Alpha1) || Hit(KeyCode.Keypad1)) OpenReceipt(watch.Ropes.Top);
            else if (Hit(KeyCode.Alpha1+1) || Hit(KeyCode.Keypad1+1)) OpenReceipt(watch.Ropes.Bottom);
            else if (Hit(KeyCode.V)) watch.StandBy();
            else foreach (var key in RopesActions)
                if (Hit(key)) { ChooseWatchAction(RopesOffer(key)); return; }
        }
    }
}
