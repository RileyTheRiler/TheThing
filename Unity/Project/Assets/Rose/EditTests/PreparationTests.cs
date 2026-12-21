using NUnit.Framework;

namespace Rose.Tests
{
    public sealed class PreparationTests
    {
        [Test] public void Input() => Checks.Input();
        [Test] public void Audio() => Checks.Audio();
        [Test] public void Presentation() => Checks.Presentation();
        [Test] public void Topics() => Checks.Topics();
        [Test] public void Save() => Checks.Save();
        [Test] public void Room() => Checks.Room();
        [Test] public void RoomScene() => Rose.Editor.Preparation.Verify();
    }
}
