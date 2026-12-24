using System;
using System.Collections.Generic;
using UnityEngine;

namespace Rose.Shell
{
    // One 512-unit room. Build the small pieces once, then composite only the
    // parts that move. Artwork sources are recorded in notes/chatgpt.md.
    sealed partial class FieldArt : IDisposable
    {
        public readonly Texture2D Floor, Passage, Faces, Rest, North, South, Side, Stride;
        public readonly Texture2D Light, Ring, Grip;
        public readonly Cutout Table, Radio, Door, Lamp, Recorder, Mitt, Note, Handset, Inscription;
        public readonly Cutout Reel, Sleeve, TapeRoll, Pencil, BatteryCover, UpperStrip, LowerStrip;
        public readonly Texture2D Snow, Signal, Shade;
        readonly List<Texture2D> textures = new List<Texture2D>();

        Texture2D Sheet(string key, int width, int height, bool matte = false, bool mips = false)
        {
            var t = LoadSheet(key,width,height,matte,mips);
            textures.Add(t);
            return t;
        }

        internal static Texture2D LoadSheet(string key, int width, int height, bool matte = false, bool mips = false)
        {
            var t = new Texture2D(2, 2, TextureFormat.RGBA32, mips);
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

        // A single repeated tile per layer keeps the snow behind the glass.
        // The TV uses the same fixed pattern source at a finer scale.
        Texture2D Grain(bool snow)
        {
            const int size = 128;
            var data = new Color32[size*size];
            uint grain = 31;
            for (int i = 0; i < data.Length; i++)
            {
                grain = unchecked(1664525u * grain + 1013904223u);
                int value = (int)(grain >> 24);
                if (!snow)
                {
                    data[i] = Paint(value < 128 ? 0x00122e : 0xe7fbff, (byte)(value % 128 + 80));
                    continue;
                }
                if (value < 253) continue;
                int length = 3 + (int)(grain % 6);
                for (int k = 0; k < length; k++)
                {
                    int x = (i % size + k) % size, y = (i / size + k * 2 / 3) % size;
                    data[y*size+x] = Paint(0xdbf8ff,(byte)(235 - k*200/length));
                }
            }
            var tile = Bake(snow ? "Spindrift" : "Static", size, size, data, snow);
            tile.wrapMode = TextureWrapMode.Repeat;
            return tile;
        }

        Texture2D Corners()
        {
            const int size = 128;
            var data = new Color32[size*size];
            for (int i = 0; i < data.Length; i++)
            {
                float x = ((i % size) + .5f) / 64 - 1, y = ((i / size) + .5f) / 64 - 1;
                float edge = x*x*x*x + y*y*y*y;
                data[i] = Paint(0x020917,(byte)(Mathf.Min(1.6f,edge) * 90));
            }
            return Bake("Corner shade",size,size,data,true);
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

        // Sheet coordinates are measured from the top left. The in-room
        // controls and the speaker panel use the same illustrations.
        public readonly struct Cutout
        {
            readonly Texture2D sheet;
            readonly Rect uv;
            public Cutout(Texture2D sheet) : this(sheet,0,0,sheet.width,sheet.height) {}
            public Cutout(Texture2D sheet, float x, float y, float width, float height)
            {
                this.sheet = sheet;
                uv = new Rect(x/sheet.width,1-(y+height)/sheet.height,width/sheet.width,height/sheet.height);
            }
            public void Draw(Rect destination) => GUI.DrawTextureWithTexCoords(destination,sheet,uv);
        }

        // Keep the metal web and its three slots separate from the fixed hub.
        Texture2D Spool()
        {
            const int size = 48;
            var data = new Color32[size*size];
            for (int i = 0; i < data.Length; i++)
            {
                float x = i%size - 23.5f, y = i/size - 23.5f;
                float r = Mathf.Sqrt(x*x + y*y);
                if (r > 23 || r < 6) continue;
                float spoke = Mathf.Cos(3 * Mathf.Atan2(y,x));
                bool slot = r > 9 && r < 21 && spoke < 0;
                data[i] = Paint(slot ? 0x301f1b : r > 22 || spoke > .96f ? 0xe2ceb1 : 0x9e9387);
            }
            return Bake("Spool",size,size,data,true);
        }

        // A shaded, quilted cuff and rounded fist, tinted to match each coat.
        Texture2D Quilt(bool fist)
        {
            int height = fist ? 14 : 22;
            var t = new Tile(14,height);
            for (int y=0; y<height; y++)
            {
                int edge = Mathf.Min(y,height-1-y);
                int pad = edge == 0 ? 4 : edge == 1 ? 2 : edge == 2 ? 1 : 0;
                t.Box(pad,y,14-2*pad,1,0x151515);
                if (edge < 1) continue;
                for (int x=pad+1; x<13-pad; x++)
                {
                    int light = 240 - (x-4)*(x-4)*2;
                    if (edge == 1 || (!fist && (y+x/6)%8==0)) light /= 2;
                    else if ((x+y*3)%9==0) light -= 26;
                    t.Dot(x,y,0x010101 * light);
                }
            }
            return Bake(fist ? "Grip" : "Sleeve",t);
        }

        public FieldArt()
        {
            Floor = Sheet("quarters",1536,1024);
            Passage = Sheet("passage",1254,1254,mips:true);
            Faces = Sheet("faces",1024,512);
            Side = Sheet("parkas",1774,887,true);
            Rest = Sheet("rest",640,640);
            North = Sheet("north",640,320);
            South = Sheet("south",640,320);
            Stride = Sheet("stride",640,320);
            Light = Radial(false);
            Ring = Radial(true);
            Snow = Grain(true);
            Signal = Grain(false);
            Shade = Corners();
            Console = Enamel();
            Stamp = Peaks();
            KeyFace = Rocker();
            var kit = Sheet("hardware",1254,1254,mips:true);
            Table = new Cutout(kit,125,32,1004,304);
            Radio = new Cutout(kit,704,797,360,355);
            Door = new Cutout(kit,223,732,327,497);
            Recorder = new Cutout(kit,159,365,455,338);
            Lamp = new Cutout(kit,753,372,324,331);
            var items = Sheet("keepsakes",1254,1254,mips:true);
            Mitt = new Cutout(items,89,24,395,560);
            Note = new Cutout(items,620,87,610,413);
            Inscription = new Cutout(items,5,749,613,341);
            Handset = new Cutout(items,806,589,256,627);
            var repair = Sheet("repair",1254,1254,mips:true);
            TapeRoll = new Cutout(repair,184,169,378,377);
            BatteryCover = new Cutout(repair,815,59,228,537);
            Pencil = new Cutout(repair,110,705,1030,113);
            UpperStrip = new Cutout(repair,73,960,494,211);
            LowerStrip = new Cutout(repair,682,956,497,211);
            Reel = new Cutout(Spool());
            Sleeve = new Cutout(Quilt(false));
            Grip = Quilt(true);
        }

        public void Dispose()
        {
            foreach (var t in textures) if (t) UnityEngine.Object.Destroy(t);
        }
    }
}
