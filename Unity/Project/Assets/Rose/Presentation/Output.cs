using System;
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
