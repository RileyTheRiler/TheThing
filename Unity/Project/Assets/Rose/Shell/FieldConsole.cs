using UnityEngine;

namespace Rose.Shell
{
    sealed partial class FieldArt
    {
        public readonly Texture2D Console, KeyFace, Stamp;

        // Baked once at logical landscape size. Buttons and text stay separate
        // so the narrow layout can reflow independently of the faceplate.
        Texture2D Enamel()
        {
            const int w = 388, h = 512;
            var t = new Tile(w,h);
            uint seed = 1982;
            for (int i = 0; i < t.Pixels.Length; i++)
            {
                seed = unchecked(seed*1664525u + 1013904223u);
                int lift = i/w/58 + (int)(seed >> 30);
                t.Pixels[i] = Paint(0x07121b + 0x010101 * lift);
            }
            t.Box(0,0,w,2,0x40525e);
            t.Box(0,2,w,1,0x233640);
            t.Box(0,h-4,w,4,0x020910);
            t.Box(0,h-5,w,1,0x2a414b);
            foreach (int x in new[]{1,w-4})
            {
                t.Box(x,1,1,h-5,0x07111a);
                t.Box(x+1,1,1,h-5,0x324652);
            }
            foreach (int x in new[]{10,w-11})
            foreach (int y in new[]{10,h-12})
            {
                t.Disc(x,y,4,0x040d12);
                t.Disc(x,y,3,0x425968);
                t.Box(x-1,y-2,3,1,0x74838b);
                t.Box(x-2,y,5,1,0x121f2b);
            }
            return Bake("Enamel",t);
        }

        // Two ridges in front of the low winter sun, printed on the station badge.
        Texture2D Peaks()
        {
            var t = new Tile(42,26);
            t.Disc(30,8,6,0xf5a543);
            t.Disc(30,7,5,0xffcb71);
            void Peak(int x, int height, int left, int right)
            {
                for (int j=0; j<height; j++)
                {
                    int start = x - j*left/height, end = x + j*right/height;
                    int ridge = x - j/4 + (j/4)%2;
                    t.Box(start,22-height+j,end-start+1,1,0x557886);
                    if (ridge>start) t.Box(start,22-height+j,ridge-start,1,0xc0e1e3);
                    if (j<=4) t.Box(start,22-height+j,end-start+1,1,0xebfcff);
                }
            }
            Peak(27,11,14,15);
            Peak(16,18,16,16);
            t.Box(0,23,42,2,0x85c7c7);
            return Bake("Outpost",t);
        }

        Texture2D Rocker()
        {
            var t = new Tile(352,45);
            t.Box(2,0,348,45,0x020a0f);
            t.Box(0,2,352,41,0x020a0f);
            t.Box(2,2,348,40,0x415767);
            t.Box(3,3,346,38,0x20343f);
            t.Box(3,3,346,1,0x526d7a);
            for (int i=0; i<35; i++)
                t.Box(4,4+i,344,1,0x162935 + 0x010101*((35-i)/3));
            t.Box(3,39,346,2,0x0b1a24);
            t.Box(3,43,346,1,0x263c48);
            return Bake("Switch face",t);
        }
    }
}
