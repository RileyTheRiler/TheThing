using System;
using System.Collections.Generic;

namespace Rose.Shell
{
    enum MenuPage { Title, Human, Cases, Saved, Replace, Settings, Leave }

    readonly struct MenuRow
    {
        public readonly string Label;
        public readonly Action Run;
        public readonly bool Warning;
        public MenuRow(string label, Action run, bool warning = false)
        {
            Label = label;
            Run = run;
            Warning = warning;
        }
    }

    // One of the three games with its own save. Null means nothing is saved.
    sealed class MenuGame
    {
        public string Noun;
        public bool Guest, Ended;
        public long Turn;
        // Open resumes the save (or the guest that protects it). Fresh starts over.
        public Action Open, Fresh;
    }

    // Reading the menu never creates, replaces or advances a save.
    sealed class MainMenu
    {
        public NightWatch Night { get; }
        public LiveWatch Crew { get; }
        public LiveWatch Classic { get; }
        public MenuPage Page { get; private set; }
        public string Text { get; private set; }
        public IReadOnlyList<MenuRow> Rows { get; private set; }
        public int Index { get; private set; }
        public MenuGame Picked { get; set; }

        public MainMenu(NightWatch night = null, LiveWatch crew = null, LiveWatch classic = null)
        {
            Night = night;
            Crew = crew;
            Classic = classic;
        }

        public void Show(MenuPage page, string text, int index, params MenuRow[] rows)
        {
            Page = page;
            Text = text;
            Rows = rows;
            Index = index;
        }

        public void Cycle(int delta) => Index = (Index+Rows.Count+delta)%Rows.Count;

        public void Choose(int index)
        {
            if (index < 0 || index >= Rows.Count) return;
            Index = index;
            Rows[index].Run();
        }
    }
}
