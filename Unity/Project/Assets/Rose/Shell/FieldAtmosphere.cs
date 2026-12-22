using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly Rect FieldBounds = new Rect(0,0,512,512);
        static readonly Rect ReturnHatch = new Rect(194,43,134,199);

        // Independent of the current line of dialogue. A verification capture
        // always samples the same weather, even on a slow first launch.
        float WeatherPhase => reduced || smoke ? 0 : atmosphere / RoomFoley.BedSeconds;

        void SnowPane(Rect glass, float phase, float gust)
        {
            // Both panes share world-space UVs so streaks pass behind the mullion.
            void Layer(float size, float repeats, float alpha)
            {
                float offset = phase * repeats + gust * .18f;
                var uv = new Rect(glass.x/size + offset, -glass.yMax/size + offset*2/3,
                    glass.width/size, glass.height/size);
                GUI.color = new Color(1,1,1,alpha);
                GUI.DrawTextureWithTexCoords(glass,art.Snow,uv);
            }
            Layer(76,12,.27f + .27f*gust);
            Layer(148,18,.44f + .45f*gust);
            GUI.color = Color.white;
        }

        void RoomLight()
        {
            float phase = WeatherPhase;
            float gust = (float)RoomFoley.Gust(phase * RoomFoley.BedSeconds);
            SnowPane(new Rect(129,27,159,29),phase,gust);
            Glow(new Vector2(206,43),350,155,new Color(.25f,.71f,1,.08f + gust*.15f));

            // Luminous details stay on their sources and the corresponding
            // reflections in the existing floor painting.
            float angle = phase * (2*Mathf.PI);
            float fire = .5f + .28f*Mathf.Sin(13*angle) + .16f*Mathf.Sin(19*angle)
                + .06f*Mathf.Sin(31*angle);
            Glow(new Vector2(454,123),105,98,new Color(1,.46f,.09f,.12f+.25f*fire));
            Glow(new Vector2(453,224),115,340,new Color(1,.49f,.12f,.07f+.13f*fire));
            Glow(new Vector2(352,48),173,148,new Color(1,.62f,.22f,.13f));
            var tv = new Rect(320,96,39,28);
            float frame = Mathf.FloorToInt(phase*120);
            GUI.color = new Color(1,1,1,.50f);
            GUI.DrawTextureWithTexCoords(tv,art.Signal,new Rect(frame*17/128,frame*31/128,39f/128,28f/128));
            GUI.color = Color.white;
            Glow(tv.center,100,78,new Color(.37f,.72f,1,.12f));
            Glow(new Vector2(257,253),530,428,Heat);
            GUI.DrawTexture(FieldBounds,art.Shade);
        }

        // A reverse angle on the existing departure beat. No movement grid,
        // new actions or timer in the passage.
        void PassageView(bool preview)
        {
            float phase = WeatherPhase;
            float gust = (float)RoomFoley.Gust(phase * RoomFoley.BedSeconds);
            GUI.DrawTexture(FieldBounds,art.Passage);
            SnowPane(new Rect(32,79,64,65),phase,gust);
            SnowPane(new Rect(109,79,63,65),phase,gust);
            Glow(new Vector2(100,111),265,210,new Color(.22f,.64f,1,.05f+.21f*gust));
            Glow(new Vector2(96,312),131,348,new Color(.21f,.62f,1,.04f+.13f*gust));
            Glow(new Vector2(259,39),176,149,new Color(1,.55f,.13f,.19f));
            Glow(new Vector2(261,256),162,100,new Color(1,.59f,.14f,.22f));
            GUI.DrawTexture(FieldBounds,art.Shade);

            Glow(new Vector2(258,432),139,165,new Color(.01f,.03f,.06f,.54f));
            Glow(new Vector2(258,415),176,41,Shadow);
            Sprite(art.Rest,8,4,258,245,178);
            if (!reduced)
            {
                // A breath escapes on the window side of the hood.
                float breath = Mathf.Repeat(phase*3,1);
                float life = Mathf.Sin(breath*Mathf.PI);
                Glow(new Vector2(222-47*breath,295-26*breath),31+60*breath,18+40*breath,
                    new Color(.73f,.9f,1,life*life*.29f));
            }
            bool hover = !Controls.Paused && !smoke && ReturnHatch.Contains(Event.current.mousePosition);
            Plate(261,183,"REC ROOM",true,hover || preview);
        }
    }
}
