using System;
using Rose.Tests;

static class Standalone
{
    static void Main()
    {
        foreach (Action check in new Action[] {
            Checks.Input, Checks.Audio, Checks.Presentation, Checks.Topics, Checks.Save })
        {
            check();
            Console.WriteLine("PASS " + check.Method.Name);
        }
    }
}
