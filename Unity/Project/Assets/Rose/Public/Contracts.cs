using System;
using System.Collections.Generic;

namespace Rose.Public
{
    public sealed class Perception
    {
        public readonly long Number, Occurred, Observed;
        public readonly string Source, Caption, Direction, Cue;
        public readonly IReadOnlyList<string> Audience, Participants;
        // The turn a speaker says they are describing, or null when they name none.
        // It dates the claim only. The claim itself may be a lie.
        public readonly long? ClaimedTurn;

        public Perception(long number, long occurred, long observed, string source,
            string caption, string direction, string cue, string[] audience, string[] participants)
            : this(number, occurred, observed, source, caption, direction, cue, audience, participants, null) { }

        public Perception(long number, long occurred, long observed, string source, string caption,
            string direction, string cue, string[] audience, string[] participants, long? claimedTurn)
        {
            if (number <= 0 || occurred < 0 || observed < occurred || string.IsNullOrWhiteSpace(caption) ||
                claimedTurn < 0 || claimedTurn > occurred)
                throw new ArgumentException("Invalid perception");
            Number = number;
            Occurred = occurred;
            Observed = observed;
            Source = source;
            Caption = caption;
            Direction = direction;
            Cue = cue;
            Audience = Array.AsReadOnly((string[])audience.Clone());
            Participants = Array.AsReadOnly((string[])participants.Clone());
            ClaimedTurn = claimedTurn;
        }
    }

    public sealed class Frame
    {
        public readonly IReadOnlyList<string> Objects, Actions, Route;
        public readonly IReadOnlyList<Perception> Events;

        public Frame(string[] objects, string[] actions, string[] route, Perception[] events)
        {
            Objects = Array.AsReadOnly((string[])objects.Clone());
            Actions = Array.AsReadOnly((string[])actions.Clone());
            Route = Array.AsReadOnly((string[])route.Clone());
            Events = Array.AsReadOnly((Perception[])events.Clone());
            long last = 0;
            foreach (var e in Events)
            {
                if (e.Number <= last) throw new ArgumentException("Unordered events");
                last = e.Number;
            }
        }
    }

    public readonly struct Command
    {
        public readonly long Tick, Sequence;
        public readonly string Id, Target;
        public Command(long tick, long sequence, string id, string target)
        {
            if (tick < 0 || sequence < 0 || string.IsNullOrWhiteSpace(id))
                throw new ArgumentException("Invalid command");
            Tick = tick;
            Sequence = sequence;
            Id = id;
            Target = target;
        }
    }

    public interface ISession
    {
        Frame Read();
        bool TrySubmit(Command command, out string rejection);
    }
}
