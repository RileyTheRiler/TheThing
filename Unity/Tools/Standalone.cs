using System;
using Rose.Tests;

static class Standalone
{
    static void Main()
    {
        foreach (Action check in new Action[] {
            Checks.Input, Checks.Audio, Checks.Presentation, Checks.Topics, Checks.Save, Checks.Room,
            Checks.Walk, Checks.Replies, Checks.Foley })
        {
            check();
            Console.WriteLine("PASS " + check.Method.Name);
        }
    }
}
