using System;

namespace Rose.Presentation
{
    // One cadence for pointer, keyboard and drag. A render frame can span
    // several simulation ticks. The remaining fraction only interpolates feet.
    public sealed class WalkClock
    {
        double ticks;
        public float Blend => (float)ticks;
        public int Add(float seconds)
        {
            if (!(seconds >= 0 && seconds <= 60)) throw new ArgumentOutOfRangeException(nameof(seconds));
            ticks += 10.0 * seconds;
            int count = (int)Math.Floor(ticks + 1e-7);
            ticks = Math.Max(0, ticks - count);
            return count;
        }
        public void Reset() => ticks = 0;
    }
}
