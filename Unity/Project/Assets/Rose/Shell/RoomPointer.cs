using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        const int PointerId = 0x31c;
        int heldPointer;
        static Rect CoatZone(Vector2 pilot) => new Rect(pilot.x-29,pilot.y-76,58,87);

        // Only a listed offer may be committed. Selecting a witness during a
        // reply does not authorize a transmission, a promise or a skipped tape.
        void Point(Vector2 pilot, float time)
        {
            var evt = Event.current;
            Vector2 point = evt.mousePosition;
            int id = GUIUtility.GetControlID(PointerId, FocusType.Passive);
            Rect coat = CoatZone(pilot);
            if (evt.type == EventType.MouseDown && evt.button == 0 && coat.Contains(point))
            {
                StopInput();
                dragging = true;
                GUIUtility.hotControl = heldPointer = id;
                evt.Use();
            }
            if (dragging)
            {
                pointHint = "Drag to steer   /   Release to stop";
                if (evt.type == EventType.MouseDrag)
                {
                    Vector2 delta = point - (pilot - new Vector2(0,39));
                    steering = new Vector2Int(Mathf.Abs(delta.x) > 20 ? (int)Mathf.Sign(delta.x) : 0,
                        Mathf.Abs(delta.y) > 20 ? (int)Mathf.Sign(delta.y) : 0);
                    evt.Use();
                }
                if (evt.rawType == EventType.MouseUp || evt.type == EventType.Ignore)
                {
                    GUIUtility.hotControl = heldPointer = 0;
                    StopInput();
                    if (evt.type != EventType.Ignore) evt.Use();
                }
                return;
            }
            if (Hovering && coat.Contains(point)) pointHint = "MacReady   /   Drag to steer";

            bool Hit(Rect r, string label, int action = -1)
            {
                if (Hovering && pointHint == null && r.Contains(point))
                {
                    pointAction = action;
                    pointHint = action >= 0 ? room.Offers[action] : label;
                    if (evt.type == EventType.Repaint)
                    {
                        Box(r.x+5,r.yMax-4,10,2,Gold);
                        Box(r.xMax-15,r.yMax-4,10,2,Gold);
                    }
                }
                return GUI.Button(r,GUIContent.none,GUIStyle.none);
            }

            void Approach(int target, string message)
            {
                StopInput();
                walk.Walk(RoomWalk.Place(target));
                Hint(message);
            }

            bool single = room.Offers.Length == 1;
            bool favor = room.Beat == SceneBeat.Favor;
            bool cover = room.Beat == SceneBeat.Cover;
            bool atDoor = room.Beat == SceneBeat.Door;
            bool canAnswer = room.Ring || room.Beat == SceneBeat.Answer;
            bool palmer = single && room.Targets[0] == Rehearsal.Palmer;
            bool norris = single && room.Targets[0] == Rehearsal.Norris;
            if (room.Beat == SceneBeat.Offering)
            {
                var glove = GlovePosition(GlovePass(time));
                if (Hit(new Rect(glove.x-29,glove.y-31,58,62),null,0))
                {
                    SelectAction(0);
                    return;
                }
            }
            int palmerAction = favor || palmer ? 0 : cover && !single ? 1 : -1;
            if (Hit(CrewTarget(PalmerZone,pilot),"Walk to Palmer",palmerAction))
            {
                if (palmerAction >= 0) SelectAction(palmerAction);
                else Approach(Rehearsal.Palmer,"Palmer   /   Recorder");
            }
            if (Hit(CrewTarget(NorrisZone,pilot),"Walk to Norris",norris ? 0 : -1))
            {
                if (norris) SelectAction(0);
                else Approach(Rehearsal.Norris,"Norris   /   Test lamp");
            }
            if (Hit(TapeZone,"Walk to the recorder",favor || cover ? 0 : -1))
            {
                if (favor || cover) SelectAction(0);
                else Approach(Rehearsal.Palmer,room.Recording ? "Tape running" : "Tape stopped");
            }
            if (Hit(LampZone,"Walk to the lamp",norris ? 0 : -1))
            {
                if (norris) SelectAction(0);
                else Approach(Rehearsal.Norris,favor?"Testing now skips the recording":"Emergency lamp");
            }
            if (Hit(WallTarget(ExitZone,pilot),"Walk to the door",atDoor ? 0 : -1))
            {
                if (atDoor) SelectAction(0);
                else Approach(Rehearsal.Exit,"Rec Room door");
            }
            if (Hit(WallTarget(CallZone,pilot),"Walk to the intercom",canAnswer ? 0 : -1))
            {
                if (canAnswer) SelectAction(0);
                else Approach(Rehearsal.Intercom,room.OnLine ? "Garry is listening" : "Intercom");
            }
            if (GUI.Button(FloorZone,GUIContent.none,GUIStyle.none))
            {
                StopInput();
                noticeTime = 0;
                walk.Walk(Nearest(point));
            }
        }
    }
}
