using System;
using Rose.Tests;

public static class Standalone
{
    public static void Main()
    {
        foreach (Action check in new Action[] {
            Checks.Input, Checks.Audio, Checks.Presentation, Checks.Topics, Checks.Save, Checks.Room,
            Checks.Walk, Checks.Replies, Checks.Foley, Checks.ClassicSession, Checks.StationReports,
            Checks.StormChapter })
        {
            check();
            Console.WriteLine("PASS " + check.Method.Name);
        }
        StormSweep.Run();
    }
}
