using System.Collections.Generic;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly Color Ink = new Color32(4, 14, 21, 255);
        static readonly Color Panel = new Color32(9, 24, 33, 255);
        static readonly Color Slate = new Color32(24, 52, 64, 255);
        static readonly Color Edge = new Color32(63, 90, 104, 255);
        static readonly Color Mint = new Color32(123, 241, 199, 255);
        static readonly Color Gold = new Color32(255, 197, 118, 255);
        static readonly Color Red = new Color32(255, 122, 91, 255);
        static readonly Color Copy = new Color32(239, 248, 249, 255);
        static readonly Color Muted = new Color32(169, 197, 204, 255);
        readonly Dictionary<(int size, bool center, bool bold, bool wrap), GUIStyle> labels =
            new Dictionary<(int, bool, bool, bool), GUIStyle>();
        readonly GUIContent line = new GUIContent();
        static readonly string[] Numerals = { "1", "2", "3" };
        string pointHint;
        int pointAction;
        bool Watching => night != null || watch != null;
        bool Hovering => focus < 0 && !smoke && !dragging;
        bool measured;
        int smallest = 100;

        static void Paint(Rect r, Texture tex, Color tint)
        {
            GUI.color = tint;
            GUI.DrawTexture(r, tex);
            GUI.color = Color.white;
        }

        static void Box(float x, float y, float w, float h, Color color) =>
            Paint(new Rect(x, y, w, h), Texture2D.whiteTexture, color);

        GUIStyle Style(int size, bool center, bool bold = false, bool wrap = false)
        {
            var k = (size,center,bold,wrap);
            if (labels.TryGetValue(k, out GUIStyle style)) return style;
            style = new GUIStyle
            {
                font = terminal,
                fontStyle = bold ? FontStyle.Bold : FontStyle.Normal,
                fontSize = size,
                wordWrap = wrap,
                alignment = center ? TextAnchor.MiddleCenter : TextAnchor.MiddleLeft
            };
            labels.Add(k, style);
            return style;
        }

        void Label(Rect rect, string text, int size, Color tint, bool center = false, bool bold = false, bool wrap = false)
        {
            if (Event.current.type != EventType.Repaint || string.IsNullOrEmpty(text)) return;
            var style = Style(size, center, bold, wrap || Watching);
            style.normal.textColor = tint;
            GUI.Label(rect, text, style);
        }

        void Caption(Rect bounds, string value)
        {
            if (Event.current.type != EventType.Repaint) return;
            int size = Watching ? (large ? 22 : 18) : (large ? 23 : 19);
            line.text = value;
            while (size > 14 && Style(size, false, wrap:true).CalcHeight(line, bounds.width) > bounds.height) size--;
            if (smoke)
            {
                measured = true;
                smallest = Mathf.Min(smallest, size);
                if (Style(size, false, wrap:true).CalcHeight(line, bounds.width) > bounds.height)
                    Debug.LogError("ROSE_CAPTION_OVERFLOW " + (night != null ? "night" : watch != null ? "watch" : room.Beat.ToString()));
            }
            Label(bounds, value, size, Copy, wrap:true);
        }

        bool Key(Rect r, string text, string badge = "", bool selected = false, bool warning = false,
            bool disabled = false, bool transport = false)
        {
            if (Watching) return WatchKey(r,text,badge,selected,warning,disabled);
            bool hot = Hovering && r.Contains(Event.current.mousePosition);
            bool lit = (hot || selected) && !disabled;
            Color accent = warning ? Red : lit ? Gold : Mint;
            Color paper = disabled ? Muted : lit || warning ? accent : Copy;
            GUI.DrawTexture(r,art.KeyFace);
            if (lit)
            {
                Box(r.x+2,r.y+2,r.width-4,r.height-5,accent);
                Box(r.x+4,r.y+4,r.width-8,r.height-9,Slate);
            }
            if (badge.Length > 0)
            {
                Box(r.x+10,r.y+9,28,28,Edge);
                Box(r.x+10,r.y+8,28,27,lit ? accent : Ink);
                Label(new Rect(r.x+10,r.y+8,28,27),badge,17,lit ? Ink : disabled ? Muted : accent,true,true);
                Label(new Rect(r.x+49,r.y,r.width-56,r.height-2), text,large ? 19 : 17,paper);
            }
            else
            {
                float inset = transport ? 22 : 0;
                Label(new Rect(r.x+inset,r.y,r.width-inset,r.height-2),text,large ? 17 : 16,paper,true);
            }
            bool enabled = GUI.enabled;
            GUI.enabled = enabled && !disabled && !smoke;
            bool pressed = GUI.Button(r, GUIContent.none, GUIStyle.none);
            GUI.enabled = enabled;
            return pressed && !disabled && !smoke;
        }

        // Standalone watches have no room art. Smoke visits them with the room still loaded.
        bool WatchKey(Rect r, string text, string badge, bool selected, bool warning, bool disabled)
        {
            bool hot = !smoke && !disabled && r.Contains(Event.current.mousePosition);
            Color accent = warning || selected ? Gold : Mint;
            Box(r.x, r.y, r.width, r.height, hot || selected ? accent : Edge);
            Box(r.x+1.5f, r.y+1.5f, r.width-3, r.height-3, hot || selected ? Slate : Panel);
            Color paper = disabled ? Muted : hot || selected || warning ? accent : Copy;
            if (badge.Length > 0)
            {
                Box(r.x+11, r.center.y-13, 26, 26, selected ? Gold : Slate);
                Label(new Rect(r.x+11,r.center.y-13,26,26), badge, 16, selected ? Ink : accent, true);
                Label(new Rect(r.x+49,r.y,r.width-53,r.height), text, large ? 18 : 16, paper);
            }
            else Label(r, text, 16, paper, true);
            return GUI.Button(r, GUIContent.none, GUIStyle.none) && !disabled && !smoke;
        }

        // The same rectangles drive focus previews and actual button input.
        Rect Choice(int row, bool tall)
        {
            int spare = Mathf.Max(0,3-Mathf.Max(room.Offers.Length,1));
            float first = (tall ? 210 : 252) + spare*(tall ? 29 : 32);
            return new Rect(18,first+row*(tall ? 49 : 53),tall ? 354 : 352,45);
        }

        int PreviewAction(bool tall)
        {
            if (Controls.Paused || smoke || Locked || dragging) return -1;
            if (focus >= 0) return ActionAt(focus);
            for (int i=0; i<room.Offers.Length; i++)
                if (Choice(i,tall).Contains(Event.current.mousePosition)) return ActionAt(i);
            return -1;
        }

        void OnGUI()
        {
            if (!Watching && (art == null || walk == null)) return;
            // Tab owns the highlight until the pointer actually moves. Compare
            // screen positions before applying either canvas transform. In a
            // watch, focus also determines the page and must survive the mouse.
            if (!Watching && (Event.current.type == EventType.Repaint || Event.current.type == EventType.MouseDown))
            {
                pointer = Event.current.mousePosition;
                if (focus >= 0 && (Event.current.type == EventType.MouseDown || Vector2.Distance(pointer,focusOrigin) > 3))
                    focus = -1;
            }
            if (!dragging && heldPointer != 0)
            {
                if (GUIUtility.hotControl == heldPointer) GUIUtility.hotControl = 0;
                heldPointer = 0;
            }
            if (reviewing) { NotebookView(); return; }
            var saved = GUI.matrix;
            Box(0,0,Screen.width,Screen.height,Ink);
            bool tall = Portrait;
            float w = tall ? 390 : 900, h = tall ? 844 : 512;
            float zoom = Mathf.Min(Screen.width / w, Screen.height / h);
            var origin = new Vector3((Screen.width - w * zoom) / 2, (Screen.height - h * zoom) / 2, 0);
            if (Watching)
            {
                GUI.matrix = Matrix4x4.TRS(origin, Quaternion.identity, Vector3.one * zoom);
                if (night != null) NightBoard(w,h,tall);
                else WatchBoard(w,h,tall);
                GUI.matrix = saved;
                return;
            }
            float roomZoom = zoom * (tall ? 390f / 512 : 1);
            var board = Matrix4x4.TRS(origin + (tall ? new Vector3(0,390) : new Vector3(512,0)) * zoom,
                Quaternion.identity, Vector3.one * zoom);
            GUI.matrix = board;
            int preview = PreviewAction(tall);
            GUI.matrix = Matrix4x4.TRS(origin, Quaternion.identity, Vector3.one * roomZoom);
            pointHint = null;
            pointAction = -1;
            RoomView(preview);
            GUI.matrix = board;
            Board(tall ? 390 : 388, tall ? 454 : 512, tall, preview);
            GUI.matrix = saved;
        }

        static string Name(Source who)
        {
            switch (who)
            {
                case Source.Mac: return "MACREADY";
                case Source.Palmer: return "PALMER";
                case Source.Norris: return "NORRIS";
                case Source.Garry: return "GARRY";
                case Source.Door: return "DOORWAY";
                case Source.Glove: return "WOOL GLOVE";
                case Source.Tag: return "LAMP TAG";
                default: return "RECORDER";
            }
        }

        string Detail()
        {
            switch (room.Speaker)
            {
                case Source.Mac: return "Pilot";
                case Source.Palmer: return "Assistant mechanic";
                case Source.Norris: return room.OnLine ? "On the handset" : "Geologist";
                case Source.Garry: return "Over the intercom";
                case Source.Door: return room.Outside ? "Outside the Rec Room" : "West wall";
                case Source.Glove: return room.Glove ? "In your hand" : "Norris";
                case Source.Tag: return "Signed by Norris";
                default: return room.TurnAway ? "Rewinding" : room.Beat == SceneBeat.Cue ? "Ready to play" : "One minute of Antarctica";
            }
        }

        void PortraitTile(Rect r)
        {
            Box(r.x-3,r.y-3,r.width+6,r.height+6,Edge);
            Box(r.x-2,r.y-2,r.width+4,r.height+4,Ink);
            Box(r.x,r.y,r.width,r.height,Ink);
            int i = room.Speaker == Source.Mac ? 0 : room.Speaker == Source.Palmer ? 4 :
                room.Speaker == Source.Norris ? 7 : room.Speaker == Source.Garry ? 6 : -1;
            if (i >= 0)
            {
                GUI.DrawTextureWithTexCoords(r, art.Faces, new Rect(i % 4 * .25f, i < 4 ? .5f : 0, .25f, .5f));
                return;
            }
            float span = r.width-8;
            if (room.Speaker == Source.Door)
                art.Door.Draw(new Rect(r.center.x-span*.33f,r.y+4,span*.66f,span));
            else if (room.Speaker == Source.Recorder && room.Beat == SceneBeat.Cover)
                art.Inscription.Draw(new Rect(r.x,r.center.y-r.width*.28f,r.width,r.width*.56f));
            else if (room.Speaker == Source.Recorder)
                Deck(new Rect(r.x+4,r.center.y-span*.37f,span,span*.74f),reduced ? 60 : elapsed);
            else if (room.Speaker == Source.Tag)
                art.Note.Draw(new Rect(r.x,r.center.y-r.width*.34f,r.width,r.width*.68f));
            else art.Mitt.Draw(new Rect(r.center.x-span*.35f,r.y+4,span*.7f,span));
        }

        string Status()
        {
            if (protectedSave) return "GUEST";
            if (Controls.Paused) return "PAUSED";
            if (room.Recording) return "REC";
            if (room.Ring) return "CALL";
            if (room.Playback && elapsed < 1.6f) return "PLAY";
            if (room.OnLine) return "LINE";
            if (room.Offers.Length == 0) return "END";
            return "";
        }

        string Guidance(int preview)
        {
            if (dragging) return "Drag to steer   /   Release to stop";
            if (walk.Pending >= 0) return "Approaching   /   Esc to stop";
            if (walk.Moving) return "Walking   /   Esc to stop";
            if (room.Beat == SceneBeat.Cue) return "Play sends the tape   /   Esc goes back";
            if (noticeTime > 0) return notice;
            if (room.Offers.Length == 0) return "End of take";
            if (room.Outside) return "Click the hatch or press E to return";
            if (pointHint != null) return pointHint;
            if (room.Beat == SceneBeat.Favor && preview == 1) return "This skips Palmer’s recording";
            if (focus >= 0) return "Tab to change   /   Enter to choose";
            if (room.Beat == SceneBeat.Question) return "Choose what Garry hears";
            if (room.Ring) return "Click CALL or press E to answer";
            if (room.Beat == SceneBeat.Door) return "Click EXIT or press E to leave";
            if (room.Beat == SceneBeat.Return) return "Click " + Name(room.Speaker) + " or press E";
            if (room.Beat == SceneBeat.Offering) return "Click the glove or choose a line";
            if (room.Beat == SceneBeat.Confidence) return "Choose a line or press its number";
            if (room.Offers.Length == 1) return "Press E or choose the action";
            return "Tab for replies   /   Click to walk";
        }

        void Header(float w,float h)
        {
            float mid = h/2+1;
            GUI.DrawTexture(new Rect(20,mid-13,42,26),art.Stamp);
            Label(new Rect(65,mid-15,42,30),"31",21,Gold,true,true);
            Box(110,mid-9,1,18,Edge);
            Label(new Rect(124,mid-15,138,30),room.Outside ? "PASSAGE" : "REC ROOM",20,Copy,false,true);
            string state = Status();
            if (state.Length > 0)
            {
                Color lamp = state == "REC" ? Red : room.OnLine || room.Ring ? Gold : Mint;
                Box(w-118,mid-13,98,26,Ink);
                Glow(new Vector2(w-104,mid),30,30,new Color(lamp.r,lamp.g,lamp.b,.32f));
                Box(w-108,mid-4,8,8,lamp);
                Label(new Rect(w-97,mid-13,74,26),state,16,lamp,true,true);
            }
            else
            {
                for (int i=0; i<10; i++)
                {
                    Box(w-96+8*i,mid-8,4,19,Edge);
                    Box(w-96+8*i,mid-9,4,19,Ink);
                }
            }
            Box(16,h,w-32,2,Ink);
            Box(16,h+2,w-32,1,Edge);
        }

        void Board(float w, float h, bool tall, int preview)
        {
            float m = 18, span = w - m * 2;
            GUI.DrawTexture(new Rect(0,0,w,h),art.Console);
            float top = tall ? 41 : 52;
            Header(w,top);
            if (Controls.Paused)
            {
                PauseBoard(h,top,m,span);
                return;
            }

            int n = room.Offers.Length;
            float portraitSize = (tall ? 55 : 75) + (3-Mathf.Max(n,1))*8;
            float y = top + (tall ? 12 : 17);
            PortraitTile(new Rect(m+3,y,portraitSize,portraitSize));
            float start = m + portraitSize + 19, middle = y+portraitSize/2;
            Label(new Rect(start,middle-26,w-m-start,29),Name(room.Speaker),23,Mint,false,true);
            Label(new Rect(start,middle+3,w-m-start,24),Detail(),16,Muted);

            float captionTop = y+portraitSize+5;
            if (Event.current.type == EventType.Repaint)
                captions.Displayed(Name(room.Speaker), room.Caption);
            Caption(new Rect(m+2,captionTop,span-4,Choice(0,tall).y-captionTop-5),room.Caption);
            if (n == 0)
            {
                if (Key(Choice(0,tall),"New take","R")) Restart();
            }
            else for (int row = 0; row < n; row++)
            {
                // Keep the irreversible button clear of the previous cue button.
                int i = ActionAt(row);
                bool selected = pointAction == i || preview == i ||
                    (pointAction < 0 && preview < 0 && walk.Pending == i);
                if (Key(Choice(row,tall),room.Offers[i],Numerals[row],selected,room.Beat == SceneBeat.Cue && i == 0,Locked))
                    SelectAction(i);
            }
            Label(new Rect(m,h-96,span,32),Guidance(preview),large ? 15 : 14,
                Busy || pointAction >= 0 || preview >= 0 || room.Beat == SceneBeat.Cue ? Gold : Muted,true);
            Transport(h,m,span);
        }

        void Transport(float h, float m, float span)
        {
            float width = (span-10)/2;
            float right = m+width+10;
            if (Key(new Rect(m,h-58,width,45),muted ? "Muted [M]" : "Sound [M]",transport:true)) Mute();
            if (Key(new Rect(right,h-58,width,45),Controls.Paused ? "Resume [Space]" : "Pause [Space]",transport:true)) Toggle();
            if (Event.current.type != EventType.Repaint) return;
            float y = h-36;
            Box(m+17,y-5,10,10,Ink);
            Box(m+18,y-4,8,8,muted ? Red : Mint);
            if (Controls.Paused)
            {
                for (int i=0; i<6; i++) Box(right+12+i*2,y-6+i,2,12-i*2,Mint);
            }
            else
            {
                Box(right+13,y-6,4,12,Muted);
                Box(right+20,y-6,4,12,Muted);
            }
        }

        void JournalBoard(float h,float top,float m,float span)
        {
            bool tall = PortraitNotes;
            float end = h-72, pageY = end-46;
            float indexWidth = tall ? span : 294;
            float x = tall ? m : m+indexWidth+16;
            float width = m+span-x;
            float controls = tall ? 394 : pageY;
            var card = new Rect(x,top,width,controls-top-12);
            Box(0,0,span+2*m,h,Binding);
            Box(m,top-9,span,1,Edge);
            Box(m,4,36,36,Gold);
            NoteText(new Rect(m,4,36,36),"31",21,Ink,true,true);
            NoteText(new Rect(m+48,0,span-140,46),"FIELD NOTES",22,Copy,true);
            NoteText(new Rect(m+span-84,0,84,46),"PAUSED",16,Mint,true,true);

            if (journal.Count == 0) NoteCard(card,null,false,false);
            else if (journal.Comparing)
            {
                card.height = (card.height-10)/2;
                NoteCard(card,journal[journal.PinnedIndex],true,true);
                card.y += card.height+10;
                NoteCard(card,journal.Current,false,true);
            }
            else NoteCard(card,journal.Current,journal.PinnedIndex >= 0,false);

            // The 390-wide page has 340 points after gaps. Reserve extra room for the keyboard hints.
            float nav = tall ? 74 : (width-18)/4;
            float pinWidth = tall ? 92 : nav;
            float swapWidth = width-18-2*nav-pinWidth;
            if (NoteKey(new Rect(x,controls,nav,46),"< Older",journal.Index > 0)) journal.Older();
            if (NoteKey(new Rect(x+nav+6,controls,nav,46),"Newer >",journal.Index+1 < journal.Count)) journal.Newer();
            string pin = journal.PinnedIndex < 0 ? "Pin [P]" : "Unpin [P]";
            if (NoteKey(new Rect(x+2*(nav+6),controls,pinWidth,46),pin,journal.Count > 0,journal.PinnedIndex >= 0))
                journal.TogglePin();
            if (NoteKey(new Rect(x+width-swapWidth,controls,swapWidth,46),"Swap [Tab]",journal.Comparing)) journal.SwapPin();

            NoteIndex(m,tall ? controls+54 : top,indexWidth,pageY);
            Box(m,end+9,span,1,Edge);
            var question = SelectedQuestion();
            float foot = tall ? (question.HasValue ? 100 : (span-10)/2) : 166;
            if (NoteKey(new Rect(m,end+15,foot,46),"Back [Esc]",true)) reviewing = false;
            if (question.HasValue)
            {
                var offer = question.Value;
                string name = CrewName(offer.Speaker);
                string ask = offer.Offer < 0 ? name+" unavailable" : "Ask "+name+" [Q]";
                if (NoteKey(new Rect(m+foot+6,end+15,span-2*foot-12,46),ask,offer.Offer >= 0))
                { ReviewQuestion(); return; }
            }
            else if (!tall)
            {
                string hint = journal.Comparing ? "Tab swaps the entries   /   P removes the pin" :
                    journal.PinnedIndex >= 0 ? "Select another entry to compare." :
                    "Arrows browse   /   PgUp & PgDn turn pages";
                NoteText(new Rect(m+foot,end+15,span-2*foot,46),hint,15,Muted,false,true);
            }
            if (NoteKey(new Rect(m+span-foot,end+15,foot,46),"Resume [Space]",true)) Toggle();
        }

        void PauseBoard(float h,float top,float m,float span)
        {
            string body = protectedSave
                ? "This save is incompatible. You’re playing as a guest. Replacing the take will overwrite the old save."
                : "WASD, arrows or click to walk. Drag from the orange coat to steer. Release to stop. Tab and Enter choose. Esc backs out.";
            if (confirm) body = "Start over from Palmer’s request? This replaces the current take. Press Esc to keep it.";
            Caption(new Rect(m,top+3,span,h-top-282),body);
            float y = h-271;
            if (confirm)
            {
                if (Key(new Rect(m,y,span,46),"Replace take","R",false,true)) Restart();
                if (Key(new Rect(m,y+53,span,46),"Keep this take  [Esc]")) confirm = false;
                return;
            }
            if (Key(new Rect(m,y,span,46),reduced ? "Motion     Reduced" : "Motion     Full","V"))
            { reduced = !reduced; Persist(); }
            if (Key(new Rect(m,y+52,span,46),large ? "Text       Large" : "Text       Standard","L"))
            { large = !large; Persist(); }
            if (Key(new Rect(m,y+104,span,46),soft ? "Volume     Low" : "Volume     Normal","B"))
            { soft = !soft; RefreshAudio(); Persist(); }
            float width = (span-10)/2;
            if (Key(new Rect(m,y+156,width,46),"Journal [J]")) OpenJournal();
            if (Key(new Rect(m+width+10,y+156,width,46),"New take [R]")) Restart();
            Transport(h,m,span);
        }
    }
}
