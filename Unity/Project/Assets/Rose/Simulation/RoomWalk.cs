using System;
using System.Collections.Generic;

namespace Rose.Simulation
{
    public readonly struct Spot : IEquatable<Spot>
    {
        public readonly int X, Row;
        public Spot(int x, int row) { X = x; Row = row; }
        public bool Equals(Spot other) => X == other.X && Row == other.Row;
        public override bool Equals(object obj) => obj is Spot other && Equals(other);
        public override int GetHashCode() => Row * 35 + X;
    }

    public enum Footfall { Still, Walk, Act }

    // Only the Rec Room. Feet may pass the back of the seats and either end of the table.
    public sealed class RoomWalk
    {
        public const int Limit = 17, End = 24, Front = 17, Side = 14;
        public Rehearsal Room { get; }
        public Spot Position { get; private set; }
        public int Pending { get; private set; } = -1;
        public string Bookmark => Room.History + "/" + Position.Row.ToString(System.Globalization.CultureInfo.InvariantCulture);
        public bool Moving => path.Count > 0;
        public IReadOnlyList<Spot> Path => path;
        readonly List<Spot> path = new List<Spot>();
        const int Width = 35, Count = Width * (End + 1);
        readonly int[] queue = new int[Count], parent = new int[Count];

        public RoomWalk(string bookmark = "R1")
        {
            if (string.IsNullOrEmpty(bookmark)) throw new FormatException();
            int slash = bookmark.IndexOf('/');
            Room = new Rehearsal(slash < 0 ? bookmark : bookmark.Substring(0, slash));
            int row = Room.Outside ? Side : 18;
            if (slash >= 0 && !int.TryParse(bookmark.Substring(slash + 1),
                System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out row))
                throw new FormatException("Invalid aisle");
            if (Room.Outside && row == 7) row = Side; // Earlier Field trial position.
            Position = new Spot(Room.X, row);
            if (!Open(Position) || (Room.Outside && row != Side)) throw new FormatException("Invalid position");
        }

        public static bool Open(Spot p) => p.X >= -Limit && p.X <= Limit && p.Row >= 0 && p.Row <= End &&
            (Math.Abs(p.X) >= 14 || p.Row < 2 || p.Row >= 14);

        public static Spot Place(int x) => new Spot(x, Math.Abs(x) == Limit ? Side : Front);

        public void Cancel()
        {
            Pending = -1;
            path.Clear();
        }

        public bool Approach(int action)
        {
            if (action < 0 || action >= Room.Offers.Length) return false;
            var target = Place(Room.Targets[action]);
            if (Room.Outside)
            {
                if (!target.Equals(Position)) return false;
                Cancel();
            }
            else if (!Walk(target)) return false;
            Pending = action;
            return true;
        }

        static int Index(Spot p) => p.Row * Width + p.X + Limit;
        static Spot Cell(int index) => new Spot(index % Width - Limit, index / Width);

        static bool Clear(Spot start, Spot end)
        {
            if (!Open(end)) return false;
            if (start.X == end.X || start.Row == end.Row) return true;
            return Open(new Spot(start.X, end.Row)) && Open(new Spot(end.X, start.Row));
        }

        public bool Walk(Spot target)
        {
            if (Room.Outside || !Open(target)) return false;
            Cancel();
            if (Position.Equals(target)) return true;

            // Prefer a straight approach. For an obstructed route find a shortest path
            // in whole walking ticks, without passing diagonally through a corner.
            var p = Position;
            while (!p.Equals(target))
            {
                var next = new Spot(p.X + Math.Sign(target.X - p.X), p.Row + Math.Sign(target.Row - p.Row));
                if (!Clear(p, next)) break;
                path.Add(next);
                p = next;
            }
            if (p.Equals(target)) return true;
            path.Clear();
            Array.Clear(parent, 0, parent.Length);
            int start = Index(Position), goal = Index(target);
            int head = 0, tail = 0;
            queue[tail++] = start;
            parent[start] = -1;
            while (head < tail && parent[goal] == 0)
            {
                int index = queue[head++];
                p = Cell(index);
                int sx = Math.Sign(target.X - p.X), sy = Math.Sign(target.Row - p.Row);
                // Try the direct step and cardinal directions before detouring.
                Visit(sx, sy);
                Visit(sx, 0);
                Visit(0, sy);
                for (int d = 0; d < 8; d++) Visit(Dx[d], Dy[d]);

                void Visit(int dx, int dy)
                {
                    var q = new Spot(p.X + dx, p.Row + dy);
                    if (!Clear(p, q)) return;
                    int j = Index(q);
                    if (parent[j] != 0) return;
                    parent[j] = index + 1;
                    queue[tail++] = j;
                }
            }
            if (parent[goal] == 0) return false;
            for (int i = goal; i != start; i = parent[i] - 1) path.Add(Cell(i));
            path.Reverse();
            return true;
        }

        static readonly int[] Dx = { 1, -1, 0, 0, 1, -1, 1, -1 };
        static readonly int[] Dy = { 0, 0, 1, -1, 1, 1, -1, -1 };

        public Footfall Tick(int horizontal = 0, int vertical = 0)
        {
            Spot next;
            if ((horizontal != 0 || vertical != 0) && !Room.Outside)
            {
                Cancel();
                int x = Position.X + Math.Sign(horizontal), y = Position.Row + Math.Sign(vertical);
                next = new Spot(x, y);
                if (!Clear(Position, next))
                {
                    next = new Spot(x, Position.Row);
                    if (!Open(next) || next.Equals(Position)) next = new Spot(Position.X, y);
                }
            }
            else if (Moving)
            {
                next = path[0];
                path.RemoveAt(0);
            }
            else
            {
                int action = Pending;
                Pending = -1;
                if (action < 0 || action >= Room.Offers.Length || !Position.Equals(Place(Room.Targets[action])))
                    return Footfall.Still;
                return Room.Step(action) ? Footfall.Act : Footfall.Still;
            }
            if (next.Equals(Position) || !Clear(Position, next)) return Footfall.Still;
            if (next.X != Position.X && !Room.Step(next.X < Position.X ? 8 : 9))
            {
                Cancel();
                return Footfall.Still;
            }
            Position = next;
            return Footfall.Walk;
        }
    }
}
