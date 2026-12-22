using System;

namespace Rose.Simulation
{
    // Empty bootstrap state only. Any gameplay payload requires a new format.
    public sealed class Checkpoint
    {
        public const int Format = 1;
        public const string Rules = "preparation-0";
        public readonly long Tick, Sequence, Delivered;
        public readonly uint WorldStream, WeatherStream;

        public Checkpoint(long tick, long sequence, long delivered, uint world, uint weather)
        {
            if (tick < 0 || sequence < 0 || delivered < 0)
                throw new ArgumentOutOfRangeException();
            Tick = tick;
            Sequence = sequence;
            Delivered = delivered;
            WorldStream = world;
            WeatherStream = weather;
        }
    }
}
