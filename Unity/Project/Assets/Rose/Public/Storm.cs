using System;
using System.Collections.Generic;

namespace Rose.Public
{
    public enum StormPart
    {
        Evening, Supper, Dark, Ice, Morning, Breakfast, Tonight, End,
        Thaw, SecondSupper, Rounds, Count
    }
    public enum StormKind { Say, Talk, Look, Work, Go, Rota, Next }

    // One line on the page. Speaker is a crew ID, or null for what MacReady sees and does.
    public sealed class StormLine
    {
        public readonly string Speaker, Text;
        // The previous exchange is complete. Reading on costs no action.
        public readonly bool StartsExchange;
        public StormLine(string speaker, string text, bool startsExchange = false)
        {
            if (string.IsNullOrWhiteSpace(text)) throw new ArgumentException("Empty line");
            Speaker = speaker;
            Text = text;
            StartsExchange = startsExchange;
        }
    }

    // Id goes back to the session as a command. Cost is in hours indoors and in warmth outside.
    public sealed class StormOffer
    {
        public readonly string Id, Label, Hint, Target;
        public readonly StormKind Kind;
        public readonly int Cost;
        public StormOffer(string id, string label, StormKind kind, int cost, string target, string hint)
        {
            if (string.IsNullOrWhiteSpace(id) || string.IsNullOrWhiteSpace(label) || cost < 0)
                throw new ArgumentException("Invalid offer");
            Id = id;
            Label = label;
            Kind = kind;
            Cost = cost;
            Target = target;
            Hint = hint;
        }
    }

    // Only what MacReady can tell by looking. Nothing here says who is human.
    public sealed class StormPerson
    {
        public readonly string Id, Place, Mood, Condition, Job;
        public readonly bool Alive, Here;
        public StormPerson(string id, string place, string mood, string condition, string job, bool alive, bool here)
        {
            Id = id;
            Place = place;
            Mood = mood;
            Condition = condition;
            Job = job;
            Alive = alive;
            Here = here;
        }
    }

    public sealed class StormNote
    {
        public readonly string Subject, Heading, Text;
        public StormNote(string subject, string heading, string text)
        {
            Subject = subject;
            Heading = heading;
            Text = text;
        }
    }

    public sealed class StormView
    {
        public StormPart Part { get; }
        public string Clock { get; }
        public string Place { get; }
        public string Goal { get; }
        public string Talking { get; }
        public bool Dark { get; }
        // Warmth and Bag matter outside. Hours count down while there is work to do.
        public int Hours { get; }
        public int Warmth { get; }
        public int Food { get; }
        public int Fuel { get; }
        public int Kits { get; }
        public int Parts { get; }
        public int Water { get; }
        public int BagRoom { get; }
        public IReadOnlyList<string> Bag { get; }
        public IReadOnlyList<StormLine> Lines { get; }
        public IReadOnlyList<StormOffer> Offers { get; }
        public IReadOnlyList<StormPerson> Crew { get; }
        public IReadOnlyList<StormNote> Notes { get; }

        public StormView(StormPart part, string clock, string place, string goal, string talking, bool dark,
            int hours, int warmth, int food, int fuel, int kits, int parts, int bagRoom, string[] bag,
            StormLine[] lines, StormOffer[] offers, StormPerson[] crew, StormNote[] notes, int water)
        {
            Part = part;
            Clock = clock;
            Place = place;
            Goal = goal;
            Talking = talking;
            Dark = dark;
            Hours = hours;
            Warmth = warmth;
            Food = food;
            Fuel = fuel;
            Kits = kits;
            Parts = parts;
            Water = water;
            BagRoom = bagRoom;
            Bag = Array.AsReadOnly((string[])bag.Clone());
            Lines = Array.AsReadOnly((StormLine[])lines.Clone());
            Offers = Array.AsReadOnly((StormOffer[])offers.Clone());
            Crew = Array.AsReadOnly((StormPerson[])crew.Clone());
            Notes = Array.AsReadOnly((StormNote[])notes.Clone());
        }
    }
}
