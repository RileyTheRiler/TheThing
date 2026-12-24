using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;

namespace Rose.Presentation
{
    // A printed directory and a pencil trail. Only the current public offers can
    // move the player. The plan contains no collision, reach or door state.
    public sealed class StationMap
    {
        public readonly struct Stop
        {
            public readonly int X, Y;
            public readonly string Place;
            public readonly bool Crawl;

            public Stop(int x, int y, string place, bool crawl = false)
            {
                X = x;
                Y = y;
                Place = place;
                Crawl = crawl;
            }
        }

        // Map references for the named destinations printed on the vent controls.
        static readonly Dictionary<string, Stop> grates = new Dictionary<string, Stop>
        {
            ["v_nw"] = new Stop(2, 2, "Infirmary", true),
            ["v_nc"] = new Stop(7, 2, "Mess Hall", true),
            ["v_ne_in"] = new Stop(13, 2, "Radio Room", true),
            ["v_ne"] = new Stop(17, 2, "Storage", true),
            ["v_cw"] = new Stop(2, 8, "Sleeping Quarters", true),
            ["v_cc"] = new Stop(7, 8, "Rec Room", true),
            ["v_ce_in"] = new Stop(13, 8, "Corridor (13,8)", true),
            ["v_ce"] = new Stop(17, 8, "Corridor (17,8)", true),
            ["v_sw"] = new Stop(2, 17, "Kennel", true),
            ["v_sc"] = new Stop(7, 17, "Hangar", true),
            ["v_se_in"] = new Stop(13, 17, "Corridor (13,17)", true),
            ["v_se"] = new Stop(17, 17, "Generator", true)
        };

        const string Step = "MacReady moves ";
        const string Crawl = "MacReady crawls through vents to ";
        readonly List<Stop> trail = new List<Stop>();
        readonly List<int> nearby = new List<int>();
        readonly Dictionary<string, int> offers = new Dictionary<string, int>();
        // The chart shows one line at a time. Looking at a report can cover
        // the route in progress, but never changes its destination or door.
        readonly StationPlan route = new StationPlan();
        public StationPlan Preview { get; private set; }
        public StationPlan Plan => Preview ?? route;

        public void PreviewRoom(int index)
        {
            if (!Located || index < 0 || index >= StationPlan.Rooms.Count) return;
            Preview = new StationPlan();
            Preview.Select(this,index);
        }

        public void ClosePreview() => Preview = null;

        public int Count => trail.Count;
        public Stop At(int index) => trail[index];
        public Stop Here => trail[Count-1];
        public bool Located { get; private set; }
        public Perception Signal { get; private set; }
        public Perception Notice { get; private set; }
        public WatchEnding Ending { get; private set; }
        public string Outcome => Ending?.Outcome;
        public string PowerReport { get; private set; }
        public bool HasDrum { get; private set; }
        public bool CanListen { get; private set; }
        public Perception Refuel { get; private set; }
        public int Crawls { get; private set; }
        public int NearbyCount => nearby.Count;
        public int Nearby(int index) => index >= 0 && index < nearby.Count ? nearby[index] : -1;
        public int Offer(string action) => offers.TryGetValue(action, out int index) ? index : -1;
        public static IEnumerable<Stop> Grates => grates.Values;
        public static bool Destination(string action, out Stop stop)
        {
            stop = default;
            return action.StartsWith("VENT_MOVE:", StringComparison.Ordinal) &&
                grates.TryGetValue(action.Substring(10), out stop);
        }

        public static string VentLabel(string id)
        {
            if (!grates.TryGetValue(id, out var stop)) return id.ToUpperInvariant();
            return stop.Place == "Sleeping Quarters" ? "Quarters" :
                stop.Place.Replace("Corridor (", "Hall ").TrimEnd(')');
        }

        internal static bool Thermal(Perception e) => (e.Source == "Station" || e.Source == "MacReady") &&
            (e.Caption.StartsWith("CRITICAL COLD:",StringComparison.Ordinal) ||
             e.Caption.StartsWith("HYPOTHERMIA ",StringComparison.Ordinal));

        internal static bool Repair(Perception e) => (e.Source == "MacReady" || e.Source == "Station") &&
            (e.Caption.Contains(" restores generator power") ||
             e.Caption == "The generator coughs back to life. Power is restored.");

        // The same public interruptions apply at the ropes and while waiting
        // after a radio call. No hidden location or temperature is consulted.
        internal static string ThreatInReach(Frame frame)
        {
            var target = frame.Actions.FirstOrDefault(a => a.StartsWith("ATTACK:",StringComparison.Ordinal) &&
                !frame.Actions.Contains("OBSERVE:"+a.Substring(7)));
            return target?.Substring(7);
        }

        internal static bool ColdWarning(Frame frame)
        {
            var temperature = frame.Events.LastOrDefault(e => Thermal(e) || Repair(e));
            return temperature != null && Thermal(temperature);
        }

        public void ReplaceFrom(Frame frame)
        {
            ClosePreview();
            offers.Clear();
            nearby.Clear();
            for (int i = 0; i < frame.Actions.Count; i++)
            {
                string action = frame.Actions[i];
                offers[action] = i;
                if (action == "CALL_RESCUE") nearby.Insert(0, i);
                // Only physical station controls belong on the map. A new crew
                // command must never silently take over a numbered vent shortcut.
                else if (action == "REPAIR_RADIO" || action == "REPAIR_GENERATOR" || action == "FETCH_FUEL" || action == "REFUEL" ||
                    action.StartsWith("VENT_MOVE:", StringComparison.Ordinal) ||
                    action.StartsWith("OPEN:", StringComparison.Ordinal) ||
                    action.StartsWith("CLOSE:", StringComparison.Ordinal) ||
                    action.StartsWith("LOCK:", StringComparison.Ordinal) ||
                    action.StartsWith("UNLOCK:", StringComparison.Ordinal)) nearby.Add(i);
            }

            // Full history on load and after every action. Never inspect the save.
            trail.Clear();
            trail.Add(new Stop(7, 7, "Rec Room"));
            Located = true;
            Crawls = 0;
            HasDrum = false;
            Ending = null;
            PowerReport = null;
            Signal = Notice = Refuel = null;
            int priority = 0;
            foreach (var item in frame.Events)
            {
                if (item.Source == "MacReady" && item.Participants.Count == 0 && PlotWalkOrCrawl(item.Caption)) continue;
                // Keep the result of a deliberate action visible through same-turn
                // background reports. Critical cold warnings take priority over chatter.
                int rank = ReadStationReport(item) ? 4 :
                    item.Caption.StartsWith("HYPOTHERMIA WARNING:", StringComparison.Ordinal) ? 3 :
                    item.Source == "Station" ? 2 : 1;
                if (Notice != null && item.Observed == Notice.Observed && rank <= priority) continue;
                priority = rank;
                Notice = item;
            }
            CanListen = Signal != null && Offer("WAIT") >= 0 && !ColdWarning(frame) &&
                ThreatInReach(frame) == null;
            if (frame.Actions.Count != 0)
            {
                Plan.Trace(this);
                return;
            }
            Plan.Close();
            if (frame.Events.Count == 0) return;
            Notice = frame.Events[frame.Events.Count-1];
            Ending = WatchEnding.Read(frame,false);
        }

        // Keep the last report the player actually heard. Never project the gauge,
        // deduce a saboteur or count a crew member's drum as the player's.
        bool ReadStationReport(Perception item)
        {
            if (item.Source != "MacReady" && item.Source != "Station") return false;
            string line = item.Caption;
            if (line.StartsWith("Power cuts out across Outpost 31!", StringComparison.Ordinal) ||
                line == "The generator coughs, sputters and dies. The tank is dry.") PowerReport = "Power out";
            else if (line == "The generator coughs back to life. Power is restored." ||
                line.EndsWith(" restores generator power.", StringComparison.Ordinal)) PowerReport = "Power back";

            if (item.Source == "MacReady" && item.Participants.Count == 0 &&
                line.StartsWith("MacReady snags in the duct (", StringComparison.Ordinal)) return true;
            if (item.Source != "MacReady" || item.Participants.Count != 1 || item.Participants[0] != "macready")
                return false;
            if (line.StartsWith("MacReady raises McMurdo.", StringComparison.Ordinal)) Signal = item;
            else if (line.StartsWith("MacReady shoulders a fuel drum (", StringComparison.Ordinal)) HasDrum = true;
            else if (line.StartsWith("MacReady pours a drum into the generator tank (", StringComparison.Ordinal))
            {
                Refuel = item;
                HasDrum = false;
            }
            else if (line.StartsWith("MacReady restores generator power (", StringComparison.Ordinal)) PowerReport = "Power back";
            else return line.StartsWith("MacReady fails to restart the generator (", StringComparison.Ordinal) ||
                line.StartsWith("MacReady gets the radio working again (", StringComparison.Ordinal) ||
                line.StartsWith("MacReady can't make sense of the torn wiring (", StringComparison.Ordinal);
            return true;
        }

        // Frame.Route is currently empty. Use only positive, first-person travel
        // receipts. A snag, a crew sighting or a spoken room name is never a step.
        // Return true for ordinary steps only. Keep vent results in the news.
        bool PlotWalkOrCrawl(string line)
        {
            if (line.StartsWith(Crawl, StringComparison.Ordinal))
            {
                foreach (var stop in grates.Values)
                    if (line == Crawl + stop.Place + ".")
                    {
                        trail.Add(stop);
                        Crawls++;
                        Located = true;
                        return false;
                    }
                Located = false;
                return false;
            }
            if (!line.StartsWith(Step, StringComparison.Ordinal)) return false;
            int start = Step.Length + 5;
            if (!Located || line.Length <= start+1 || line.Substring(Step.Length+1,4) != " to " ||
                !line.EndsWith(".", StringComparison.Ordinal)) { Located = false; return false; }
            int x = Here.X, y = Here.Y;
            switch (line[Step.Length])
            {
                case 'N': y--; break;
                case 'S': y++; break;
                case 'E': x++; break;
                case 'W': x--; break;
                default: Located = false; return false;
            }
            if (x < 0 || y < 0 || x >= 20 || y >= 20) { Located = false; return false; }
            trail.Add(new Stop(x, y, line.Substring(start, line.Length-start-1)));
            return true;
        }
    }
}
