using System;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Rose.Shell
{
    public sealed partial class Bootstrap
    {
        const string NightSlot = "palmer-night", CrewSlot = "living-watch", ClassicSlot = "classic-watch";
        // Survives the scene reload that leads back to the menu, so a player
        // launched straight into one game can still reach the others.
        static bool returning;
        MainMenu menu;
        MenuGame nightGame, crewGame, classicGame;

        void OpenMenu(string nightSlot, string crewSlot, string classicSlot)
        {
            menu = new MainMenu(NightWatch.Saved(nightSlot,WatchSeed()),
                LiveWatch.Saved(crewSlot,WatchSeed(),true),LiveWatch.Saved(classicSlot,WatchSeed()));
            var saved = menu.Night;
            nightGame = new MenuGame
            {
                Noun = "night",
                Guest = saved?.Guest == true,
                Ended = saved?.Ended == true,
                Turn = saved?.Turn ?? 0,
                Open = saved == null ? (Action)null : () => PlayNight(saved),
                Fresh = () => PlayNight(saved == null ? NightWatch.Open(nightSlot,WatchSeed()) : saved.Restart(WatchSeed()))
            };
            crewGame = Watch(menu.Crew,crewSlot,true);
            classicGame = Watch(menu.Classic,classicSlot,false);
            MenuTitle(0);

            MenuGame Watch(LiveWatch watch, string slot, bool living) => new MenuGame
            {
                Noun = "watch",
                Guest = watch?.Guest == true,
                Ended = watch?.Ended == true,
                Turn = watch?.Turn ?? 0,
                Open = watch == null ? (Action)null : () => PlayWatch(watch),
                Fresh = () => PlayWatch(watch == null ? LiveWatch.Open(slot,WatchSeed(),living) : watch.Restart(WatchSeed()))
            };
        }

        static string Progress(MenuGame game) => game.Open == null ? "New" : game.Guest ? "Guest" :
            game.Ended ? "Finished" : $"T{game.Turn:00}";

        void MenuTitle(int index) => menu.Show(MenuPage.Title,null,index,
            new MenuRow("MacReady",() => MenuHuman(0)),
            new MenuRow("Palmer",() => MenuPick(nightGame,() => MenuTitle(1))),
            new MenuRow("Rec Room  /  The tape",PlayRoom),
            new MenuRow("Settings",() => MenuSettings(0)),
            new MenuRow("Quit",Application.Quit));

        void MenuHuman(int index) => menu.Show(MenuPage.Human,
            "You know you're human. Question the crew, compare their stories and find out who isn't. "+
                "In a living crew, everyone else investigates too.",index,
            new MenuRow("Living crew  /  "+Progress(crewGame),() => MenuPick(crewGame,() => MenuHuman(0))),
            new MenuRow("Classic watch  /  "+Progress(classicGame),() => MenuPick(classicGame,() => MenuHuman(1))),
            new MenuRow("Practice case",() => PlayWatch(LiveWatch.PracticeCase())),
            new MenuRow("Short cases",MenuCases),
            new MenuRow("Back",() => MenuTitle(0)));

        void MenuCases() => menu.Show(MenuPage.Cases,
            "Five temporary situations for MacReady. Your saved watches wait for you.",0,
            new MenuRow("Cut Loose",() => PlayWatch(LiveWatch.CutLooseCase())),
            new MenuRow("Thin Ice",() => PlayWatch(LiveWatch.ThinIceCase())),
            new MenuRow("The Chair",() => PlayWatch(LiveWatch.ChairCase())),
            new MenuRow("Radio Run",() => PlayWatch(LiveWatch.RadioCase())),
            new MenuRow("Blackout",() => PlayWatch(LiveWatch.BlackoutCase())),
            new MenuRow("Back",() => MenuHuman(3)));

        // Start at once when nothing is saved. Otherwise the save comes first.
        void MenuPick(MenuGame game, Action back, int index = 0)
        {
            if (game.Open == null) { game.Fresh(); return; }
            menu.Picked = game;
            var leave = new MenuRow("Back",back);
            var fresh = new MenuRow("Start a new "+game.Noun,game.Fresh);
            if (game.Guest)
                menu.Show(MenuPage.Saved,"This save can't be opened. It may be from an earlier version. It will be left alone. "+
                    "You can play as a guest, but nothing will be saved.",0,new MenuRow("Play as a guest",game.Open),leave);
            else if (game.Ended)
                menu.Show(MenuPage.Saved,$"Your last {game.Noun} ended on turn {game.Turn}. A new one replaces it.",0,
                    fresh,new MenuRow("See how it ended",game.Open),leave);
            else if (game.Turn == 0)
                menu.Show(MenuPage.Saved,$"A new {game.Noun} is ready.",0,new MenuRow("Begin",game.Open),leave);
            else
                menu.Show(MenuPage.Saved,$"You left off on turn {game.Turn}.",index,
                    new MenuRow($"Continue  /  T{game.Turn:00}",game.Open),
                    new MenuRow(fresh.Label,() => MenuReplace(game,back)),leave);
        }

        void MenuReplace(MenuGame game, Action back) => menu.Show(MenuPage.Replace,
            $"This replaces the {game.Noun} you left on turn {game.Turn}, including its notes. Your other games stay as they are.",1,
            new MenuRow("Start a new "+game.Noun,game.Fresh,true),
            new MenuRow("Keep it",() => MenuPick(game,back,1)));

        void MenuSettings(int index)
        {
            menu.Show(MenuPage.Settings,"These apply to every game. For now, only the Rec Room has sound.",index,
                new MenuRow(large ? "Text  /  Large" : "Text  /  Standard",() => { large = !large; Changed(0); }),
                new MenuRow(reduced ? "Motion  /  Reduced" : "Motion  /  Full",() => { reduced = !reduced; Changed(1); }),
                new MenuRow(muted ? "Sound  /  Off" : "Sound  /  On",() => { muted = !muted; Changed(2); }),
                new MenuRow(soft ? "Volume  /  Low" : "Volume  /  Normal",() => { soft = !soft; Changed(3); }),
                new MenuRow("Back",() => MenuTitle(3)));

            void Changed(int row)
            {
                StoreMenuPreferences();
                MenuSettings(row);
            }
        }

        // The Night keeps its own text and motion choices once they are changed
        // there. A later change in the menu is the newer choice, so it wins.
        void StoreMenuPreferences()
        {
            if (smoke || Application.isEditor) return;
            try
            {
                StoreSharedPreferences();
                PlayerPrefs.DeleteKey(NightSlot+"-large");
                PlayerPrefs.DeleteKey(NightSlot+"-reduced");
                PlayerPrefs.Save();
            }
            catch (PlayerPrefsException)
            {
                // The choice still applies until the player closes the game.
            }
        }

        void CloseMenu()
        {
            menu = null;
            nightGame = crewGame = classicGame = null;
            Controls.ResumeExplicitly();
        }

        void PlayNight(NightWatch game)
        {
            CloseMenu();
            StartNight(game);
        }

        void PlayWatch(LiveWatch game)
        {
            CloseMenu();
            watch = game;
        }

        void PlayRoom()
        {
            CloseMenu();
            StartRoom();
        }

        // Saved games leave at once. A guest would lose its progress, so ask.
        void LeaveGame()
        {
            if (trial || confirm || menu != null) return;
            bool temporary = night != null ? night.Guest && !night.Ended :
                watch != null ? watch.Guest && !watch.Ended : protectedSave;
            if (!temporary) { ReturnToMenu(); return; }
            menu = new MainMenu();
            menu.Show(MenuPage.Leave,"This game isn't saved. Going to the menu ends it.",1,
                new MenuRow("Leave for the menu",ReturnToMenu,true),
                new MenuRow("Keep playing",() => menu = null));
        }

        // Reload the scene so nothing one side knows carries over to the other.
        void ReturnToMenu()
        {
            Persist();
            returning = true;
            SceneManager.LoadScene(gameObject.scene.buildIndex);
        }
    }
}
