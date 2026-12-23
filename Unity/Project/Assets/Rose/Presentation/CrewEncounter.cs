using System;
using System.Linq;
using System.Text.RegularExpressions;
using Rose.Public;

namespace Rose.Presentation
{
    // A short exchange cut from MacReady's public history. The speakers and
    // subjects come from the receipts, never from names inside a quotation.
    public sealed class CrewEncounter
    {
        const string Seen = "Seen at the grate";
        static readonly Regex relativeTime = new Regex(
            @"[ ""](?:just now|(?<last>[Ll]ast shift)|(?<ago>[1-9][0-9]{0,2}) shifts back)(?=\.| I was )");
        static readonly Regex roomName = new Regex(@"\bthe (" +
            string.Join("|",StationPlan.Rooms.Select(room => Regex.Escape(room.Name))) + @"|corridors)\b");

        public string First { get; private set; }
        public string Second { get; private set; }
        public string Heading { get; private set; }
        public Perception Lead { get; private set; }
        public Perception Alongside { get; private set; }
        public Perception Reaction { get; private set; }
        public bool BothWatched { get; private set; }
        public bool Ambushed { get; private set; }
        public bool NoNews { get; private set; }
        public int ReportedRoom { get; private set; } = -1;

        public bool Includes(string id) => id != null && (id == First || id == Second);

        static string Subject(Perception item) => item.Participants.Count == 1 ?
            CrewRecord.CrewId(item.Participants[0]) : null;

        static string Name(string id) => id == "macready" ? "MacReady" : char.ToUpperInvariant(id[0])+id.Substring(1);

        static bool Quote(Perception item) => CrewRecord.Byline(item) != null &&
            item.Caption.StartsWith(item.Source+": \"",StringComparison.Ordinal) &&
            item.Caption.EndsWith("\"",StringComparison.Ordinal);

        // "Last shift" and "2 shifts back" can refer to the same turn.
        // Date only an unambiguous statement, relative to when it was spoken.
        // The label describes the claim. It is not a new piece of evidence.
        static long? About(Perception item)
        {
            if (!Quote(item) || item.Occurred != item.Observed) return null;
            var time = relativeTime.Match(item.Caption);
            if (!time.Success || time.NextMatch().Success) return null;
            int ago = time.Groups["last"].Success ? 1 : 0;
            if (time.Groups["ago"].Success && !int.TryParse(time.Groups["ago"].Value,out ago)) return null;
            return ago <= item.Occurred ? item.Occurred-ago : (long?)null;
        }

        // A place mentioned in a dated claim is a lead, never a crew position.
        // Don't choose between two rooms or interpret a corridor as a room.
        static int Room(Perception item)
        {
            if (!About(item).HasValue) return -1;
            var place = roomName.Match(item.Caption);
            if (!place.Success || place.NextMatch().Success) return -1;
            for (int i=0; i<StationPlan.Rooms.Count; i++)
                if (StationPlan.Rooms[i].Name == place.Groups[1].Value) return i;
            return -1;
        }

        CrewEncounter WithReportedPlace()
        {
            int room = Room(Lead);
            if (room >= 0 && (Alongside == null || !Quote(Alongside) || Room(Alongside) == room))
                ReportedRoom = room;
            return this;
        }

        // A first-person attack takes priority over someone else's account.
        // Only an immediate receipt naming this specific attacker qualifies.
        static bool Ambush(Perception item) => item.Source == "MacReady" && item.Occurred == item.Observed &&
            Subject(item) is string id && item.Caption == "MacReady fights off an ambush by "+Name(id)+" (-1 HP).";

        // Only a few direct, observable changes warrant breaking into play.
        // Ordinary alibis, the station feed and routine gossip stay in the file.
        static string Signal(Perception item)
        {
            string id = Subject(item);
            string line = item.Caption;
            if (item.Source == "MacReady" && id != null)
            {
                string name = Name(id);
                if (line == name+" watches MacReady climb out of the vent, and says nothing.") return Seen;
                if (line == name+" will not stay alone with MacReady.") return "Keeping clear";
                if (line == name+" has been looking for MacReady.") return "Looking for you";
            }
            if (!Quote(item) || item.Participants.Count != 1 || id == CrewRecord.Byline(item)) return null;
            if (id == null && item.Participants[0] != "macready") return null;
            string who = Name(item.Participants[0]);
            bool Says(string words) => line.StartsWith(item.Source+": \""+words,StringComparison.Ordinal);
            if (Says(who+" came at me in ")) return "Word of an attack";
            if (Says("I saw "+who+" climb out of the vent in ") || Says("I saw "+who+" standing over torn wiring in ")) return "A witness";
            if (Says(who+" says we were together in ") || Says(who+" has given two different stories about ") ||
                Says(who+" claims ")) return "A challenge";
            return null;
        }

        // A quiet look has no receipt. Gossip or another crew member's question
        // about the same person must not become the result of that look.
        public static bool IsLook(Perception item, string target)
        {
            if (item.Source != "MacReady" || Subject(item) != target || target == null) return false;
            string line = item.Caption;
            string name = Name(target);
            return line.StartsWith("MacReady observes "+name+" (",StringComparison.Ordinal) ||
                line.StartsWith("Observed: ",StringComparison.Ordinal) ||
                line.StartsWith("No vapor from "+name+"'s breath at ",StringComparison.Ordinal) ||
                line.StartsWith(name+"'s breath fogs in the ",StringComparison.Ordinal);
        }

        public static CrewEncounter Read(Frame frame, int start, CrewEncounter previous = null, Perception reply = null)
        {
            if (frame.Actions.Count == 0) return null;
            var fresh = frame.Events.Skip(start).ToArray();
            var ambush = fresh.LastOrDefault(Ambush);
            var cue = ambush ?? fresh.FirstOrDefault(e => Quote(e) && Signal(e) != null) ??
                fresh.FirstOrDefault(e => Signal(e) != null);
            if (cue == null && previous == null) return null;

            var scene = new CrewEncounter { NoNews = fresh.Length == 0 };
            if (cue != null)
            {
                scene.First = CrewRecord.Byline(cue) ?? Subject(cue);
                scene.Second = Subject(cue);
                if (scene.Second == scene.First) scene.Second = null;
                if (scene.Second == null)
                    scene.Second = fresh.Where(e => e != cue && Signal(e) != null)
                        .Select(e => CrewRecord.Byline(e) ?? Subject(e)).FirstOrDefault(id => id != scene.First);
            }
            // Keep the portraits in place when the other person speaks up.
            if (previous != null && (cue == null || (previous.Includes(scene.First) &&
                (scene.Second == null || previous.Includes(scene.Second)))))
            {
                scene.First = previous.First;
                scene.Second = previous.Second;
            }

            bool Involved(Perception e) => scene.Includes(CrewRecord.Byline(e)) || e.Participants.Any(scene.Includes);
            var warning = fresh.FirstOrDefault(CrewRecord.IsWarning);
            if (warning != null)
            {
                scene.Heading = "Crew warning";
                scene.Lead = warning;
                scene.Alongside = reply ?? cue ?? previous.Lead;
                scene.Reaction = fresh.LastOrDefault(e => e != scene.Alongside && Involved(e));
                return scene;
            }
            scene.Lead = cue ?? reply ?? fresh.LastOrDefault(Involved) ?? previous.Lead;
            if (ambush != null)
            {
                scene.Ambushed = true;
                scene.Heading = "Ambush";
                scene.Alongside = reply != null && reply != ambush ? reply :
                    fresh.LastOrDefault(e => e.Source == "MacReady" && e.Occurred == ambush.Occurred &&
                        e.Observed == ambush.Observed &&
                        e.Caption.StartsWith("Fresh blood spattered across the floor in ",StringComparison.Ordinal));
                scene.Reaction = fresh.LastOrDefault(e => e != ambush && e != scene.Alongside && Involved(e));
                return scene;
            }
            bool SawExit(string id) => fresh.Any(e => Subject(e) == id && Signal(e) == Seen);
            if (scene.Second != null && Quote(scene.Lead) && SawExit(scene.First) && SawExit(scene.Second))
            {
                // Combine the two glances so there is room for what the
                // other witness was doing before the exchange.
                scene.BothWatched = true;
                scene.Heading = Seen;
                scene.Alongside = fresh.LastOrDefault(e => e != scene.Lead && Involved(e) && Signal(e) == null);
                return scene.WithReportedPlace();
            }
            string speaker = CrewRecord.Byline(scene.Lead);
            string subject = Subject(scene.Lead);
            if (speaker != null && subject != null && speaker != subject && Quote(scene.Lead))
            {
                // An immediate objection can be about a reply tagged only with
                // the speaker's own name. Prefer that reply to an old dispute.
                long? about = About(scene.Lead);
                var reverse = frame.Events.Where(e => e.Number < scene.Lead.Number &&
                    CrewRecord.Byline(e) == subject && Subject(e) == speaker && Quote(e));
                scene.Alongside = reply != null && CrewRecord.Byline(reply) == subject && Quote(reply) ? reply :
                    (about.HasValue ? reverse.LastOrDefault(e => About(e) == about) : null) ?? reverse.LastOrDefault();
                if (scene.Alongside != null)
                    scene.Heading = about.HasValue && About(scene.Alongside) == about ?
                        $"Both cite T{about.Value:00}" : "Two accounts";
            }
            if (scene.Heading == null)
                scene.Heading = cue != null ? Signal(cue) :
                    !fresh.Contains(scene.Lead) ? "Earlier report" :
                    About(scene.Lead) is long turn ? $"{scene.Lead.Source} cites T{turn:00}" :
                    Quote(scene.Lead) ? scene.Lead.Source+" speaks" : "Afterwards";
            if (scene.Alongside == null)
                scene.Alongside = fresh.FirstOrDefault(e => e != scene.Lead && Involved(e) && Signal(e) != null) ??
                    (previous != null && previous.Lead != scene.Lead && Involved(previous.Lead) ? previous.Lead : null) ??
                    frame.Events.LastOrDefault(e => e != scene.Lead && Involved(e));
            bool Extra(Perception e) => e != scene.Lead && e != scene.Alongside;
            scene.Reaction = reply != null && Extra(reply) ? reply :
                fresh.LastOrDefault(e => Extra(e) && Involved(e)) ?? fresh.LastOrDefault(Extra);
            return scene.WithReportedPlace();
        }
    }
}
