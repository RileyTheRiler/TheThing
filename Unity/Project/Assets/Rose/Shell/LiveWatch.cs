using System;
using System.Linq;
using Rose.Presentation;
using Rose.Public;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    // The classic watch owns its own storage slot and observer, even in the smoke player.
    sealed partial class LiveWatch
    {
        readonly string slot;
        readonly ClassicSession classic;
        ISession Session => classic;
        public Frame Frame => Session.Read();
        public long Turn => classic.Tick;
        public bool Ended => Frame.Actions.Count == 0;
        public ObservationLog Journal { get; } = new ObservationLog();
        public Investigation Investigation { get; } = new Investigation();
        public StationMap Map { get; } = new StationMap();
        public bool Mapping { get; set; }
        public bool RadioRun { get; private set; }
        public bool Blackout { get; private set; }
        public bool Drill => RadioRun || Blackout;
        public bool Calling { get; private set; }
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
            Investigating = Living && frame.Actions.Count > 0;
            Journal.ReplaceFrom(frame);
            Investigation.ReplaceFrom(frame, includeSpeakers:Living);
            Map.ReplaceFrom(frame);
        }

        public static LiveWatch Open(string slot, uint seed, bool living = false)
        {
            if (slot != null && PlayerPrefs.HasKey(slot))
            {
                try
                {
                    var restored = ClassicSession.Resume(PlayerPrefs.GetString(slot));
                    if (restored.LivingCrew == living) return new LiveWatch(restored, slot);
                }
                catch (FormatException)
                {
                    // A guest cannot overwrite an incompatible watch, even after a restart.
                }
                slot = null;
            }
            return Fresh(slot, seed, living);
        }

        // The menu looks for a watch without starting one.
        public static LiveWatch Saved(string slot, uint seed, bool living = false) =>
            slot != null && PlayerPrefs.HasKey(slot) ? Open(slot, seed, living) : null;

        static LiveWatch Fresh(string slot, uint seed, bool living)
        {
            var watch = new LiveWatch(living ? ClassicSession.WithLivingCrew(seed) : new ClassicSession(seed), slot);
            watch.Store();
            return watch;
        }

        // A reproducible guest watch. The hints describe one route through ordinary
        // public actions. Taking any other route simply stops the hints.
        public static LiveWatch PracticeCase() => new LiveWatch(new ClassicSession(40), null)
            { Practice = true, Investigating = true, guiding = true };

        // The short guest watch uses the existing simulation's turn limit. Its
        // briefing never enables a call. Only a live CALL_RESCUE offer can do that.
        public static LiveWatch RadioCase() => new LiveWatch(new ClassicSession(28, 39), null)
            { RadioRun = true, Mapping = true };

        public static LiveWatch BlackoutCase() => new LiveWatch(new ClassicSession(771), null)
            { Blackout = true, Mapping = true };

        public LiveWatch Restart(uint seed) => RadioRun ? RadioCase() : Blackout ? BlackoutCase() :
            Practice ? PracticeCase() : Hearing ? ChairCase(SecondCase) : ThinIce ? ThinIceCase(SecondCase) : Fresh(slot, seed, Living);

        public const int CallBy = 10;

        public string RadioStatus()
        {
            if (Map.Signal != null) return $"Called T{Map.Signal.Observed:00}";
            bool ready = Map.Offer("CALL_RESCUE") >= 0;
            if (Map.Offer("REPAIR_RADIO") >= 0) return "Radio broken";
            if (!RadioRun || Frame.Actions.Count == 0) return ready ? "Radio ready" : "";
            if (Turn >= CallBy) return "Window closed";
            if (Turn == CallBy-1) return ready ? "Last call" : "1 turn left";
            if (ready) return Turn == CallBy-2 ? "1 spare turn" : $"{CallBy-Turn-1} spare turns";
            return $"{CallBy-Turn} turns left";
        }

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

        public bool Submit(int index) => !Deciding && TryAction(index);

        bool TryAction(int index)
        {
            if (Walking || Calling || index < 0 || index >= Frame.Actions.Count) return false;
            if (Frame.Actions[index] == "CALL_RESCUE")
            {
                Calling = true;
                return false;
            }
            if (Living && Propose(index)) return false;
            return Commit(index);
        }

        public void CancelCall() => Calling = false;

        public bool ConfirmCall()
        {
            if (!Calling) return false;
            Calling = false;
            return Commit(Map.Offer("CALL_RESCUE"));
        }

        bool Commit(int index)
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
            ReadingHistory = false;
            WalkNote = WalkContact = WalkAction = null;
            guiding = onRoute;
            Journal.ReplaceFrom(after);
            Map.ReplaceFrom(after);
            // Unrelated reports (such as a power cut) can arrive on the same turn.
            int added = after.Events.Count - before.Events.Count;
            string person = command.Id == "OBSERVE" || command.Id == "INTERROGATE" ? command.Target :
                Living ? DecisionSubject(command,before) : null;
            Response = person == null ? null : after.Events.Skip(before.Events.Count)
                .FirstOrDefault(item => command.Id == "OBSERVE" ? CrewEncounter.IsLook(item,person) :
                    item.Participants.Contains(person));
            if (command.Id == "CALL_RESCUE") Response = Map.Signal;
            if (command.Id == "OBSERVE" && Response != null && !Investigation.IsLook(Response,person))
                Response = after.Events.Skip(before.Events.Count).FirstOrDefault(item => Investigation.IsLook(item,person));
            Investigation.ReplaceFrom(after, person, Response, Living);
            Ropes?.Advance(after,before.Events.Count,before.Actions[index]);
            if (Facing) Investigation.Select(Ropes.Subject);
            if (after.Actions.Count == 0) Investigating = false;
            QuietTarget = command.Id == "OBSERVE" && Response == null ? command.Target : null;
            Feedback = QuietTarget != null ? "Nothing stands out." : added == 0 ? "No new reports." :
                added == 1 ? "One new report." : $"{added} new reports.";
            UpdateEncounter(before.Events.Count,person);
            Store();
            return true;
        }
    }
}
