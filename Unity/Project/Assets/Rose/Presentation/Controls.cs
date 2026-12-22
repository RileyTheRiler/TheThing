using System;
using System.Collections.Generic;

namespace Rose.Presentation
{
    public enum Intent { North, West, South, East, Interact, Pause, Notebook, Back, Destination, Steer, Stop }

    public sealed class Controls
    {
        readonly Dictionary<string, Intent> bindings = new Dictionary<string, Intent>
            (StringComparer.OrdinalIgnoreCase)
        {
            ["W"] = Intent.North, ["A"] = Intent.West, ["S"] = Intent.South, ["D"] = Intent.East,
            ["E"] = Intent.Interact, ["Space"] = Intent.Pause, ["J"] = Intent.Notebook,
            ["Esc"] = Intent.Back, ["Click"] = Intent.Destination, ["Tap"] = Intent.Destination,
            ["Drag"] = Intent.Steer, ["Release"] = Intent.Stop
        };
        public bool Paused { get; private set; }
        public bool Steering { get; private set; }

        public void Rebind(string from, string to)
        {
            if (string.IsNullOrWhiteSpace(to) || bindings.ContainsKey(to))
                throw new ArgumentException("Binding unavailable");
            bindings.Add(to, bindings[from]);
            bindings.Remove(from);
            Steering = false;
        }

        public Intent? Press(string input)
        {
            if (!bindings.TryGetValue(input, out var intent)) return null;
            if (intent == Intent.Pause) Suspend();
            if (Paused && intent != Intent.Back && intent != Intent.Pause) return null;
            Steering = intent == Intent.Steer;
            return intent;
        }

        public void Suspend() { Paused = true; Steering = false; }
        public void ResumeExplicitly() => Paused = false;
    }
}
