using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly string[] StormRooms =
            { "rec_room", "mess_hall", "infirmary", "lab", "radio_room", "storage", "generator", "hangar", "kennel", "sleeping_quarters" };
        static readonly string[] StormCrew = { "childs", "blair", "garry", "copper", "palmer", "norris", "fuchs" };
        const float StormFoot = 40;

        static string StormRoomName(string id)
        {
            switch (id)
            {
                case "rec_room": return "Rec Room";
                case "mess_hall": return "Mess Hall";
                case "infirmary": return "Infirmary";
                case "lab": return "Lab";
                case "radio_room": return "Radio";
                case "storage": return "Storage";
                case "generator": return "Generator";
                case "hangar": return "Hangar";
                case "kennel": return "Kennel";
                case "weather": return "Weather station";
                default: return "Quarters";
            }
        }

        // The title of each part and the one rule that matters in it.
        static (string title, string rule) StormTitle(StormPart part)
        {
            switch (part)
            {
                case StormPart.Evening: return ("Before supper", "Talk and look for free. Work takes an hour.");
                case StormPart.Supper: return ("Supper", "Food, fuel and medicine don't come back.");
                case StormPart.Dark: return ("Lights out", "Ask one to join you and one to tend the engine.");
                case StormPart.Ice: return ("Outside", "Watch your warmth. Your bag has four spaces.");
                case StormPart.Morning: return ("The count", "Ask everyone where they were. Then check what you can.");
                case StormPart.Breakfast: return ("Breakfast", "One kit treats one person or tests one person. Not both.");
                case StormPart.Tonight: return ("The keeper", "Whoever takes the key stays inside tonight.");
                case StormPart.Thaw: return ("The Frozen Line", "One pot to drink, one for soup, one for dawn.");
                case StormPart.SecondSupper: return ("The second supper", "Decide who eats, who gets heat and who goes out.");
                case StormPart.Rounds: return ("The night watch", "What you have left must last until morning.");
                case StormPart.Count: return ("The morning count", "Hear both accounts before you hand over the key.");
                default: return ("Day two", "");
            }
        }

        void StormBoard(float w, float h, bool tall)
        {
            // A parked pointer cannot overrule Tab. Use the same canvas units
            // as the buttons and ignore tiny movements while pressing a key.
            if (Event.current.type == EventType.Repaint)
            {
                stormPointer = Event.current.mousePosition;
                if (Controls.Paused || storm.Book) stormKeyOrigin = stormPointer;
                float dx = stormPointer.x - stormKeyOrigin.x, dy = stormPointer.y - stormKeyOrigin.y;
                if (dx * dx + dy * dy > 9)
                {
                    stormFocus = -1;
                    stormKeyboard = false;
                }
            }
            StormTop(new Rect(0, 0, w, tall ? 72 : 40), tall);
            var picture = tall ? new Rect(8, 76, 374, 290) : new Rect(8, 44, 476, 386);
            var strip = tall ? new Rect(8, 370, 374, 78) : new Rect(8, 434, 476, 72);
            var panel = tall ? new Rect(8, 452, 374, 386) : new Rect(492, 44, 400, 462);
            // Pagination decides whether the room is interactive on this frame.
            if (!Controls.Paused && !storm.Book)
                StormPanel(new Rect(panel.x, panel.y, panel.width, panel.height - StormFoot), tall);
            StormPicture(picture);
            if (StormStrip(strip)) return;
            if (Controls.Paused)
            {
                if (reviewing) JournalBoard(h, 52, 18, w - 36);
                else StormPause(panel);
                return;
            }
            if (storm.Book) { StormBook(panel); return; }
            float half = (panel.width - 8) / 2;
            if (Key(new Rect(panel.x, panel.yMax - StormFoot + 4, half, StormFoot - 4), "Casebook  [C]")) { OpenStormBook(null); return; }
            if (Key(new Rect(panel.x + half + 8, panel.yMax - StormFoot + 4, half, StormFoot - 4), "Pause  [Esc]")) { Pause(); return; }
        }

        void StormTop(Rect bar, bool tall)
        {
            var view = storm.View;
            Box(bar.x, bar.y, bar.width, bar.height, Panel);
            Label(new Rect(10, 0, 82, storm.Guest ? 21 : 36), view.Clock, storm.Guest ? 16 : view.Clock.Length > 6 ? 18 : 20, Gold);
            if (storm.Guest) Label(new Rect(10, 20, 82, 17), "Unsaved", 13, Red);
            float x = 92;
            if (view.Part == StormPart.Evening || view.Part == StormPart.Morning || view.Part == StormPart.Thaw)
            {
                // One lit square for each hour that is left
                for (int i = 0; i < 4; i++) Box(x + i * 14, 12, 11, 13, i < view.Hours ? Gold : Edge);
                x += 62;
            }
            Label(new Rect(x, 0, (tall ? bar.width : 500) - x - 4, 38), AtMorningTable ? "The morning count" : view.Goal, tall ? 15 : 16, Copy);
            var stock = new Rect(tall ? 8 : 506, tall ? 38 : 0, tall ? 374 : 386, tall ? 32 : 38);
            if (view.Part == StormPart.Ice)
            {
                Label(new Rect(stock.x, stock.y, 86, stock.height), "Warmth " + view.Warmth, 15, view.Warmth <= 3 ? Red : Mint);
                float step = Mathf.Min(17, (stock.width - 226) / 11);
                for (int i = 0; i < 11; i++)
                    Box(stock.x + 88 + i * step, stock.y + 9, step - 3, 16, i < view.Warmth ? view.Warmth <= 3 ? Red : Gold : Edge);
                Label(new Rect(stock.xMax - 136, stock.y, 68, stock.height), "Bag " + (4 - view.BagRoom) + "/4", 15, Mint, true);
                for (int i = 0; i < 4; i++) Box(stock.xMax - 72 + i * 18, stock.y + 9, 14, 16, i < 4 - view.BagRoom ? Gold : Edge);
                return;
            }
            bool pots = view.Part == StormPart.Thaw || view.Part == StormPart.SecondSupper ||
                view.Part == StormPart.Rounds || view.Part == StormPart.Count;
            float cell = stock.width / (pots ? 5 : 4);
            void Stock(int i, string name, int count, bool low)
            {
                Label(new Rect(stock.x + i * cell, stock.y, cell - 28, stock.height), name, pots ? 15 : 16, Muted);
                Label(new Rect(stock.x + (i + 1) * cell - (pots ? 32 : 40), stock.y, 30, stock.height), count.ToString(), 20, low ? Red : Copy, true);
            }
            Stock(0, "Tins", view.Food, view.Food < 8);
            Stock(1, "Fuel", view.Fuel, view.Fuel < 2);
            Stock(2, "Kits", view.Kits, view.Kits < 2);
            Stock(3, "Parts", view.Parts, false);
            if (pots) Stock(4, "Water", view.Water, view.Water < 1);
        }

        // Ten rooms while there is time to walk, and the crew at every other moment.
        bool StormStrip(Rect area)
        {
            var view = storm.View;
            bool rooms = view.Offers.Any(o => o.Kind == StormKind.Go) && view.Part != StormPart.Ice;
            if (!rooms) return StormFaces(area);
            float w = area.width / 5, h = area.height / 2;
            for (int i = 0; i < 10; i++)
            {
                string id = StormRooms[i];
                var r = new Rect(area.x + i % 5 * w, area.y + i / 5 * h, w - 3, h - 3);
                bool here = view.Place == id;
                bool lit = here || stormFocus == storm.Choices.Count + i;
                bool hot = !Controls.Paused && !storm.Book && StormHover(r);
                Box(r.x, r.y, r.width, r.height, lit ? Gold : hot ? Mint : Edge);
                Box(r.x + 1.5f, r.y + 1.5f, r.width - 3, r.height - 3, lit || hot ? Slate : Panel);
                var people = view.Crew.Skip(1).Where(p => p.Alive && p.Place == id).ToArray();
                Label(new Rect(r.x + 1, r.y, r.width - 2, people.Length > 0 ? r.height - 15 : r.height), StormRoomName(id), area.width < 400 ? 12 : 14, lit ? Gold : Copy, true);
                float face = Mathf.Min(15, (r.width - 2) / Mathf.Max(1, people.Length)), start = r.center.x - people.Length * face / 2;
                for (int k = 0; k < people.Length; k++) CrewPortrait(new Rect(start + k * face, r.yMax - face - 1, face - 1, face - 1), people[k].Id);
                if (!Controls.Paused && !storm.Book && stormUnread <= 0 && PortraitButton(r) && !here)
                { StormChoose("GO:" + id); return true; }
            }
            return false;
        }

        bool StormFaces(Rect area)
        {
            float w = area.width / 7;
            for (int i = 0; i < 7; i++)
            {
                var p = storm.Person(StormCrew[i]);
                var r = new Rect(area.x + i * w, area.y, w - 3, area.height);
                bool gone = !p.Alive || p.Condition == "Gone";
                Box(r.x, r.y, r.width, r.height, storm.View.Talking == p.Id ? Gold : Panel);
                Box(r.x + 1.5f, r.y + 1.5f, r.width - 3, r.height - 3, Panel);
                float face = 38;
                CrewPortrait(new Rect(r.center.x - face / 2, r.y + 2, face, face), p.Id);
                if (gone) Box(r.center.x - face / 2, r.y + 2, face, face, new Color(.02f, .06f, .09f, .75f));
                Label(new Rect(r.x, r.y + 40, r.width, 16), CrewName(p.Id), 14, Copy, true);
                string state = gone || p.Job == "Missing" || p.Job == "Tied up" ? gone ? p.Condition : p.Job == "Missing" ? "Missing" : "Tied" : StormMood(p.Mood);
                Label(new Rect(r.x, r.y + 55, r.width, 16), state, area.width < 400 ? 12 : 14, gone || state == "Missing" || state == "Against" ? Red : state == "Wary" ? Gold : Mint, true);
                if (!Controls.Paused && PortraitButton(r)) { OpenStormBook(p.Id); return true; }
            }
            return false;
        }

        static string StormMood(string mood) => mood == "Against you" ? "Against" : mood == "With you" ? "Loyal" : mood;

        // Text

        int MorningCountEnd
        {
            get
            {
                var view = storm.View;
                if (view.Part == StormPart.Count)
                    for (int i = storm.Read + 1; i < view.Lines.Count; i++)
                        if (view.Lines[i].StartsExchange) return i;
                return 0;
            }
        }

        bool AtMorningTable => MorningCountEnd > 0;

        float StormSpeech => large ? 21 : 17;
        float StormMeasure(StormLine value, float width, bool named)
        {
            line.text = value.Text;
            return Style((int)StormSpeech, false, wrap: true).CalcHeight(line, width - (value.Speaker == null ? 0 : 52)) +
                (value.Speaker == null ? 10 : named ? 28 : 8);
        }

        int StormPageEnd(IReadOnlyList<StormLine> lines, int from, int end, float width, float height)
        {
            for (int i = from; i < end; i++)
            {
                if (i > from && lines[i].StartsExchange) return i;
                height -= StormMeasure(lines[i], width, i == from || lines[i].Speaker != lines[i - 1].Speaker);
                if (i > from && height < 0) return i;
            }
            return end;
        }

        List<(int from, int to)> StormPages(IReadOnlyList<StormLine> lines, float width, float height)
        {
            var pages = new List<(int, int)>();
            for (int from = 0; from < lines.Count;)
            {
                int to = StormPageEnd(lines, from, lines.Count, width, height);
                pages.Add((from, to));
                from = to;
            }
            return pages;
        }

        // Reserve the last exchange for the replies. Only paginate the part
        // before it, so each line is read once and the heading stays with line 1.
        int StormReplyStart(IReadOnlyList<StormLine> lines, float width, float room, float head)
        {
            int start = lines.Count;
            while (start > storm.Read)
            {
                int i = start - 1;
                // One name per consecutive run, measured from the end.
                bool named = start == lines.Count || lines[i].Speaker != lines[start].Speaker;
                room -= StormMeasure(lines[i], width, named);
                if (room < (i == 0 ? head : 0)) break;
                start = i;
                if (lines[i].StartsExchange) break;
            }
            return start;
        }

        void StormText(Rect area, IReadOnlyList<StormLine> lines, int from, int to)
        {
            float y = area.y;
            for (int i = from; i < to; i++)
            {
                var value = lines[i];
                bool named = value.Speaker != null && (i == from || lines[i - 1].Speaker != value.Speaker);
                float tall = StormMeasure(value, area.width, named);
                float inset = value.Speaker == null ? 0 : 52, head = named ? 20 : 0;
                if (named)
                {
                    CrewPortrait(new Rect(area.x, y + 1, 44, 44), value.Speaker);
                    Label(new Rect(area.x + inset, y, area.width - inset, 20), CrewName(value.Speaker), 15, Gold);
                }
                var body = new Rect(area.x + inset, y + head, area.width - inset, tall - head - 6);
                Label(body, value.Text, (int)StormSpeech, value.Speaker == null ? Muted : Copy, wrap: true);
                y += tall;
            }
        }

        void StormPanel(Rect area, bool tall)
        {
            Box(area.x, area.y, area.width, area.height - 4, Panel);
            var text = new Rect(area.x + 12, area.y + 8, area.width - 24, area.height - 16);
            if (storm.Truth) { StormEnd(text, true); return; }
            var lines = storm.View.Lines;
            float head = storm.Opening && storm.Read == 0 ? StormHeading(text) : 0;
            // One column shows what each choice means. Two columns are for when that doesn't fit.
            stormGrid = false;
            float last = lines.Count == 0 ? 0 : StormMeasure(lines[lines.Count - 1], text.width, true);
            stormGrid = storm.Choices.Count > 4 &&
                (storm.Choices.Count > 6 || StormChoiceHeight(tall) + last + head > text.height);
            float room = text.height - StormChoiceHeight(tall);
            int start = StormReplyStart(lines, text.width, room, head);
            stormUnread = storm.Read < start ? StormPageEnd(lines, storm.Read, start, text.width, text.height - 54 - head) : 0;
            var exchange = new Rect(text.x, text.y + head, text.width, room - head);
            if (stormUnread > 0)
            {
                // If only the reply or count spills over, keep the gesture
                // with it. Never add a page just to keep the lines together.
                int end = MorningCountEnd;
                if (stormUnread > storm.Read + 1 && stormUnread < end)
                {
                    int join = stormUnread - 1;
                    if (lines[join].Speaker != null && join > storm.Read + 1) join--;
                    if (StormPageEnd(lines, join, end, text.width, text.height - 54) == end)
                        stormUnread = join;
                }
                StormText(exchange, lines, storm.Read, stormUnread);
                if (Key(new Rect(text.x, text.yMax - 46, text.width, 46), "Continue  [Enter]", selected: true)) StormTurn();
                return;
            }
            StormText(exchange, lines, start, lines.Count);
            if (start == lines.Count && exchange.height > 40) Label(exchange, storm.View.Goal, 18, Gold, wrap: true);
            var below = new Rect(text.x, text.y + room, text.width, text.height - room);
            if (storm.Ended) StormEnd(text, false);
            else if (storm.Rota.Count > 0) StormJobs(below, tall ? 34 : 38);
            else StormChoices(below, tall);
        }

        float StormHeading(Rect text)
        {
            // The count finishes before the key comes out. Give the witnesses
            // and their choices the next page, even if both exchanges would fit.
            if (AtMorningTable) return 0;
            var (title, rule) = storm.View.Part == StormPart.Supper && storm.View.Place == "yard"
                ? ("The service door", "You can look before you decide.") : StormTitle(storm.View.Part);
            Label(new Rect(text.x, text.y - 2, text.width, 28), title, 23, Gold);
            line.text = rule;
            float height = Style(14, false, wrap: true).CalcHeight(line, text.width);
            Label(new Rect(text.x, text.y + 26, text.width, height), rule, 14, Mint, wrap: true);
            return height + 32;
        }

        // Choices

        int StormRows(bool tall) => tall ? 3 : 4;
        int StormShown(bool tall) => stormGrid ? storm.Choices.Count > StormRows(tall) * 2 ? StormRows(tall) * 2 - 1 : StormRows(tall) * 2 : 8;
        // In two columns a question beside a portrait can wrap to three lines.
        float StormPitch => stormGrid ? 60 : 52;
        int StormChoiceSize => stormGrid ? 14 : large ? 18 : 16;
        bool StormHasFace(StormOffer offer) => stormGrid && offer.Target != null && StormCrew.Contains(offer.Target);
        bool StormInlineHint(StormOffer offer, float cardWidth)
        {
            if (string.IsNullOrEmpty(offer.Hint)) return false;
            float width = cardWidth - (StormHasFace(offer) ? 48 : 28) - 6 - (offer.Cost > 0 ? 34 : 0);
            line.text = offer.Label;
            if (Style(StormChoiceSize, false, wrap: true).CalcSize(line).x > width) return false;
            line.text = offer.Hint;
            return Style(14, false, wrap: true).CalcSize(line).x <= width;
        }

        string StormFocusHint(StormOffer offer, bool inline)
        {
            // Compare prices on the cards. A longer condition belongs in the shared line.
            if (offer.Target == null || !offer.Id.StartsWith("EXTRA:", StringComparison.Ordinal))
                return inline ? null : offer.Hint;
            string person = CrewName(offer.Target) + " / " + storm.Person(offer.Target).Condition;
            return inline ? person : offer.Hint + " / " + person;
        }

        float StormHintHeight(bool tall)
        {
            // Reserve room once for all choices. Focus changes must never move them.
            float h = 0, width = tall ? 350 : 376;
            float cardWidth = stormGrid ? (width - 6) / 2 : width;
            foreach (var offer in storm.Choices)
            {
                string hint = StormFocusHint(offer, StormInlineHint(offer, cardWidth));
                if (string.IsNullOrEmpty(hint)) continue;
                line.text = hint;
                h = Mathf.Max(h, Style(14, false, wrap: true).CalcHeight(line, width) + 5);
            }
            return h;
        }

        float StormChoiceHeight(bool tall)
        {
            if (storm.Ended) return 104;
            if (storm.Rota.Count > 0) return 26 + 6 * (tall ? 34 : 38) + 50;
            int rows = stormGrid ? Math.Min(StormRows(tall), (storm.Choices.Count + 1) / 2) : storm.Choices.Count;
            return rows * StormPitch + StormHintHeight(tall);
        }

        void StormChoices(Rect area, bool tall)
        {
            int shown = StormShown(tall);
            // Rotating or changing text size can change the number of sheets.
            if (stormFocus >= 0 && stormFocus < storm.Choices.Count) storm.Sheet = stormFocus / shown;
            storm.Sheet = Mathf.Clamp(storm.Sheet, 0, Mathf.Max(0, (storm.Choices.Count - 1) / shown));
            int first = storm.Sheet * shown;
            int columns = stormGrid ? 2 : 1;
            float w = (area.width + 6) / columns, pitch = StormPitch;
            string hint = null;
            for (int i = 0; i < shown && first + i < storm.Choices.Count; i++)
            {
                var offer = storm.Choices[first + i];
                var r = new Rect(area.x + i % columns * w, area.y + i / columns * pitch, w - 6, pitch - 5);
                bool selected = stormFocus == first + i;
                bool hot = StormHover(r);
                bool inline = StormInlineHint(offer, r.width);
                if (selected || hot) hint = StormFocusHint(offer, inline);
                if (StormCard(r, offer, (i + 1).ToString(), selected, hot, inline)) { StormChoose(offer.Id); return; }
            }
            if (storm.Choices.Count > shown)
            {
                int sheets = (storm.Choices.Count + shown - 1) / shown;
                var r = new Rect(area.x + w, area.y + (StormRows(tall) - 1) * pitch, w - 6, pitch - 5);
                if (Key(r, $"More  {storm.Sheet + 1}/{sheets}  [N]")) StormMore();
            }
            float footer = StormHintHeight(tall);
            if (hint != null) Label(new Rect(area.x, area.yMax - footer, area.width, footer), hint, 14, Mint, wrap: true);
        }

        bool StormHover(Rect r) => !stormKeyboard && !smoke && r.Contains(Event.current.mousePosition);

        bool StormCard(Rect r, StormOffer offer, string number, bool selected, bool hot, bool inline)
        {
            bool leave = offer.Kind == StormKind.Next;
            Color accent = selected || leave ? Gold : Mint;
            Box(r.x, r.y, r.width, r.height, hot || selected ? accent : Edge);
            Box(r.x + 1.5f, r.y + 1.5f, r.width - 3, r.height - 3, hot || selected ? Slate : Ink);
            bool face = StormHasFace(offer);
            if (face)
            {
                CrewPortrait(new Rect(r.x + 5, r.y + 3, 36, 36), offer.Target);
                Label(new Rect(r.x + 5, r.yMax - 18, 36, 17), number, 13, accent, true);
            }
            else Label(new Rect(r.x + 4, r.y, 22, r.height), number, 15, accent, true);
            float x = r.x + (face ? 48 : 28), width = r.xMax - x - 6;
            if (offer.Cost > 0)
            {
                width -= 34;
                string unit = storm.View.Part == StormPart.Ice ? "-" + offer.Cost : offer.Cost + "h";
                Box(r.xMax - 36, r.center.y - 11, 30, 22, Slate);
                bool danger = storm.View.Part == StormPart.Ice && offer.Cost > storm.View.Warmth;
                Label(new Rect(r.xMax - 36, r.center.y - 11, 30, 22), danger ? unit + "!" : unit, 15, danger ? Red : Gold, true);
            }
            int size = StormChoiceSize;
            line.text = offer.Label;
            while (size > 13 && Style(size, false, wrap: true).CalcHeight(line, width) > r.height - 4) size--;
            Label(new Rect(x, r.y + (inline ? 2 : 0), width, inline ? 24 : r.height), offer.Label, size, hot || selected ? accent : Copy, wrap: true);
            if (inline) Label(new Rect(x, r.y + 24, width, 20), offer.Hint, 14, Muted);
            return !storm.Book && PortraitButton(r);
        }

        // Six people, four jobs. The lit one is theirs.
        static readonly string[] StormJob = { "With you", "Generator", "Keeping watch", "Asleep" };
        static readonly string[] StormJobShort = { "Ice", "Engine", "Hall", "Sleep" };

        void StormJobs(Rect area, float pitch)
        {
            const float name = 112;
            float w = (area.width - name) / 4;
            for (int j = 0; j < 4; j++) Label(new Rect(area.x + name + j * w, area.y, w, 24), StormJobShort[j], 15, Mint, true);
            int row = 0;
            string detail = null;
            foreach (string id in StormCrew)
            {
                if (storm.Rota.All(o => o.Target != id)) continue;
                var p = storm.Person(id);
                float y = area.y + 26 + row * pitch;
                CrewPortrait(new Rect(area.x, y + 1, 32, 32), id);
                Label(new Rect(area.x + 37, y - 1, name - 38, 20), CrewName(id), 15, Copy);
                Label(new Rect(area.x + 37, y + 15, name - 38, 17), StormMood(p.Mood), 14, p.Mood == "Wary" || p.Mood == "Against you" ? Red : Muted);
                for (int j = 0; j < 4; j++)
                {
                    var r = new Rect(area.x + name + j * w + 2, y, w - 4, pitch - 4);
                    bool set = p.Job == StormJob[j], focused = stormFocus == row * 4 + j;
                    bool hot = StormHover(r);
                    string action = "ROTA:" + id + "=" + (j + 1);
                    if (focused || hot) detail = set ? CrewName(id) + " / " + p.Job : storm.Find(action)?.Hint;
                    Box(r.x, r.y, r.width, r.height, focused ? Copy : set ? Gold : hot ? Mint : Edge);
                    Box(r.x + 1.5f, r.y + 1.5f, r.width - 3, r.height - 3, set ? Gold : hot ? Slate : Ink);
                    if (set) Label(r, "Yes", 14, Ink, true);
                    if (PortraitButton(r) && !set) { StormChoose(action); return; }
                }
                row++;
            }
            var go = storm.Find("GO_OUT");
            string next = go != null ? "Open the outer door  [G]" : detail ?? "Ask all six. One on ice, one on engine";
            if (Key(new Rect(area.x, area.yMax - 46, area.width, 46), next, selected: go != null, disabled: go == null)) StormChoose("GO_OUT");
        }

        void StormEnd(Rect text, bool truth)
        {
            if (truth)
            {
                Label(new Rect(text.x, text.y, text.width, 28), "What really happened", 21, Gold);
                var pages = StormPages(storm.Lines, text.width, text.height - 90);
                int at = Mathf.Min(storm.Leaf, pages.Count - 1);
                StormText(new Rect(text.x, text.y + 34, text.width, text.height), storm.Lines, pages[at].from, pages[at].to);
                bool last = at == pages.Count - 1;
                if (Key(new Rect(text.x, text.yMax - 46, text.width, 46), last ? "Close  [Enter]" : "Continue  [Enter]", selected: true)) StormTurn();
                return;
            }
            if (Key(new Rect(text.x, text.yMax - 98, text.width, 46), "See what really happened  [Enter]", selected: true)) StormTurn();
            if (Key(new Rect(text.x, text.yMax - 46, text.width, 46), confirm ? "Yes, start over  [R]" : "Start a new watch  [R]", warning: confirm)) StormAgain();
        }

        // Casebook

        void StormBook(Rect area)
        {
            Box(area.x, area.y, area.width, area.height - StormFoot - 4, Panel);
            var tabs = new Rect(area.x + 8, area.y + 8, area.width - 16, 44);
            float w = tabs.width / 8;
            for (int i = 0; i < 8; i++)
            {
                string id = i == 0 ? null : StormCrew[i - 1];
                var r = new Rect(tabs.x + i * w, tabs.y, w - 4, 44);
                bool on = storm.Subject == id;
                Box(r.x, r.y, r.width, r.height, on ? Gold : Edge);
                Box(r.x + 2, r.y + 2, r.width - 4, r.height - 4, on ? Slate : Ink);
                if (i == 0) Label(r, "All", 15, on ? Gold : Copy, true);
                else CrewPortrait(new Rect(r.center.x - 19, r.y + 3, 38, 38), id);
                if (PortraitButton(r)) { OpenStormBook(id); return; }
            }
            var body = new Rect(area.x + 12, area.y + 60, area.width - 24, area.height - StormFoot - 116);
            string title = "All notes", state = "Promises first, then the newest accounts";
            if (storm.Subject != null)
            {
                var p = storm.Person(storm.Subject);
                title = CrewName(p.Id);
                state = !p.Alive ? "Dead" : string.Join(" / ", new[] { StormMood(p.Mood), p.Condition, p.Job, p.Place == null ? null : StormWhere(p.Place) }.Where(s => !string.IsNullOrEmpty(s)));
            }
            Label(new Rect(body.x, body.y, body.width, 26), title, 21, Gold);
            line.text = state;
            float header = Mathf.Max(54, Style(14, false, wrap: true).CalcHeight(line, body.width) + 31);
            Label(new Rect(body.x, body.y + 25, body.width, header - 27), state, 14, Mint);
            var notes = storm.Notes(storm.Subject);
            int size = large ? 19 : 16;
            float Need(StormNote n)
            {
                line.text = n.Text;
                return Style(size, false, wrap: true).CalcHeight(line, body.width - 10) + 28;
            }
            var starts = new List<int> { 0 };
            float used = 0;
            for (int i = 0; i < notes.Length; i++)
            {
                float need = Need(notes[i]);
                if (used > 0 && used + need > body.height - header)
                {
                    starts.Add(i);
                    used = 0;
                }
                used += need;
            }
            stormLeaves = starts.Count;
            storm.Leaf = Mathf.Min(storm.Leaf, stormLeaves - 1);
            int from = starts[storm.Leaf], to = storm.Leaf + 1 < stormLeaves ? starts[storm.Leaf + 1] : notes.Length;
            float y = body.y + header;
            if (notes.Length == 0) Label(new Rect(body.x, y, body.width, 26), "Nothing yet.", size, Muted);
            for (int i = from; i < to; i++)
            {
                float need = Need(notes[i]);
                bool vow = notes[i].Heading.StartsWith("Promise", StringComparison.Ordinal);
                Color tint = notes[i].Heading.EndsWith("Broken", StringComparison.Ordinal) ? Red : vow ? Gold : Mint;
                Box(body.x, y + 2, 3, need - 8, tint);
                Label(new Rect(body.x + 10, y, body.width - 10, 18), notes[i].Heading, 14, tint);
                Label(new Rect(body.x + 10, y + 18, body.width - 10, need - 26), notes[i].Text, size, Copy, wrap: true);
                y += need;
            }
            if (stormLeaves > 1 && Key(new Rect(body.x, body.yMax + 2, body.width, 40), $"Page {storm.Leaf + 1} of {stormLeaves}  [Right]")) StormLeaf(1);
            if (Key(new Rect(area.x, area.yMax - StormFoot + 4, area.width, StormFoot - 4), "Close the casebook  [C]", selected: true)) storm.Book = false;
        }

        static string StormWhere(string place) => place == "yard" ? "Outer door" : place == "rope" ? "On the rope" : place == "snowcat" ? "Snowcat" :
            place == "hut" ? "Drill hut" : place == "shed" ? "Fuel shed" : StormRoomName(place);

        void StormPause(Rect area)
        {
            Box(area.x, area.y, area.width, area.height, Panel);
            var inner = new Rect(area.x + 12, area.y + 10, area.width - 24, area.height - 20);
            Label(new Rect(inner.x, inner.y, inner.width, 30), confirm ? "Start a new storm?" : "Paused", 22, Gold);
            string note = confirm ? "This run ends here. Start again before supper and try different choices." :
                (storm.Guest ? "Playing without saves. Existing saves are untouched. " : "Saved after every choice. ") + "Time waits. Numbers choose, Tab moves, C opens the casebook.";
            Label(new Rect(inner.x, inner.y + 32, inner.width, 84), note, 16, Copy, wrap: true);
            if (confirm)
            {
                if (Key(NightRow(inner, 2), "Keep playing  [Esc]", selected: true)) confirm = false;
                if (Key(NightRow(inner, 1), "Start a new storm", "R", warning: true)) Restart();
                return;
            }
            if (Key(NightRow(inner, 5), "Resume  [Space]", selected: true)) Toggle();
            if (Key(NightRow(inner, 4), "Everything said so far", "J")) OpenJournal();
            if (Key(NightRow(inner, 3), large ? "Large text on" : "Large text off", "L")) StormPreference(true);
            if (Key(NightRow(inner, 2), reduced ? "Reduced motion on" : "Reduced motion off", "V")) StormPreference(false);
            if (Key(NightRow(inner, 1), "New storm", "R")) Restart();
        }
    }
}
