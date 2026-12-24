using System;
using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        const int NearRows = 4;
        float nightDelay;

        void NightPreference(bool text)
        {
            if (text) large = !large;
            else reduced = !reduced;
            night.StorePreferences(large,reduced);
        }

        bool CanCheckCrew => !night.Moving && (night.Page == NightPage.Field ||
            night.Page == NightPage.Question || night.Page == NightPage.Crew);

        void ToggleNightCrew()
        {
            if (night.Page == NightPage.Crew) night.Cancel();
            else night.Show(NightPage.Crew);
        }

        void NightBack()
        {
            if (night.Moving || (night.Page != NightPage.Field && night.Page != NightPage.Question) ||
                (night.Questioned && night.Page == NightPage.Field)) night.Cancel();
            else Pause();
        }

        void StartNightWalk(bool wait = false)
        {
            if (night.Begin(wait)) nightDelay = WalkInterval;
        }

        void PaceNight(float dt)
        {
            if (Controls.Paused || !night.Moving) return;
            nightDelay -= dt;
            if (nightDelay > 0) return;
            night.Advance();
            nightDelay = WalkInterval;
        }

        void NightNote()
        {
            var entry = night.History[night.Index];
            int i = 0;
            while (i < night.Frame.Events.Count && night.Frame.Events[i] != entry) i++;
            if (i == night.Frame.Events.Count) return;
            journal.Select(i);
            OpenJournal();
        }

        void NightRoom(int direction)
        {
            int count = StationPlan.Rooms.Count;
            int room = night.Room >= 0 ? night.Room : night.ResumeRoom >= 0 ? night.ResumeRoom :
                night.Lead >= 0 ? StationPlan.RoomAt(night.Lead) : StationPlan.RoomAt(night.Here);
            night.SelectRoom((Math.Max(0,room)+direction+count)%count);
        }

        int NearPages => (night.Nearby.Count+NearRows-1)/NearRows;

        void CycleDestination(int delta)
        {
            if (night.Asking) night.AskAround(delta);
            else NightRoom(delta);
        }

        void NightKeys()
        {
            bool Hit(KeyCode key) => Input.GetKeyDown(key);
            bool Number(int n) => Hit(KeyCode.Alpha1+(n-1)) || Hit(KeyCode.Keypad1+(n-1));
            if (Controls.Paused)
            {
                if (Hit(KeyCode.R)) Restart();
                else if (!confirm && Hit(KeyCode.L)) NightPreference(true);
                else if (!confirm && Hit(KeyCode.V)) NightPreference(false);
                return;
            }
            if (night.Moving)
            {
                if (Input.GetMouseButton(0) || Input.GetMouseButtonUp(0)) return;
                if (Input.anyKeyDown) night.Cancel();
                else PaceNight(Time.deltaTime);
                return;
            }

            if (night.Ended && night.Reports.Ending != null)
            {
                if (night.Page == NightPage.FinalMap && Hit(KeyCode.M)) { night.Cancel(); return; }
                if (night.Page == NightPage.Field)
                {
                    if (Hit(KeyCode.M)) { night.Show(NightPage.FinalMap); return; }
                    if (EndingKeys(night.Reports.Ending)) return;
                }
            }
            if (CanCheckCrew && Hit(KeyCode.P)) { ToggleNightCrew(); return; }
            int horizontal = Hit(KeyCode.LeftArrow) ? -1 : Hit(KeyCode.RightArrow) ? 1 : 0;
            switch (night.Page)
            {
                case NightPage.Crew:
                    int count = night.Positions.Count;
                    if (Hit(KeyCode.Tab) || Hit(KeyCode.DownArrow) || horizontal > 0) night.Cycle(1,count);
                    else if (Hit(KeyCode.UpArrow) || horizontal < 0) night.Cycle(-1,count);
                    else for (int i=0; i<count; i++)
                        if (Number(i+1)) { night.Cycle(i-night.Index,count); return; }
                    return;
                case NightPage.Risk:
                    if (Hit(KeyCode.Y)) night.Confirm();
                    return;
                case NightPage.Question:
                    if (horizontal != 0) night.ChangeStory(horizontal,false);
                    else if (Hit(KeyCode.UpArrow) || Hit(KeyCode.DownArrow)) night.ChangeStory(Hit(KeyCode.UpArrow) ? -1 : 1,true);
                    else if (Number(1)) night.Choose("ANSWER:truth");
                    else if (Number(2)) night.Choose(night.Story);
                    else if (Number(3)) night.Choose("REFUSE");
                    else if (Hit(KeyCode.O)) night.Show(NightPage.Field);
                    return;
                case NightPage.Search:
                case NightPage.Room:
                    if (horizontal != 0) CycleDestination(horizontal);
                    else if (Hit(KeyCode.G)) StartNightWalk();
                    else if (Hit(KeyCode.M)) night.Cancel();
                    return;
                case NightPage.History:
                    if (horizontal != 0) night.Cycle(horizontal,night.History.Count);
                    else if (Hit(KeyCode.E)) NightNote();
                    else if (Hit(KeyCode.H)) night.Cancel();
                    return;
                case NightPage.Case:
                    if (horizontal != 0) night.Cycle(horizontal,night.Case.Count);
                    else if (Hit(KeyCode.C)) night.Cancel();
                    return;
                case NightPage.Nearby:
                    if (Hit(KeyCode.V)) { night.Cancel(); return; }
                    if (horizontal != 0) { night.Cycle(horizontal,NearPages); return; }
                    for (int i=0; i<NearRows && night.Index*NearRows+i<night.Nearby.Count; i++)
                        if (Number(i+1)) { night.Choose(night.Nearby[night.Index*NearRows+i]); return; }
                    break;
            }
            if (night.Ended)
            {
                if (Hit(KeyCode.R)) Restart();
                else if (Hit(KeyCode.C)) night.Show(NightPage.Case);
                return;
            }
            if (Hit(KeyCode.W) || (night.Page == NightPage.Field && Hit(KeyCode.UpArrow))) night.Choose("MOVE:N");
            else if (Hit(KeyCode.S) || (night.Page == NightPage.Field && Hit(KeyCode.DownArrow))) night.Choose("MOVE:S");
            else if (Hit(KeyCode.A) || horizontal < 0) night.Choose("MOVE:W");
            else if (Hit(KeyCode.D) || horizontal > 0) night.Choose("MOVE:E");
            else if (night.Page != NightPage.Field) return;
            else if (Hit(KeyCode.Tab)) night.NextSpeaker();
            else if (Hit(KeyCode.T)) night.Choose("TALK:"+night.Speaker);
            else if (Hit(KeyCode.I)) night.Choose("INVITE:norris");
            else if (Hit(KeyCode.X)) night.Choose(NightWatch.Take);
            else if (Hit(KeyCode.F) && night.CanFind) StartNightWalk();
            else if (Hit(KeyCode.F) && night.Lead < 0 && !night.Reports.Taken) night.AskAround(0);
            else if (Hit(KeyCode.B)) StartNightWalk(true);
            else if (Hit(KeyCode.M) && !night.Questioned) NightRoom(0);
            else if (Hit(KeyCode.H)) night.Show(NightPage.History);
            else if (Hit(KeyCode.V)) night.Show(NightPage.Nearby);
            else if (Hit(KeyCode.Period)) night.Choose("WAIT");
        }
    }
}
