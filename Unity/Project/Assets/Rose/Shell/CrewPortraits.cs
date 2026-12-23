using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        Texture2D crewFaces;

        // Use the existing Field atlas without loading the room into a watch.
        void CrewPortrait(Rect bounds, string id)
        {
            if (Event.current.type != EventType.Repaint || string.IsNullOrEmpty(id)) return;
            int index;
            switch (id.ToLowerInvariant())
            {
                case "macready": index = 0; break;
                case "childs": index = 1; break;
                case "blair": index = 2; break;
                case "copper": index = 3; break;
                case "palmer": index = 4; break;
                case "fuchs": index = 5; break;
                case "garry": index = 6; break;
                case "norris": index = 7; break;
                default: return;
            }
            if (art == null && !crewFaces) crewFaces = FieldArt.LoadSheet("faces",1024,512);
            GUI.DrawTextureWithTexCoords(bounds,art == null ? crewFaces : art.Faces,
                new Rect(index%4*.25f,index<4 ? .5f : 0,.25f,.5f));
        }

        bool PortraitButton(Rect bounds) => GUI.Button(bounds,GUIContent.none,GUIStyle.none) && !smoke;
    }
}
