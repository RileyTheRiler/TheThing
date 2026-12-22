using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly Color Shadow = new Color(0,0,0,.8f);
        static readonly Color Heat = new Color(1,.52f,.13f,.13f);
        static readonly Color Rust = new Color32(159,67,61,255);
        static readonly Color Fern = new Color32(116,116,75,255);
        static readonly Color Charcoal = new Color32(74,65,68,255);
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
            if (!Behind(f,176) && !Behind(f,336))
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
                art.Mitt.Draw(new Rect(hand.x-12,hand.y-14,24,33));
            }
        }

        void DrawRotated(Rect bounds, FieldArt.Cutout sprite, Color tint, Vector2 pivot, float degrees)
        {
            // Both the room and the portrait have a scaled, translated canvas.
            // Rotate in that canvas before applying its transform to the screen.
            var canvas = GUI.matrix;
            var color = GUI.color;
            var anchor = new Vector3(pivot.x,pivot.y);
            var local = Matrix4x4.TRS(anchor,Quaternion.Euler(0,0,degrees),Vector3.one)
                * Matrix4x4.Translate(-anchor);
            try
            {
                GUI.matrix = canvas * local;
                if (smoke && !Check(Vector3.Distance(canvas.MultiplyPoint3x4(anchor),
                    GUI.matrix.MultiplyPoint3x4(anchor)) < .01f, "sprite pivot drift")) return;
                GUI.color = tint;
                sprite.Draw(bounds);
            }
            finally
            {
                GUI.color = color;
                GUI.matrix = canvas;
            }
        }

        void Arm(Vector2 shoulder, Vector2 hand, Color sleeve, Color mitten)
        {
            // Fixed roots at the painted cuffs, with the bend over the bench.
            var elbow = Vector2.Lerp(shoulder,hand,.47f) + new Vector2(0,4);
            void Segment(Vector2 a, Vector2 b)
            {
                var d = b-a;
                DrawRotated(new Rect(a.x-7,a.y-6,14,Vector2.Distance(a,b)+12),art.Sleeve,sleeve,
                    a,Mathf.Atan2(-d.x,d.y)*180/Mathf.PI);
            }
            Segment(shoulder,elbow);
            Segment(elbow,hand);
            Paint(new Rect(hand.x-7,hand.y-7,14,14),art.Grip,mitten);
            Box(hand.x-4,hand.y-5,6,1,mitten==Skin?Gold:Cuff);
        }

        void Deck(Rect body, float time)
        {
            if (Event.current.type != EventType.Repaint) return;
            art.Recorder.Draw(body);
            bool rewind = room.TurnAway && time < .91f;
            bool playing = room.Playback && time < 1.6f;
            if (reduced || !(room.Recording || playing || rewind)) return;
            for (int i = 0; i < 2; i++)
            {
                var hub = new Vector2(body.x + body.width*(.29f+i*.417f),body.y+body.height*.37f);
                float radius = body.width*.185f;
                DrawRotated(new Rect(hub.x-radius,hub.y-radius,2*radius,2*radius),art.Reel,
                    Color.white,hub,time * (rewind ? -540 : 175));
            }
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
            float lampY = 252 - 16*reach;

            Glow(new Vector2(256,327),423,79,Shadow);
            art.Table.Draw(new Rect(113,248,286,101));
            Glow(new Vector2(234,293),43,19,Shadow);
            art.TapeRoll.Draw(new Rect(221,269,26,26));
            if (!room.Signed)
                DrawRotated(new Rect(249,295,49,6),art.Pencil,Color.white,new Vector2(249,298),-12);
            Glow(new Vector2(179,304),157,55,Shadow);
            Deck(new Rect(139,253,80,60),time);
            // Lid raised for the opening favor. Tape holds it only if Mac helped.
            art.BatteryCover.Draw(new Rect(room.CoverHeld ? 130 : 124,261,15,40));
            if (room.CoverHeld)
            {
                art.UpperStrip.Draw(new Rect(128,266,18,8));
                art.LowerStrip.Draw(new Rect(128,286,18,8));
                art.Inscription.Draw(new Rect(249,253,42,23));
            }
            if (room.Recording)
            {
                Glow(new Vector2(195,302),52,47,new Color(1,.1f,0,.76f));
                Box(192,300,6,4,new Color(1,.49f,.31f));
            }

            Glow(new Vector2(337,305),105,53,Shadow);
            art.Lamp.Draw(new Rect(305,lampY,62,63));
            if (press > 0) Box(331,lampY+12,10,5,Charcoal);
            if (failed)
            {
                Box(321,lampY+28,30,21,Copy);
                Box(319,lampY+33,34,1,Cuff);
                Box(319,lampY+41,34,1,Cuff);
                Glow(new Vector2(336,lampY+34),210,190,new Color(1,.74f,.25f,.55f));
            }
            if (reach>0)
            {
                var left = new Vector2(329,lampY+13+press);
                if (handOff)
                    left = Vector2.Lerp(left,new Vector2(305,263+GlovePass(time)*16),
                        Mathf.SmoothStep(0,1,(time-.55f)/.14f));
                Arm(new Vector2(316,232),Vector2.Lerp(new Vector2(316,235),left,reach),Rust,handOff?Skin:Charcoal);
                Arm(new Vector2(356,232),Vector2.Lerp(new Vector2(356,235),new Vector2(343,lampY+13+press),reach),Rust,Charcoal);
            }
            if (room.Beat == SceneBeat.Cover && room.Speaker == Source.Recorder && time < .77f)
                Arm(new Vector2(195,232),new Vector2(207,262+6*Mathf.Sin(time*5)),Fern,Charcoal);
            if (room.Beat == SceneBeat.Confidence || room.Beat == SceneBeat.Cue)
                Arm(new Vector2(154,232),new Vector2(158,262),Fern,Charcoal);
            if (handOff)
            {
                var palm = GlovePosition(GlovePass(time));
                Glow(new Vector2(palm.x,palm.y+12),50,24,Shadow);
                art.Mitt.Draw(new Rect(palm.x-14,palm.y-19,28,39));
            }
            if (room.Signed) SignTag(time);
        }

        void SignTag(float time)
        {
            // Write at the near edge of Norris's seat, then slide the tag forward.
            float release = Mathf.SmoothStep(0,1,(time-.83f)/.32f);
            art.Note.Draw(new Rect(248,249+32*release,50,33));
            if (release>=1)
            {
                art.Pencil.Draw(new Rect(248,275.5f,43,5));
                return;
            }
            float t = Mathf.Min(time,.83f);
            var stroke = new Vector2(262+t*30,274-4*t+2*Mathf.Sin(t*36));
            var tip = Vector2.Lerp(stroke,new Vector2(248,278),release);
            DrawRotated(new Rect(tip.x,tip.y-2.5f,43,5),art.Pencil,Color.white,tip,-19*(1-release));
            var cuff = new Vector2(316,232);
            Arm(cuff,Vector2.Lerp(tip+new Vector2(12,-4),cuff,release),Rust,Charcoal);
        }

        static float GlovePass(float time) => Mathf.SmoothStep(0,1,(time-.64f)/.54f);
        static Vector2 GlovePosition(float pass) =>
            Vector2.Lerp(new Vector2(307,259),new Vector2(301,322),pass);

        void Plate(float x, float y, string name, bool engaged, bool pointed, bool below = false)
        {
            Rect r = new Rect(x-44,y,88,22);
            Color accent = pointed ? Gold : engaged ? Mint : Muted;
            Box(r.x,r.y,r.width,r.height,pointed ? Slate : Ink);
            if (engaged || pointed)
            {
                Box(r.x,below ? r.y : r.yMax-2,r.width,2,accent);
                for (int i=0; i<5; i++) Box(x-5+i,below ? r.y-1-i : r.yMax+i,10-i*2,1,accent);
            }
            Label(r,name,14,accent,true,engaged || pointed);
        }

        // A label above an occupied back aisle would point at MacReady.
        // Flip just that name to the near edge of the seat.
        static bool Behind(Vector2 pilot, float x) => pilot.y < 224 && Mathf.Abs(pilot.x-x)<74;

        static Rect CrewTarget(Rect area, Vector2 pilot)
        {
            if (Behind(pilot,area.center.x)) area.yMin = 172;
            return area;
        }

        static Rect WallTarget(Rect area, Vector2 pilot)
        {
            area.yMin = Mathf.Abs(pilot.x-area.center.x)<74 ? Mathf.Min(163,pilot.y-130) : 163;
            return area;
        }

        void CrewLabel(float x, string name, Rect area, Vector2 pilot, bool speaking, bool live)
        {
            bool below = Behind(pilot,x);
            Plate(x,below ? 224 : 136,name,speaking,
                live && CrewTarget(area,pilot).Contains(Event.current.mousePosition),below);
        }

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

        void Stage(float time, Vector2 player, int preview)
        {
            GUI.DrawTextureWithTexCoords(new Rect(0,0,512,512),art.Floor,new Rect(2f/3,0,1f/3,.5f));
            RoomLight();
            Glow(new Vector2(54,268),132,65,Shadow);
            Glow(new Vector2(455,252),123,96,Shadow);
            art.Door.Draw(new Rect(23,185,64,97));
            art.Radio.Draw(new Rect(423,198,66,66));
            if (room.Beat == SceneBeat.Door)
            {
                Box(34,279,41,2,Muted);
                Glow(new Vector2(54,278),120,65,new Color(.26f,.68f,1,.48f));
            }
            if (room.Ring || room.OnLine)
            {
                Glow(new Vector2(443,250),69,58,new Color(1,.6f,.2f,.67f));
                Box(435,247,15,5,Gold);
            }
            else Box(435,247,15,6,new Color(.15f,.065f,0,.85f));
            if (!room.OnLine)
                art.Handset.Draw(new Rect(460,208,20,45));

            var mouse = Event.current.mousePosition;
            bool live = Hovering && !Controls.Paused && !CoatZone(player).Contains(mouse);
            Rect exit = WallTarget(ExitZone,player), call = WallTarget(CallZone,player);
            if (room.Beat == SceneBeat.Door || (live && exit.Contains(mouse)))
                Plate(57,exit.y,"EXIT",room.Beat == SceneBeat.Door,live && exit.Contains(mouse));
            if (room.Ring || room.OnLine || (live && call.Contains(mouse)))
                Plate(455,call.y,room.Ring?"CALL":"INTERCOM",room.Ring || room.OnLine,live && call.Contains(mouse));

            if (preview >= 0 && !Busy)
            {
                Vector2 goal = Feet(RoomWalk.Place(room.Targets[preview]));
                if (Vector2.Distance(goal,player) > 10)
                {
                    Glow(goal,94,49,Shadow);
                    Paint(new Rect(goal.x-21,goal.y-11,42,22),art.Ring,Gold);
                    Box(goal.x-2,goal.y-2,4,4,Gold);
                }
            }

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
                art.Handset.Draw(new Rect(receiver.x-9,receiver.y-19,18,38));
            }
            // A flipped plate crosses the cuffs at the near edge of a seat.
            CrewLabel(176,"PALMER",PalmerZone,player,room.Speaker == Source.Palmer,live);
            CrewLabel(336,"NORRIS",NorrisZone,player,room.Speaker == Source.Norris,live);
        }

        void RoomView(int preview)
        {
            float time = reduced ? 60 : elapsed;
            var player = Vector2.Lerp(Feet(last),Feet(walk.Position),clock.Blend);
            if (Event.current.type == EventType.Repaint)
            {
                if (room.Outside) PassageView(preview >= 0);
                else Stage(time,player,preview);
                if (Controls.Paused)
                {
                    Box(0,0,512,512,new Color(0,.045f,.08f,.79f));
                    Label(new Rect(0,213,512,50),"THE SICK ROSE",28,Mint,true);
                    Label(new Rect(0,263,512,38),"ONE MINUTE OF ANTARCTICA",16,Gold,true);
                }
                else if (room.Outside || room.Beat == SceneBeat.Return)
                    Box(0,0,512,512,new Color(.01f,.04f,.07f,.53f*Mathf.SmoothStep(1,0,time/.32f)));
            }
            if (Controls.Paused || smoke) return;
            if (!room.Outside) Point(player,time);
            else
            {
                if (Hovering && ReturnHatch.Contains(Event.current.mousePosition)) pointAction = 0;
                if (GUI.Button(ReturnHatch,GUIContent.none,GUIStyle.none)) SelectAction(0);
            }
        }
    }
}
