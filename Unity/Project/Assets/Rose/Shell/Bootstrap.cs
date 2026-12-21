using System;
using System.Collections;
using Rose.Presentation;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    public sealed class Bootstrap : MonoBehaviour
    {
        public Controls Controls { get; } = new Controls();
        Rehearsal room;
        Transform mac,hand;
        Camera lens;
        AudioSource sound;
        int pending=-1;
        float clock;
        bool smoke, muted, confirm, protectedSave;
        const string Save="rec1";

        void Awake()
        {
            smoke=Array.IndexOf(Environment.GetCommandLineArgs(),"-roseSmoke")>=0;
            try { room=new Rehearsal(smoke?"R1":PlayerPrefs.GetString(Save,"R1")); }
            catch(FormatException) { room=new Rehearsal(); protectedSave=true; }
            muted=PlayerPrefs.GetInt("silent")==1;
            mac=GameObject.Find("Mac").transform;
            hand=GameObject.Find("Norris").transform.Find("Right");
            lens=GetComponent<Camera>();
            sound=gameObject.AddComponent<AudioSource>();
            sound.clip=AudioClip.Create("Click",4400,1,44000,false);
            var samples=new float[4400];
            for(int i=0;i<samples.Length;i++) samples[i]=.15f*Mathf.Sin(i*.09f)*Mathf.Exp(-i*.001f);
            sound.clip.SetData(samples,0);
        }

        void Pause()
        {
            pending=-1;
            sound.Stop();
            Controls.Suspend();
            Persist();
        }
        void Persist()
        {
            if(smoke || Application.isEditor || protectedSave) return;
            PlayerPrefs.SetString(Save,room.History);
            PlayerPrefs.SetInt("silent",muted?1:0);
            PlayerPrefs.Save();
        }
        void OnApplicationQuit() => Persist();
        void OnApplicationFocus(bool focus) { if(!focus && !smoke) Pause(); }
        void OnApplicationPause(bool paused) { if(paused && !smoke) Pause(); }
        void Toggle()
        {
            if(Controls.Paused) { Controls.ResumeExplicitly(); confirm=false; }
            else Pause();
        }
        void Restart()
        {
            if(confirm) { room=new Rehearsal(); protectedSave=false; Persist(); Toggle(); }
            else confirm=true;
        }
        void SelectAction(int i)
        {
            if(i>=0 && i<room.Offers.Length) pending=i;
        }
        void Tick(int direction)
        {
            if(direction!=0) pending=-1;
            if(pending>=0) direction=Math.Sign(room.Targets[pending]-room.X);
            if(direction!=0) room.Step(direction<0?8:9);
            else if(pending>=0)
            {
                room.Step(pending);
                pending=-1;
                Persist();
                if(!muted)
                {
                    sound.pitch=room.Ring?2:room.Flash?.6f:1;
                    sound.Play();
                }
            }
        }
        void Update()
        {
            lens.orthographicSize=Mathf.Max(5,5.4f/lens.aspect);
            lens.transform.position=-lens.transform.forward*14+ lens.transform.up*(1.15f-lens.orthographicSize*.12f);
            if(Input.GetKeyDown(KeyCode.Escape)||Input.GetKeyDown(KeyCode.Space)) Toggle();
            if(Controls.Paused)
            {
                if(Input.GetKeyDown(KeyCode.R)) Restart();
                return;
            }
            if(Input.GetKeyDown(KeyCode.E)) SelectAction(0);
            for(int i=0;i<3;i++) if(Input.GetKeyDown(KeyCode.Alpha1+i)) SelectAction(i);
            clock+=Time.deltaTime;
            while(clock>=.1f)
            {
                clock-=.1f;
                Tick(Input.GetKey(KeyCode.A)||Input.GetKey(KeyCode.LeftArrow)?-1:
                    Input.GetKey(KeyCode.D)||Input.GetKey(KeyCode.RightArrow)?1:0);
            }
            if(Input.GetKeyDown(KeyCode.M)) { muted=!muted; sound.Stop(); Persist(); }
            mac.position=Vector3.MoveTowards(mac.position,new Vector3(room.X*.22f,.12f,-1.75f),Time.deltaTime*3);
            hand.gameObject.SetActive(!room.Removed);
            hand.localPosition=new Vector3(room.Flash?.1f:.43f,room.Flash?1.32f:.68f,room.Flash?-.55f:-.14f);
        }

        void OnGUI()
        {
            float scale=Mathf.Min(Screen.width/640f,Screen.height/460f);
            float w=Screen.width/scale,h=Screen.height/scale;
            GUI.matrix=Matrix4x4.Scale(new Vector3(scale,scale,1));
            void Panel(float y,float height)
            {
                GUI.color=new Color(.045f,.075f,.11f,.99f);
                GUI.DrawTexture(new Rect(0,y,w,height),Texture2D.whiteTexture);
                GUI.color=Color.white;
            }
            var label=new GUIStyle(GUI.skin.label){fontSize=19,alignment=TextAnchor.MiddleCenter,wordWrap=true};
            label.normal.textColor=new Color(1,.87f,.65f);
            var button=new GUIStyle(GUI.skin.button){fontSize=17,wordWrap=true};
            if(room.Outside || Controls.Paused) Panel(0,h);
            Panel(0,44);
            GUI.Label(new Rect(4,0,w-224,44),protectedSave?"SAVE INCOMPATIBLE   /   Guest":room.Outside?"31    /    PASSAGE":"31    /    REC ROOM     "+(room.Recording?"REC":room.Ring?"CALL":""),label);
            if(GUI.Button(new Rect(w-214,4,100,36),muted?"Muted":"Sound",button))
            { muted=!muted; sound.Stop(); Persist(); }
            if(GUI.Button(new Rect(w-110,4,106,36),Controls.Paused?"Resume":"Pause",button)) Toggle();
            if(Controls.Paused)
            {
                GUI.Label(new Rect(0,h/2-110,w,90),"THE SICK ROSE    /    One minute of Antarctica\nA / D   Walk      1 - 3   Choose      Space   Resume",label);
                if(GUI.Button(new Rect(w/2-130,h/2,260,52),confirm?"Erase and restart?":"New take   [R]",button))
                {
                    Restart();
                }
                return;
            }
            Panel(h-136,136);
            GUI.Label(new Rect(16,h-135,w-32,76),room.Caption,label);
            int n=room.Offers.Length;
            if(n==0) GUI.Label(new Rect(0,h-58,w,48),"END OF TAKE    /    Pause to replay",label);
            for(int i=0;i<n;i++)
            {
                float width=(w-20)/n;
                if(GUI.Button(new Rect(12+i*width,h-58,width-5,49),pending==i?"Walking...":(i+1)+"   "+room.Offers[i],button)) SelectAction(i);
            }
        }

        IEnumerator Start()
        {
            if(!smoke) yield break;
            Application.runInBackground=true;
            while(!UnityEngine.Rendering.SplashScreen.isFinished) yield return null;
            yield return new WaitForSecondsRealtime(2);
            yield return new WaitForSecondsRealtime(4);
            yield return new WaitForEndOfFrame();
            if(!lens.orthographic || !UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline ||
                SystemInfo.graphicsDeviceType==UnityEngine.Rendering.GraphicsDeviceType.Null) { Application.Quit(1); yield break; }
            var shot=ScreenCapture.CaptureScreenshotAsTexture();
            System.IO.File.WriteAllBytes(Application.dataPath+"/../room.png",shot.EncodeToPNG());
            foreach(int action in new[]{0,0,0,0,0,0,0,0,0,0,0,0})
            {
                SelectAction(action);
                for(int t=0;t<40 && pending>=0;t++) Tick(0);
                yield return null;
            }
            if(room.Offers.Length!=0 || !room.Caption.Contains("Rewind")) { Application.Quit(3); yield break; }
            Debug.Log("ROSE_PLAYBACK_OK");
            room=new Rehearsal();
            sound.Stop();
            muted=true;
            foreach(int action in new[]{0,0,0,0,0,0,2,0,0,0,0,0})
            {
                SelectAction(action);
                for(int t=0;t<40 && pending>=0;t++) Tick(0);
                PlayerPrefs.SetString("smokeOnly",room.History);
                PlayerPrefs.Save();
                room=new Rehearsal(PlayerPrefs.GetString("smokeOnly"));
                PlayerPrefs.DeleteKey("smokeOnly");
                PlayerPrefs.Save();
                yield return null;
            }
            if(!room.Glove || sound.isPlaying) { Application.Quit(2); yield break; }
            Debug.Log("ROSE_ROOM_FRAME_OK "+Application.unityVersion+" muted resume glove");
            Application.Quit(0);
        }
    }
}
