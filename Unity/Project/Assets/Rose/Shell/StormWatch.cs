using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Presentation;
using Rose.Public;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    // The survival chapter as the screen sees it: what is offered, which page is open, and where it is saved.
    sealed class StormWatch
    {
        readonly StormSession session;
        string slot;
        IReadOnlyList<StormLine> truth;

        public StormView View { get; private set; }
        public ObservationLog Journal { get; } = new ObservationLog();
        public bool Guest => slot == null;
        public bool Started => session.Tick > 0;
        public bool Ended => session.Ended;
        // Choices in reading order. Rooms have their own buttons, except outside.
        public IReadOnlyList<StormOffer> Choices { get; private set; }
        public IReadOnlyList<StormOffer> Rota { get; private set; }
        // True on the first page of each part, for its title and its one rule.
        public bool Opening { get; private set; } = true;
        // Pages of text already read, and pages of choices turned.
        public int Read, Sheet;
        public bool Book, Truth;
        public string Subject;
        public int Leaf;

        StormWatch(StormSession session, string slot)
        {
            this.session = session;
            this.slot = slot;
            Refresh();
        }

        public static StormWatch Open(string slot, uint seed)
        {
            if (slot == null) return new StormWatch(new StormSession(seed), null);
            try
            {
                if (PlayerPrefs.HasKey(slot)) return new StormWatch(StormSession.Resume(PlayerPrefs.GetString(slot)), slot);
            }
            catch (Exception e) when (e is FormatException || e is PlayerPrefsException)
            {
                // Leave a save this version can't read where it is, and play without one.
                return new StormWatch(new StormSession(seed), null);
            }
            return Fresh(slot, seed);
        }

        static StormWatch Fresh(string slot, uint seed)
        {
            var storm = new StormWatch(new StormSession(seed), slot);
            storm.Store();
            return storm;
        }

        public StormWatch Restart(uint seed) => Fresh(slot, seed);

        void Store() => Write(() => PlayerPrefs.SetString(slot, session.Save()));

        public void StorePreferences(bool large, bool reduced) => Write(() =>
        {
            PlayerPrefs.SetInt(slot + "-large", large ? 1 : 0);
            PlayerPrefs.SetInt(slot + "-reduced", reduced ? 1 : 0);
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
                // Keep playing in memory. Never retry into that slot.
                slot = null;
            }
        }

        void Refresh()
        {
            var part = View?.Part;
            View = session.View();
            Opening = View.Part != part && View.Part != StormPart.End;
            Journal.ReplaceFrom(session.Read());
            Rota = View.Offers.Where(o => o.Kind == StormKind.Rota).ToArray();
            bool outside = View.Part == StormPart.Ice;
            // On the way home the fuel can be looked at in the picture. The list is for the decision.
            bool leaving = View.Offers.Any(o => o.Id.StartsWith("HOME:", StringComparison.Ordinal));
            Choices = View.Offers.Where(o => o.Kind != StormKind.Rota && (outside || o.Kind != StormKind.Go) && !(leaving && o.Kind == StormKind.Look))
                .OrderBy(o => Order(o.Kind)).ToArray();
            Read = Sheet = 0;
        }

        static int Order(StormKind kind) => kind == StormKind.Next ? 5 : kind == StormKind.Go ? 4 :
            kind == StormKind.Work ? 3 : kind == StormKind.Look ? 2 : kind == StormKind.Talk ? 1 : 0;

        public StormOffer Find(string id) => View.Offers.FirstOrDefault(o => o.Id == id);

        public bool Choose(string id)
        {
            if (id == null || Find(id) == null || !session.TrySubmit(session.Prepare(id), out _)) return false;
            Refresh();
            Store();
            return true;
        }

        public IReadOnlyList<StormLine> Lines => Truth ? truth ?? (truth = session.Truth()) : View.Lines;
        public StormPerson Person(string id) => View.Crew.First(p => p.Id == id);
        // Newest first, with promises on top.
        public StormNote[] Notes(string subject)
        {
            var about = View.Notes.Where(n => n.Subject == subject).ToArray();
            return about.Where(n => n.Heading.StartsWith("Promise", StringComparison.Ordinal))
                .Concat(about.Where(n => !n.Heading.StartsWith("Promise", StringComparison.Ordinal)).Reverse()).ToArray();
        }
    }
}
