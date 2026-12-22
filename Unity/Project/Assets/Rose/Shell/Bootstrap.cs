using System;
using System.Collections;
using Rose.Presentation;
using UnityEngine;

namespace Rose.Shell
{
    [RequireComponent(typeof(Camera))]
    public sealed class Bootstrap : MonoBehaviour
    {
        public Controls Controls { get; } = new Controls();
        ScreenOrientation orientation;

        void OnApplicationFocus(bool focused) { if (!focused) Controls.Suspend(); }
        void OnApplicationPause(bool paused) { if (paused) Controls.Suspend(); }
        void Update()
        {
            if (orientation == Screen.orientation) return;
            orientation = Screen.orientation;
            Controls.Suspend();
        }

        IEnumerator Start()
        {
            orientation = Screen.orientation;
            if (Application.isEditor || Array.IndexOf(Environment.GetCommandLineArgs(), "-roseSmoke") < 0)
            {
                gameObject.AddComponent<Opening>();
                yield break;
            }
            yield return null;
            yield return new WaitForEndOfFrame();
            var camera = GetComponent<Camera>();
            if (!camera.orthographic || !camera.isActiveAndEnabled ||
                UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline == null ||
                SystemInfo.graphicsDeviceType == UnityEngine.Rendering.GraphicsDeviceType.Null)
            {
                Application.Quit(1);
                yield break;
            }
            Debug.Log("ROSE_EMPTY_FRAME_OK " + Application.unityVersion + " " + SystemInfo.graphicsDeviceType);
            Application.Quit(0);
        }
    }
}
