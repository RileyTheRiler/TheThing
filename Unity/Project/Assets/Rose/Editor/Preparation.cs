using System;
using System.IO;
using Rose.Shell;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

namespace Rose.Editor
{
    public static class Preparation
    {
        const string Folder = "Assets/PhaseZero";
        const string ScenePath = Folder + "/Empty.unity";
        const string RendererPath = Folder + "/Forward.asset";
        const string PipelinePath = Folder + "/Pipeline.asset";

        static void Check(bool success, string reason)
        {
            if (!success) throw new InvalidOperationException(reason);
        }

        public static void Generate()
        {
            Check(Application.isBatchMode && Application.unityVersion == "6000.7.0f1", "Use pinned batch Editor");
            Check(BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Standalone, BuildTarget.StandaloneWindows64),
                "Install Windows x64 support");
            if (AssetDatabase.IsValidFolder(Folder))
            {
                Verify();
                return;
            }
            AssetDatabase.CreateFolder("Assets", "PhaseZero");
            var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
            renderer.renderingMode = RenderingMode.Forward;
            AssetDatabase.CreateAsset(renderer, RendererPath);
            var pipeline = UniversalRenderPipelineAsset.Create(renderer);
            AssetDatabase.CreateAsset(pipeline, PipelinePath);
            GraphicsSettings.defaultRenderPipeline = pipeline;
            QualitySettings.renderPipeline = pipeline;
            PlayerSettings.companyName = "Outpost";
            PlayerSettings.productName = "The Sick Rose Preparation";
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.defaultScreenWidth = 960;
            PlayerSettings.defaultScreenHeight = 540;
            PlayerSettings.SetScriptingBackend(UnityEditor.Build.NamedBuildTarget.Standalone,
                ScriptingImplementation.Mono2x);
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var go = new GameObject("Main Camera", typeof(Camera), typeof(AudioListener), typeof(Bootstrap));
            go.tag = "MainCamera";
            go.transform.rotation = Quaternion.Euler(35.26439f, 45, 0);
            go.transform.position = -go.transform.forward * 10;
            var camera = go.GetComponent<Camera>();
            camera.orthographic = true;
            camera.orthographicSize = 5;
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color32(4, 17, 12, 255);
            Check(EditorSceneManager.SaveScene(scene, ScenePath), "Cannot save scene");
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
            Verify();
        }

        public static void Verify()
        {
            var scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            var pipeline = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(PipelinePath);
            var renderer = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(RendererPath);
            Check(pipeline && GraphicsSettings.defaultRenderPipeline == pipeline &&
                GraphicsSettings.currentRenderPipeline == pipeline && renderer &&
                renderer.renderingMode == RenderingMode.Forward, "Expected URP Forward");
            var list = new SerializedObject(pipeline).FindProperty("m_RendererDataList");
            Check(list.arraySize == 1 && list.GetArrayElementAtIndex(0).objectReferenceValue == renderer,
                "Unexpected renderer binding");
            Check(scene.rootCount == 1 && Camera.main && Camera.main.orthographic &&
                Camera.main.GetComponent<Bootstrap>() && Camera.main.GetComponent<AudioListener>(),
                "Invalid empty scene");
            Debug.Log("ROSE_EMPTY_SCENE_OK");
        }

        public static void Build()
        {
            Verify();
            string output = Environment.GetEnvironmentVariable("ROSE_PLAYER");
            Check(!string.IsNullOrEmpty(output) && Path.IsPathRooted(output) &&
                !Directory.Exists(Path.GetDirectoryName(output)), "Provide a fresh output folder");
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
                locationPathName = output,
                target = BuildTarget.StandaloneWindows64,
                options = BuildOptions.StrictMode | BuildOptions.CleanBuildCache
            });
            var summary = report.summary;
            Debug.Log($"ROSE_BUILD {summary.result} {summary.platform} errors={summary.totalErrors} bytes={summary.totalSize}");
            Check(summary.result == BuildResult.Succeeded && summary.totalErrors == 0 &&
                summary.platform == BuildTarget.StandaloneWindows64 && File.Exists(output), "Build failed");
        }
    }
}
