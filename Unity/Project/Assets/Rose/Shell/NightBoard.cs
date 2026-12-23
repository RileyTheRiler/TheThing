using System;
using System.Linq;
using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly Color Ember = new Color32(255,144,122,255);

        void NightBoard(float w, float h, bool tall)
        {
            float left = tall ? w : 464;
            float foot = tall ? 332 : 428;
            Box(0,0,left,foot+76,Panel);
            Label(new Rect(18,0,left-186,44),"PALMER'S NIGHT",20,Ember);
            string clockText = night.Ended ? $"END   /   T{night.Turn:00}" :
                night.Turn == NightWatch.Dawn-1 ? "LAST TURN" : $"T{night.Turn:00}  /  DAWN {NightWatch.Dawn}";
            Label(new Rect(left-171,0,156,44),clockText,15,Gold,true);
            Box(18,43,left-36,4,Edge);
            if (night.Turn > 0) Box(18,43,(left-36)*night.Turn/NightWatch.Dawn,4,Ember);
            string task = night.Ended ? "The night is over." : night.Reports.Taken ?
                "Keep both of you alive and hidden." : "Take Norris unseen. Last till dawn.";
            Label(new Rect(18,48,left-36,29),task,tall ? 15 : 17,Copy);
            NightChart(new Rect(18,78,left-36,foot-78));

            Marker(28,foot+20);
            Label(new Rect(46,foot+4,left-202,31),"You   "+NightPlace(night.Here),16,Copy);
            LeadMarker(28,foot+51);
            string lead = night.Lead < 0 ? "Norris   Lost" :
                $"Norris {NightPlace(night.Lead)} " + (night.InSight && night.LeadTurn == night.Turn ? "now" : $"T{night.LeadTurn:00}");
            Label(new Rect(46,foot+35,left-194,32),lead,14,Gold);
            if (!Controls.Paused)
            {
                if (Key(new Rect(left-147,foot+13,62,46),"J Log")) { OpenJournal(); return; }
                if (Key(new Rect(left-79,foot+13,61,46),"Pause")) { Pause(); return; }
            }

            float x = tall ? 18 : left+18, y = tall ? 410 : 16;
            var panel = new Rect(x,y,w-x-18,h-y-8);
            if (Controls.Paused)
            {
                if (reviewing) JournalBoard(h,52,18,w-36);
                else NightPause(panel);
            }
            else if (night.Moving) NightMoving(panel);
            else if (night.Page != NightPage.Field) NightChoices(panel);
            else if (night.Ended) NightEnd(panel);
            else NightField(panel);
        }

        static string NightPlace(int tile)
        {
            if (tile < 0) return "Unknown";
            int room = StationPlan.RoomAt(tile);
            if (room < 0) return "Hall";
            string place = StationPlan.Rooms[room].Name;
            return place == "Sleeping Quarters" ? "Quarters" : place;
        }

        static void LeadMarker(float x, float y)
        {
            Box(x-8,y-8,16,16,Ink);
            Box(x-6,y-6,12,12,Gold);
            Box(x-3,y-3,6,6,Ink);
        }

        void NightChart(Rect area)
        {
            float dx = area.width/StationPlan.Size, dy = area.height/StationPlan.Size;
            float X(int tile) => area.x+(tile%StationPlan.Size+.5f)*dx;
            float Y(int tile) => area.y+(tile/StationPlan.Size+.5f)*dy;
            if (Event.current.type == EventType.Repaint)
            {
                int lead = StationPlan.RoomAt(night.Lead);
                int highlight = night.Asking ? StationPlan.RoomAt(night.Plan.Tile(night.Plan.Steps)) :
                    night.Room >= 0 ? night.Room : lead;
                int low = lead >= 0 && night.Lead/StationPlan.Size <= StationPlan.Rooms[lead].Y+1 ? lead : -1;
                StationFloor(area,night.Here%StationPlan.Size,night.Here/StationPlan.Size,i => i == highlight,low);
                if (!night.Hiding && night.Plan.Steps > night.Step) TraceLine(area,night.Plan,night.Step);
                foreach (var other in night.Visible)
                {
                    Box(X(other.tile)-4,Y(other.tile)-4,8,8,Ink);
                    Box(X(other.tile)-3,Y(other.tile)-3,6,6,Mint);
                }
                if (night.Page == NightPage.Nearby)
                {
                    for (int i=0; i<NearRows && night.Index*NearRows+i<night.Nearby.Count; i++)
                    {
                        if (!StationMap.Destination(night.Nearby[night.Index*NearRows+i],out var stop)) continue;
                        int tile = stop.Y*StationPlan.Size+stop.X;
                        Box(X(tile)-10,Y(tile)-10,20,20,Mint);
                        Label(new Rect(X(tile)-10,Y(tile)-10,20,20),(i+1).ToString(),15,Ink,true);
                    }
                }
                if (night.Lead >= 0 && night.Lead != night.Here) LeadMarker(X(night.Lead),Y(night.Lead));
                if (night.Here >= 0) Marker(X(night.Here),Y(night.Here));
            }
            if (Controls.Paused || night.Moving || night.Questioned || night.Ended ||
                (night.Page != NightPage.Field && night.Page != NightPage.Room)) return;
            for (int i=0; i<StationPlan.Rooms.Count; i++)
            {
                var room = StationPlan.Rooms[i];
                if (PortraitButton(new Rect(area.x+room.X*dx,area.y+room.Y*dy,room.Width*dx,room.Height*dy)))
                {
                    night.SelectRoom(i);
                    return;
                }
            }
        }

        // All pages share a fixed action strip, including in the narrow layout.
        static Rect NightRow(Rect area, int row, int column = 0, int count = 1)
        {
            float stride = (area.width+6)/count;
            return new Rect(area.x+stride*column,area.y+area.height-50*row,stride-6,44);
        }

        void NightHead(Rect area, string who, string title, string sub)
        {
            Box(area.x,area.y,68,68,Ember);
            CrewPortrait(new Rect(area.x+2,area.y+2,64,64),who);
            Label(new Rect(area.x+81,area.y,area.width-81,35),title,21,Copy);
            Label(new Rect(area.x+81,area.y+34,area.width-81,33),sub,15,Mint);
        }

        void NightText(Rect area, string value, int rows)
        {
            Caption(new Rect(area.x,area.y+74,area.width,area.height-78-50*rows),value);
        }

        void NightPause(Rect area)
        {
            NightHead(area,"palmer",confirm ? "Start over?" : "Night paused",night.Guest ? "Guest  /  unsaved" : "This night is saved.");
            if (confirm)
            {
                NightText(area,"A new night replaces this one. Your other watches stay as they are.",2);
                if (Key(NightRow(area,2),"Keep playing  [Esc]",selected:true)) confirm = false;
                if (Key(NightRow(area,1),"Start a new night","R",warning:true)) Restart();
                return;
            }
            NightText(area,"Pick a room to plan a walk. WASD takes one step. V shows grates and doors. Talking earns trust over time.",4);
            if (Key(NightRow(area,4),"Resume  [Space]")) Toggle();
            if (Key(NightRow(area,3),"Field notes","J")) OpenJournal();
            if (Key(NightRow(area,2),large ? "Large text on" : "Large text off","L")) large = !large;
            if (Key(NightRow(area,1),"New night","R")) Restart();
        }

        void NightMoving(Rect area)
        {
            NightHead(area,"palmer",night.Hiding ? "Lying low" : night.Asking ? "Looking for "+CrewName(night.Contact) :
                night.Room < 0 ? "Finding Norris" : "On foot",
                night.Hiding ? "Waiting for a change" : "Walking  /  "+NightPlace(night.Plan.Tile(night.Plan.Steps)));
            NightText(area,"Time is passing. Stop with any key. You will stop for a new report or someone coming into view.",1);
            if (Key(NightRow(area,1),"Stop now  [Esc]",selected:true)) night.Cancel();
        }

        void NightEnd(Rect area)
        {
            NightHead(area,"palmer","End of the night","The station  /  Final report");
            NightText(area,night.Reports.Outcome ?? night.Frame.Events.Last().Caption,3);
            if (Key(NightRow(area,3),"MacReady's case","C",true)) night.Show(NightPage.Case);
            if (Key(NightRow(area,2),"Read your notes","J")) OpenJournal();
            if (Key(NightRow(area,1),"Another night","R")) Restart();
        }
    }
}
