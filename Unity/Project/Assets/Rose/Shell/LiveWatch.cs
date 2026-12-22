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
        public string Feedback { get; private set; }
        public string QuietTarget { get; private set; }
        public bool Guest => slot == null;

        LiveWatch(ClassicSession session, string slot)
        {
            classic = session;
            this.slot = slot;
            Journal.ReplaceFrom(Session.Read());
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

        public LiveWatch Restart(uint seed) => Fresh(slot, seed);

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
            if (!Session.TrySubmit(command, out string rejection))
            {
                QuietTarget = null;
                Feedback = rejection;
                return false;
            }

            var after = Session.Read();
            Journal.ReplaceFrom(after);
            // Unrelated reports (such as a power cut) can arrive on the same turn.
            int added = after.Events.Count - before.Events.Count;
            QuietTarget = command.Id == "OBSERVE" && !after.Events.Skip(before.Events.Count)
                .Any(item => item.Participants.Contains(command.Target)) ? command.Target : null;
            Feedback = QuietTarget != null ? "Nothing stands out." : added == 0 ? "No new reports." :
                added == 1 ? "One new report." : $"{added} new reports.";
            Store();
            return true;
        }
    }
}
