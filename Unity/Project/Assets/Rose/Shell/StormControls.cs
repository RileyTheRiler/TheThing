using System;
using Rose.Public;
using UnityEngine;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        const string StormSlot = "storm-chapter";
        StormWatch storm;
        bool stormGrid, stormKeyboard;
        int stormFocus = -1, stormUnread, stormLeaves = 1;
        Vector2 stormPointer, stormKeyOrigin;

        void OpenStorm()
        {
            storm = StormWatch.Open(Application.isEditor ? null : StormSlot, WatchSeed());
            if (Application.isEditor) return;
            large = PlayerPrefs.GetInt(StormSlot + "-large", PlayerPrefs.GetInt("large")) == 1;
            reduced = PlayerPrefs.GetInt(StormSlot + "-reduced", PlayerPrefs.GetInt("reduced")) == 1;
        }

        void StormPreference(bool text)
        {
            if (text) large = !large;
            else reduced = !reduced;
            // Read tracks lines, so reflow can keep the reader's place.
            storm.StorePreferences(large, reduced);
        }

        void StormChoose(string id)
        {
            confirm = false;
            if (!storm.Choose(id)) return;
            stormFocus = -1;
            // Wait for the first draw to say how many pages there are.
            stormUnread = 0;
        }

        void OpenStormBook(string subject)
        {
            storm.Subject = subject ?? (storm.Book ? null : storm.View.Talking);
            storm.Book = true;
            storm.Leaf = 0;
        }

        void StormLeaf(int by) => storm.Leaf = (storm.Leaf + by + stormLeaves) % stormLeaves;

        void StormMore()
        {
            int shown = StormShown(Portrait);
            storm.Sheet = (storm.Sheet + 1) % ((storm.Choices.Count + shown - 1) / shown);
            stormFocus = -1;
        }

        // Turns to the next page of whatever is being read.
        void StormTurn()
        {
            if (storm.Truth)
            {
                var text = Portrait ? new Vector2(350, 330) : new Vector2(376, 406);
                if (storm.Leaf < StormPages(storm.Lines, text.x, text.y - 90).Count - 1) storm.Leaf++;
                else storm.Truth = false;
            }
            else if (stormUnread > 0) storm.Read = stormUnread;
            else if (storm.Ended)
            {
                storm.Truth = true;
                storm.Leaf = 0;
            }
        }

        void StormAgain()
        {
            if (!confirm) { confirm = true; return; }
            confirm = false;
            storm = storm.Restart(WatchSeed());
            stormFocus = -1;
        }

        void StormBack()
        {
            if (storm.Book) storm.Book = false;
            else if (storm.Truth) storm.Truth = false;
            else Pause();
        }

        void StormKeys()
        {
            bool Hit(KeyCode key) => Input.GetKeyDown(key);
            bool enter = Hit(KeyCode.Return) || Hit(KeyCode.E);
            if (Controls.Paused)
            {
                if (Hit(KeyCode.R)) Restart();
                else if (!confirm && Hit(KeyCode.L)) StormPreference(true);
                else if (!confirm && Hit(KeyCode.V)) StormPreference(false);
                return;
            }
            if (Hit(KeyCode.C))
            {
                if (storm.Book) storm.Book = false;
                else OpenStormBook(null);
                return;
            }
            bool left = Hit(KeyCode.LeftArrow) || Hit(KeyCode.A), right = Hit(KeyCode.RightArrow) || Hit(KeyCode.D);
            bool up = Hit(KeyCode.UpArrow) || Hit(KeyCode.W), down = Hit(KeyCode.DownArrow) || Hit(KeyCode.S);
            if (storm.Book)
            {
                if (left || right) StormLeaf(right ? 1 : -1);
                else if (up || down || Hit(KeyCode.Tab))
                {
                    int at = (Array.IndexOf(StormCrew, storm.Subject) + 1 + (up ? 7 : 1)) % 8;
                    OpenStormBook(at == 0 ? null : StormCrew[at - 1]);
                }
                return;
            }
            if (storm.Truth || stormUnread > 0 || storm.Ended)
            {
                if (storm.Ended && !storm.Truth && stormUnread <= 0 && Hit(KeyCode.R)) StormAgain();
                else if (enter || right) StormTurn();
                return;
            }
            bool rota = storm.Rota.Count > 0;
            int step = rota ? 4 : stormGrid ? 2 : 1;
            int rooms = !rota && storm.View.Part != StormPart.Ice &&
                (storm.Find("GO:rec_room") != null || storm.Find("GO:mess_hall") != null) ? StormRooms.Length : 0;
            int count = rota ? 24 : storm.Choices.Count + rooms;
            int move = Hit(KeyCode.Tab) || right ? 1 : left ? -1 : down ? step : up ? -step : 0;
            if (move != 0)
            {
                stormKeyboard = true;
                stormKeyOrigin = stormPointer;
                stormFocus = stormFocus < 0 ? 0 : (stormFocus + move + count) % count;
                if (!rota && stormFocus < storm.Choices.Count) storm.Sheet = stormFocus / StormShown(Portrait);
                return;
            }
            if (rota)
            {
                if (enter && stormFocus >= 0) StormChoose(StormJobAt(stormFocus));
                else if (enter) StormChoose("GO_OUT");
                else if (Hit(KeyCode.G)) StormChoose("GO_OUT");
                return;
            }
            if (Hit(KeyCode.N)) { if (storm.Choices.Count > StormShown(Portrait)) StormMore(); return; }
            if (enter && stormFocus < 0 && storm.Choices.Count == 1 && rooms == 0) stormFocus = 0;
            if (enter && stormFocus >= 0)
            {
                StormChoose(stormFocus < storm.Choices.Count ? storm.Choices[stormFocus].Id : "GO:" + StormRooms[stormFocus - storm.Choices.Count]);
                return;
            }
            int shown = StormShown(Portrait);
            for (int i = 0; i < shown && i < 9; i++)
                if (Hit(KeyCode.Alpha1 + i) || Hit(KeyCode.Keypad1 + i))
                {
                    int at = storm.Sheet * shown + i;
                    if (at < storm.Choices.Count) StormChoose(storm.Choices[at].Id);
                    return;
                }
        }

        string StormJobAt(int cell)
        {
            int row = 0;
            foreach (string id in StormCrew)
            {
                if (storm.Person(id).Job == "Missing") continue;
                if (row++ == cell / 4) return "ROTA:" + id + "=" + (cell % 4 + 1);
            }
            return null;
        }
    }
}
