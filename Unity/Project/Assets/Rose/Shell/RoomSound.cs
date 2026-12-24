using System;
using Rose.Presentation;
using Rose.Simulation;
using UnityEngine;

namespace Rose.Shell
{
    // One room bed, a tape transport and incident sounds. Muting drops pending
    // one-shots. Resume restores only the loops that still have a visible source.
    sealed class RoomSound : IDisposable
    {
        readonly AudioClip[] clips = new AudioClip[Enum.GetValues(typeof(Noise)).Length];
        readonly AudioSource bed, motor, effects, boots;
        bool quiet, left;

        public RoomSound(GameObject parent)
        {
            AudioSource Make(bool loop)
            {
                var channel = parent.AddComponent<AudioSource>();
                channel.playOnAwake = false;
                channel.loop = loop;
                channel.spatialBlend = 0;
                return channel;
            }
            bed = Make(true);
            motor = Make(true);
            effects = Make(false);
            boots = Make(false);
            foreach (Noise cue in Enum.GetValues(typeof(Noise)))
            {
                var data = RoomFoley.Samples(cue);
                var clip = AudioClip.Create(cue.ToString(), data.Length, 1, RoomFoley.Rate, false);
                if (!clip.SetData(data, 0)) throw new InvalidOperationException("Failed to load " + cue);
                clips[(int)cue] = clip;
            }
        }

        public bool Playing => effects.isPlaying || boots.isPlaying || bed.isPlaying || motor.isPlaying;
        public bool Motor => motor.isPlaying;
        public bool BedPlaying(Noise cue) => bed.isPlaying && bed.clip == clips[(int)cue];

        void Loop(AudioSource source, Noise cue, float offset = 0)
        {
            var clip = clips[(int)cue];
            if (source.isPlaying && source.clip == clip) return;
            source.Stop();
            source.clip = clip;
            source.time = offset;
            source.Play();
        }

        public void Set(Rehearsal room, bool paused, bool muted, bool soft, float atmosphere)
        {
            quiet = paused || muted;
            float volume = soft ? .45f : 1;
            bed.volume = motor.volume = effects.volume = boots.volume = volume;
            if (quiet)
            {
                Silence();
                return;
            }
            Loop(bed, room.Outside ? Noise.Passage : Noise.Room, atmosphere);
            if (room.Recording) Loop(motor, Noise.Reels);
            else motor.Stop();
        }

        public void Silence()
        {
            effects.Stop();
            boots.Stop();
            bed.Stop();
            motor.Stop();
        }

        public void Step()
        {
            if (quiet) return;
            left = !left;
            boots.pitch = left ? .95f : 1.04f;
            boots.PlayOneShot(clips[(int)Noise.Boots], .55f);
        }

        public void Act(Rehearsal room, SceneBeat before)
        {
            if (quiet) return;
            effects.Stop();
            void Play(Noise cue, float gain = 1) => effects.PlayOneShot(clips[(int)cue], gain);
            switch (room.Beat)
            {
                case SceneBeat.Cover:
                    if (room.Speaker == Source.Recorder) Play(Noise.Cover);
                    break;
                case SceneBeat.Quiet:
                    Play(Noise.Start);
                    Play(Noise.Cough);
                    break;
                case SceneBeat.Switch:
                    if (!room.Recording) Play(Noise.Stop);
                    Play(Noise.Switch);
                    break;
                case SceneBeat.Check:
                    if (before == SceneBeat.Favor) Play(Noise.Switch);
                    break;
                case SceneBeat.Confidence: Play(Noise.Stop); break;
                case SceneBeat.Buzz: Play(Noise.Call); break;
                case SceneBeat.Question:
                    if (before == SceneBeat.Buzz) Play(Noise.PickUp);
                    break;
                case SceneBeat.Cue: Play(Noise.Connect); break;
                case SceneBeat.Answer:
                    if (room.Playback)
                    {
                        Play(Noise.Start, .55f);
                        Play(Noise.Switch, .78f);
                        Play(Noise.Echo);
                    }
                    else Play(Noise.Connect);
                    break;
                case SceneBeat.Door: Play(Noise.HangUp); break;
                case SceneBeat.Passage: Play(Noise.Hinge); break;
                case SceneBeat.Return: Play(Noise.Return); break;
                case SceneBeat.Offering: Play(Noise.Retry); break;
                case SceneBeat.Glove: Play(Noise.Glove); break;
                case SceneBeat.Last:
                    Play(room.TurnAway ? Noise.Rewind : room.Signed ? Noise.Tag : Noise.Glove);
                    break;
            }
        }

        public void Dispose()
        {
            foreach (var clip in clips) if (clip) UnityEngine.Object.Destroy(clip);
        }
    }
}
