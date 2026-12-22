using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        static readonly Rect GloveZone = new Rect(269,290,58,62);
        const int PointerId = 0x31c;
        int heldPointer;

        // Only a listed offer may be committed. Selecting a witness during a
        // reply does not authorize a transmission, a promise or a skipped tape.
        void Point(Vector2 pilot)
        {
            var evt = Event.current;
            Vector2 point = evt.mousePosition;
            int id = GUIUtility.GetControlID(PointerId, FocusType.Passive);
            Rect coat = new Rect(pilot.x-29,pilot.y-76,58,87);
            var palmerZone = PalmerZone;
            var norrisZone = NorrisZone;
            var exitZone = ExitZone;
            var callZone = CallZone;
            palmerZone.yMin = norrisZone.yMin = CrewPlate(pilot)-5;
            exitZone.yMin = callZone.yMin = WallPlate(pilot);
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
            if (coat.Contains(point)) pointHint = "MacReady   /   Drag to steer";

            bool Hit(Rect r, string label)
            {
                if (r.Contains(point))
                {
                    pointHint = label;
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
            if (room.Beat == SceneBeat.Offering && Hit(GloveZone, "Take the glove"))
            {
                SelectAction(0);
                return;
            }
            if (Hit(palmerZone, favor || palmer ? room.Offers[0] : cover && !single ? room.Offers[1] : "Walk to Palmer"))
            {
                if (palmer || favor) SelectAction(0);
                else if (cover) SelectAction(1);
                else Approach(Rehearsal.Palmer,"Palmer   /   Recorder");
            }
            if (Hit(norrisZone,norris ? room.Offers[0] : "Walk to Norris"))
            {
                if (norris) SelectAction(0);
                else Approach(Rehearsal.Norris,"Norris   /   Test lamp");
            }
            if (Hit(TapeZone,favor || cover ? room.Offers[0] : "Walk to the recorder"))
            {
                if (favor || cover) SelectAction(0);
                else Approach(Rehearsal.Palmer,room.Recording ? "Tape running" : "Tape stopped");
            }
            if (Hit(LampZone,norris ? room.Offers[0] : "Walk to the lamp"))
            {
                if (norris) SelectAction(0);
                else Approach(Rehearsal.Norris,favor?"Testing now skips the recording":"Emergency lamp");
            }
            if (Hit(exitZone,atDoor ? room.Offers[0] : "Walk to the door"))
            {
                if (atDoor) SelectAction(0);
                else Approach(Rehearsal.Exit,"Rec Room door");
            }
            if (Hit(callZone,canAnswer ? room.Offers[0] : "Walk to the intercom"))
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
