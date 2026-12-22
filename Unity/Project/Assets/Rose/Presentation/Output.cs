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
            public readonly string Source, Caption, Stamp;
            public Entry(string source, string caption, string stamp)
            {
                Source = source;
                Caption = caption;
                Stamp = stamp;
            }
        }

        readonly List<Entry> entries = new List<Entry>();
        public int Count => entries.Count;
        public int Index { get; private set; }
        public Entry Current => entries[Index];
        public bool IsEvidence { get; private set; }

        public void Reset()
        {
            entries.Clear();
            Index = 0;
            IsEvidence = false;
        }

        public void ReplaceFrom(Frame frame)
        {
            Reset();
            IsEvidence = true;
            foreach (var item in frame.Events)
                entries.Add(new Entry(item.Source, item.Caption,
                    $"Event {item.Number}   T{item.Occurred:00}   Seen T{item.Observed:00}"));
            Latest();
        }

        public void Displayed(string source, string caption)
        {
            if (IsEvidence || string.IsNullOrWhiteSpace(caption)) return;
            if (Count > 0 && entries[Count-1].Source == source && entries[Count-1].Caption == caption) return;
            entries.Add(new Entry(source, caption, "Rehearsal   /   This session"));
            Latest();
        }

        public void Latest() => Index = Math.Max(0, Count - 1);
        public void Older() => Index = Math.Max(0, Index - 1);
        public void Newer() => Index = Math.Min(Index + 1, Math.Max(0, Count - 1));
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
