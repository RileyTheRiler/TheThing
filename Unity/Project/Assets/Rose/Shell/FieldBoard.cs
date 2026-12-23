using System.Collections.Generic;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly Color Ink = new Color32(4, 14, 21, 255);
        static readonly Color Panel = new Color32(9, 24, 33, 255);
        static readonly Color Slate = new Color32(19, 47, 57, 255);
        static readonly Color Edge = new Color32(41, 79, 87, 255);
        static readonly Color Mint = new Color32(123, 241, 199, 255);
        static readonly Color Gold = new Color32(255, 197, 118, 255);
        static readonly Color Copy = new Color32(239, 248, 249, 255);
        static readonly Color Muted = new Color32(169, 197, 204, 255);
        readonly Dictionary<int, GUIStyle> labels = new Dictionary<int, GUIStyle>();
        readonly GUIContent line = new GUIContent();
        string pointHint;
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

        GUIStyle Style(int size, bool center)
        {
            int k = center ? -size : size;
            if (labels.TryGetValue(k, out GUIStyle style)) return style;
            style = new GUIStyle
            {
                font = terminal,
                fontSize = size,
                wordWrap = true,
                alignment = center ? TextAnchor.MiddleCenter : TextAnchor.MiddleLeft
            };
            labels.Add(k, style);
            return style;
        }

        void Label(Rect rect, string text, int size, Color tint, bool center = false)
        {
            if (Event.current.type != EventType.Repaint || string.IsNullOrEmpty(text)) return;
            var style = Style(size, center);
            style.normal.textColor = tint;
            GUI.Label(rect, text, style);
        }

        void Caption(Rect bounds, string value)
        {
            if (Event.current.type != EventType.Repaint) return;
            int size = large ? 22 : 18;
            line.text = value;
            while (size > 14 && Style(size, false).CalcHeight(line, bounds.width) > bounds.height) size--;
            if (smoke)
            {
                measured = true;
                smallest = Mathf.Min(smallest, size);
                if (Style(size, false).CalcHeight(line, bounds.width) > bounds.height)
                    Debug.LogError("ROSE_CAPTION_OVERFLOW " + (night != null ? "night" : watch != null ? "watch" : room.Beat.ToString()));
            }
            Label(bounds, value, size, Copy);
        }

        bool Key(Rect r, string text, string badge = "", bool selected = false, bool warning = false, bool disabled = false)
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

        void OnGUI()
        {
            if (night == null && watch == null && (art == null || walk == null)) return;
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
            if (night != null || watch != null)
            {
                GUI.matrix = Matrix4x4.TRS(origin, Quaternion.identity, Vector3.one * zoom);
                if (night != null) NightBoard(w,h,tall);
                else WatchBoard(w,h,tall);
                GUI.matrix = saved;
                return;
            }
            float roomZoom = zoom * (tall ? 390f / 512 : 1);
            GUI.matrix = Matrix4x4.TRS(origin, Quaternion.identity, Vector3.one * roomZoom);
            pointHint = null;
            RoomView();
            GUI.matrix = Matrix4x4.TRS(origin + (tall ? new Vector3(0,390) : new Vector3(512,0)) * zoom,
                Quaternion.identity, Vector3.one * zoom);
            Board(tall ? 390 : 388, tall ? 454 : 512, tall);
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
                case Source.Tag: return "In Norris’s hand";
                default: return room.TurnAway ? "Rewinding" : room.Beat == SceneBeat.Cue ? "Ready to play" : "One minute of Antarctica";
            }
        }

        void PortraitTile(Rect r)
        {
            Box(r.x-1,r.y-1,r.width+2,r.height+2,Edge);
            Box(r.x,r.y,r.width,r.height,Ink);
            int i = room.Speaker == Source.Mac ? 0 : room.Speaker == Source.Palmer ? 4 :
                room.Speaker == Source.Norris ? 7 : room.Speaker == Source.Garry ? 6 : -1;
            if (i >= 0)
            {
                GUI.DrawTextureWithTexCoords(r, art.Faces, new Rect(i % 4 * .25f, i < 4 ? .5f : 0, .25f, .5f));
                return;
            }
            var tex = room.Speaker == Source.Door ? art.Door : room.Speaker == Source.Tag ? art.Note :
                room.Speaker == Source.Glove ? art.Mitt : art.Recorder;
            GUI.DrawTexture(new Rect(r.x+6,r.y+6,r.width-12,r.height-12),tex,ScaleMode.ScaleToFit);
        }

        string Status()
        {
            if (protectedSave) return "GUEST";
            if (Controls.Paused) return "PAUSED";
            if (room.Recording) return "REC";
            if (room.Ring) return "CALL";
            if (room.OnLine) return "ON AIR";
            if (room.Offers.Length == 0) return "END";
            return "";
        }

        string Guidance()
        {
            if (noticeTime > 0) return notice;
            if (dragging) return "Drag to steer   /   Release to stop";
            if (walk.Pending >= 0) return "Approaching   /   Esc to stop";
            if (walk.Moving) return "Walking   /   Esc to stop";
            if (room.Beat == SceneBeat.Cue) return "Garry can hear this   /   Esc goes back";
            if (room.Offers.Length == 0) return "End of take";
            if (room.Outside) return "Press E or choose Return";
            if (room.Beat == SceneBeat.Question) return "Choose what Garry hears";
            if (room.Ring) return "Click CALL or press E to answer";
            if (room.Beat == SceneBeat.Door) return "Click EXIT or press E to leave";
            if (room.Beat == SceneBeat.Return) return "Click " + Name(room.Speaker) + " or press E";
            if (room.Beat == SceneBeat.Offering) return "Click the glove or choose a line";
            if (room.Beat == SceneBeat.Confidence || focus >= 0) return "Choose a line or press its number";
            if (room.Offers.Length == 1) return "Press E or choose the action";
            if (pointHint != null) return pointHint;
            return "Pick a line   /   Click floor to walk";
        }

        void Board(float w, float h, bool tall)
        {
            float m = 18, span = w - m * 2;
            Box(0,0,w,h,Panel);
            float top = tall ? 41 : 53;
            Label(new Rect(m,0,span-78,top),room.Outside ? "31   /   PASSAGE" : "31   /   REC ROOM",19,Mint);
            string state = Status();
            if (state.Length > 0)
            {
                Box(w-m-78,top/2-13,78,26,Slate);
                Label(new Rect(w-m-78,top/2-13,78,26),state,15,Gold,true);
            }
            Box(m,top,span,1,Edge);
            if (Controls.Paused)
            {
                PauseBoard(w,h,top,m,span);
                return;
            }

            float portraitSize = tall ? 54 : 67, y = top + (tall ? 10 : 16);
            PortraitTile(new Rect(m,y,portraitSize,portraitSize));
            float start = m + portraitSize + 14;
            Label(new Rect(start,y,span-portraitSize-14,portraitSize*.55f),Name(room.Speaker),21,Copy);
            Label(new Rect(start,y+portraitSize*.49f,span-portraitSize-14,portraitSize*.46f),Detail(),15,Muted);

            float gap = tall ? 49 : 53;
            float choices = h - (tall ? 244 : 260);
            float captionTop = y+portraitSize+4;
            int n = room.Offers.Length;
            if (n < 3) choices += (3 - Mathf.Max(n,1)) * (large ? 22 : 9);
            if (Event.current.type == EventType.Repaint)
                captions.Displayed(Name(room.Speaker), room.Caption);
            Caption(new Rect(m,captionTop,span,choices-captionTop-5),room.Caption);
            if (n == 0)
            {
                if (Key(new Rect(m,choices,span,46),"New take","R")) Restart();
            }
            else for (int row = 0; row < n; row++)
            {
                // Keep the irreversible button clear of the previous cue button.
                bool live = room.Beat == SceneBeat.Cue;
                int i = ActionAt(row);
                var r = new Rect(m, choices + row*gap, span, 45);
                if (Key(r, room.Offers[i], (row+1).ToString(), focus == row || walk.Pending == i, live && i == 0, Locked))
                    SelectAction(i);
            }
            Label(new Rect(m,h-96,span,32),Guidance(),14,Busy ? Gold : Muted,true);
            float width = (span-10)/2;
            if (Key(new Rect(m,h-58,width,45), muted ? "Muted  [M]" : "Sound  [M]")) Mute();
            if (Key(new Rect(m+width+10,h-58,width,45),"Pause  [Space]")) Toggle();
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
            float foot = tall ? (span-10)/2 : 166;
            if (NoteKey(new Rect(m,end+15,foot,46),"Back [Esc]",true)) reviewing = false;
            if (!tall)
            {
                string hint = journal.Comparing ? "Tab swaps the entries   /   P removes the pin" :
                    journal.PinnedIndex >= 0 ? "Select another entry to compare." :
                    "Arrows browse   /   PgUp & PgDn turn pages";
                NoteText(new Rect(m+foot,end+15,span-2*foot,46),hint,15,Muted,false,true);
            }
            if (NoteKey(new Rect(m+span-foot,end+15,foot,46),"Resume [Space]",true)) Toggle();
        }

        void PauseBoard(float w,float h,float top,float m,float span)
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
            if (Key(new Rect(m,h-58,width,45),muted ? "Muted  [M]" : "Sound  [M]")) Mute();
            if (Key(new Rect(m+width+10,h-58,width,45),"Resume [Space]")) Toggle();
        }
    }
}
