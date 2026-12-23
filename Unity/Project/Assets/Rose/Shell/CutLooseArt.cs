using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        Texture2D crisisArt;

        // Four independent stills with a small inset to keep adjacent panels
        // out of the bilinear filter. Preserve the proportions in portrait mode.
        void CrisisStill(Rect bounds, int panel)
        {
            if (Event.current.type != EventType.Repaint) return;
            if (!crisisArt) crisisArt = FieldArt.LoadSheet("cut-loose",1536,1024);
            float width = 760, height = width*bounds.height/bounds.width;
            if (height > 504) { height = 504; width = height*bounds.width/bounds.height; }
            float x = 768*(panel%2)+(768-width)/2;
            float y = 512*(1-panel/2)+(512-height)/2;
            GUI.DrawTextureWithTexCoords(bounds,crisisArt,new Rect(x/1536,y/1024,width/1536,height/1024));
        }
    }
}
