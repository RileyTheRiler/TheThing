using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly Color Shadow = new Color(0,0,0,.8f);
        static readonly Color Heat = new Color(1,.52f,.13f,.19f);
        static readonly Color Rust = new Color32(121,49,43,255);
        static readonly Color Fern = new Color32(77,82,49,255);
        static readonly Color Charcoal = new Color32(40,34,41,255);
        static readonly Color Cuff = new Color32(159,108,67,255);
        static readonly Color Skin = new Color32(244,178,112,255);
        static readonly Rect PalmerZone = new Rect(124,130,105,125);
        static readonly Rect NorrisZone = new Rect(283,130,105,125);
        static readonly Rect TapeZone = new Rect(125,255,100,75);
        static readonly Rect LampZone = new Rect(290,255,94,75);
        static readonly Rect ExitZone = new Rect(15,171,84,119);
        static readonly Rect CallZone = new Rect(412,171,85,119);
        static readonly Rect FloorZone = new Rect(14,183,484,310);
        static Vector2 Feet(Spot p) => new Vector2(256+p.X*11.4f, 202+p.Row*11.4f);

        static Spot Nearest(Vector2 v)
        {
            int x = Mathf.Clamp(Mathf.RoundToInt((v.x-256)/11.4f), -RoomWalk.Limit, RoomWalk.Limit);
            int y = Mathf.Clamp(Mathf.RoundToInt((v.y-202)/11.4f), 0, RoomWalk.End);
            if (!RoomWalk.Open(new Spot(x,y)))
            {
                if (14-Mathf.Abs(x) < Mathf.Min(y-1,14-y)) x = x<0 ? -14 : 14;
                else y = y <= 5 ? 1 : 14;
            }
            return new Spot(x,y);
        }

        void Glow(Vector2 v, float w, float h, Color c) =>
            Paint(new Rect(v.x-w/2,v.y-h/2,w,h),art.Light,c);

        static void Sprite(Texture sheet, int id, int rows, float x, float y, float span, bool flip = false)
        {
            float u = (id%4)*.25f, v = 1 - (id/4+1)/(float)rows;
            GUI.DrawTextureWithTexCoords(new Rect(x-span/2,y,span,span),sheet,
                new Rect(u+(flip?.25f:0),v,flip?-.25f:.25f,1f/rows));
        }

        void Coat(int id, Vector2 f, bool back, float bow = 0)
        {
            Glow(f,94,24,Shadow);
            if (bow <= 0)
            {
                Sprite(art.Rest,id+(back?8:0),4,f.x,f.y-102,108);
                return;
            }
            // Palmer dips his head at the collar while his feet stay planted.
            float u = id%4*.25f, v = 1-(id/4+1)*.25f;
            GUI.DrawTextureWithTexCoords(new Rect(f.x-54,f.y-59,108,65),art.Rest,
                new Rect(u,v,.25f,.25f*65/108));
            GUI.DrawTextureWithTexCoords(new Rect(f.x-54,f.y-102+bow*7,108,44),art.Rest,
                new Rect(u,v+.25f*64/108,.25f,.25f*44/108));
        }

        void Pilot(Vector2 f)
        {
            Glow(f,102,28,Shadow);
            Paint(new Rect(f.x-34,f.y-11,68,22),art.Ring,Gold);
            float stride = distance - (stepped ? direction.magnitude*(1-clock.Blend) : 0);
            float phase = Mathf.Repeat(stride,3)/3;
            bool mid = !reduced && stepped && phase > .15f && phase < .82f;
            float lift = mid ? 3*Mathf.Sin(phase*Mathf.PI) : 0;
            if (direction.x != 0)
            {
                if (mid) Sprite(art.Stride,0,2,f.x,f.y-108-lift,120,direction.x<0);
                else
                {
                    float u = 90f/1774, span = (443.5f-180)/1774;
                    bool left = direction.x < 0;
                    GUI.DrawTextureWithTexCoords(new Rect(f.x-40,f.y-101,80,105),art.Side,
                        new Rect(u+(left?span:0),1-411.5f/887,left?-span:span,351.5f/887));
                }
            }
            else if (mid)
            {
                bool north = direction.y < 0;
                Sprite(north ? art.North : art.South,0,2,f.x,f.y-(north?107:105)-lift,north?120:111,
                    Mathf.Repeat(stride,6) < 3);
            }
            else Sprite(art.Rest,direction.y < 0 ? 8 : 0,4,f.x,f.y-102,108);
            if (room.Glove)
            {
                float t = reduced ? 1 : Mathf.SmoothStep(0,1,elapsed/.52f);
                Vector2 hand = Vector2.Lerp(new Vector2(301,322),f+new Vector2(23,-36),t);
                GUI.DrawTexture(new Rect(hand.x-12,hand.y-12,24,29),art.Mitt);
            }
        }

        static void Arm(Vector2 shoulder, Vector2 hand, Color sleeve, Color mitten)
        {
            // Sleeves start at the painted cuff. The elbow stays at the table edge.
            Vector2 elbow = Vector2.Lerp(shoulder,hand,.47f) + new Vector2(0,4);
            for (int layer=0;layer<2;layer++)
            {
                float width = layer==0 ? 13 : 10;
                for (int i=0;i<=10;i++)
                {
                    var q = i<=5 ? Vector2.Lerp(shoulder,elbow,i/5f) : Vector2.Lerp(elbow,hand,(i-5)/5f);
                    float l = Mathf.Round(q.x-width/2), top = Mathf.Round(q.y-width/2);
                    Box(l,top,width,width,layer==0 ? Ink : i>7 ? mitten : sleeve);
                    if (layer==1)
                    {
                        Box(l,top,2,width,new Color(1,.64f,.35f,.2f));
                        Box(l+width-2,top,2,width,new Color(0,0,0,.32f));
                        if (i==4 || i==7) Box(l,top,width,2,new Color(0,0,0,.42f));
                    }
                }
            }
            Box(hand.x-4,hand.y-5,8,2,mitten==Skin?Gold:Cuff);
        }

        void Appliances(float time)
        {
            bool handOff = room.Beat == SceneBeat.Offering;
            bool testing = room.Flash;
            float press = testing && time < .78f ? (time>=.12f && time<.24f && !handOff || time>=.38f && time<.55f ? 5 : 0) : 0;
            float settle = handOff || room.Beat == SceneBeat.Check ? 0 : .72f;
            float reach = testing ? Mathf.SmoothStep(0,1,time/.12f) *
                Mathf.Lerp(1,settle,Mathf.SmoothStep(0,1,(time-.72f)/.35f)) : 0;
            bool failed = testing && time >= .38f && time < .58f && !reduced;
            float lampY = 262 - 22*reach;
            float lampX = 304;
            bool turn = room.TurnAway;
            bool rewinding = turn && time<.91f;
            bool play = room.Playback && time<1.6f;
            bool tapeInUse = room.Recording || play || rewinding;

            Glow(new Vector2(256,327),387,67,Shadow);
            GUI.DrawTexture(new Rect(118,250,276,94),art.Table);
            Glow(new Vector2(173,303),137,49,Shadow);
            GUI.DrawTexture(new Rect(135,261,80,52),art.Recorder);
            for (int i=0;i<2;i++)
            {
                float angle = tapeInUse && !reduced ? time*(rewinding ? -14 : 5) : 0;
                float hub = 160+i*30;
                Box(hub-1.6f+6*Mathf.Cos(angle),277-1.6f+6*Mathf.Sin(angle),3,3,Copy);
            }
            // Lid raised for the opening favor. Tape holds it only if Mac helped.
            if (!room.CoverHeld)
            {
                Box(130,261,9,40,Ink);
                Box(131,263,4,36,Muted);
                Box(135,264,2,34,Slate);
                Box(129,265,3,6,Gold);
                Box(129,287,3,6,Gold);
            }
            else
            {
                Box(132,268,12,5,new Color32(215,193,142,255));
                Box(132,284,12,5,new Color32(215,193,142,255));
            }
            if (room.Recording)
            {
                Glow(new Vector2(149,298),45,45,new Color(1,.1f,0,.6f));
                Box(145,296,8,5,new Color(1,.22f,.13f));
            }

            Glow(new Vector2(337,305),105,53,Shadow);
            GUI.DrawTexture(new Rect(lampX,lampY,64,58),art.Lamp);
            Box(lampX+25,lampY+8+press,14,5,new Color32(227,53,32,255));
            Box(lampX+26,lampY+8+press,12,1,Gold);
            if (failed)
            {
                Box(lampX+11,lampY+23,42,20,Copy);
                Glow(new Vector2(336,lampY+34),210,190,new Color(1,.74f,.25f,.55f));
            }
            if (reach>0)
            {
                Arm(new Vector2(316,232),Vector2.Lerp(new Vector2(316,235),new Vector2(327,lampY+10+press),reach),Rust,Charcoal);
                Arm(new Vector2(356,232),Vector2.Lerp(new Vector2(356,235),new Vector2(345,lampY+10+press),reach),Rust,handOff?Skin:Charcoal);
            }
            if (room.Beat == SceneBeat.Cover && room.Speaker == Source.Recorder && time < .77f)
                Arm(new Vector2(195,232),new Vector2(207,262+6*Mathf.Sin(time*5)),Fern,Charcoal);
            if (room.Beat == SceneBeat.Confidence || room.Beat == SceneBeat.Cue)
                Arm(new Vector2(154,232),new Vector2(158,262),Fern,Charcoal);
            if (handOff)
            {
                float pass = Mathf.SmoothStep(0,1,(time-.64f)/.54f);
                var palm = Vector2.Lerp(new Vector2(307,259),new Vector2(301,322),pass);
                if (pass<.72f && time>.6f) Arm(new Vector2(316,232),new Vector2(305,263+pass*16),Rust,Skin);
                GUI.DrawTexture(new Rect(palm.x-14,palm.y-17,28,34),art.Mitt);
            }
            if (room.Signed)
            {
                GUI.DrawTexture(new Rect(249,272,44,32),art.Note);
                if (time<.83f)
                    Arm(new Vector2(316,232),new Vector2(269+6*Mathf.Sin(time*26),280+time*15),Rust,Charcoal);
            }
        }

        void Plate(float x, float y, string name, bool engaged, bool pointed)
        {
            Rect r = new Rect(x-44,y,88,22);
            Box(r.x,r.y,r.width,r.height,pointed ? Edge : Ink);
            if (engaged || pointed) Box(r.x+12,r.yMax-1,64,2,pointed?Gold:Mint);
            Label(r,name,14,pointed ? Gold : engaged ? Mint : Muted,true);
        }

        static float CrewPlate(Vector2 p) => Mathf.Min(136,p.y-130);
        static float WallPlate(Vector2 p) => Mathf.Min(163,p.y-130);

        void Cable(Vector2 receiver)
        {
            // The wire sags between the wall unit and the handset.
            var start = new Vector2(448,264);
            var end = receiver + new Vector2(3,17);
            float slack = Mathf.Clamp(Vector2.Distance(start,end)*.38f,16,58);
            int steps = Mathf.CeilToInt(Vector2.Distance(start,end)*.65f)+18;
            for (int i=0;i<=steps;i++)
            {
                float f = i/(float)steps;
                Vector2 v = Vector2.Lerp(start,end,f);
                float y = v.y + 4*slack*f*(1-f);
                Box(v.x-1.6f,y-1.6f,3.2f,3.2f,Ink);
                if (i%2==0) Box(v.x-1,y-1.6f,2,1.4f,Muted);
            }
        }

        void Stage(float time, Vector2 player)
        {
            GUI.DrawTextureWithTexCoords(new Rect(0,0,512,512),art.Floor,new Rect(2f/3,0,1f/3,.5f));
            Glow(new Vector2(257,253),530,428,Heat);
            GUI.DrawTexture(new Rect(25,188,60,88),art.Door);
            GUI.DrawTexture(new Rect(430,197,56,72),art.Radio);
            if (room.Ring || room.OnLine)
            {
                Glow(new Vector2(453,248),58,44,new Color(1,.6f,.2f,.45f));
                Box(440,247,16,6,Gold);
            }
            if (!room.OnLine)
            {
                Box(436,219,40,9,Ink);
                Box(436,216,9,17,Charcoal);
                Box(469,216,9,17,Charcoal);
                Box(437,216,8,2,Muted);
                Box(470,216,8,2,Muted);
            }

            var mouse = Event.current.mousePosition;
            bool live = !Controls.Paused && !room.Outside && !smoke;
            Plate(176,CrewPlate(player),"PALMER",room.Speaker == Source.Palmer,live && PalmerZone.Contains(mouse));
            Plate(336,CrewPlate(player),"NORRIS",room.Speaker == Source.Norris,live && NorrisZone.Contains(mouse));
            if (room.Beat == SceneBeat.Door || (live && ExitZone.Contains(mouse)))
                Plate(57,WallPlate(player),"EXIT",room.Beat == SceneBeat.Door,live && ExitZone.Contains(mouse));
            if (room.Ring || room.OnLine || (live && CallZone.Contains(mouse)))
                Plate(455,WallPlate(player),room.Ring?"CALL":"INTERCOM",room.Ring || room.OnLine,live && CallZone.Contains(mouse));

            int idx=0;
            foreach (var p in walk.Path)
            {
                Vector2 dest = Feet(p);
                if (++idx % 2 == 0) Box(dest.x-2,dest.y-2,4,4,Mint);
                if (idx == walk.Path.Count)
                    Paint(new Rect(dest.x-17,dest.y-9,34,18),art.Ring,Mint);
            }
            if (player.y<224) Pilot(player);
            float bow = room.Beat == SceneBeat.Quiet && time<1.6f ? Mathf.Sin(Mathf.PI*time/1.6f) : 0;
            float cough = room.Beat == SceneBeat.Quiet && time>.31f && time<.77f ? Mathf.Abs(Mathf.Sin((time-.31f)*14))*.6f : 0;
            Coat(4,new Vector2(176,264),room.TurnAway,bow);
            Coat(7,new Vector2(336,264),false,cough);
            Appliances(time);
            if (player.y>=224) Pilot(player);
            if (room.OnLine)
            {
                bool answering = room.Speaker == Source.Norris;
                bool atSet = Mathf.Abs(player.x-452)<64 && Mathf.Abs(player.y-350)<74;
                Vector2 receiver;
                if (answering)
                {
                    receiver = new Vector2(358,205);
                    Arm(new Vector2(356,232),receiver+new Vector2(4,4),Rust,Charcoal);
                }
                else if (atSet)
                {
                    receiver = player + new Vector2(24,-66);
                    Arm(player+new Vector2(20,-39),receiver+new Vector2(3,5),new Color32(185,74,25,255),Charcoal);
                }
                else receiver = new Vector2(472,296);
                Cable(receiver);
                GUI.DrawTexture(new Rect(receiver.x-9,receiver.y-19,18,38),art.Handset);
            }
        }

        void RoomView()
        {
            float time = reduced ? 60 : elapsed;
            var player = Vector2.Lerp(Feet(last),Feet(walk.Position),clock.Blend);
            if (Event.current.type == EventType.Repaint)
            {
                Stage(time,player);
                if (Controls.Paused || room.Outside)
                {
                    Box(0,0,512,512,new Color(0,.045f,.08f,Controls.Paused?.79f:.92f));
                    Label(new Rect(0,213,512,50),Controls.Paused?"THE SICK ROSE":"PASSAGE",28,Mint,true);
                    if (Controls.Paused) Label(new Rect(0,263,512,38),"ONE MINUTE OF ANTARCTICA",16,Gold,true);
                }
            }
            if (!Controls.Paused && !room.Outside && !smoke) Point(player);
        }
    }
}
