using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Rose.Simulation;

// Optional offline coverage for the Field room. Kept out of player and Editor assemblies.
public static class ExploreRoom
{
    static int paths, decisions, reloads;
    static readonly int[] ends = new int[4];

    static void Check(bool ok, string detail)
    {
        if (!ok) throw new InvalidOperationException(detail);
    }

    static RoomWalk Reload(RoomWalk a)
    {
        var b = new RoomWalk(a.Bookmark);
        var left = a.Room;
        var right = b.Room;
        Check(b.Bookmark == a.Bookmark && b.Position.Equals(a.Position) &&
            right.Caption == left.Caption && right.Speaker == left.Speaker &&
            right.Beat == left.Beat && right.Recording == left.Recording &&
            right.OnLine == left.OnLine && right.Playback == left.Playback &&
            right.CoverHeld == left.CoverHeld && right.TurnAway == left.TurnAway &&
            right.Signed == left.Signed && right.Glove == left.Glove && right.Flash == left.Flash &&
            right.Offers.SequenceEqual(left.Offers) && right.Targets.SequenceEqual(left.Targets) &&
            b.Pending == -1 && !b.Moving, "Reload mismatch at " + a.Bookmark);
        reloads++;
        return b;
    }

    static void Explore(RoomWalk a, bool backed, int depth)
    {
        Check(depth <= 20, "Dialogue loop at " + a.Bookmark);
        var room = a.Room;
        if (room.Offers.Length == 0)
        {
            Check(room.TurnAway || room.Signed || room.Glove || room.Speaker == Source.Glove,
                "Unexpected ending at " + a.Bookmark);
            paths++;
            ends[room.TurnAway ? 0 : room.Signed ? 1 : room.Glove ? 2 : 3]++;
            return;
        }
        for (int i = 0; i < room.Offers.Length; i++)
        {
            var b = Reload(a);
            Check(!b.Room.Recording || b.Room.CoverHeld, "Recording with a loose battery cover");
            // Cue / Back is intentionally repeatable. Explore each path with zero or one reversal.
            bool back = room.Beat == SceneBeat.Cue && i == 1;
            if (back && backed) continue;
            Check(b.Approach(i), "Unreachable action at " + b.Bookmark);
            for (int tick = 0; ; tick++)
            {
                Check(tick < 80, "Stalled approach");
                var step = b.Tick();
                if (step == Footfall.Act) break;
                Check(step == Footfall.Walk && b.Room.Beat == room.Beat, "Unexpected action during walk");
                var c = Reload(b);
                Check(c.Tick() == Footfall.Still && c.Room.Beat == room.Beat, "Reload committed a choice");
            }
            decisions++;
            Explore(Reload(b), backed || back, depth + 1);
        }
    }

    static bool Legal(Spot p, Spot q) =>
        !q.Equals(p) && Math.Abs(p.X - q.X) <= 1 && Math.Abs(p.Row - q.Row) <= 1 &&
        RoomWalk.Open(new Spot(q.X, p.Row)) && RoomWalk.Open(new Spot(p.X, q.Row)) && RoomWalk.Open(q);

    // Independent distance map. Only count diagonal steps if both adjacent sides are open.
    static Dictionary<Spot, int> Distances(Spot start)
    {
        var map = new Dictionary<Spot, int> { [start] = 0 };
        var pending = new Queue<Spot>();
        pending.Enqueue(start);
        while (pending.Count > 0)
        {
            var p = pending.Dequeue();
            for (int dx = -1; dx <= 1; dx++)
            for (int dy = -1; dy <= 1; dy++)
            {
                var q = new Spot(p.X + dx, p.Row + dy);
                if (!Legal(p, q) || map.ContainsKey(q)) continue;
                map[q] = map[p] + 1;
                pending.Enqueue(q);
            }
        }
        return map;
    }

    static void Routes()
    {
        var cells = new List<Spot>();
        for (int row = 0; row <= RoomWalk.End; row++)
        for (int x = -RoomWalk.Limit; x <= RoomWalk.Limit; x++)
        {
            var p = new Spot(x, row);
            if (RoomWalk.Open(p)) cells.Add(p);
        }
        var stops = new HashSet<Spot>(new[] {
            Rehearsal.Exit, Rehearsal.Palmer, Rehearsal.Norris, Rehearsal.Intercom
        }.Select(RoomWalk.Place));
        int routes = 0, steps = 0, longest = 0, arrivals = 0;
        foreach (var from in cells)
        {
            string bookmark = "R1" + new string(from.X < 0 ? '8' : '9', Math.Abs(from.X)) +
                "/" + from.Row.ToString(CultureInfo.InvariantCulture);
            var expected = Distances(from);
            Check(expected.Count == cells.Count, "Disconnected floor at " + bookmark);
            foreach (var dest in cells)
            {
                var a = new RoomWalk(bookmark);
                if (!a.Walk(dest) || a.Path.Count != expected[dest])
                    throw new InvalidOperationException($"Route from {bookmark} to {dest.X}/{dest.Row}");
                routes++;
                int len = 0;
                while (a.Moving)
                {
                    var p = a.Position;
                    Check(a.Tick() == Footfall.Walk && a.Position.X == a.Room.X && Legal(p, a.Position),
                        "Invalid step or stalled route");
                    Check(++len <= expected[dest], "Route loop");
                    steps++;
                }
                longest = Math.Max(len, longest);
                Check(dest.Equals(a.Position) && len == expected[dest], "Missed destination");
                if (stops.Contains(dest))
                {
                    Reload(a);
                    arrivals++;
                }
            }
            for (int i = -1; i <= 1; i++)
            for (int j = -1; j <= 1; j++)
            {
                var a = new RoomWalk(bookmark);
                var result = a.Tick(i, j);
                Check(result == Footfall.Still ? a.Position.Equals(from) :
                    result == Footfall.Walk && Legal(from, a.Position), "Invalid manual step");
                Reload(a);
            }
        }
        Check(cells.Count == 551 && arrivals == 4 * cells.Count, "Unreviewed change to floor or stops");
        Console.WriteLine($"PASS cells={cells.Count} pairs={routes} steps={steps} longest={longest} arrivals={arrivals}");
    }

    public static void Main()
    {
        Routes();
        Explore(new RoomWalk(), false, 0);
        Check(ends.SequenceEqual(new[] {16, 21, 21, 21}), "Unreviewed change to reachable outcomes");
        Console.WriteLine($"PASS dialogue paths={paths} decisions={decisions} reloads={reloads}");
        Console.WriteLine("PASS rewind,tag,take,leave=" + string.Join(",", ends));
    }
}
