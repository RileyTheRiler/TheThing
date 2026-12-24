using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Presentation;
using Rose.Public;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    enum NightPage { Field, Room, Search, Nearby, Question, Risk, History, Case, Crew }

    sealed partial class NightWatch
    {
        public const int Dawn = 40;
        public const string Take = "TAKE_OVER:norris";
        const string Truth = "ANSWER:truth";
        readonly AlienSession night;
        string slot;
        readonly List<string> speakers = new List<string>();
        readonly List<string> nearby = new List<string>();
        readonly List<List<string>> stories = new List<List<string>>();
        int place, companion;
        Frame deciding;

        ISession Session => night;
        public Frame Frame => Session.Read();
        public long Turn => night.Tick;
        public bool Ended => night.Ended;
        public bool Guest => slot == null;
        public ObservationLog Journal { get; } = new ObservationLog();
        public NightReports Reports { get; } = new NightReports();
        public NightPage Page { get; private set; }
        public string Speaker { get; private set; }
        public int Speakers => speakers.Count;
        public int SpeakerNumber => speakers.IndexOf(Speaker)+1;
        public IReadOnlyList<string> Nearby => nearby;
        public IReadOnlyList<string> Case { get; private set; } = Array.Empty<string>();
        public string Subject => Speaker ?? Reports.LastSpeaker;
        public IReadOnlyList<Perception> History => Reports.With(Subject);
        public string Pending { get; private set; }
        public int Chance { get; private set; }
        public IReadOnlyList<string> Witnesses { get; private set; }
        public bool Questioned => Offered(Truth);
        public string Story => stories.Count == 0 ? null : stories[place][companion];
        public int Companions => stories.Count == 0 ? 0 : stories[place].Count;
        public int Index { get; private set; }
        public bool Offered(string action) => action != null && Frame.Actions.Contains(action);

        NightWatch(AlienSession session, string slot)
        {
            night = session;
            this.slot = slot;
            Read();
        }

        public static NightWatch Open(string slot, uint seed)
        {
            if (slot == null) return Fresh(null,seed);
            AlienSession restored = null;
            try
            {
                if (PlayerPrefs.HasKey(slot)) restored = AlienSession.Resume(PlayerPrefs.GetString(slot));
            }
            catch (Exception e) when (e is FormatException || e is PlayerPrefsException)
            {
                // Incompatible nights stay untouched, even after a guest restart.
                return Fresh(null,seed);
            }
            return restored == null ? Fresh(slot,seed) : new NightWatch(restored,slot);
        }

        // The menu looks for a night without starting one.
        public static NightWatch Saved(string slot, uint seed) =>
            slot != null && PlayerPrefs.HasKey(slot) ? Open(slot,seed) : null;

        static NightWatch Fresh(string slot, uint seed)
        {
            var watch = new NightWatch(new AlienSession(seed),slot);
            watch.Store();
            return watch;
        }

        public NightWatch Restart(uint seed) => Fresh(slot,seed);

        void Store() => Write(() => PlayerPrefs.SetString(slot,night.Save()));

        public void StorePreferences(bool large, bool reduced) => Write(() =>
        {
            PlayerPrefs.SetInt(slot+"-large",large ? 1 : 0);
            PlayerPrefs.SetInt(slot+"-reduced",reduced ? 1 : 0);
        });

        void Write(Action write)
        {
            if (Guest) return;
            try
            {
                write();
                PlayerPrefs.Save();
            }
            catch (PlayerPrefsException)
            {
                // Keep the accepted turn in memory. Never retry into that slot.
                slot = null;
            }
        }

        void Read()
        {
            var frame = Frame;
            Journal.ReplaceFrom(frame);
            Reports.ReplaceFrom(frame,Turn);
            if (Ended) Case = night.CaseAgainstPalmer();
            bool hadNorris = speakers.Contains("norris");
            speakers.Clear();
            nearby.Clear();
            stories.Clear();
            place = companion = 0;
            foreach (string action in frame.Actions)
            {
                if (action.StartsWith("TALK:",StringComparison.Ordinal)) speakers.Add(action.Substring(5));
                else if (action.StartsWith("VENT_MOVE:",StringComparison.Ordinal) || action == "CUT_POWER" ||
                    action.StartsWith("OPEN:",StringComparison.Ordinal) || action.StartsWith("CLOSE:",StringComparison.Ordinal) ||
                    action.StartsWith("LOCK:",StringComparison.Ordinal) || action.StartsWith("UNLOCK:",StringComparison.Ordinal))
                    nearby.Add(action);
            }
            // Keep each offered alibi intact. A room with no companion offer
            // (the corridor, for example) cannot borrow one from another room.
            if (Questioned) stories.AddRange(frame.Actions.Where(a => a != Truth &&
                a.StartsWith("ANSWER:",StringComparison.Ordinal)).GroupBy(a => a.Split('+')[0]).Select(g => g.ToList()));
            if (!speakers.Contains(Speaker) || (!hadNorris && speakers.Contains("norris")))
                Speaker = speakers.Contains("norris") ? "norris" : speakers.FirstOrDefault();
            Chance = night.TryForecast(out int percent,out var seen) ? percent : -1;
            Witnesses = seen;
            Locate();
            ResetPage();
        }

        void ResetPage()
        {
            Page = Questioned ? NightPage.Question : NightPage.Field;
            Index = 0;
            deciding = null;
            Pending = null;
        }

        public void Cancel()
        {
            Stop();
            ResetPage();
        }

        public void NextSpeaker()
        {
            if (Speakers > 0) Speaker = speakers[(speakers.IndexOf(Speaker)+1)%Speakers];
        }

        public void Show(NightPage page)
        {
            if (Moving || Page == NightPage.Risk) return;
            if (page == NightPage.History && History.Count == 0) return;
            if (page == NightPage.Case && !Ended) return;
            Index = page == NightPage.History ? History.Count-1 : 0;
            Page = page;
        }

        public void Cycle(int delta, int count)
        {
            if (count > 0) Index = (Index+count+delta)%count;
        }

        public void ChangeStory(int delta, bool who)
        {
            if (Page != NightPage.Question || Story == null) return;
            if (who) companion = (companion+Companions+delta)%Companions;
            else
            {
                place = (place+stories.Count+delta)%stories.Count;
                companion = 0;
            }
        }

        public bool Choose(string action)
        {
            if (Moving || Page == NightPage.Crew || Pending != null || !Offered(action)) return false;
            bool answer = action.StartsWith("ANSWER:",StringComparison.Ordinal) || action == "REFUSE";
            if (answer != (Page == NightPage.Question)) return false;
            if (action != Take && action != "CUT_POWER") return Submit(action);
            if (action == Take && Chance < 0) return false;
            deciding = Frame;
            Pending = action;
            Page = NightPage.Risk;
            return true;
        }

        public bool Confirm()
        {
            string action = Pending;
            bool current = Page == NightPage.Risk && deciding == Frame && action != null;
            Cancel();
            return current && Submit(action);
        }

        bool Submit(string action)
        {
            if (!Offered(action) || !Session.TrySubmit(night.Prepare(action),out _)) return false;
            Read();
            Store();
            return true;
        }
    }
}
