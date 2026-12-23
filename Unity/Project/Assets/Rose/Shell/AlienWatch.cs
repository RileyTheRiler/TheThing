using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Presentation;
using Rose.Public;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    // One observer, one slot. No Classic commands or records enter this watch.
    sealed class AlienWatch
    {
        const string Slot = "alien-watch";
        public const string LargeText = "alien-large", ReducedMotion = "alien-reduced";
        readonly AlienSession night;
        Frame pending;
        public bool Guest { get; private set; }
        public Frame Frame => night.Read();
        public long Turn => night.Tick;
        public bool Ended => night.Ended;
        public ObservationLog Journal { get; } = new ObservationLog();
        public NightBriefing Briefing { get; private set; }
        public IReadOnlyList<string> Case { get; private set; }
        public bool Forecasting => pending != null;
        public int Chance { get; private set; }
        public IReadOnlyList<string> Watchers { get; private set; }

        AlienWatch(AlienSession session, bool guest)
        {
            night = session;
            Guest = guest;
            Refresh();
        }

        public static AlienWatch Open(uint seed)
        {
            if (Application.isEditor) return Fresh(seed,true);
            if (!PlayerPrefs.HasKey(Slot)) return Fresh(seed,false);
            AlienSession restored;
            try { restored = AlienSession.Resume(PlayerPrefs.GetString(Slot)); }
            catch (FormatException) { return Fresh(seed,true); }
            catch (ArgumentException) { return Fresh(seed,true); }
            return new AlienWatch(restored,false);
        }

        static AlienWatch Fresh(uint seed, bool guest)
        {
            var watch = new AlienWatch(new AlienSession(seed),guest);
            watch.Store();
            return watch;
        }

        public AlienWatch Restart(uint seed) => Fresh(seed,Guest);

        void Store() => Write(() => PlayerPrefs.SetString(Slot,night.Save()));

        public void StorePreferences(bool large, bool reduced) => Write(() =>
        {
            PlayerPrefs.SetInt(LargeText,large ? 1 : 0);
            PlayerPrefs.SetInt(ReducedMotion,reduced ? 1 : 0);
        });

        void Write(Action write)
        {
            if (Guest) return;
            try
            {
                write();
                PlayerPrefs.Save();
            }
            catch (PlayerPrefsException) { Guest = true; }
        }

        void Refresh()
        {
            Journal.ReplaceFrom(Frame);
            Briefing = new NightBriefing(Frame,Turn);
            if (Ended) Case = night.CaseAgainstPalmer();
        }

        public bool TryLocate(string crew, out int x, out int y, out int turn) =>
            night.TryLocate(crew,out x,out y,out turn);

        // Every input route goes through the forecast before it can commit.
        public bool Choose(string offer)
        {
            if (Forecasting || !Frame.Actions.Contains(offer)) return false;
            if (offer != NightBriefing.TakeOver) return Commit(offer);
            if (night.TryForecast(out int chance,out var watchers))
            {
                Chance = chance;
                Watchers = watchers;
                pending = Frame;
            }
            return false;
        }

        public void Cancel() => pending = null;

        public bool Confirm()
        {
            bool valid = pending == Frame;
            Cancel();
            return valid && Commit(NightBriefing.TakeOver);
        }

        bool Commit(string offer)
        {
            if (!night.TrySubmit(night.Prepare(offer),out _)) return false;
            Refresh();
            Store();
            return true;
        }
    }
}
