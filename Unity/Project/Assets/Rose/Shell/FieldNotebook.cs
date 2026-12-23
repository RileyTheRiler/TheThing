using System;
using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        const int NotesPerPage = 5;
        static readonly Color Binding = new Color32(14, 34, 43, 255);
        static readonly Color TypeInk = new Color32(22, 44, 58, 255);
        static readonly Color RedInk = new Color32(135, 49, 27, 255);
        Texture2D notePaper;
        GUIStyle typewriter;

        void NotebookKeys()
        {
            if (Input.GetKeyDown(KeyCode.Escape) || Input.GetKeyDown(KeyCode.J)) reviewing = false;
            else if (Input.GetKeyDown(KeyCode.Space)) Toggle();
            else if (Input.GetKeyDown(KeyCode.P)) journal.TogglePin();
            else if (Input.GetKeyDown(KeyCode.Tab)) journal.SwapPin();
            else if (Input.GetKeyDown(KeyCode.LeftArrow) || Input.GetKeyDown(KeyCode.DownArrow)) journal.Older();
            else if (Input.GetKeyDown(KeyCode.RightArrow) || Input.GetKeyDown(KeyCode.UpArrow)) journal.Newer();
            else if (Input.GetKeyDown(KeyCode.PageDown)) journal.Select(journal.Index - NotesPerPage);
            else if (Input.GetKeyDown(KeyCode.PageUp)) journal.Select(journal.Index + NotesPerPage);
            else if (Input.GetKeyDown(KeyCode.Home)) journal.Latest();
            else if (Input.GetKeyDown(KeyCode.End)) journal.Select(0);
        }

        // The notebook needs only the public log. It can open without a room, a camera or a running clock.
        void NotebookView()
        {
            if (!notePaper)
            {
                var asset = Resources.Load<TextAsset>("field-notes");
                notePaper = new Texture2D(2,2,TextureFormat.RGBA32,false) { name = "field-notes", wrapMode = TextureWrapMode.Clamp };
                if (!asset || !notePaper.LoadImage(asset.bytes,true)) throw new FormatException("Missing notebook paper");
                Resources.UnloadAsset(asset);
            }
            var saved = GUI.matrix;
            Box(0,0,Screen.width,Screen.height,Ink);
            float h = Portrait ? 844 : 480;
            float zoom = Mathf.Min(Screen.width / (Portrait ? 390f : 800f), Screen.height / h);
            float w = Portrait ? 390 : Mathf.Min(930,Screen.width/zoom);
            var origin = new Vector3((Screen.width-w*zoom)/2,(Screen.height-h*zoom)/2,0);
            GUI.matrix = Matrix4x4.TRS(origin,Quaternion.identity,Vector3.one*zoom);
            try { JournalBoard(h,56,16,w-32); }
            finally { GUI.matrix = saved; }
        }

        void NoteCard(Rect r, ObservationLog.Entry? entry, bool pinned, bool compact)
        {
            if (Event.current.type != EventType.Repaint) return;
            Box(r.x+3,r.y+4,r.width,r.height,Ink);
            // Keep the illustration at its original aspect ratio. Only the blank paper stretches.
            float foot = compact ? 0 : r.width * .4f * notePaper.height / notePaper.width;
            var upper = new Rect(r.x,r.y,r.width,r.height-foot);
            GUI.DrawTextureWithTexCoords(upper,notePaper,new Rect(0,.4f,1,.6f));
            if (!compact)
                GUI.DrawTextureWithTexCoords(new Rect(r.x,upper.yMax,r.width,foot),notePaper,new Rect(0,0,1,.4f));
            float x = r.x+15, width = r.width-30;
            float head = compact ? 36 : 47;
            float source = x;
            if (pinned)
            {
                Box(x,r.y+head/2-11,62,22,RedInk);
                NoteText(new Rect(x,r.y,62,head),"PINNED",14,Copy,true,true);
                source += 70;
            }
            string who = entry.HasValue ? NoteSource(entry.Value) : "FIELD NOTES";
            string stamp = !entry.HasValue ? "" : journal.IsEvidence ? entry.Value.Stamp : "REHEARSAL";
            float stampWidth = journal.IsEvidence ? 150 : 96;
            NoteText(new Rect(source,r.y,x+width-source-stampWidth,head),who,compact ? 17 : 20,TypeInk,true);
            NoteText(new Rect(x+width-stampWidth,r.y,stampWidth,head),stamp,15,RedInk,true,true);
            Box(x,r.y+head,width,1,RedInk);
            var body = new Rect(x,r.y+head+4,width,upper.height-head-8);
            NoteText(body,entry?.Caption ?? "No entries to review.",large ? 23 : 19,TypeInk,wrap:true);
        }

        static string NoteSource(ObservationLog.Entry entry) =>
            string.IsNullOrWhiteSpace(entry.Source) ? "UNATTRIBUTED" : entry.Source.ToUpperInvariant();

        static string Excerpt(string caption,int limit)
        {
            string text = caption.Replace('\n',' ').Replace('\r',' ');
            if (text.Length <= limit) return text;
            int space = text.LastIndexOf(' ',limit-1);
            int end = space > limit/2 ? space : limit-1;
            if (char.IsHighSurrogate(text[end-1])) end--;
            return text.Substring(0,end).TrimEnd()+"…";
        }

        void NoteIndex(float x,float y,float width,float pageY)
        {
            string title = journal.IsEvidence ? "EVIDENCE" : "CAPTION LOG";
            NoteText(new Rect(x,y,width-98,28),title,16,Mint,true);
            if (journal.Count == 0)
            {
                string hint = journal.IsEvidence ? "New reports will appear here." : "New captions will appear here.";
                NoteText(new Rect(x,y+30,width,62),hint,large ? 22 : 18,Muted,wrap:true);
                return;
            }
            // The first page always starts with the most recently discovered entry.
            int page = (journal.Count-1-journal.Index)/NotesPerPage;
            int pages = (journal.Count+NotesPerPage-1)/NotesPerPage;
            int first = journal.Count-1-page*NotesPerPage;
            string position = $"{journal.Index+1} / {journal.Count}";
            NoteText(new Rect(x+width-98,y,98,28),position,15,Muted,false,true);
            float step = (pageY-y-30)/NotesPerPage;
            for (int row=0; row<NotesPerPage && first-row>=0; row++)
            {
                int index = first-row;
                var item = journal[index];
                var r = new Rect(x,y+30+row*step,width,step-4);
                bool selected = index == journal.Index;
                bool marked = index == journal.PinnedIndex;
                bool hot = !smoke && r.Contains(Event.current.mousePosition);
                Box(x,r.y,width,r.height,hot || selected ? Slate : Ink);
                if (selected || hot) Box(x,r.y,4,r.height,selected ? Mint : Gold);
                NoteText(new Rect(x+12,r.y+1,width-86,22),NoteSource(item),large ? 17 : 15,
                    selected ? Mint : Gold,true);
                if (marked) NoteText(new Rect(r.xMax-70,r.y+1,68,22),"PINNED",14,Gold,true,true);
                int size = large ? 16 : 14;
                int limit = (int)((width-22)/(size*.6f));
                NoteText(new Rect(x+12,r.y+22,width-22,r.height-23),Excerpt(item.Caption,limit),size,selected ? Copy : Muted);
                if (GUI.Button(r,GUIContent.none,GUIStyle.none) && !smoke) journal.Select(index);
            }
            if (pages == 1)
            {
                string hint = journal.Comparing ? "The pinned entry stays on top." :
                    journal.PinnedIndex >= 0 ? "Your pin lasts for this session." : "Pin one entry, then pick another.";
                NoteText(new Rect(x,pageY,width,46),hint,15,Muted,false,true);
                return;
            }
            float button = (width-86)/2;
            if (NoteKey(new Rect(x,pageY,button,46),"< Prev",page > 0)) journal.Select(first+NotesPerPage);
            NoteText(new Rect(x+button,pageY,86,46),$"{page+1} / {pages}",15,Copy,false,true);
            if (NoteKey(new Rect(x+width-button,pageY,button,46),"Next >",page+1 < pages)) journal.Select(first-NotesPerPage);
        }

        bool NoteKey(Rect r,string value,bool enabled,bool marked = false)
        {
            bool lit = enabled && !smoke && r.Contains(Event.current.mousePosition);
            Color accent = marked ? Gold : Mint;
            Box(r.x,r.y,r.width,r.height,lit || marked ? accent : Edge);
            Box(r.x+1,r.y+1,r.width-2,r.height-2,lit ? Slate : Ink);
            NoteText(new Rect(r.x+5,r.y,r.width-10,r.height),value,large ? 17 : 15,
                !enabled ? Muted : lit || marked ? accent : Copy,true,true);
            return GUI.Button(r,GUIContent.none,GUIStyle.none) && enabled && !smoke;
        }

        void NoteText(Rect r,string text,int size,Color tint,bool bold=false,bool center=false,bool wrap=false)
        {
            if (Event.current.type != EventType.Repaint || string.IsNullOrEmpty(text)) return;
            if (typewriter == null) typewriter = new GUIStyle { font = terminal };
            typewriter.fontStyle = bold ? FontStyle.Bold : FontStyle.Normal;
            typewriter.normal.textColor = tint;
            typewriter.alignment = center ? TextAnchor.MiddleCenter : TextAnchor.MiddleLeft;
            typewriter.wordWrap = wrap;
            typewriter.fontSize = size;
            line.text = text;
            bool Fits() => wrap ? typewriter.CalcHeight(line,r.width) <= r.height : typewriter.CalcSize(line).x <= r.width;
            while (typewriter.fontSize > 14 && !Fits()) typewriter.fontSize--;
            if (smoke)
            {
                if (wrap) smallest = Mathf.Min(smallest,typewriter.fontSize);
                if (!Fits()) Debug.LogError("ROSE_CAPTION_OVERFLOW notebook");
            }
            GUI.Label(r,line.text,typewriter);
        }
    }
}
