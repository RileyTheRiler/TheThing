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
        [Test] public void Walk() => Checks.Walk();
        [Test] public void Replies() => Checks.Replies();
        [Test] public void Foley() => Checks.Foley();
        [Test] public void ClassicSession() => Checks.ClassicSession();
        [Test] public void StationReports() => Checks.StationReports();
        [Test] public void StormChapter() => Checks.StormChapter();
        [Test] public void RoomScene() => Rose.Editor.Preparation.Verify();
    }
}
