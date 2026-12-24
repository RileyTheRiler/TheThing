using System;
using Rose.Presentation;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap : MonoBehaviour
    {
        public Controls Controls { get; } = new Controls();
        readonly ObservationLog captions = new ObservationLog();
        LiveWatch watch;
        NightWatch night;
        ObservationLog journal => night?.Journal ?? watch?.Journal ?? captions;
        bool reviewing;
        RoomWalk walk;
        Rehearsal room => walk.Room;
        FieldArt art;
        RoomSound sound;
        Camera lens;
        Font terminal;
        bool smoke, trial, protectedSave, muted, soft, reduced, large, confirm;
        const string Save = "field-take";
        readonly WalkClock clock = new WalkClock();
        float elapsed, distance, atmosphere;
        Spot last;
        Vector2Int tap, direction, steering;
        bool portrait, dragging, stepped;
        int focus = -1;
        Vector2 pointer, focusOrigin;
        string notice;
        float noticeTime;

        static bool Flag(string flag) => Array.IndexOf(Environment.GetCommandLineArgs(), flag) >= 0;
        bool CanSave => !smoke && !trial && !Application.isEditor && !protectedSave;
        bool Portrait => Screen.width < Screen.height;
        bool Busy => walk.Pending >= 0 || walk.Moving;
        bool Locked => room.Beat == SceneBeat.Cue && elapsed < .4f;

        void Awake()
        {
            smoke = Flag("-roseSmoke");
            trial = Flag("-roseTrial");
            portrait = Portrait;
            lens = GetComponent<Camera>();
            lens.cullingMask = 0;
            terminal = Font.CreateDynamicFontFromOSFont("Consolas", 18);
            // Coming back from a game always reaches the menu, whatever the
            // player was launched with.
            bool direct = !returning;
            returning = false;
            if (!trial && !smoke && direct && Flag("-roseNight"))
            {
                StartNight(NightWatch.Open(Application.isEditor ? null : NightSlot,WatchSeed()));
                return;
            }
            if (!trial && !smoke && direct && Flag("-roseClassic"))
            {
                watch = Flag("-roseRadioRun") ? LiveWatch.RadioCase() :
                    Flag("-roseCutLoose") ? LiveWatch.CutLooseCase() :
                    Flag("-roseBlackout") ? LiveWatch.BlackoutCase() :
                    Flag("-rosePractice") ? LiveWatch.PracticeCase() :
                    Flag("-roseThinIce") ? LiveWatch.ThinIceCase() :
                    Flag("-roseHearing") ? LiveWatch.ChairCase() :
                    Flag("-roseLiving") ? LiveWatch.Open(Application.isEditor ? null : CrewSlot, WatchSeed(), true) :
                    LiveWatch.Open(Application.isEditor ? null : ClassicSlot, WatchSeed());
                return;
            }
            if (!trial && !smoke && !(direct && Flag("-roseField")))
            {
                if (!Application.isEditor) ReadSharedPreferences();
                OpenMenu(Application.isEditor ? null : NightSlot,Application.isEditor ? null : CrewSlot,
                    Application.isEditor ? null : ClassicSlot);
                return;
            }
            StartRoom();
        }

        void StartNight(NightWatch game)
        {
            night = game;
            if (Application.isEditor) return;
            large = PlayerPrefs.GetInt(NightSlot+"-large",PlayerPrefs.GetInt("large")) == 1;
            reduced = PlayerPrefs.GetInt(NightSlot+"-reduced",PlayerPrefs.GetInt("reduced")) == 1;
        }

        void ReadSharedPreferences()
        {
            muted = PlayerPrefs.GetInt("silent") == 1;
            soft = PlayerPrefs.GetInt("soft") == 1;
            large = PlayerPrefs.GetInt("large") == 1;
            reduced = PlayerPrefs.GetInt("reduced") == 1;
        }

        void StoreSharedPreferences()
        {
            PlayerPrefs.SetInt("silent", muted ? 1 : 0);
            PlayerPrefs.SetInt("soft", soft ? 1 : 0);
            PlayerPrefs.SetInt("large", large ? 1 : 0);
            PlayerPrefs.SetInt("reduced", reduced ? 1 : 0);
        }

        void StartRoom()
        {
            art = new FieldArt();
            sound = new RoomSound(gameObject);
            string bookmark = "R1";
            if (CanSave)
            {
                bookmark = PlayerPrefs.GetString(Save, bookmark);
                ReadSharedPreferences();
            }
            try { Load(new RoomWalk(bookmark)); }
            catch (FormatException)
            {
                protectedSave = true;
                Load(new RoomWalk());
            }
        }

        void Load(RoomWalk next)
        {
            captions.Reset();
            reviewing = false;
            walk = next;
            last = walk.Position;
            direction = Vector2Int.down;
            stepped = false;
            clock.Reset();
            distance = noticeTime = atmosphere = 0;
            elapsed = 60; // Restored observations have already happened.
            focus = -1;
            confirm = false;
            StopInput();
            sound.Silence();
            RefreshAudio();
        }

        void StopInput()
        {
            dragging = false;
            steering = tap = Vector2Int.zero;
            walk.Cancel();
        }

        void RefreshAudio() => sound.Set(room, Controls.Paused, muted, soft, atmosphere);

        void Persist()
        {
            if (!CanSave || walk == null) return;
            PlayerPrefs.SetString(Save, walk.Bookmark);
            StoreSharedPreferences();
            PlayerPrefs.Save();
        }

        void OnApplicationQuit() => Persist();
        void OnApplicationFocus(bool value) { if (!value && !smoke) Pause(); }
        void OnApplicationPause(bool value) { if (value && !smoke) Pause(); }

        void OnDestroy()
        {
            if (crisisArt) Destroy(crisisArt);
            if (crewFaces) Destroy(crewFaces);
            sound?.Dispose();
            art?.Dispose();
            if (notePaper) Destroy(notePaper);
            if (terminal) Destroy(terminal);
        }

        void Pause()
        {
            watch?.CancelDecision();
            Controls.Suspend();
            confirm = false;
            if (night != null) { night.Cancel(); return; }
            if (watch != null) { watch.CancelCall(); watch.StopWalk(); return; }
            if (walk == null) return;
            StopInput();
            focus = -1;
            RefreshAudio();
            Persist();
        }

        void OpenJournal()
        {
            if (!Controls.Paused) Pause();
            if (watch == null && night == null) captions.Latest();
            reviewing = true;
        }

        void Toggle()
        {
            if (!Controls.Paused) { Pause(); return; }
            reviewing = false;
            Controls.ResumeExplicitly();
            confirm = false;
            noticeTime = 0;
            if (watch == null && night == null) RefreshAudio();
        }

        void Restart()
        {
            if (!Controls.Paused) Pause();
            if (!confirm) { confirm = true; return; }
            if (night != null)
            {
                night = night.Restart(WatchSeed());
                Toggle();
                return;
            }
            if (watch != null)
            {
                watch = watch.CutLoose ? watch.ChangeCrisis(true) : watch.Restart(WatchSeed());
                ResetWatchFocus();
                Toggle();
                return;
            }
            protectedSave = false;
            Load(new RoomWalk());
            Toggle();
            Persist();
        }

        void Mute()
        {
            muted = !muted;
            RefreshAudio();
            Persist();
        }

        void Hint(string text)
        {
            notice = text;
            noticeTime = 2.4f;
        }

        void SelectAction(int i)
        {
            if (Controls.Paused || i < 0 || i >= room.Offers.Length || Locked) return;
            StopInput();
            focus = -1;
            noticeTime = 0;
            walk.Approach(i);
        }

        void Back()
        {
            if (!Controls.Paused && watch != null && watch.Facing && !watch.Deciding) { LeaveRopes(); return; }
            if (Controls.Paused)
            {
                if (confirm) confirm = false;
                else Toggle();
            }
            else if (night != null) NightBack();
            else if (watch != null && watch.Deciding) watch.CancelDecision();
            else if (watch != null && watch.Encounter != null) watch.BackFromEncounter();
            else if (watch != null && watch.Calling) watch.CancelCall();
            else if (watch != null && watch.Investigating && watch.ReadingHistory) watch.ReadingHistory = false;
            else if (watch != null && watch.Investigating) ToggleInvestigation();
            else if (watch != null && watch.Map.Plan.Open) BackFromPlan();
            else if (watch != null && watch.Mapping) ToggleMap();
            else if (watch != null) Pause();
            else if (Busy || dragging)
            {
                StopInput();
                Hint("Stopped");
            }
            else if (room.Beat == SceneBeat.Cue)
            {
                // Back never transmits and remains available during the click guard.
                walk.Approach(1);
            }
            else Pause();
        }

        static int Axis(KeyCode negative, KeyCode altNegative, KeyCode positive, KeyCode altPositive, bool edge)
        {
            bool Down(KeyCode key) => edge ? Input.GetKeyDown(key) : Input.GetKey(key);
            return (Down(positive) || Down(altPositive) ? 1 : 0) - (Down(negative) || Down(altNegative) ? 1 : 0);
        }

        static Vector2Int Keys(bool edge) => new Vector2Int(
            Axis(KeyCode.A, KeyCode.LeftArrow, KeyCode.D, KeyCode.RightArrow, edge),
            Axis(KeyCode.W, KeyCode.UpArrow, KeyCode.S, KeyCode.DownArrow, edge));

        // Display Back first so repeating the cue input is safe. Keep R1's command order.
        int ActionAt(int row) => room.Beat == SceneBeat.Cue ? 1-row : row;

        void ChooseKeys()
        {
            int count = room.Offers.Length;
            if (Input.GetKeyDown(KeyCode.Tab) && count > 0 && !Locked)
            {
                bool reverse = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift);
                focus = reverse ? (Math.Max(0,focus) + count - 1) % count : (focus + 1) % count;
                focusOrigin = pointer;
                noticeTime = 0;
            }
            if (Input.GetKeyDown(KeyCode.E) || Input.GetKeyDown(KeyCode.Return))
            {
                if (focus >= 0 || count == 1 || room.Beat == SceneBeat.Favor)
                    SelectAction(ActionAt(Math.Max(0, focus)));
                else if (count > 0) Hint("Tab to focus a reply, then Enter");
            }
            for (int i = 0; i < count; i++)
                if (Input.GetKeyDown(KeyCode.Alpha1 + i) || Input.GetKeyDown(KeyCode.Keypad1 + i))
                    SelectAction(ActionAt(i));
        }

        void Update()
        {
            if (portrait != Portrait)
            {
                portrait = Portrait;
                if (!smoke) { Pause(); return; }
            }
            if (smoke && drivingTest) return;
            if (!smoke)
            {
                if (menu != null) { MenuKeys(); return; }
                if (watch == null && night == null && Input.GetKeyDown(KeyCode.M)) Mute();
                if (reviewing)
                {
                    NotebookKeys();
                    return;
                }
                if (!confirm && Input.GetKeyDown(KeyCode.J)) { OpenJournal(); return; }
                if (Input.GetKeyDown(KeyCode.Escape)) { Back(); return; }
                if (Input.GetKeyDown(KeyCode.Space)) { Toggle(); return; }
                if (night != null) { NightKeys(); return; }
                if (watch != null) { WatchKeys(); return; }
                if (Controls.Paused)
                {
                    if (Input.GetKeyDown(KeyCode.R)) Restart();
                    else if (Input.GetKeyDown(KeyCode.Q)) LeaveGame();
                    else if (Input.GetKeyDown(KeyCode.V)) { reduced = !reduced; Persist(); }
                    else if (Input.GetKeyDown(KeyCode.L)) { large = !large; Persist(); }
                    else if (Input.GetKeyDown(KeyCode.B)) { soft = !soft; RefreshAudio(); Persist(); }
                    return;
                }
                ChooseKeys();
                if (room.Offers.Length == 0 && Input.GetKeyDown(KeyCode.R)) { Restart(); return; }
                var edge = Keys(true);
                if (edge != Vector2Int.zero && !room.Outside)
                {
                    StopInput();
                    focus = -1;
                    tap = edge;
                    noticeTime = 0;
                }
            }

            var held = smoke ? Vector2Int.zero : Keys(false);
            if (held == Vector2Int.zero) held = steering;
            Advance(Time.deltaTime, held);
        }

        void Advance(float dt, Vector2Int held)
        {
            noticeTime -= dt;
            elapsed += dt;
            atmosphere = Mathf.Repeat(atmosphere + dt, RoomFoley.BedSeconds);
            int ticks = clock.Add(dt);
            for (int i=0; i<ticks; i++)
            {
                var steer = held == Vector2Int.zero ? tap : held;
                tap = Vector2Int.zero;
                Tick(steer);
            }
        }

        void Tick(Vector2Int steer)
        {
            var before = room.Beat;
            last = walk.Position;
            var result = walk.Tick(steer.x, steer.y);
            stepped = result == Footfall.Walk;
            if (stepped)
            {
                direction = new Vector2Int(walk.Position.X - last.X, walk.Position.Row - last.Row);
                distance += direction.magnitude;
                if (distance >= 3)
                {
                    distance -= 3;
                    sound.Step();
                }
            }
            else if (result == Footfall.Still && steer == Vector2Int.zero &&
                walk.Position.Equals(RoomWalk.Place(walk.Position.X)) &&
                (Math.Abs(walk.Position.X) == Rehearsal.Norris || Math.Abs(walk.Position.X) == Rehearsal.Intercom))
                direction = Vector2Int.down;
            else if (result == Footfall.Act)
            {
                focus = -1;
                noticeTime = elapsed = 0;
                direction = Vector2Int.down;
                RefreshAudio();
                sound.Act(room, before);
                Persist();
            }
        }
    }
}
