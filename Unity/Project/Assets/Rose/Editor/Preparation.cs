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
        const string Folder = "Assets/RecRoom";
        const string ScenePath = Folder + "/Room.unity";
        const string RendererPath = Folder + "/Forward.asset";
        const string PipelinePath = Folder + "/Pipeline.asset";

        static void Check(bool success, string reason)
        {
            if (!success) throw new InvalidOperationException(reason);
        }

        static void Furnish()
        {
            var room=new GameObject("Rec Room");
            var palette=new System.Collections.Generic.Dictionary<string,Material>();
            GameObject Part(string name,string hex,float x,float y,float z,float w,float h,float d,Transform parent=null)
            {
                if(!palette.TryGetValue(hex,out var mat))
                {
                    mat=new Material(Shader.Find("Universal Render Pipeline/Lit"));
                    ColorUtility.TryParseHtmlString("#"+hex,out var color);
                    mat.color=color;
                    mat.SetFloat("_Smoothness",.14f);
                    AssetDatabase.CreateAsset(mat,Folder+"/"+hex+".mat");
                    palette.Add(hex,mat);
                }
                var obj=GameObject.CreatePrimitive(PrimitiveType.Cube);
                obj.name=name;
                obj.transform.SetParent(parent??room.transform,false);
                obj.transform.localPosition=new Vector3(x,y,z);
                obj.transform.localScale=new Vector3(w,h,d);
                obj.GetComponent<Renderer>().sharedMaterial=mat;
                return obj;
            }
            const string ink="232433",oak="AB593A",cream="FFE1A8",blue="376373";
            for(int i=0;i<16;i++)
                Part("Boards",i%3==0?"684137":"75493C",0,0,i*.37f-2.8f,10,.12f,.36f);
            Part("Wall",blue,0,1.6f,3,10,3.2f,.15f);
            for(int i=-4;i<=4;i++) Part("Rib",ink,i,1.6f,2.88f,.055f,3.2f,.08f);
            Part("Rail",oak,0,1,2.76f,10,.18f,.18f);
            Part("Door",ink,-4,1.25f,2.67f,1.45f,2.5f,.2f);
            Part("Handle",cream,-3.5f,1,2.5f,.15f,.12f,.2f);
            Part("Window",ink,0,2,2.6f,3.3f,1.4f,.2f);
            for(int i=-1;i<=1;i++) Part("Frost","80B6CF",i,2,2.45f,.93f,1.17f,.12f);
            Part("Carpet","883C34",0,.08f,-.5f,6,.04f,4);
            foreach(int i in new[]{-1,1})
            {
                Part("Border",cream,i*2.8f,.11f,-.5f,.06f,.02f,4);
                Part("Trestle",ink,i*1.6f,.55f,0,.24f,1,1);
            }
            Part("Table",oak,0,1,0,4.4f,.18f,1.4f);
            Part("Recorder",ink,-1.3f,1.21f,0,1,.25f,.76f);
            foreach(float x in new[]{-1.52f,-1.08f}) Part("Reel",cream,x,1.35f,.07f,.32f,.04f,.32f);
            Part("Record","FF3724",-1.6f,1.36f,-.27f,.15f,.05f,.1f);
            Part("Lamp","E7A321",1.3f,1.45f,0,.58f,.72f,.55f);
            Part("Lens",cream,1.3f,1.49f,-.29f,.42f,.44f,.05f);
            Part("Test",ink,1.3f,1.85f,0,.2f,.1f,.2f);
            Part("Intercom","AFABA1",4,1.7f,2.56f,.95f,1.3f,.32f);
            for(int i=0;i<5;i++) Part("Grille",ink,4,2-i*.09f,2.37f,.55f,.04f,.06f);
            Part("Receiver",ink,4,1.34f,2.28f,.8f,.22f,.24f);
            void Crew(string name,float x,float z,string coat,string cap)
            {
                var t=new GameObject(name).transform;
                t.SetParent(room.transform);
                t.position=new Vector3(x,.12f,z);
                foreach(int i in new[]{-1,1})
                {
                    Part("Boot",ink,i*.18f,.3f,0,.29f,.6f,.44f,t);
                    Part("Sleeve",coat,i*.43f,1,0,.22f,.67f,.46f,t);
                    Part(i==1?"Right":"Left",name=="Norris"?ink:"E9A06E",i*.43f,.68f,-.14f,.22f,.25f,.28f,t);
                }
                Part("Parka",coat,0,.97f,0,.7f,.86f,.55f,t);
                Part("Zip",cream,0,.96f,-.29f,.035f,.77f,.04f,t);
                Part("Collar",cream,0,1.39f,0,.74f,.14f,.62f,t);
                Part("Face","E9A06E",0,1.71f,0,.59f,.56f,.53f,t);
                foreach(int i in new[]{-1,1}) Part("Eye",ink,i*.13f,1.75f,-.27f,.06f,.08f,.04f,t);
                Part("Cap",cap,0,2,0,.69f,.25f,.64f,t);
                if(x==0 || x>0) Part("Beard",x==0?ink:"875940",0,1.53f,-.23f,.58f,.2f,.2f,t);
                if(x==0) Part("Brim",ink,0,1.91f,0,1,.08f,.84f,t);
                if(x<0) Part("Pom",cap,0,2.2f,0,.2f,.2f,.2f,t);
            }
            Crew("Palmer",-1.45f,1.32f,"539E91","CA3435");
            Crew("Norris",1.45f,1.32f,"546497","CF983E");
            Crew("Mac",0,-1.75f,"FF6021",ink);
            var key=new GameObject("Pendant",typeof(Light)).GetComponent<Light>();
            key.transform.SetParent(room.transform);
            key.transform.position=new Vector3(0,3.6f,-1);
            key.type=LightType.Point;
            key.range=7;
            key.intensity=16;
            key.color=new Color(1,.74f,.48f);
            RenderSettings.ambientMode=AmbientMode.Flat;
            RenderSettings.ambientLight=new Color(.55f,.55f,.65f);
            var prefab=PrefabUtility.SaveAsPrefabAsset(room,Folder+"/Room.prefab");
            UnityEngine.Object.DestroyImmediate(room);
            PrefabUtility.InstantiatePrefab(prefab);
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
            AssetDatabase.CreateFolder("Assets", "RecRoom");
            System.GC.Collect();
            var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
            renderer.renderingMode = RenderingMode.Forward;
            AssetDatabase.CreateAsset(renderer, RendererPath);
            var pipeline = UniversalRenderPipelineAsset.Create(renderer);
            AssetDatabase.CreateAsset(pipeline, PipelinePath);
            GraphicsSettings.defaultRenderPipeline = pipeline;
            QualitySettings.renderPipeline = pipeline;
            PlayerSettings.companyName = "Outpost";
            PlayerSettings.productName = "The Sick Rose Field";
            PlayerSettings.resizableWindow = true;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.defaultScreenWidth = 960;
            PlayerSettings.defaultScreenHeight = 540;
            PlayerSettings.SetScriptingBackend(UnityEditor.Build.NamedBuildTarget.Standalone,
                ScriptingImplementation.Mono2x);
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var go = new GameObject("Main Camera", typeof(Camera), typeof(AudioListener), typeof(Bootstrap));
            go.tag = "MainCamera";
            go.transform.rotation = Quaternion.Euler(32, 0, 0);
            go.transform.position = -go.transform.forward * 10;
            var camera = go.GetComponent<Camera>();
            camera.orthographic = true;
            camera.orthographicSize = 5; Furnish();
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
            Check(scene.rootCount == 2 && GameObject.Find("Recorder") && GameObject.Find("Norris") && Camera.main && Camera.main.orthographic &&
                Camera.main.GetComponent<Bootstrap>() && Camera.main.GetComponent<AudioListener>(),
                "Invalid Rec Room");
            Check(PlayerSettings.productName == "The Sick Rose Field" && PlayerSettings.resizableWindow,
                "Invalid Field profile");
            foreach (var sheet in new[]{"quarters","faces","parkas","rest","north","south","stride","plant","outside"})
                Check(AssetDatabase.LoadAssetAtPath<TextAsset>("Assets/Resources/" + sheet + ".bytes"),
                    "Missing Field sheet " + sheet);
            Debug.Log("ROSE_ROOM_SCENE_OK");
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
