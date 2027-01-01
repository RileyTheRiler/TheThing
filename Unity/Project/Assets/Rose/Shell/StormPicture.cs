using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        // Sheets load when a room first needs them. Sources are listed in notes/claude.md.
        readonly Dictionary<string, Texture2D> stormSheets = new Dictionary<string, Texture2D>();

        Texture2D StormSheet(string key, int width, int height)
        {
            if (!stormSheets.TryGetValue(key, out var sheet))
                stormSheets.Add(key, sheet = FieldArt.LoadSheet(key, width, height, mips: key == "arrival"));
            return sheet;
        }

        void ForgetStormSheets()
        {
            foreach (var sheet in stormSheets.Values) if (sheet) Destroy(sheet);
            stormSheets.Clear();
        }

        // Sheet, column and row for each place. Rooms are square cells.
        static (string sheet, int column, int row) StormCell(string place)
        {
            switch (place)
            {
                case "infirmary": return ("quarters", 0, 0);
                case "mess_hall": return ("quarters", 1, 0);
                case "radio_room": return ("quarters", 2, 0);
                case "storage": return ("quarters", 0, 1);
                case "sleeping_quarters": return ("quarters", 1, 1);
                case "rec_room": return ("quarters", 2, 1);
                case "lab": return ("plant", 0, 0);
                case "kennel": return ("plant", 1, 0);
                case "hangar": return ("plant", 2, 0);
                case "generator": return ("plant", 0, 1);
                case "yard": return ("cut-loose", 1, 1);
                case "rope": return ("outside", 0, 0);
                case "snowcat": return ("outside", 1, 0);
                case "hut": return ("outside", 0, 1);
                default: return ("outside", 1, 1);
            }
        }

        // Where a thing worth looking at is, as a fraction of the square room.
        Vector2 StormSpot(string what)
        {
            switch (what)
            {
                case "hatch": return new Vector2(.06f, .5f);
                case "shelf": return new Vector2(.12f, .17f);
                case "table": return new Vector2(.62f, .27f);
                case "sink": return new Vector2(.78f, .24f);
                case "cabinet": return new Vector2(.72f, .16f);
                case "file": return new Vector2(.12f, .24f);
                case "jars": return new Vector2(.3f, .19f);
                case "radio": return new Vector2(.35f, .18f);
                case "drum": return storm.View.Place == "shed" ? new Vector2(.78f, .5f) : new Vector2(.36f, .14f);
                case "belt": return new Vector2(.62f, .2f);
                case "return": return new Vector2(.49f, .045f);
                case "wall": return new Vector2(.83f, .094f);
                case "recorder": return new Vector2(.855f, .415f);
                case "line": return new Vector2(.1f, .2f);
                case "bench": return new Vector2(.28f, .22f);
                case "bowls": return new Vector2(.92f, .3f);
                case "bunks": return new Vector2(.22f, .2f);
                case "cans": return new Vector2(.4f, .33f);
                case "tracks": return new Vector2(.53f, .72f);
                case "strap": return new Vector2(.51f, .43f);
                default: return new Vector2(.5f, .3f);
            }
        }

        void StormPicture(Rect area)
        {
            var view = storm.View;
            bool open = !Controls.Paused && !storm.Book && stormUnread <= 0 && storm.Rota.Count == 0;
            if (Event.current.type == EventType.Repaint) StormScene(area, view);
            // Everyone in the room, in a loose row. Click to talk.
            var people = view.Crew.Where(p => p.Here).ToArray();
            float size = area.height * .34f;
            bool inside = view.Part != StormPart.Ice;
            bool arrival = view.Place == "yard" && view.Part == StormPart.Supper;
            if (arrival && Event.current.type == EventType.Repaint)
            {
                // The original cutout includes the shadow beneath the dog's paws.
                float dog = area.height * (storm.Find("LOOK:strap") == null ? .31f : .24f);
                GUI.DrawTextureWithTexCoords(new Rect(area.center.x - dog / 2, area.y + area.height * .76f - dog, dog, dog),
                    StormSheet("arrival", 1254, 1254), new Rect(0, 0, 1, 1));
            }
            bool Down(StormPerson p) => (p.Place == "infirmary" || p.Place == "shed") &&
                (p.Condition.StartsWith("Hurt", StringComparison.Ordinal) || p.Condition.StartsWith("Splinted", StringComparison.Ordinal));
            // Keep sickbeds apart and leave room for MacReady below the name tags.
            people = people.OrderBy(p => Down(p) ? 0 : 1).ToArray();
            int beds = people.Count(Down), standing = people.Length - beds;
            bool kitchen = view.Part == StormPart.Thaw && view.Place == "mess_hall";
            // The same two pails go from the stove to the volunteer and back.
            // Only the public job moves them. They are not a second water gauge.
            var carrying = kitchen ? people.FirstOrDefault(p => p.Job == "Hauling snow") : null;
            if (kitchen && carrying == null && Event.current.type == EventType.Repaint)
            {
                StormPail(area.x + area.width * .414f, area.y + area.height * .543f, size, false, view.Dark);
                StormPail(area.x + area.width * .461f, area.y + area.height * .58f, size, false, view.Dark);
            }
            for (int n = 0; n < people.Length; n++)
            {
                var p = people[n];
                bool down = Down(p);
                int i = Math.Max(0, n - beds);
                float x = (i + .5f) / Math.Max(1, standing), foot = i % 2 == 0 ? .72f : .8f;
                if (standing >= 3) foot -= .2f;
                if (standing < 3) x = standing == 1 ? .73f : .24f + i * .52f;
                if (kitchen && standing <= 2)
                {
                    x = p.Id == "norris" ? .253f : .76f;
                    foot = p.Id == "norris" ? .729f : .79f;
                }
                if (!inside) { x = down ? .42f : .66f; foot = .93f; }
                if (arrival) { x = .76f; foot = .86f; }
                if (down && inside)
                {
                    // Two painted beds, with the radiator inspection point to their right.
                    x = beds <= 2 ? .32f + n * .22f : .14f + n * .48f / (beds - 1);
                    foot = .5f;
                }
                var r = new Rect(area.x + area.width * x - size / 2, area.y + area.height * foot - size, size, size);
                StormSprite(r, p.Id, false, down);
                if (Event.current.type == EventType.Repaint)
                {
                    if (p == carrying)
                    {
                        StormPail(r.center.x - size * .18f, r.y + size * .79f, size, true, view.Dark);
                        StormPail(r.center.x + size * .18f, r.y + size * .79f, size, true, view.Dark);
                    }
                    bool talking = view.Talking == p.Id;
                    var tag = new Rect(Mathf.Clamp(r.center.x - 34, area.x, area.xMax - 68),
                        down ? r.y + r.height * .62f : r.yMax - 14, 68, 19);
                    Box(tag.x, tag.y, tag.width, tag.height, talking ? Gold : Ink);
                    Label(tag, CrewName(p.Id), 14, talking ? Ink : Copy, true);
                }
                float hit = inside && !down ? Mathf.Min(size, area.width / Math.Max(1, standing)) : size;
                if (down && inside) hit = Mathf.Min(hit, area.width * .22f);
                var target = new Rect(r.center.x - hit / 2, r.y, hit, down ? size * .62f + 19 : size);
                if (open && storm.Find("TALK:" + p.Id) != null && PortraitButton(target)) { StormChoose("TALK:" + p.Id); return; }
            }
            if (view.Part != StormPart.End)
                StormSprite(new Rect(area.x + area.width * (inside && !arrival ? .5f : .3f) - size / 2, area.yMax - size - 2, size, size), "macready", true, false);
            if (Event.current.type == EventType.Repaint && (view.Place == "rope" || view.Place == "snowcat") && !reduced && !Controls.Paused) StormSnow(area);
            if (!open) return;
            foreach (var offer in view.Offers.Where(o => o.Kind == StormKind.Look))
            {
                var spot = StormSpot(offer.Id.Substring(5));
                var c = new Vector2(area.x + spot.x * area.width, area.y + spot.y * area.width);
                var r = new Rect(c.x - 15, c.y - 15, 30, 30);
                bool hot = StormHover(r);
                Box(c.x - 11, c.y - 11, 22, 22, Ink);
                Box(c.x - 9, c.y - 9, 18, 18, hot ? Copy : Gold);
                Label(new Rect(c.x - 11, c.y - 12, 22, 22), "?", 17, Ink, true, true);
                if (hot) StormTag(area, c, offer.Label);
                if (PortraitButton(r)) { StormChoose(offer.Id); return; }
            }
        }

        // A galvanized pail in the room's pixel scale. The wire folds down
        // against the rim when the pail is standing on the floor.
        static void StormPail(float x, float bottom, float size, bool lifted, bool cold)
        {
            float u = size / 100;
            void Bar(int left, int up, int w, int h, Color color) =>
                Box(x + left * u, bottom - up * u, w * u, h * u, color);
            Color side = cold ? new Color32(44, 64, 84, 255) : new Color32(75, 91, 102, 255);
            Color steel = cold ? Edge : new Color32(122, 146, 155, 255);
            Color light = cold ? Muted : new Color32(228, 234, 224, 255);
            Color fire = cold ? steel : Gold;
            if (!lifted) Bar(-10, 2, 21, 3, new Color(0, .03f, .06f, .65f));
            Bar(-7, 12, 14, 12, Ink);
            Bar(-8, 14, 16, 8, Ink);
            Bar(-7, 12, 14, 6, side);
            Bar(-6, 7, 12, 5, side);
            Bar(-5, 12, 7, 10, steel);
            Bar(-4, 11, 2, 8, light);
            Bar(-1, 12, 1, 10, side);
            Bar(4, 11, 1, 7, steel);
            Bar(-6, 4, 12, 1, Edge);
            Bar(-5, 2, 10, 1, steel);
            Bar(-8, 15, 16, 4, Ink);
            Bar(-9, 14, 18, 2, steel);
            Bar(-6, 15, 12, 2, Ink);
            Bar(-5, 16, 10, 1, light);
            Bar(-7, 13, 6, 1, fire);
            Bar(-7, 10, 1, 4, fire);
            if (!lifted) return;
            Bar(-8, 18, 1, 6, light);
            Bar(7, 18, 1, 6, steel);
            Bar(-7, 20, 2, 2, fire);
            Bar(5, 20, 2, 2, steel);
            Bar(-5, 21, 10, 1, steel);
        }

        void StormTag(Rect area, Vector2 at, string text)
        {
            float w = text.Length * 8.4f + 14, x = Mathf.Clamp(at.x - w / 2, area.x + 2, area.xMax - w - 2);
            Box(x, at.y + 15, w, 22, Ink);
            Label(new Rect(x, at.y + 15, w, 22), text, 14, Gold, true);
        }

        void StormScene(Rect area, StormView view)
        {
            if (view.Place == "weather")
            {
                // Keep the top of the mast and line up the recorder with the inspection point.
                float fraction = area.height / area.width;
                GUI.DrawTextureWithTexCoords(area, StormSheet("weather", 1254, 1254), new Rect(0, .96f - fraction, 1, fraction));
                return;
            }
            var (key, column, row) = StormCell(view.Place);
            int columns = key == "quarters" || key == "plant" ? 3 : 2;
            var sheet = StormSheet(key, columns == 3 || key == "cut-loose" ? 1536 : 1024, 1024);
            // Square cells lose their floor to fit. The wide hatch scene loses its sides.
            float shown = area.height / area.width, u = 1f / columns, across = u, left = column * u, down = shown / 2;
            if (key == "cut-loose")
            {
                across = u * (512 / shown) / 768;
                left += (u - across) / 2;
                down = .5f;
            }
            float top = 1 - row * .5f;
            if (key == "outside" && view.Place != "rope") top -= (.5f - down) * .5f;
            bool cold = view.Dark && view.Part != StormPart.Ice;
            GUI.color = cold ? new Color(.34f, .42f, .58f, 1) : Color.white;
            GUI.DrawTextureWithTexCoords(area, sheet, new Rect(left, top - down, across, down));
            GUI.color = Color.white;
        }

        void StormSprite(Rect r, string id, bool back, bool down)
        {
            if (Event.current.type != EventType.Repaint) return;
            int i = Array.IndexOf(StormSprites, id);
            if (i < 0) return;
            var sheet = StormSheet("rest", 640, 640);
            float row = i / 4 + (back ? 2 : 0), shown = down ? .62f : 1;
            GUI.color = storm.View.Dark ? new Color(.72f, .76f, .88f, 1) : Color.white;
            GUI.DrawTextureWithTexCoords(new Rect(r.x, r.y, r.width, r.height * shown), sheet,
                new Rect(i % 4 * .25f, 1 - (row + shown) * .25f, .25f, .25f * shown));
            GUI.color = Color.white;
        }
        static readonly string[] StormSprites = { "macready", "childs", "blair", "copper", "palmer", "fuchs", "garry", "norris" };

        // Wind across the picture. Nothing here depends on it.
        void StormSnow(Rect area)
        {
            float t = Time.realtimeSinceStartup;
            for (int i = 0; i < 46; i++)
            {
                float speed = 150 + i * 37 % 170, x = Mathf.Repeat(i * 83 + t * speed, area.width - 14);
                float y = Mathf.Repeat(i * 59 + t * speed * .42f, area.height - 3);
                Box(area.x + x, area.y + y, 5 + i % 9, 1.5f, new Color(.8f, .93f, 1, .25f + i % 5 * .1f));
            }
        }
    }
}
