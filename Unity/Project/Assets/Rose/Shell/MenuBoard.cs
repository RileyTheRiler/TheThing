using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        void MenuKeys()
        {
            bool Hit(KeyCode key) => Input.GetKeyDown(key);
            bool shift = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift);
            if (Hit(KeyCode.Escape))
            {
                // The last row always leads back. On the title it would quit.
                if (menu.Page != MenuPage.Title) menu.Choose(menu.Rows.Count-1);
                return;
            }
            for (int i=0; i<menu.Rows.Count; i++)
                if (!menu.Rows[i].Warning && (Hit(KeyCode.Alpha1+i) || Hit(KeyCode.Keypad1+i))) { menu.Choose(i); return; }
            if (Hit(KeyCode.Y) && menu.Rows[0].Warning) menu.Choose(0);
            else if (Hit(KeyCode.Return) || Hit(KeyCode.KeypadEnter) || Hit(KeyCode.E)) menu.Choose(menu.Index);
            else if (Hit(KeyCode.Tab)) menu.Cycle(shift ? -1 : 1);
            else if (Hit(KeyCode.DownArrow) || Hit(KeyCode.S) || Hit(KeyCode.RightArrow) || Hit(KeyCode.D)) menu.Cycle(1);
            else if (Hit(KeyCode.UpArrow) || Hit(KeyCode.W) || Hit(KeyCode.LeftArrow) || Hit(KeyCode.A)) menu.Cycle(-1);
        }

        void MenuBoard(float w, float h, bool tall)
        {
            var scene = tall ? new Rect(0,0,w,318) : new Rect(0,0,480,h);
            var page = menu.Page;
            bool palmer = page == MenuPage.Leave ? night != null :
                (page == MenuPage.Saved || page == MenuPage.Replace) && menu.Picked == nightGame;
            Box(0,0,w,h,Panel);
            // Stills from Cut Loose. The dark generator is Palmer's work.
            CrisisStill(scene,palmer ? 0 : 3);
            float strip = tall ? 92 : 112;
            Box(scene.x,scene.yMax-strip,scene.width,strip,new Color(Ink.r,Ink.g,Ink.b,.82f));
            Box(scene.x,scene.yMax-strip,scene.width,2,palmer ? Ember : Gold);
            Label(new Rect(18,scene.yMax-strip+8,scene.width-36,tall ? 48 : 60),"THE SICK ROSE",tall ? 38 : 48,Copy);
            Label(new Rect(20,scene.yMax-34,scene.width-38,26),"U.S. Outpost 31  /  Antarctica, 1982",16,Muted);

            var area = tall ? new Rect(18,334,w-36,h-342) : new Rect(498,16,w-516,h-24);
            int first = 0;
            if (page == MenuPage.Title)
            {
                Label(new Rect(area.x,area.y,area.width,34),"Whose side are you on?",21,Copy);
                float top = area.y+44, tile = (area.width-10)/2, height = area.height-44-3*50-6;
                if (Side(new Rect(area.x,top,tile,height),0,"macready","Human",crewGame.Open != null || classicGame.Open != null)) return;
                if (Side(new Rect(area.x+tile+10,top,tile,height),1,"palmer","The Thing",nightGame.Open != null)) return;
                first = 2;
            }
            else
            {
                string title = page == MenuPage.Human ? "Play as MacReady" : page == MenuPage.Cases ? "Short cases" :
                    page == MenuPage.Settings ? "Settings" : page == MenuPage.Leave ? "Leave this game?" :
                    page == MenuPage.Replace ? "Start over?" : palmer ? "Palmer's night" : "MacReady's watch";
                string sub = page == MenuPage.Settings ? "Text, motion and sound" : page == MenuPage.Leave ? "Unsaved" :
                    palmer ? "You are the Thing" : "Human";
                NightHead(area,palmer ? "palmer" : "macready",title,sub);
                NightText(area,menu.Text,menu.Rows.Count);
            }
            for (int i=first; i<menu.Rows.Count; i++)
            {
                var row = menu.Rows[i];
                bool last = page != MenuPage.Title && i == menu.Rows.Count-1;
                if (!Key(NightRow(area,menu.Rows.Count-i),row.Label+(last ? "  [Esc]" : ""),
                    last ? "" : row.Warning ? "Y" : (i+1).ToString(),i == menu.Index,row.Warning)) continue;
                menu.Choose(i);
                return;
            }
        }

        // The two sides carry equal weight. Neither card says how a night goes.
        bool Side(Rect r, int index, string id, string role, bool saved)
        {
            bool pressed = Key(r,"",selected:menu.Index == index);
            float face = Mathf.Min(r.width-44,r.height-98);
            var portrait = new Rect(r.center.x-face/2,r.y+(r.height-face-82)/2,face,face);
            Box(portrait.x-2,portrait.y-2,face+4,face+4,index == 0 ? Mint : Ember);
            CrewPortrait(portrait,id);
            Label(new Rect(r.x,portrait.yMax+6,r.width,28),(index+1)+"  "+CrewName(id),20,Copy,true);
            Label(new Rect(r.x,portrait.yMax+32,r.width,22),role,16,index == 0 ? Mint : Ember,true);
            Label(new Rect(r.x,portrait.yMax+54,r.width,22),saved ? "Saved game" : "New game",14,Muted,true);
            if (pressed) menu.Choose(index);
            return pressed;
        }
    }
}
