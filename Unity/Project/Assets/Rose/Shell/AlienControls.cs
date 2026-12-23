using System;
using System.Collections.Generic;
using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        enum NightPanel { Actions, Answer, Room, Companion }
        NightPanel nightPanel;
        string alibi;
        int sighting, caseFirst;
        const int CaseRows = 2;
        float movedAt;
        static readonly string[] Roster = { "norris", "macready", "childs", "blair", "copper", "fuchs", "garry" };
        NightBriefing Briefing => alien.Briefing;
        bool OnMap => nightPanel == NightPanel.Actions;
        bool CanNameRoom => nightPanel == NightPanel.Answer && Briefing.Rooms.Count > 0;
        IReadOnlyList<string> NightItems => OnMap ? Briefing.Actions :
            nightPanel == NightPanel.Answer ? Briefing.Answers :
            nightPanel == NightPanel.Room ? Briefing.Rooms : Briefing.Claims(alibi);
        int NightCount => NightItems.Count + (CanNameRoom ? 1 : 0);
        int NightRows => OnMap ? LocalRows : 6;
        int NightFirst => Math.Max(0,focus) / NightRows * NightRows;

        void OpenNight()
        {
            alien = AlienWatch.Open(WatchSeed());
            if (!Application.isEditor)
            {
                large = PlayerPrefs.GetInt(AlienWatch.LargeText,PlayerPrefs.GetInt("large")) == 1;
                reduced = PlayerPrefs.GetInt(AlienWatch.ReducedMotion,PlayerPrefs.GetInt("reduced")) == 1;
            }
            ResetNight();
        }

        void NightPreference(bool text)
        {
            if (text) large = !large;
            else reduced = !reduced;
            alien.StorePreferences(large,reduced);
        }

        void ResetNight()
        {
            sighting = caseFirst = 0;
            movedAt = -1;
            NightTurn(null);
        }

        void NightTurn(string action)
        {
            mapFeedback = action == null ? null : StepFeedback(action);
            if (action != null && (action.StartsWith("MOVE:",StringComparison.Ordinal) ||
                action.StartsWith("VENT_MOVE:",StringComparison.Ordinal))) movedAt = Time.unscaledTime;
            NightPage(Briefing.Question == null ? NightPanel.Actions : NightPanel.Answer);
        }

        void NightPage(NightPanel page)
        {
            focus = -1;
            nightPanel = page;
        }

        void NightBack()
        {
            if (alien.Forecasting) alien.Cancel();
            else if (nightPanel == NightPanel.Companion) NightPage(NightPanel.Room);
            else if (nightPanel == NightPanel.Room) NightPage(NightPanel.Answer);
            else if (nightPanel == NightPanel.Answer) NightPage(NightPanel.Actions);
            else Pause();
        }

        void NightChoose(string offer)
        {
            if (Controls.Paused) return;
            if (alien.Choose(offer)) NightTurn(offer);
        }

        void ChooseNightItem(int index)
        {
            if (index < 0 || index >= NightCount) return;
            if (CanNameRoom && index == NightItems.Count) NightPage(NightPanel.Room);
            else if (nightPanel == NightPanel.Room)
            {
                alibi = NightItems[index];
                NightPage(NightPanel.Companion);
            }
            else NightChoose(NightItems[index]);
        }

        void AttemptTakeover()
        {
            if (!Controls.Paused && alien.Confirm()) NightTurn(NightBriefing.TakeOver);
        }

        void NextSighting(int delta) => sighting = (sighting+Roster.Length+delta) % Roster.Length;

        void NextNightPage()
        {
            focus = NightFirst+NightRows < NightCount ? NightFirst+NightRows : 0;
        }

        void NightKeys()
        {
            bool Down(KeyCode key) => Input.GetKeyDown(key);
            if (Controls.Paused)
            {
                if (Down(KeyCode.R)) Restart();
                else if (!confirm && Down(KeyCode.L)) NightPreference(true);
                else if (!confirm && Down(KeyCode.V)) NightPreference(false);
                return;
            }
            if (alien.Forecasting)
            {
                if (Down(KeyCode.Y)) AttemptTakeover();
                return;
            }
            if (alien.Ended)
            {
                if (Down(KeyCode.R)) Restart();
                else if (Down(KeyCode.LeftArrow) && caseFirst > 0) caseFirst -= CaseRows;
                else if (Down(KeyCode.RightArrow) && caseFirst+CaseRows < alien.Case.Count) caseFirst += CaseRows;
                return;
            }
            if (Down(KeyCode.C)) { NextSighting(Input.GetKey(KeyCode.LeftShift) ? -1 : 1); return; }
            if (OnMap)
            {
                if (Down(KeyCode.Q) && Briefing.Question != null) { NightPage(NightPanel.Answer); return; }
                var step = Keys(true);
                if (step != Vector2Int.zero)
                {
                    NightChoose(step.y < 0 ? "MOVE:N" : step.y > 0 ? "MOVE:S" : step.x < 0 ? "MOVE:W" : "MOVE:E");
                    return;
                }
                if (Down(KeyCode.Period)) { NightChoose("WAIT"); return; }
            }
            if (NightCount == 0) return;
            if (Down(KeyCode.Tab) || (!OnMap && Down(KeyCode.DownArrow))) focus = (focus+1) % NightCount;
            else if (!OnMap && Down(KeyCode.UpArrow)) focus = focus <= 0 ? NightCount-1 : focus-1;
            else if (Down(KeyCode.PageDown) || (!OnMap && Down(KeyCode.RightArrow))) NextNightPage();
            else if (Down(KeyCode.PageUp) || (!OnMap && Down(KeyCode.LeftArrow))) focus = Math.Max(0,NightFirst-NightRows);
            else if (Down(KeyCode.Return) || Down(KeyCode.E)) ChooseNightItem(focus);
            else for (int i=0; i<NightRows; i++)
                if (Down(KeyCode.Alpha1+i) || Down(KeyCode.Keypad1+i))
                {
                    ChooseNightItem(NightFirst+i);
                    return;
                }
        }
    }
}
