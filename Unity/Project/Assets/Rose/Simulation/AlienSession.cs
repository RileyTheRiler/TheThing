using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Rose.Public;
using Rose.Simulation.M17;

namespace Rose.Simulation
{
    // One night seen only through Palmer, who is the Thing. Every accepted command spends one turn.
    // A rejected command changes nothing: no turn, no dice, no event.
    public sealed class AlienSession : ISession
    {
        const string Format = "rose-night/3";
        // These replay the same unless the night met one of the faults fixed since.
        const string EarlierFormat = "rose-night/2";
        readonly uint seed;
        readonly List<string> accepted = new List<string>();
        ReferenceTurn game;
        Frame frame;

        // Both are needed to build a command. They advance together, once per accepted command.
        public long Tick => game.Turn;
        public long NextSequence => accepted.Count;
        public bool Ended => game.Ended;

        public AlienSession(uint seed)
        {
            this.seed = seed;
            game = ReferenceTurn.OneNight(seed);
            frame = game.ObserveNight();
        }

        // The whole history each time. The same instance is returned until a command is accepted.
        public Frame Read() => frame;

        // Turns an entry of Frame.Actions, such as "TALK:norris" or "WAIT", into a command for now.
        public Command Prepare(string action)
        {
            if (string.IsNullOrWhiteSpace(action)) throw new ArgumentException("Missing action", nameof(action));
            int colon = action.IndexOf(':');
            return colon < 0
                ? new Command(Tick, NextSequence, action, null)
                : new Command(Tick, NextSequence, action.Substring(0, colon), action.Substring(colon + 1));
        }

        public bool TrySubmit(Command command, out string rejection)
        {
            rejection = null;
            if (game.Ended) rejection = "The night is over.";
            else if (command.Tick != Tick || command.Sequence != NextSequence) rejection = "That moment has passed.";
            else
            {
                string target = string.IsNullOrEmpty(command.Target) ? null : command.Target;
                // One answer for every refusal, so it cannot hint at someone he does not see.
                if (!game.NightChoices().Contains((command.Id, target))) rejection = "That is not possible now.";
                else
                {
                    // Resolve on a copy so a fault leaves the last valid turn in place.
                    var next = game.Snapshot(ReferenceTurn.Version);
                    next.StepNight(command.Id, target);
                    var seen = next.ObserveNight();
                    game = next;
                    frame = seen;
                    accepted.Add(target == null ? command.Id : command.Id + ":" + target);
                }
            }
            return rejection == null;
        }

        // The chance of taking Norris over now, and anyone who would see it. False when it is not on offer.
        // A single watcher is enough to end the night.
        public bool TryForecast(out int percent, out IReadOnlyList<string> watchers)
        {
            var forecast = game.Forecast();
            percent = forecast?.percent ?? 0;
            watchers = Array.AsReadOnly(forecast?.watchers ?? Array.Empty<string>());
            return forecast.HasValue;
        }

        // Where Palmer is, or where and when he last saw somebody, on the 20 by 20 station grid.
        // False when he found them gone from there.
        public bool TryLocate(string crew, out int x, out int y, out int turn)
        {
            var last = game.LastSeenByPalmer(crew);
            x = last.HasValue ? last.Value.tile % 20 : 0;
            y = last.HasValue ? last.Value.tile / 20 : 0;
            turn = last?.turn ?? 0;
            return last.HasValue;
        }

        // What MacReady held against Palmer, oldest first. Empty until the night is over.
        public IReadOnlyList<string> CaseAgainstPalmer() => Array.AsReadOnly(game.Verdict());

        // For storage only. Never display or log this text.
        public string Save() => string.Join("|", Format, Text(seed), Text(game.MainState), Text(game.Weather),
            string.Join(" ", accepted));

        // Replays the accepted commands. A damaged save, or one from different rules, throws FormatException.
        public static AlienSession Resume(string saved)
        {
            var fields = (saved ?? "").Split('|');
            bool earlier = fields[0] == EarlierFormat;
            if (fields.Length != 5 || !(earlier || fields[0] == Format)) throw new FormatException("Incompatible night");
            var session = new AlienSession(Number(fields[1]));
            if (fields[4].Length > 0)
                foreach (string action in fields[4].Split(' '))
                    if (!session.Read().Actions.Contains(action) || !session.TrySubmit(session.Prepare(action), out _))
                        throw new FormatException("Invalid night");
            if (earlier && session.game.Revised) throw new FormatException("Incompatible night");
            if (session.game.MainState != Number(fields[2]) || session.game.Weather != Number(fields[3]))
                throw new FormatException("Incompatible night");
            return session;
        }

        static string Text(uint value) => value.ToString(CultureInfo.InvariantCulture);
        static uint Number(string text) =>
            uint.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out uint value)
                ? value : throw new FormatException("Invalid night");
    }
}
