using System;
using System.Linq;
using Rose.Presentation;
using Rose.Public;
using Rose.Simulation;

namespace Rose.Shell
{
    sealed partial class LiveWatch
    {
        public bool Living => classic.LivingCrew;
        public bool Hearing { get; private set; }
        public bool SecondCase { get; private set; }

        // Join two repeatable guest watches mid-shift. Only the crew act in the
        // opening. Every report and available choice comes from the live session.
        public static LiveWatch ChairCase(bool second = false)
        {
            var session = ClassicSession.WithLivingCrew(second ? 245u : 4466u);
            ISession source = session;
            int opening = second ? 10 : 13;
            while (session.Tick < opening && source.Read().Actions.Contains("WAIT"))
                if (!source.TrySubmit(session.Prepare("WAIT"), out _)) break;
            var watch = new LiveWatch(session, null) { Hearing = true, SecondCase = second };
            var held = watch.Frame.Actions.FirstOrDefault(a => a.StartsWith("RELEASE:", StringComparison.Ordinal));
            if (held != null) watch.Investigation.Select(held.Substring("RELEASE:".Length));
            return watch;
        }

        readonly CrewHistory history = new CrewHistory();
        public CrewHistory History
        {
            get
            {
                history.Show(Frame, Investigation.Subject);
                return history;
            }
        }
        public bool ReadingHistory { get; set; }

        readonly CrewRecord record = new CrewRecord();
        public CrewRecord Record
        {
            get
            {
                record.Show(Frame, Investigation.Subject, Response, QuietTarget);
                return record;
            }
        }

        Frame pendingFrame;
        int pendingIndex;
        public bool Deciding => pendingFrame != null;
        public string PendingAction => Deciding ? pendingFrame.Actions[pendingIndex] : null;

        bool Propose(int index)
        {
            string action = Frame.Actions[index];
            if (!action.StartsWith("ACCUSE:", StringComparison.Ordinal) &&
                !action.StartsWith("RELEASE:", StringComparison.Ordinal) &&
                !action.StartsWith("ATTACK:", StringComparison.Ordinal) &&
                !action.StartsWith("BLOOD_TEST_START:", StringComparison.Ordinal)) return false;
            pendingFrame = Frame;
            pendingIndex = index;
            return true;
        }

        public void CancelDecision() => pendingFrame = null;

        // A confirmation only authorizes the offer shown on this exact turn.
        public bool ConfirmDecision()
        {
            bool valid = Deciding && pendingFrame == Frame;
            CancelDecision();
            return valid && Commit(pendingIndex);
        }

        static string DecisionSubject(Command command, Frame before)
        {
            switch (command.Id)
            {
                case "ACCUSE": case "RELEASE": case "ATTACK": case "BLOOD_TEST_START":
                    return command.Target;
                case "BLOOD_TEST_HEAT": case "BLOOD_TEST_APPLY":
                    return CrewRecord.Sample(before);
                default: return null;
            }
        }
    }
}
