using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly Color Paper = new Color32(16,39,49,255);
        static readonly Color RoomInk = new Color32(22,56,66,255);
        static readonly Color Pencil = new Color32(84,127,133,255);
        static readonly Color Parka = new Color32(255,124,56,255);

        // Static station signage. Sills and grates are landmarks, never hit targets.
        // Only the current Frame.Actions decide which controls are live.
        void StationChart(Rect area)
        {
            if (Event.current.type != EventType.Repaint) return;
            var map = watch.Map;
            var here = map.Here;
            float dx = area.width/20, dy = area.height/20;
            float X(int col) => area.x+(col+.5f)*dx;
            float Y(int row) => area.y+(row+.5f)*dy;
            Box(area.x,area.y,area.width,area.height,Paper);

            void Room(int col,int row,int w,int h,string name,bool highlight = false)
            {
                float x = area.x+col*dx+1, y = area.y+row*dy+1;
                float width = w*dx-2, height = h*dy-2;
                bool current = map.Located && here.X >= col && here.X < col+w && here.Y >= row && here.Y < row+h;
                Color edge = current ? Mint : highlight ? Gold : Pencil;
                Box(x,y,width,height,edge);
                Box(x+1.5f,y+1.5f,width-3,height-3,current ? RoomInk : Slate);
                float top = current && here.Y <= row+1 ? y+height-22 : y+2;
                Label(new Rect(x,top,width,20),name,area.width < 400 ? 14 : 16,
                    highlight ? Gold : current ? Mint : Muted,true);
            }
            bool ongoing = watch.Frame.Actions.Count != 0;
            Room(0,0,5,5,"MED");
            Room(5,0,5,5,"MESS");
            Room(11,0,4,5,"RADIO",ongoing && watch.RadioRun && map.Signal == null && watch.Turn < 10);
            Room(15,0,5,5,"STORE",ongoing && watch.Blackout && !map.HasDrum && map.Refuel == null);
            Room(0,6,5,5,"BUNKS");
            Room(5,5,6,6,"REC");
            Room(11,11,4,4,"LAB");
            Room(0,15,5,5,"KENNEL");
            Room(5,15,6,5,"HANGAR");
            Room(15,15,5,5,"GEN",ongoing && (map.HasDrum || map.PowerReport == "Power out"));

            void Sill(int col,int row,bool across)
            {
                float x = area.x+col*dx, y = area.y+row*dy;
                if (across) Box(x+dx*.15f,y-3,dx*.7f,6,Paper);
                else Box(x-3,y+dy*.15f,6,dy*.7f,Paper);
            }
            Sill(2,5,true); Sill(5,2,false); Sill(7,5,true); Sill(10,2,false);
            Sill(11,2,false); Sill(12,5,true); Sill(15,2,false); Sill(17,5,true);
            Sill(2,6,true); Sill(5,8,false); Sill(2,11,true); Sill(7,11,true);
            Sill(11,7,false); Sill(11,12,false); Sill(15,12,false); Sill(12,15,true);
            Sill(5,17,false); Sill(11,17,false); Sill(15,17,false); Sill(19,15,true);

            for (int j=0; j<20; j++)
                for (int i=0; i<20; i++) Box(X(i)-1,Y(j)-1,2,2,Edge);
            foreach (var grate in StationMap.Grates)
            {
                float x = X(grate.X), y = Y(grate.Y);
                Box(x-5,y-4,10,8,Pencil);
                Box(x-4,y-3,8,6,Ink);
                Box(x-3,y-1,6,2,Pencil);
            }
            for (int i=0; i<map.Count; i++)
            {
                var stop = map.At(i);
                float x = X(stop.X), y = Y(stop.Y);
                if (i > 0 && !stop.Crawl)
                {
                    var prior = map.At(i-1);
                    Box((X(prior.X)+x)/2-1,(Y(prior.Y)+y)/2-1,2,2,Mint);
                }
                Box(x-2,y-2,4,4,Mint);
            }
            for (int i=0; i<LocalRows && localFirst+i<map.NearbyCount; i++)
            {
                string action = watch.Frame.Actions[map.Nearby(localFirst+i)];
                if (!StationMap.Destination(action,out var stop)) continue;
                float x = X(stop.X), y = Y(stop.Y);
                Box(x-10,y-10,20,20,Ink);
                Box(x-9,y-9,18,18,Gold);
                Label(new Rect(x-10,y-10,20,20),(i+1).ToString(),15,Ink,true);
            }
            if (map.Located) Marker(X(here.X),Y(here.Y));
        }

        static void Marker(float px, float py)
        {
            Box(px-8,py-6,16,12,Ink);
            Box(px-6,py-8,12,16,Ink);
            Box(px-6,py-4,12,8,Parka);
            Box(px-4,py-6,8,12,Parka);
            Box(px-2,py-2,4,4,Copy);
        }
    }
}
