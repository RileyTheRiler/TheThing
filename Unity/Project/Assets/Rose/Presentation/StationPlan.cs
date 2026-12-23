using System;
using System.Collections.Generic;

namespace Rose.Presentation
{
    // The same printed floor plan supplies both the drawing and walking estimates.
    // It knows nothing about the state of a door, the crew or future actions.
    public sealed class StationPlan
    {
        public const int Size = 20;
        const int Area = Size*Size;
        public const int Radio = 2, Storage = 3, Generator = 9;

        public readonly struct Room
        {
            public readonly int X, Y, Width, Height;
            public readonly string Name, Sign;

            public Room(int x, int y, int width, int height, string name, string sign)
            {
                X = x;
                Y = y;
                Width = width;
                Height = height;
                Name = name;
                Sign = sign;
            }
        }

        public readonly struct Sill
        {
            public readonly int X, Y;
            public readonly bool Across;
            public Sill(int x, int y, bool across)
            {
                X = x;
                Y = y;
                Across = across;
            }
            internal int B => Y*Size+X;
            internal int A => B-(Across ? Size : 1);
        }

        public static readonly IReadOnlyList<Room> Rooms = Array.AsReadOnly(new[]
        {
            new Room(0,0,5,5,"Infirmary","MED"),
            new Room(5,0,5,5,"Mess Hall","MESS"),
            new Room(11,0,4,5,"Radio Room","RADIO"),
            new Room(15,0,5,5,"Storage","STORE"),
            new Room(0,6,5,5,"Sleeping Quarters","BUNKS"),
            new Room(5,5,6,6,"Rec Room","REC"),
            new Room(11,11,4,4,"Lab","LAB"),
            new Room(0,15,5,5,"Kennel","KENNEL"),
            new Room(5,15,6,5,"Hangar","HANGAR"),
            new Room(15,15,5,5,"Generator","GEN")
        });

        public static readonly IReadOnlyList<Sill> Sills = Array.AsReadOnly(new[]
        {
            new Sill(2,5,true), new Sill(5,2,false), new Sill(7,5,true), new Sill(10,2,false),
            new Sill(11,2,false), new Sill(12,5,true), new Sill(15,2,false), new Sill(17,5,true),
            new Sill(2,6,true), new Sill(5,8,false), new Sill(2,11,true), new Sill(7,11,true),
            new Sill(11,7,false), new Sill(11,12,false), new Sill(15,12,false), new Sill(12,15,true),
            new Sill(5,17,false), new Sill(11,17,false), new Sill(15,17,false), new Sill(19,15,true)
        });

        // Trace open floor, keeping clear of the signed equipment strip at the
        // top of each room. Only the printed thresholds connect adjacent spaces.
        static readonly int[] roomAt = new int[Area];
        static readonly List<int>[] links = new List<int>[Area];
        static StationPlan()
        {
            for (int i=0; i<Area; i++) roomAt[i] = -1;
            for (int i=0; i<Rooms.Count; i++)
            {
                var room = Rooms[i];
                for (int y=room.Y; y<room.Y+room.Height; y++)
                    for (int x=room.X; x<room.X+room.Width; x++) roomAt[y*Size+x] = i;
            }
            for (int i=0; i<Area; i++)
            {
                int room = roomAt[i];
                if (room < 0 || i/Size != Rooms[room].Y) links[i] = new List<int>(4);
            }
            foreach (var sill in Sills)
            {
                if (links[sill.B] == null) links[sill.B] = new List<int>(2);
                Connect(sill.A,sill.B);
            }
            for (int i=0; i<Area; i++)
            {
                if (i%Size < Size-1 && roomAt[i] == roomAt[i+1]) Connect(i,i+1);
                if (i+Size < Area && roomAt[i] == roomAt[i+Size]) Connect(i,i+Size);
            }
        }

        static void Connect(int a, int b)
        {
            if (links[a] == null || links[b] == null) return;
            links[a].Add(b);
            links[b].Add(a);
        }

        public readonly struct Entrance
        {
            public readonly string Side;
            public readonly int Inside, Outside, Steps;
            internal Entrance(Sill sill, bool fromA, int steps)
            {
                Inside = fromA ? sill.B : sill.A;
                Outside = fromA ? sill.A : sill.B;
                Side = sill.Across ? (fromA ? "North" : "South") : (fromA ? "West" : "East");
                Steps = steps;
            }
        }

        readonly int[] previous = new int[Area], distance = new int[Area], queue = new int[Area];
        readonly List<Entrance> doors = new List<Entrance>(4);
        readonly List<int> path = new List<int>();
        public int Destination { get; private set; } = -1;
        public int Selected { get; private set; } = -1;
        public int Count => doors.Count;
        public Entrance Door(int index) => doors[index];
        public int Steps => path.Count-1;
        public int Tile(int step) => path[step];
        public bool Arrived => Steps == 0;
        public bool Open { get; private set; }
        public string Next { get; private set; }

        public void Close()
        {
            Open = false;
            Destination = Selected = -1;
            doors.Clear();
            path.Clear();
            Next = null;
        }

        public void Select(StationMap map, int room)
        {
            if (!map.Located || room < 0 || room >= Rooms.Count) return;
            Open = true;
            Selected = -1;
            Destination = room;
            Trace(map);
        }

        internal void Trace(StationMap map)
        {
            if (!Open) return;
            if (!map.Located) { Close(); return; }
            int origin = map.Here.Y*Size+map.Here.X;
            int preferred = Selected < 0 ? -1 : doors[Selected].Inside;
            doors.Clear();
            path.Clear();
            Selected = -1;
            Next = null;
            if (roomAt[origin] == Destination) { path.Add(origin); return; }
            if (links[origin] == null) return;

            // A path to the far door must not shortcut through the room being approached.
            Explore(origin,Destination);
            int best = -1;
            foreach (var sill in Sills)
            {
                bool fromA = roomAt[sill.B] == Destination;
                if (!fromA && roomAt[sill.A] != Destination) continue;
                int outside = fromA ? sill.A : sill.B;
                if (distance[outside] < 0) continue;
                var door = new Entrance(sill, fromA, distance[outside]+1);
                if (door.Inside == preferred || best < 0 ||
                    (doors[best].Inside != preferred && door.Steps < doors[best].Steps)) best = doors.Count;
                doors.Add(door);
            }
            Choose(best);
        }

        public static int RoomAt(int tile) => tile >= 0 && tile < Area ? roomAt[tile] : -1;

        // A report can point inside a room or out in the hall. The pencilled line
        // is only a suggestion. The walker still needs a fresh MOVE at every tile.
        public void TraceTo(int origin, int goal)
        {
            Close();
            if (origin < 0 || origin >= Area || goal < 0 || goal >= Area || links[origin] == null) return;
            Explore(origin);
            if (distance[goal] >= 0) FinishPath(goal);
        }

        void Explore(int origin, int? avoid = null)
        {
            for (int i=0; i<Area; i++) distance[i] = -1;
            distance[origin] = 0;
            queue[0] = origin;
            int tail = 1;
            for (int i=0; i<tail; i++)
            {
                int tile = queue[i];
                foreach (int next in links[tile])
                {
                    if (distance[next] >= 0 || roomAt[next] == avoid) continue;
                    distance[next] = distance[tile]+1;
                    previous[next] = tile;
                    queue[tail++] = next;
                }
            }
        }

        public void Choose(int index)
        {
            if (!Open || index < 0 || index >= Count) return;
            Selected = index;
            var door = doors[index];
            path.Clear();
            path.Add(door.Inside);
            FinishPath(door.Outside);
        }

        void FinishPath(int end)
        {
            for (int p=end; ; p=previous[p])
            {
                path.Add(p);
                if (distance[p] == 0) break;
            }
            path.Reverse();
            if (path.Count < 2) return;
            int delta = path[1]-path[0];
            Next = delta == -Size ? "MOVE:N" : delta == Size ? "MOVE:S" : delta == 1 ? "MOVE:E" : "MOVE:W";
        }
    }
}
