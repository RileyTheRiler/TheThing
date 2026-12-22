using System;

namespace Rose.Presentation
{
    public enum Noise
    {
        Room, Passage, Reels, Boots, Cover, Start, Switch, Stop, Call, PickUp,
        Connect, HangUp, Hinge, Rewind, Glove, Tag, Cough, Retry, Return, Echo
    }

    // Original mono Foley. Each deterministic clip can be rendered without an audio device.
    public static class RoomFoley
    {
        public const int Rate = 24000;
        public const int BedSeconds = 12;
        const double Tau = Math.PI * 2;

        static double S(double hz, double t) => Math.Sin(Tau * hz * t);

        static double Pulse(double t, double span)
        {
            if (t <= 0 || t >= span) return 0;
            double v = Math.Sin(Math.PI * t / span);
            return v * v;
        }

        static double Knock(double t, double hz, double grit)
        {
            if (t < 0 || t > .24) return 0;
            double attack = Math.Min(1, t * 2800);
            return attack * (.36 * grit * Math.Exp(-t * 194)
                + .11 * Math.Exp(-t * 85) * S(hz, t)
                + .065 * Math.Exp(-t * 155) * S(hz * 2.31, t)
                + .045 * Math.Exp(-t * 105) * S(226, t));
        }

        static double Ring(double t)
        {
            if (t <= 0 || t >= .286) return 0;
            double envelope = Math.Min(1, t * 100) * Math.Min(1, (.286 - t) * 55);
            return envelope * (.07 * S(186, t) + .047 * S(372, t) + .05 * S(558, t) + .019 * S(930, t))
                * (.79 + .21 * S(58, t));
        }

        // The panes and wind bed share one slow envelope. Whole cycles wrap
        // cleanly, including when there is no audio device.
        public static double Gust(double t) =>
            .5 + .24 * S(1.0 / BedSeconds,t) + .17 * S(3.0 / BedSeconds,t + .5)
               + .09 * S(7.0 / BedSeconds,t);

        static double Wind(double t, double bass, double mids, double gust)
        {
            double seal = S(218,t + .003 * S(.5,t) + .009 * S(.25,t));
            return (.43 + .74 * gust) * (.44 * bass + .037 * mids + .014 * gust * seal);
        }

        public static float[] Samples(Noise cue)
        {
            bool bed = cue == Noise.Room || cue == Noise.Passage;
            bool loop = bed || cue == Noise.Reels;
            double seconds = bed ? BedSeconds : loop ? 4 : cue == Noise.Echo ? 2.5 : cue == Noise.Call || cue == Noise.Rewind || cue == Noise.Cough ? 1.15 :
                cue == Noise.Boots ? .26 : .86;
            int n = (int)(seconds * Rate);
            const int overlap = Rate / 16;
            var samples = new float[n];
            // Isolated texture source, independent of any story or input.
            uint bits = 0x9e3779b9;
            double bass = 0, mid = 0, high = 0, filtered = 0, ember = 0;
            for (int i = 0; i < n + (loop ? overlap : 0); i++)
            {
                double t = i / (double)Rate;
                bits ^= bits << 13;
                bits ^= bits >> 17;
                bits ^= bits << 5;
                double white = (bits / (double)uint.MaxValue) * 2 - 1;
                bass += .026 * (white - bass);
                mid += .21 * (white - mid);
                high += .57 * (white - high);
                filtered += .039 * (bass - filtered);
                double hiss = white - high, cloth = high - mid, breath = mid - bass;
                double v;
                switch (cue)
                {
                    case Noise.Room:
                        // Muffled air through the wall, a steady transformer and
                        // the soft irregular rustle of coals under the grate.
                        ember = bits < 54000 ? .048 : ember * .995;
                        v = .015 * S(60, t) + .006 * S(120, t) + .003 * S(181, t)
                            + .31 * Wind(t, filtered, breath, Gust(t))
                            + (.006 + ember) * cloth;
                        break;
                    case Noise.Passage:
                        double gust = Gust(t);
                        v = Wind(t, bass, breath, gust) + .005 * S(60, t)
                            + .028 * gust * gust * cloth;
                        break;
                    case Noise.Reels:
                        v = .017 * S(94, t + .00045 * S(2, t)) + .009 * S(278, t)
                            + .033 * breath + .014 * hiss + .10 * Knock(t % .5, 644, hiss);
                        break;
                    case Noise.Boots:
                        v = .22 * S(104 - 100 * t, t) * Pulse(t, .078)
                            + .45 * filtered * Pulse(t - .01, .115) + .08 * breath * Pulse(t - .06, .13)
                            + .66 * Knock(t,135,mid) + .38 * Knock(t-.062,194,mid);
                        break;
                    case Noise.Cover:
                        v = .22 * cloth * Pulse(t, .38) * (.7 + .28 * S(91, t) + .24 * S(36,t)) + Knock(t - .31, 290, cloth);
                        break;
                    case Noise.Start:
                        v = Knock(t, 286, hiss) + Knock(t - .062, 161, white) + .07 * S(60 + t * 80, t) * Pulse(t, .34);
                        break;
                    case Noise.Switch:
                        v = Knock(t - .12, 791, white) + .48 * Knock(t-.138, 1420, white) + Knock(t - .38, 548, white) + .56 * Knock(t-.404, 192, mid);
                        break;
                    case Noise.Retry:
                        v = .14 * breath * Pulse(t, .29) + Knock(t - .38, 548, white) + .56 * Knock(t-.404, 192, mid);
                        break;
                    case Noise.Stop:
                        v = Knock(t, 184, white) + .5 * Knock(t - .042, 378, cloth);
                        break;
                    case Noise.Call:
                        v = Ring(t) + Ring(t - .37) + .45 * Knock(t - .62, 200, hiss);
                        break;
                    case Noise.PickUp:
                        v = Knock(t, 302, white) + Knock(t-.057, 183, white) + .18 * breath * Pulse(t - .08, .21);
                        break;
                    case Noise.Connect:
                        v = .13 * breath * Pulse(t, .21) + .6 * Knock(t - .17, 342, cloth);
                        break;
                    case Noise.HangUp:
                        v = Knock(t, 147, white) + .8 * Knock(t - .045, 237, white) + .42 * Wind(t, bass, breath, Gust(t)) * Pulse(t, .85);
                        break;
                    case Noise.Hinge:
                    case Noise.Return:
                        double s = cue == Noise.Hinge ? t : .8 - t;
                        v = .04 * Pulse(s, .53) * S(229 + 68 * s, s + .0005 * S(17, s))
                            + Knock(t - (cue == Noise.Hinge ? .02 : .61), 103, white);
                        break;
                    case Noise.Rewind:
                        v = Pulse(t, .91) * (.034 * S(232 + t * 107, t + .0007 * S(39,t)) + .065 * cloth + .10 * breath)
                            + Knock(t - .90, 207, white);
                        break;
                    case Noise.Glove:
                        v = .16 * breath * Pulse(t, .5) + .27 * bass * Pulse(t - .16, .5);
                        break;
                    case Noise.Tag:
                        v = .32 * cloth * (Pulse(t, .12) + Pulse(t - .15, .16) + Pulse(t - .40, .19) + Pulse(t - .61, .15));
                        break;
                    case Noise.Cough:
                        double rasp = .20 * breath + .26 * bass + .058 * S(118 - t * 21, t + .002 * S(59,t)) + .061 * S(235 - t * 43, t + .0013 * S(22,t));
                        v = rasp * (Pulse(t - .31, .19) + .65 * Pulse(t - .54, .23));
                        break;
                    case Noise.Echo:
                        // A short, detuned two-note response only when the latch is heard on tape.
                        v = Pulse(t - .41, 1.88) * (.032 * S(146.83,t) + .02 * S(147.3,t) + .011 * S(293.66,t))
                            + Pulse(t - .99, 1.47) * (.024 * S(220,t) + .021 * S(219.4,t) + .007 * S(660,t));
                        break;
                    default: throw new ArgumentOutOfRangeException(nameof(cue));
                }
                if (!loop) v *= Math.Min(1, (n - i) / 160.0);
                if (i < n) samples[i] = (float)v;
                else
                {
                    int j = i - n;
                    float blend = j / (float)overlap;
                    samples[j] = samples[j] * blend + (float)v * (1 - blend);
                }
            }
            return samples;
        }
    }
}
