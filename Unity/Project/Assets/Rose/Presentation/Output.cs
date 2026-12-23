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
        public int Count => entries.Count;
        public int Index { get; private set; }
        public int PinnedIndex { get; private set; } = -1;
        public bool Comparing => PinnedIndex >= 0 && PinnedIndex != Index;
        public Entry this[int index] => entries[index];
        public Entry Current => entries[Index];
        public bool IsEvidence { get; private set; }

        public void Reset()
        {
            entries.Clear();
            Index = 0;
            PinnedIndex = -1;
            IsEvidence = false;
        }

        public void ReplaceFrom(Frame frame)
        {
            // Follow incoming reports only when already at the end. Numbers are
            // observer-local, so callers must Reset when switching observers.
            long? reading = IsEvidence && Index < Count - 1 ? Current.Number : (long?)null;
            long? pinned = IsEvidence && PinnedIndex >= 0 ? entries[PinnedIndex].Number : (long?)null;
            int? retained = null;
            Reset();
            IsEvidence = true;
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
