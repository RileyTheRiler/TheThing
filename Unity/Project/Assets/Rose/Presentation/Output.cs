using System;
using System.Collections.Generic;
using Rose.Public;

namespace Rose.Presentation
{
    public enum Bus { Music, Effects, Voice }

    public sealed class Preferences
    {
        public bool HighContrast, ReducedMotion, StaticCamera, Mono, Muted;
        public const int MinimumTarget = 44;
        public float TextScale = 1;
        readonly float[] levels = { 1, 1, 1 };

        public void SetLevel(Bus bus, float value)
        {
            if (!(value >= 0 && value <= 1)) throw new ArgumentOutOfRangeException();
            levels[(int)bus] = value;
        }

        public (float left, float right) Mix(Bus bus, float left, float right)
        {
            var gain = Muted ? 0 : levels[(int)bus];
            if (Mono) left = right = (left + right) * 0.5f;
            return (left * gain, right * gain);
        }
    }

    // The rehearsal has captions only. A public frame replaces that list wholesale
    // so a change of observer or a restore cannot carry over another view's events.
    public sealed class ObservationLog
    {
        public readonly struct Entry
        {
            internal readonly long Number;
            public readonly string Source, Caption, Stamp;

            internal Entry(Perception item)
                : this(item.Source, item.Caption, $"T{item.Occurred:00}   Noted T{item.Observed:00}")
            {
                Number = item.Number;
            }

            public Entry(string source, string caption, string stamp)
            {
                Number = 0;
                Source = source;
                Caption = caption;
                Stamp = stamp;
            }
        }

        readonly List<Entry> entries = new List<Entry>();
        IReadOnlyList<Perception> reports;
        public int Count => entries.Count;
        public int Index { get; private set; }
        public int PinnedIndex { get; private set; } = -1;
        public bool Comparing => PinnedIndex >= 0 && PinnedIndex != Index;
        public Entry this[int index] => entries[index];
        public Entry Current => entries[Index];
        public bool IsEvidence => reports != null;

        public void Reset()
        {
            entries.Clear();
            Index = 0;
            PinnedIndex = -1;
            reports = null;
        }

        public void ReplaceFrom(Frame frame)
        {
            // Follow incoming reports only when already at the end. Numbers are
            // observer-local, so callers must Reset when switching observers.
            long? reading = IsEvidence && Index < Count - 1 ? Current.Number : (long?)null;
            long? pinned = IsEvidence && PinnedIndex >= 0 ? entries[PinnedIndex].Number : (long?)null;
            int? retained = null;
            Reset();
            reports = frame.Events;
            foreach (var item in frame.Events)
            {
                if (item.Number == reading) retained = entries.Count;
                if (item.Number == pinned) PinnedIndex = entries.Count;
                entries.Add(new Entry(item));
            }
            Index = retained ?? Math.Max(0, Count - 1);
        }

        public void Displayed(string source, string caption)
        {
            if (IsEvidence || string.IsNullOrWhiteSpace(caption)) return;
            if (Count > 0 && entries[Count-1].Source == source && entries[Count-1].Caption == caption) return;
            entries.Add(new Entry(source, caption, "Rehearsal   /   This session"));
            Latest();
        }

        public void Select(int index) => Index = Math.Max(0, Math.Min(index, Count - 1));
        public void Latest() => Select(Count - 1);
        public void Older() => Select(Index - 1);
        public void Newer() => Select(Index + 1);

        // Review state belongs only to this observer's in-memory notebook.
        public void TogglePin() => PinnedIndex = Count == 0 || PinnedIndex >= 0 ? -1 : Index;

        public void SwapPin()
        {
            if (Comparing) (Index, PinnedIndex) = (PinnedIndex, Index);
        }

        // Only immediate quotes can be dated this way. Keep both timestamps
        // on late discoveries and keep the original journal entries intact.
        public string PaperStamp(int index)
        {
            if (!IsEvidence) return "REHEARSAL";
            var report = reports[index];
            return CrewEncounter.About(report) is long turn ? $"T{report.Occurred:00} about T{turn:00}" :
                entries[index].Stamp.Replace("   Noted "," Noted ");
        }

        // A number alone can refer to a different observer's note. Require
        // the original report, even in a journal with gaps in its numbering.
        public int Find(Perception item)
        {
            if (item == null || !IsEvidence) return -1;
            if (item.Number <= Count && reports[(int)item.Number-1] == item) return (int)item.Number-1;
            for (int i=0; i<Count; i++) if (reports[i] == item) return i;
            return -1;
        }

        // A comparison shortcut may reuse either pin, never displace a third note.
        bool Pair(Perception first, Perception second, out int a, out int b)
        {
            a = Find(first);
            b = Find(second);
            return a >= 0 && b >= 0 && a != b && (PinnedIndex < 0 || PinnedIndex == a || PinnedIndex == b);
        }

        public bool CanPair(Perception first, Perception second) => Pair(first,second,out _,out _);

        public bool TryPair(Perception first, Perception second)
        {
            if (!Pair(first,second,out int a,out int b)) return false;
            if (PinnedIndex < 0) PinnedIndex = a;
            Index = PinnedIndex == a ? b : a;
            return true;
        }
    }

    public interface IOutput
    {
        void Draw(Frame frame, Preferences preferences);
        void Caption(Perception item);
        void Sound(string cue, string direction);
    }

    public sealed class Presenter
    {
        public long Delivered { get; private set; }
        public Presenter(long delivered)
        {
            if (delivered < 0) throw new ArgumentOutOfRangeException();
            Delivered = delivered;
        }

        public void Show(Frame frame, Preferences preferences, IOutput output)
        {
            output.Draw(frame, preferences);
            foreach (var item in frame.Events)
            {
                if (item.Number <= Delivered) continue;
                output.Caption(item);
                if (!preferences.Muted && !string.IsNullOrEmpty(item.Cue))
                    output.Sound(item.Cue, item.Direction);
                Delivered = item.Number;
            }
        }
    }
}
