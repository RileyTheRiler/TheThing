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
        // The number of the earlier entry this answers, when MacReady asked about one through Frame.Claims.
        public readonly long? ReplyTo;

        public Perception(long number, long occurred, long observed, string source,
            string caption, string direction, string cue, string[] audience, string[] participants)
            : this(number, occurred, observed, source, caption, direction, cue, audience, participants, null) { }

        public Perception(long number, long occurred, long observed, string source, string caption,
            string direction, string cue, string[] audience, string[] participants, long? claimedTurn)
            : this(number, occurred, observed, source, caption, direction, cue, audience, participants, claimedTurn, null) { }

        public Perception(long number, long occurred, long observed, string source, string caption,
            string direction, string cue, string[] audience, string[] participants, long? claimedTurn, long? replyTo)
        {
            if (number <= 0 || occurred < 0 || observed < occurred || string.IsNullOrWhiteSpace(caption) ||
                claimedTurn < 0 || claimedTurn > occurred || replyTo <= 0 || replyTo >= number)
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
            ReplyTo = replyTo;
        }
    }

    // A dated statement in the history that its speaker can be asked about now.
    public sealed class ClaimOffer
    {
        // The statement's Perception.Number and ClaimedTurn.
        public readonly long Event, ClaimedTurn;
        // The crew ID of whoever said it, who is the one to answer. Never someone only named in the quote.
        public readonly string Speaker;
        // Goes to Prepare unchanged, like an entry of Frame.Actions.
        public readonly string Action;

        public ClaimOffer(long number, string speaker, long claimedTurn, string action)
        {
            if (number <= 0 || claimedTurn < 0 || string.IsNullOrWhiteSpace(speaker) || string.IsNullOrWhiteSpace(action))
                throw new ArgumentException("Invalid claim offer");
            Event = number;
            Speaker = speaker;
            ClaimedTurn = claimedTurn;
            Action = action;
        }
    }

    public sealed class Frame
    {
        public readonly IReadOnlyList<string> Objects, Actions, Route;
        public readonly IReadOnlyList<Perception> Events;
        // Kept apart from Actions, which lists everything else that can be done. In order of Event.
        public readonly IReadOnlyList<ClaimOffer> Claims;

        public Frame(string[] objects, string[] actions, string[] route, Perception[] events)
            : this(objects, actions, route, events, Array.Empty<ClaimOffer>()) { }

        public Frame(string[] objects, string[] actions, string[] route, Perception[] events, ClaimOffer[] claims)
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
            Claims = Array.AsReadOnly((ClaimOffer[])claims.Clone());
            foreach (var claim in Claims)
            {
                bool matched = false;
                foreach (var e in Events)
                    matched |= e.Number == claim.Event && e.ClaimedTurn == claim.ClaimedTurn &&
                        string.Equals(e.Source, claim.Speaker, StringComparison.OrdinalIgnoreCase);
                if (!matched) throw new ArgumentException("Claim offer without its statement");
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
