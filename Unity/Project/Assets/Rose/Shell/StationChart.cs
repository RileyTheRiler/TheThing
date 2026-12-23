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

        // A tap on a room previews a walk. Sills and grates remain landmarks.
        void StationChart(Rect area)
        {
            if (Event.current.type != EventType.Repaint) return;
            var map = watch.Map;
            var plan = map.Plan;
            var here = map.Here;
            float dx = area.width/StationPlan.Size, dy = area.height/StationPlan.Size;
            float X(int col) => area.x+(col+.5f)*dx;
            float Y(int row) => area.y+(row+.5f)*dy;

            bool ongoing = watch.Frame.Actions.Count != 0;
            bool Highlight(int i) => plan.Open ? plan.Destination == i : ongoing && (
                (i == StationPlan.Radio && watch.RadioRun && map.Signal == null && watch.Turn < LiveWatch.CallBy) ||
                (i == StationPlan.Storage && watch.Blackout && !map.HasDrum && map.Refuel == null) ||
                (i == StationPlan.Generator && (map.HasDrum || map.PowerReport == "Power out")));
            StationFloor(area,map.Located ? here.X : -1,here.Y,Highlight,
                plan.Open && plan.Steps > 0 && plan.Door(plan.Selected).Side == "North" ? plan.Destination : -1);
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
            if (plan.Open && plan.Steps > 0) TraceLine(area,plan,0);
            for (int i=0; !plan.Open && i<LocalRows && localFirst+i<map.NearbyCount; i++)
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

        void StationFloor(Rect area, int hereX, int hereY, System.Func<int,bool> highlightRoom, int lowerSign)
        {
            float dx = area.width/StationPlan.Size, dy = area.height/StationPlan.Size;
            float X(int col) => area.x+(col+.5f)*dx;
            float Y(int row) => area.y+(row+.5f)*dy;
            Box(area.x,area.y,area.width,area.height,Paper);

            for (int i=0; i<StationPlan.Rooms.Count; i++)
            {
                var room = StationPlan.Rooms[i];
                int col = room.X, row = room.Y, w = room.Width, h = room.Height;
                bool highlight = highlightRoom(i);
                float x = area.x+col*dx+1, y = area.y+row*dy+1;
                float width = w*dx-2, height = h*dy-2;
                bool current = hereX >= col && hereX < col+w && hereY >= row && hereY < row+h;
                Color edge = current ? Mint : highlight ? Gold : Pencil;
                Box(x,y,width,height,edge);
                Box(x+1.5f,y+1.5f,width-3,height-3,current ? RoomInk : Slate);
                float top = (current && hereY <= row+1) || i == lowerSign
                    ? y+height-22 : y+2;
                Label(new Rect(x,top,width,20),room.Sign,area.width < 400 ? 14 : 16,
                    highlight ? Gold : current ? Mint : Muted,true);
            }
            foreach (var sill in StationPlan.Sills)
            {
                float x = area.x+sill.X*dx, y = area.y+sill.Y*dy;
                if (sill.Across) Box(x+dx*.15f,y-3,dx*.7f,6,Paper);
                else Box(x-3,y+dy*.15f,6,dy*.7f,Paper);
            }

            for (int j=0; j<StationPlan.Size; j++)
                for (int i=0; i<StationPlan.Size; i++) Box(X(i)-1,Y(j)-1,2,2,Edge);
            foreach (var grate in StationMap.Grates)
            {
                float x = X(grate.X), y = Y(grate.Y);
                Box(x-5,y-4,10,8,Pencil);
                Box(x-4,y-3,8,6,Ink);
                Box(x-3,y-1,6,2,Pencil);
            }
        }

        static void TraceLine(Rect area, StationPlan plan, int step)
        {
            float dx = area.width/StationPlan.Size, dy = area.height/StationPlan.Size;
            float X(int col) => area.x+(col+.5f)*dx;
            float Y(int row) => area.y+(row+.5f)*dy;
            int origin = plan.Tile(step);
            float px = X(origin%StationPlan.Size), py = Y(origin/StationPlan.Size);
            for (int i=step+1; i<=plan.Steps; i++)
            {
                int tile = plan.Tile(i);
                float x = X(tile%StationPlan.Size), y = Y(tile/StationPlan.Size);
                if (x == px) Box(x-1.5f,y < py ? y : py,3,dy,Gold);
                else Box(x < px ? x : px,y-1.5f,dx,3,Gold);
                px = x;
                py = y;
            }
            Box(px-6,py-6,12,12,Gold);
            Box(px-3,py-3,6,6,Ink);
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
