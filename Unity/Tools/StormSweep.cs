using System;
using System.Collections.Generic;
using System.Linq;
using Rose.Public;
using Rose.Simulation;

// Only the input stream varies. Every run starts with the same story.
static class StormSweep
{
    const int Runs = 768;
    const int Limit = 1000;

    static StormOffer Pick(StormView page, Random input, string undo)
    {
        var options = page.Offers;
        if (undo != null && input.Next(2) == 0)
        {
            var reverse = options.FirstOrDefault(o => o.Id == undo);
            if (reverse != null) return reverse;
        }

        // Mix aimless clicks with attempts to get off the current page.
        // A rota can be rearranged indefinitely, even after everyone has a job.
        if (input.Next(3) != 0)
        {
            var depart = options.FirstOrDefault(o => o.Id == "GO_OUT");
            if (depart != null) return depart;
            var unassigned = options.Where(o => o.Kind == StormKind.Rota &&
                page.Crew.Any(c => c.Id == o.Target && c.Job == "No job yet")).ToArray();
            if (unassigned.Length > 0) return unassigned[input.Next(unassigned.Length)];
            var local = options.Where(o => o.Kind != StormKind.Go).ToArray();
            if (local.Length > 0) return local[input.Next(local.Length)];
        }
        return options[input.Next(options.Count)];
    }

    static bool Same<T, U>(IEnumerable<T> left, IEnumerable<T> right, Func<T, U> fields) =>
        left.Select(fields).SequenceEqual(right.Select(fields));

    static bool SamePage(StormView a, StormView b) =>
        a.Part == b.Part && a.Place == b.Place && a.Talking == b.Talking && a.Clock == b.Clock &&
        a.Goal == b.Goal && a.Dark == b.Dark && a.BagRoom == b.BagRoom &&
        a.Hours == b.Hours && a.Warmth == b.Warmth && a.Water == b.Water && a.Food == b.Food &&
        a.Kits == b.Kits && a.Parts == b.Parts && a.Fuel == b.Fuel && a.Bag.SequenceEqual(b.Bag) &&
        Same(a.Offers, b.Offers, o => (o.Id, o.Kind, o.Label, o.Target, o.Cost, o.Hint)) &&
        Same(a.Lines, b.Lines, l => (l.Speaker, l.Text, l.StartsExchange)) &&
        Same(a.Notes, b.Notes, n => (n.Subject, n.Heading, n.Text)) &&
        Same(a.Crew, b.Crew, c => (c.Id, c.Place, c.Condition, c.Job, c.Mood, c.Alive, c.Here));

    public static void Run()
    {
        int actions = 0, longest = 0, reversals = 0, changes = 0, reopens = 0, repeats = 0;
        int weather = 0, stayed = 0, rethink = 0, repack = 0;
        for (int seed = 1; seed <= Runs; seed++)
        {
            var game = new StormSession(0);
            var input = new Random(seed);
            int reopenAt = input.Next(1, 20), turn = 0;
            string undo = null;
            bool noon = false, count = false;
            void Check(bool ok, string why)
            {
                if (!ok) throw new InvalidOperationException($"Storm input {seed}, action {turn}, {game.View().Part} / {game.View().Place} — {why}");
            }

            while (!game.Ended)
            {
                var view = game.View();
                Check(turn < Limit && view.Offers.Count > 0, "no progress");
                Check(game.Truth().Count == 0, "early reveal");
                Check(game.Read().Actions.SequenceEqual(view.Offers.Select(o => o.Id)), "stale actions");
                if (view.Part == StormPart.Count) count = true;
                if (view.Place == "weather")
                    Check(view.Offers.Any(o => o.Id == "WEATHER:home" && o.Cost <= view.Warmth), "stranded");

                var choice = Pick(view, input, undo);
                if (choice.Id == undo) reversals++;
                if (choice.Kind == StormKind.Rota && view.Crew.Any(c => c.Id == choice.Target && c.Job != "No job yet")) changes++;
                if (choice.Id == "DEPART") weather++;
                if (choice.Id == "STAY") stayed++;
                if (choice.Id == "RETHINK") rethink++;
                if (view.Place == "weather" && choice.Id.StartsWith("DROP:")) repack++;
                undo = choice.Id.StartsWith("GO:") ? "GO:" + view.Place :
                    choice.Id.StartsWith("TAKE:") ? "DROP:" + choice.Id.Substring(5) : null;
                var command = game.Prepare(choice.Id);
                Check(game.TrySubmit(command, out _), "rejected " + choice.Id);
                turn++;
                Check(game.Tick == turn && game.NextSequence == turn, "unexpected jump or reset");
                if (choice.Id.StartsWith("GO:"))
                    Check(game.View().Place == choice.Target && game.View().Hours == view.Hours, "travel spent daylight");

                bool newDay = !noon && game.View().Part == StormPart.Thaw;
                if (newDay) noon = true;
                bool reopen = turn == reopenAt || newDay;
                if (!reopen && input.Next(8) != 0) continue;
                // Reread, resume and double-submit the previous command. A second
                // click must not advance a scene, spend supplies or change the save.
                string save = game.Save();
                var page = game.View();
                if (reopen)
                {
                    game = StormSession.Resume(save);
                    Check(SamePage(page, game.View()), "changed page on resume");
                    reopens++;
                }
                Check(!game.TrySubmit(command, out _) && game.Tick == turn && game.Save() == save &&
                    SamePage(page, game.View()), "repeated input changed the watch");
                repeats++;
            }
            Check(noon && count && game.Truth().Count > 0, "skipped a day or missed the ending");
            actions += turn;
            longest = Math.Max(longest, turn);
        }
        if (reversals < Runs || changes < Runs || reopens < Runs || weather == 0 || stayed == 0 ||
            weather + stayed != Runs || repack == 0 || rethink == 0)
            throw new InvalidOperationException("Missing distracted input or night coverage");
        Console.WriteLine($"PASS Storm distracted runs={Runs} actions={actions} longest={longest} reopens={reopens} " +
            $"stale={repeats} reversals={reversals} reassignments={changes} weather={weather} stayed={stayed} " +
            $"rethink={rethink} repack={repack}");
    }
}
