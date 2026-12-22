using System.Collections;
using NUnit.Framework;
using Rose.Shell;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace Rose.Tests
{
    public sealed class BootstrapTests
    {
        [UnityTest]
        public IEnumerator RoomPlayer()
        {
            yield return SceneManager.LoadSceneAsync("Assets/RecRoom/Room.unity");
            yield return null;
            Assert.IsTrue(Camera.main.orthographic);
            var shell = Camera.main.GetComponent<Bootstrap>();
            shell.SendMessage("OnApplicationFocus", false);
            shell.SendMessage("OnApplicationFocus", true);
            Assert.IsTrue(shell.Controls.Paused);
            Assert.IsFalse(System.Array.Exists(Camera.main.GetComponents<AudioSource>(), source => source.isPlaying));
            shell.Controls.ResumeExplicitly();
            Assert.IsFalse(shell.Controls.Paused);
        }
    }
}
