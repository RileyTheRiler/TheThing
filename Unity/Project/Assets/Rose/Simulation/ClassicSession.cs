using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Rose.Public;
using Rose.Simulation.M17;

namespace Rose.Simulation
{
    // One classic watch seen only through MacReady. Every accepted command spends one turn.
    // A rejected command changes nothing: no turn, no dice, no event.
    public sealed class ClassicSession : ISession
    {
        const string Format = "rose-classic/2";
        readonly uint seed;
        readonly int limit;
        readonly List<string> accepted = new List<string>();
        ReferenceTurn game;
        Frame frame;

        // Both are needed to build a command. They advance together, once per accepted command.
        public long Tick => game.Turn;
        public long NextSequence => accepted.Count;

        public ClassicSession(uint seed, int maxTurns = 120)
        {
            if (maxTurns <= 0) throw new ArgumentOutOfRangeException(nameof(maxTurns));
            this.seed = seed;
            limit = maxTurns;
            game = ReferenceTurn.Classic(seed, maxTurns);
            frame = game.Observe();
        }

        // The whole history each time. The same instance is returned until a command is accepted.
        public Frame Read() => frame;

        // Turns an entry of Frame.Actions, such as "OBSERVE:garry" or "WAIT", into a command for now.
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
            if (game.Ended) rejection = "The watch has ended.";
            else if (command.Tick != Tick || command.Sequence != NextSequence) rejection = "That moment has passed.";
            else
            {
                string target = string.IsNullOrEmpty(command.Target) ? null : command.Target;
                var choice = game.Choices().FirstOrDefault(c => c.id == command.Id && c.target == target);
                // One answer for every refusal, so it cannot hint at someone he does not see.
                if (choice.input == null) rejection = "That is not possible now.";
                else
                {
                    // Resolve on a copy so a fault leaves the last valid turn in place.
                    var next = game.Snapshot(ReferenceTurn.Version);
                    next.Step(choice.input);
                    var seen = next.Observe();
                    game = next;
                    frame = seen;
                    accepted.Add(choice.input);
                }
            }
            return rejection == null;
        }

        // For storage only. The seed reveals who is infected, so never display or log this text.
        public string Save() => string.Join("|", Format, Text(seed), Text(limit), Text(game.MainState),
            Text(game.Weather), string.Join(" ", accepted));

        // Replays the accepted commands. A damaged save, or one from different rules, throws FormatException.
        public static ClassicSession Resume(string saved)
        {
            var fields = (saved ?? "").Split('|');
            if (fields.Length != 6 || fields[0] != Format) throw new FormatException("Incompatible watch");
            uint limit = Number(fields[2]);
            if (limit == 0 || limit > int.MaxValue) throw new FormatException("Invalid watch");
            var session = new ClassicSession(Number(fields[1]), (int)limit);
            if (fields[5].Length > 0)
                foreach (string input in fields[5].Split(' '))
                {
                    var choice = session.game.Choices().FirstOrDefault(c => c.input == input);
                    if (choice.input == null || !session.TrySubmit(new Command(session.Tick, session.NextSequence,
                        choice.id, choice.target), out _)) throw new FormatException("Invalid watch");
                }
            if (session.game.MainState != Number(fields[3]) || session.game.Weather != Number(fields[4]))
                throw new FormatException("Incompatible watch");
            return session;
        }

        static string Text(long value) => value.ToString(CultureInfo.InvariantCulture);
        static uint Number(string text) =>
            uint.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out uint value)
                ? value : throw new FormatException("Invalid watch");
    }
}
