using System;
using System.Collections.Generic;

namespace Rose.Simulation
{
    // Authoring validation only. The caller supplies speaker and topic eligibility.
    public sealed class Topic
    {
        public readonly string Id, Speaker, CommandId, Fallback;
        public readonly IReadOnlyList<string> Choices;
        public Topic(string id, string speaker, string commandId, string fallback, params string[] choices)
        {
            Id = id;
            Speaker = speaker;
            CommandId = commandId;
            Fallback = fallback;
            Choices = Array.AsReadOnly((string[])choices.Clone());
        }
    }

    public static class Narrative
    {
        public static void Validate(string root, IEnumerable<Topic> nodes, ISet<string> speakers,
            ISet<string> commands, ISet<string> exhausted)
        {
            var graph = new Dictionary<string, Topic>(StringComparer.Ordinal);
            foreach (var node in nodes)
            {
                if (string.IsNullOrWhiteSpace(node.Id) || !commands.Contains(node.CommandId))
                    throw new ArgumentException("Missing topic or unknown command");
                graph.Add(node.Id, node);
            }
            var seen = new HashSet<string>();
            var pending = new Stack<string>();
            pending.Push(root);
            while (pending.Count > 0)
            {
                var id = pending.Pop();
                if (!seen.Add(id)) continue;
                if (!graph.TryGetValue(id, out var node))
                    throw new ArgumentException("Unknown topic " + id);
                if (node.Speaker != null && node.Fallback == null)
                    throw new ArgumentException("Missing alternative " + id);
                if (node.Fallback != null) pending.Push(node.Fallback);
                foreach (var next in node.Choices) pending.Push(next);

                var chain = new HashSet<string>();
                while (exhausted.Contains(node.Id) ||
                    (node.Speaker != null && !speakers.Contains(node.Speaker)))
                {
                    if (!chain.Add(node.Id) || node.Fallback == null ||
                        !graph.TryGetValue(node.Fallback, out node))
                        throw new ArgumentException("No usable alternative for " + id);
                }
            }
            if (seen.Count != graph.Count) throw new ArgumentException("Unreachable topic");
        }
    }
}
