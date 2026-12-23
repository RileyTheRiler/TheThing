using System;
using System.Linq;
using Rose.Presentation;
using Rose.Public;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    // The classic watch owns its own storage slot and observer, even in the smoke player.
    sealed class LiveWatch
    {
        readonly string slot;
        readonly ClassicSession classic;
        ISession Session => classic;
        public Frame Frame => Session.Read();
        public long Turn => classic.Tick;
        public ObservationLog Journal { get; } = new ObservationLog();
        public Investigation Investigation { get; } = new Investigation();
        public bool Investigating { get; set; }
        public Perception Response { get; private set; }
        public string Feedback { get; private set; }
        public string QuietTarget { get; private set; }
        public bool Guest => slot == null;
        public bool Practice { get; private set; }
        bool guiding;

        LiveWatch(ClassicSession session, string slot)
        {
            classic = session;
            this.slot = slot;
            var frame = Session.Read();
            Journal.ReplaceFrom(frame);
            Investigation.ReplaceFrom(frame);
        }

        public static LiveWatch Open(string slot, uint seed)
        {
            if (slot != null && PlayerPrefs.HasKey(slot))
            {
                try { return new LiveWatch(ClassicSession.Resume(PlayerPrefs.GetString(slot)), slot); }
                catch (FormatException)
                {
                    // A guest cannot overwrite the incompatible watch, even after a restart.
                    return new LiveWatch(new ClassicSession(seed), null);
                }
            }
            return Fresh(slot, seed);
        }

        static LiveWatch Fresh(string slot, uint seed)
        {
            var watch = new LiveWatch(new ClassicSession(seed), slot);
            watch.Store();
            return watch;
        }

        // A reproducible guest watch. The hints describe one route through ordinary
        // public actions. Taking any other route simply stops the hints.
        public static LiveWatch PracticeCase() => new LiveWatch(new ClassicSession(40), null)
            { Practice = true, Investigating = true, guiding = true };

        public LiveWatch Restart(uint seed) => Practice ? PracticeCase() : Fresh(slot, seed);

        string InterviewTarget => Turn < 3 ? "garry" : "copper";

        public string PracticeHint()
        {
            if (!guiding || !Investigating || Frame.Actions.Count == 0) return null;
            var file = Investigation;
            if (Turn < 4)
            {
                if (!file.InReach(InterviewTarget)) return null;
                if (file.Subject != InterviewTarget)
                    return Turn < 3 ? "Select Garry with Tab." : "Select Copper with Tab.";
                if (file.Question < 0) return null;
                if (Turn == 0) return "Ask Garry for an alibi [Q].";
                if (Turn == 1) return "Ask Garry again [Q].";
                if (Turn == 2) return "One more question for Garry [Q].";
                return "Ask Copper about that shift [Q].";
            }
            if (file.Other == "garry") return "Follow Garry [F] to compare.";
            if (file.Subject != "garry") return "Find the newer report [Right].";
            return file.Index > 0 ? "Find his first reply [Left]." : "Compare the rooms. Your move.";
        }

        void Store()
        {
            if (Guest) return;
            PlayerPrefs.SetString(slot, classic.Save());
            PlayerPrefs.Save();
        }

        public bool Submit(int index)
        {
            var before = Frame;
            if (index < 0 || index >= before.Actions.Count) return false;
            var command = classic.Prepare(before.Actions[index]);
            bool onRoute = guiding && Turn < 4 && command.Id == "INTERROGATE" && command.Target == InterviewTarget;
            if (!Session.TrySubmit(command, out string rejection))
            {
                Response = null;
                QuietTarget = null;
                Feedback = rejection;
                return false;
            }

            var after = Session.Read();
            guiding = onRoute;
            Journal.ReplaceFrom(after);
            // Unrelated reports (such as a power cut) can arrive on the same turn.
            int added = after.Events.Count - before.Events.Count;
            string person = command.Id == "OBSERVE" || command.Id == "INTERROGATE" ? command.Target : null;
            Response = person == null ? null : after.Events.Skip(before.Events.Count)
                .FirstOrDefault(item => item.Participants.Contains(person));
            Investigation.ReplaceFrom(after, person, Response);
            if (after.Actions.Count == 0) Investigating = false;
            QuietTarget = command.Id == "OBSERVE" && Response == null ? command.Target : null;
            Feedback = QuietTarget != null ? "Nothing stands out." : added == 0 ? "No new reports." :
                added == 1 ? "One new report." : $"{added} new reports.";
            Store();
            return true;
        }
    }
}
