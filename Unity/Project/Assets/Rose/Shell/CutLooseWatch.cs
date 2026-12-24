using System;
using System.Linq;
using Rose.Presentation;
using Rose.Public;
using Rose.Simulation;

namespace Rose.Shell
{
    sealed partial class LiveWatch
    {
        public const int Crises = 4;
        public int Crisis { get; private set; }
        public bool CutLoose => Crisis > 0;
        public CutLooseScene Ropes { get; private set; }
        public bool Facing { get; private set; }
        LiveWatch[] otherShifts;

        // Join a real living watch mid-crisis. There are no backstage commands,
        // forecasts or preset results. A changed opening fails closed.
        public static LiveWatch CutLooseCase(int number = 1)
        {
            if (number < 1 || number > Crises) throw new ArgumentOutOfRangeException(nameof(number));
            var engine = ClassicSession.WithLivingCrew(number == 1 ? 12743u : number == 2 ? 4287u :
                number == 3 ? 4958u : 5293u);
            ISession session = engine;
            string id = number == 1 ? "palmer" : number == 2 ? "garry" : "norris";

            void Do(string offer)
            {
                if (!session.Read().Actions.Contains(offer) || !session.TrySubmit(engine.Prepare(offer),out _))
                    throw new InvalidOperationException("Cut Loose opening no longer available.");
            }
            void Wait(int turns) { for (int i=0; i<turns; i++) Do("WAIT"); }

            if (number == 1 || number == 3)
            {
                Do("MOVE:S");
                Do("VENT_MOVE:v_ce_in");
                Do("VENT_MOVE:v_ce");
                if (number == 1) Do("VENT_MOVE:v_ce");
                Do("VENT_MOVE:v_se");
                Wait(number == 1 ? 3 : 16);
                Do("ACCUSE:"+id);
                Wait(number == 1 ? 1 : 4);
            }
            else
            {
                if (number == 4)
                {
                    Do("MOVE:S");
                    Do("VENT_MOVE:v_ce_in");
                    Do("VENT_MOVE:v_ne_in");
                    Do("CALL_RESCUE");
                    Do("VENT_MOVE:v_ce_in");
                    for (int i=0; i<3; i++) Do("VENT_MOVE:v_cc");
                }
                Wait(number == 2 ? 17 : 7);
                Do("ACCUSE:"+id);
                if (number == 4) Do("INTERROGATE:"+id);
                Do(number == 2 ? "BLOOD_TEST_START:fuchs" : "BLOOD_TEST_START:copper");
                for (int i=0; i<3; i++) Do("BLOOD_TEST_HEAT");
                Do("BLOOD_TEST_APPLY");
                if (number == 2) Wait(1);
            }

            var watch = new LiveWatch(engine,null) { Crisis = number };
            if (!watch.Face(id)) throw new InvalidOperationException("Cut Loose subject is no longer within reach.");
            return watch;
        }

        // Passing between short guest watches does not replace a profile.
        // Restart only the current shift, leaving the other decisions intact.
        public LiveWatch ChangeCrisis(bool restart)
        {
            if (!CutLoose || Deciding || Calling || Advancing) return this;
            var others = otherShifts ?? new LiveWatch[Crises];
            int next = restart ? Crisis-1 : Crisis%Crises;
            var destination = others[next] ?? CutLooseCase(next+1);
            others[next] = null;
            if (!restart) others[Crisis-1] = this;
            destination.otherShifts = others;
            otherShifts = null;
            return destination;
        }

        public bool Face(string subject)
        {
            if (!Living || Advancing || Calling || Deciding) return false;
            var scene = CutLooseScene.Open(Frame,subject);
            if (scene == null) return false;
            Ropes = scene;
            ShowRopes();
            return true;
        }

        void ShowRopes()
        {
            // Returning from a report dismisses its overlay and any preview.
            // The original reports and the player's walking plan stay intact.
            LeaveEncounter();
            Investigation.Select(Ropes.Subject);
            Facing = true;
        }

        public void LeaveRopes()
        {
            Facing = false;
            Investigating = Frame.Actions.Count != 0;
            if (Ropes != null) Investigation.Select(Ropes.Subject);
            if (!CutLoose) Ropes = null;
        }

        public void Revisit()
        {
            if (CutLoose && Ropes != null && !Advancing && !Deciding && !Calling) ShowRopes();
        }

        // The longer wait is opt-in and only in the temporary cases. A
        // change in sight, a new offer or a report returns control at once.
        public bool CanStandBy => CutLoose && Facing && !Deciding && !SampleInProgress &&
            Ropes.Threat == null && !Ropes.Cold && Map.Offer("WAIT") >= 0;

        public void StandBy()
        {
            for (int i=0; i<3 && CanStandBy; i++)
            {
                var before = Frame;
                if (!Submit(Map.Offer("WAIT")) || before.Events.Count != Frame.Events.Count ||
                    !before.Actions.SequenceEqual(Frame.Actions) || !before.Objects.SequenceEqual(Frame.Objects)) break;
            }
        }
    }
}
