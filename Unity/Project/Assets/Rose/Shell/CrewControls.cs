using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        LiveWatch otherCase;
        string CrewTitle => watch.Hearing ? (watch.SecondCase ? "THE CHAIR   /   2" : "THE CHAIR   /   1") : "LIVING CREW";

        void SwitchHearing()
        {
            if (!Controls.Paused || reviewing || confirm || watch.Drill) return;
            if (watch.Hearing)
            {
                if (heldWatch == null) return;
                watch = heldWatch;
                heldWatch = null;
            }
            else
            {
                heldWatch = watch;
                watch = LiveWatch.ChairCase();
            }
            otherCase = null;
            ResetWatchFocus();
            Toggle();
        }

        void OtherCase()
        {
            if (!Controls.Paused || reviewing || confirm || !watch.Hearing) return;
            var current = watch;
            watch = otherCase ?? LiveWatch.ChairCase(!current.SecondCase);
            otherCase = current;
            ResetWatchFocus();
            Toggle();
        }

        void CommitDecision()
        {
            if (!Controls.Paused && watch.ConfirmDecision()) ResetWatchFocus();
        }

        string OtherSpeaker()
        {
            string id = watch.Record.Other;
            var file = watch.Investigation;
            for (int i=0; i<file.CrewCount; i++)
                if (file.NameAt(i) == id) return id;
            return null;
        }

        void FollowSpeaker()
        {
            string id = OtherSpeaker();
            if (id == null) return;
            var statement = watch.Record.Current;
            var companion = watch.Record.Alongside;
            watch.Investigation.Select(id);
            watch.Record.Follow(statement, companion);
        }

        // A sample stays with the person named in its public receipt. Looking at
        // a different file must never silently perform work on the first person.
        int SampleAction()
        {
            var map = watch.Map;
            var id = watch.Investigation.Subject;
            int heat = map.Offer("BLOOD_TEST_HEAT");
            int apply = map.Offer("BLOOD_TEST_APPLY");
            if (heat < 0 && apply < 0) return map.Offer("BLOOD_TEST_START:"+id);
            if (id == null || id != CrewRecord.Sample(watch.Frame)) return -1;
            return heat >= 0 ? heat : apply;
        }

        // A confrontation can continue after ordinary observation stops being
        // offered. Keep a distinct key so a repeated look can never be an attack.
        int Confrontation()
        {
            var file = watch.Investigation;
            return file.Observe >= 0 ? -1 : watch.Map.Offer("ATTACK:"+file.Subject);
        }

        void ToggleHistory()
        {
            watch.ReadingHistory = !watch.ReadingHistory;
            if (watch.ReadingHistory) watch.History.Latest();
        }

        void HistoryNote()
        {
            var moment = watch.History.Current;
            if (!moment.HasValue) return;
            journal.Select(moment.Value.JournalIndex);
            OpenJournal();
        }

        void CrewKeys()
        {
            if (Input.GetKeyDown(KeyCode.K)) { FaceSelected(); return; }
            var file = watch.Investigation;
            var map = watch.Map;
            if (Input.GetKeyDown(KeyCode.H)) ToggleHistory();
            else if (watch.ReadingHistory && Input.GetKeyDown(KeyCode.LeftArrow)) watch.History.Older();
            else if (watch.ReadingHistory && Input.GetKeyDown(KeyCode.RightArrow)) watch.History.Newer();
            else if (watch.ReadingHistory && (Input.GetKeyDown(KeyCode.E) || Input.GetKeyDown(KeyCode.Return))) HistoryNote();
            else if (Input.GetKeyDown(KeyCode.LeftArrow)) watch.Record.Older();
            else if (Input.GetKeyDown(KeyCode.RightArrow)) watch.Record.Newer();
            else if (Input.GetKeyDown(KeyCode.Tab) || Input.GetKeyDown(KeyCode.DownArrow)) file.Cycle(1);
            else if (Input.GetKeyDown(KeyCode.UpArrow)) file.Cycle(-1);
            else if (!watch.ReadingHistory && Input.GetKeyDown(KeyCode.F)) FollowSpeaker();
            else if (Input.GetKeyDown(KeyCode.Q)) ChooseWatchAction(file.Question);
            else if (Input.GetKeyDown(KeyCode.O)) ChooseWatchAction(file.Observe);
            else if (Input.GetKeyDown(KeyCode.X)) ChooseWatchAction(Confrontation());
            else if (Input.GetKeyDown(KeyCode.B)) ChooseWatchAction(SampleAction());
            else if (Input.GetKeyDown(KeyCode.C)) ChooseWatchAction(map.Offer("ACCUSE:"+file.Subject));
            else if (Input.GetKeyDown(KeyCode.U)) ChooseWatchAction(map.Offer("RELEASE:"+file.Subject));
            else if (Input.GetKeyDown(KeyCode.Period)) ChooseWatchAction(map.Offer("WAIT"));
            else for (int i=0; i<file.CrewCount; i++)
                if (Input.GetKeyDown(KeyCode.Alpha1+i) || Input.GetKeyDown(KeyCode.Keypad1+i))
                {
                    file.Select(i);
                    return;
                }
        }
    }
}
