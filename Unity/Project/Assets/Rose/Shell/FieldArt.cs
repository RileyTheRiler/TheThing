using System;
using System.Collections.Generic;
using UnityEngine;

namespace Rose.Shell
{
    // One 512-unit room. Build the small pieces once, then composite only the
    // parts that move. The Field sheets are direct offline copies of M16 art.
    sealed class FieldArt : IDisposable
    {
        public readonly Texture2D Floor, Faces, Rest, North, South, Side, Stride;
        public readonly Texture2D Light, Ring, Table, Radio, Door, Mitt, Note, Lamp, Recorder, Handset;
        readonly List<Texture2D> textures = new List<Texture2D>();

        Texture2D Sheet(string key, int width, int height, bool matte = false)
        {
            var t = LoadSheet(key,width,height,matte);
            textures.Add(t);
            return t;
        }

        internal static Texture2D LoadSheet(string key, int width, int height, bool matte = false)
        {
            var t = new Texture2D(2, 2, TextureFormat.RGBA32, false);
            var asset = Resources.Load<TextAsset>(key);
            if (!asset || !t.LoadImage(asset.bytes, !matte) || t.width != width || t.height != height)
                throw new FormatException("Unexpected Field sheet " + key);
            Resources.UnloadAsset(asset);
            t.name = key;
            t.wrapMode = TextureWrapMode.Clamp;
            t.filterMode = FilterMode.Bilinear;
            if (matte) ClearMatte(t);
            return t;
        }

        // Match the connected matte removal used by the browser's Field renderer.
        // Leave pale trim and lamps inside dark outlines intact.
        static void ClearMatte(Texture2D t)
        {
            var pixels = t.GetPixels32();
            var queue = new int[pixels.Length];
            int tail = 0, w = t.width;
            void Visit(int i)
            {
                if (i < 0 || i >= pixels.Length) return;
                Color32 c = pixels[i];
                if (c.a == 0 || (c.a > 225 && (c.r < 157 || c.g < 157 || c.b < 157))) return;
                pixels[i].a = 0;
                queue[tail++] = i;
            }
            for (int i = 0; i < pixels.Length; i++)
                if (pixels[i].a < 125 || i < w || i >= pixels.Length - w) Visit(i);
            for (int h = 0; h < tail; h++)
            {
                int i = queue[h];
                if (i % w != 0) Visit(i - 1);
                if (i % w != w - 1) Visit(i + 1);
                Visit(i - w);
                Visit(i + w);
            }
            t.SetPixels32(pixels);
            t.Apply(false, true);
        }

        static Color32 Paint(int color, byte alpha = 255) =>
            new Color32((byte)(color >> 16), (byte)(color >> 8), (byte)color, alpha);

        Texture2D Bake(string name, int w, int h, Color32[] pixels, bool smooth = false)
        {
            var t = new Texture2D(w, h, TextureFormat.RGBA32, false);
            t.name = name;
            t.wrapMode = TextureWrapMode.Clamp;
            t.filterMode = smooth ? FilterMode.Bilinear : FilterMode.Point;
            t.SetPixels32(pixels);
            t.Apply(false, true);
            textures.Add(t);
            return t;
        }

        Texture2D Radial(bool ring)
        {
            const int size = 128;
            var data = new Color32[size*size];
            for (int i = 0; i < data.Length; i++)
            {
                float x = ((i % size) + .5f) / 64 - 1, y = ((i / size) + .5f) / 64 - 1;
                float r = Mathf.Sqrt(x*x + y*y);
                float a = ring ? Mathf.Clamp01((.096f - Mathf.Abs(r - .86f)) * 27)
                               : Mathf.Pow(Mathf.Max(0, 1 - r*r), 3);
                data[i] = Paint(0xffffff, (byte)(a * 255));
            }
            return Bake(ring ? "Boot ring" : "Falloff", size, size, data, true);
        }

        // Pixel coordinates here have a top-left origin to match the room.
        sealed class Tile
        {
            public readonly int Width, Height;
            public readonly Color32[] Pixels;
            public Tile(int w, int h)
            {
                Width = w;
                Height = h;
                Pixels = new Color32[w*h];
            }
            public void Box(int x, int y, int w, int h, int color, byte alpha = 255)
            {
                Color32 c = Paint(color, alpha);
                for (int j = y; j < y+h; j++)
                for (int i = x; i < x+w; i++)
                    Pixels[(Height-1-j)*Width+i] = c;
            }
            public void Dot(int x, int y, int c) => Box(x,y,1,1,c);
            public void Disc(int x, int y, int r, int color)
            {
                for (int j = -r; j <= r; j++)
                for (int i = -r; i <= r; i++)
                    if (i*i+j*j <= r*r) Dot(x+i,y+j,color);
            }
        }

        Texture2D Bake(string name, Tile t) => Bake(name, t.Width, t.Height, t.Pixels);

        const int Ink = 0x10131c, Gun = 0x313947, Steel = 0x758396, Ice = 0xc3d2cb,
            Brass = 0xdf9442, Honey = 0xffce73, Wool = 0x633924;

        Texture2D Bench()
        {
            var t = new Tile(138, 47);
            foreach (int i in new[]{7, 123})
            {
                t.Box(i,32,8,15,Ink);
                t.Box(i+1,36,5,9,0x432820);
                t.Box(i+1,41,1,4,0x966145);
                t.Box(i+1,44,6,2,Gun);
            }
            t.Box(0,2,138,36,Ink);
            t.Box(2,0,134,40,Ink);
            t.Box(3,34,132,4,0x49271b);
            t.Box(3,34,132,1,0x88442b);
            for (int j = 0; j < 4; j++)
            {
                int y = 1 + j*8;
                t.Box(2,y,134,7,j%2==0?0x9b5933:0x874125);
                t.Box(2,y,134,1,0xdf9153);
                t.Box(2,y+6,134,1,0x68351f);
                for (int i = 0; i < 44; i++)
                {
                    int x = 5 + (i*47 + j*33)%120;
                    t.Box(x,y+1+(i*17+j)%5,1+(i*i+3*j)%9,1,i%3==0?0x6a341e:0xb76a39);
                }
            }
            foreach (int x in new[]{2,129})
            {
                t.Box(x,1,7,37,Ink);
                t.Box(x+1,1,5,36,Gun);
                t.Box(x+1,1,1,32,Steel);
                t.Box(x+1,1,5,1,Ice);
                for (int y=4;y<37;y+=8) { t.Box(x+3,y,2,2,Ink); t.Dot(x+3,y,Ice); }
            }
            // The repair roll, loose tape and pencil.
            t.Disc(57,21,6,0x39211a);
            t.Disc(57,19,6,Ink);
            t.Disc(57,18,5,Gun);
            t.Disc(57,18,3,Honey);
            t.Disc(57,18,2,0x73391d);
            t.Box(59,22,10,2,Ink);
            for (int i=0;i<18;i++)
            {
                t.Box(69+i,26-i/4,1,3,0x462216);
                t.Dot(69+i,26-i/4,i>14?0xbc4432:Honey);
            }
            t.Dot(68,27,Ice);
            return Bake("Workbench",t);
        }

        Texture2D Cassette()
        {
            var t = new Tile(40,26);
            t.Box(1,1,39,25,Ink);
            t.Box(0,0,39,24,Gun);
            t.Box(1,0,37,1,Ice);
            t.Box(1,1,37,21,Steel);
            t.Box(2,2,35,19,Ink);
            t.Box(3,3,33,12,0x20232b);
            for (int i = 0; i < 2; i++)
            {
                int x = 12+i*15;
                t.Disc(x,9,6,Ink);
                t.Disc(x,8,5,0xa69b85);
                t.Disc(x,8,4,0x372c28);
                t.Disc(x,8,2,Ice);
                t.Dot(x,8,Ink);
            }
            t.Box(4,4,2,10,Brass);
            t.Box(33,4,2,10,Brass);
            for (int j=0;j<6;j++)
            {
                t.Box(5+5*j,17,4,3,j==0?0xb32924:Steel);
                t.Box(5+5*j,17,4,1,j==0?0xfc7253:Ice);
            }
            t.Box(4,23,23,1,Ink);
            t.Dot(34,23,Honey);
            return Bake("Cassette",t);
        }

        Texture2D TestLamp()
        {
            var t = new Tile(32,29);
            t.Box(5,1,22,11,Ink);
            t.Box(6,1,20,2,Steel);
            t.Box(9,4,14,6,0x995630);
            t.Box(0,8,32,18,Ink);
            t.Box(2,6,28,23,Ink);
            t.Box(1,8,30,17,0xbc6428);
            t.Box(2,7,28,3,Brass);
            t.Box(2,7,28,1,Honey);
            t.Box(4,10,24,14,Ink);
            t.Box(5,11,22,12,Steel);
            t.Box(6,12,20,10,Gun);
            for (int i=0;i<4;i++) t.Box(7,12+i*3,18,1,Steel);
            t.Box(8,12,2,9,Ice);
            t.Box(5,25,22,1,Brass);
            for (int i=0;i<2;i++)
            {
                t.Box(1+i*28,10,2,15,Wool);
                t.Box(3+i*21,26,5,2,Gun);
            }
            return Bake("Test lamp",t);
        }

        Texture2D Intercom()
        {
            var t = new Tile(28,36);
            t.Box(1,1,27,35,Ink);
            t.Box(0,0,26,34,Steel);
            t.Box(1,1,24,31,Gun);
            t.Box(2,1,23,1,Ice);
            t.Box(3,4,20,18,0x141d2a);
            for (int j=0;j<6;j++) t.Box(5,5+j*3,15,1,Steel);
            t.Box(3,24,20,6,Ink);
            t.Box(5,25,8,3,Brass);
            t.Box(16,25,4,3,Steel);
            t.Box(3,27,19,1,0x44332a);
            t.Box(1,32,24,1,Ink);
            for (int x=2;x<26;x+=21)
            {
                t.Dot(x,2,Ice);
                t.Dot(x,30,Ice);
                t.Box(x+1,1,1,29,0x4f5665);
            }
            t.Box(6,1,8,1,0x7d8f8e);
            t.Box(7,31,9,1,Steel);
            return Bake("Intercom",t);
        }

        Texture2D Receiver()
        {
            var t = new Tile(10,21);
            t.Box(4,1,6,19,Ink);
            t.Box(5,2,4,16,Gun);
            t.Box(7,4,1,13,Steel);
            t.Box(8,5,1,8,Ice);
            for (int i=0;i<2;i++)
            {
                int y = i*15;
                t.Box(1,y,7,6,Ink);
                t.Box(0,y+1,7,4,Ink);
                t.Box(2,y+1,5,4,Gun);
                t.Box(2,y+1,5,1,Steel);
                t.Box(1,y+1,1,4,Brass);
            }
            return Bake("Receiver",t);
        }

        Texture2D Hatch()
        {
            var t = new Tile(30,44);
            t.Box(0,0,30,44,Ink);
            t.Box(1,1,28,42,Steel);
            t.Box(2,2,26,40,Gun);
            t.Box(4,3,22,37,Ink);
            t.Box(5,4,20,35,0x2c4556);
            t.Box(6,5,18,33,0x152635);
            for (int i=0;i<4;i++)
            {
                t.Box(8,8+3*i,14,1,Steel);
                t.Box(1,4+10*i,3,5,0x52667c);
            }
            t.Box(18,23,8,3,Brass);
            t.Box(18,23,8,1,Honey);
            for (int i=0;i<6;i++) t.Box(4+i*4,40,2,2,Honey);
            t.Box(7,20,1,17,0x304353);
            t.Box(8,36,14,1,0x0d1b25);
            t.Box(21,27,1,9,0x314654);
            t.Box(23,5,1,17,0x59798b);
            t.Box(9,24,2,6,0x263344);
            t.Box(9,24,1,1,0x607786);
            for (int i=0;i<4;i++)
            {
                t.Box(1,4+i*10,3,1,Ice);
                t.Box(2,5+i*10,1,3,0x253e4a);
                t.Dot(26,7+i*10,Steel);
            }
            return Bake("Door",t);
        }

        Texture2D Mitten()
        {
            var t = new Tile(14,17);
            t.Box(4,1,9,15,Ink);
            t.Box(3,2,11,10,Ink);
            t.Box(5,0,7,16,Ink);
            t.Box(0,6,5,5,Ink);
            t.Box(1,8,5,5,Ink);
            t.Box(1,7,4,3,Wool);
            t.Box(4,3,9,9,0x844734);
            t.Box(5,2,7,9,0xb36d42);
            t.Box(5,2,1,8,Brass);
            t.Box(6,1,5,2,Honey);
            t.Box(4,12,9,4,Gun);
            for (int i=4;i<13;i+=2) t.Box(i,13,1,3,Steel);
            t.Box(4,16,9,1,Ink);
            return Bake("Wool glove",t);
        }

        Texture2D CheckTag()
        {
            var t = new Tile(22,16);
            t.Box(0,1,22,15,Wool);
            t.Box(0,0,21,15,0xf5dfaa);
            t.Box(1,1,19,2,0xa13224);
            for (int y=5;y<12;y+=3) t.Box(2,y,16,1,0xae946c);
            t.Box(13,11,6,2,0xa13224);
            return Bake("Tag",t);
        }

        public FieldArt()
        {
            Floor = Sheet("quarters",1536,1024);
            Faces = Sheet("faces",1024,512);
            Side = Sheet("parkas",1774,887,true);
            Rest = Sheet("rest",640,640);
            North = Sheet("north",640,320);
            South = Sheet("south",640,320);
            Stride = Sheet("stride",640,320);
            Light = Radial(false);
            Ring = Radial(true);
            Table = Bench();
            Radio = Intercom();
            Handset = Receiver();
            Door = Hatch();
            Recorder = Cassette();
            Lamp = TestLamp();
            Mitt = Mitten();
            Note = CheckTag();
        }

        public void Dispose()
        {
            foreach (var t in textures) if (t) UnityEngine.Object.Destroy(t);
        }
    }
}
