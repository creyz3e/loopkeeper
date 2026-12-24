/**
 * Changes a video's pitch without touching its speed.
 *
 * Nothing is connected until the key is first changed, so videos you only watch keep
 * YouTube's own sound path. Once connected, the sound runs through one of two branches:
 * straight through (key unchanged) or through the pitch shifter.
 */
const PROCESSOR = "signalsmith-stretch";
const FADE = 0.03;

export type PitchState = "idle" | "waiting" | "on" | "failed";

export class Pitch {
  state: PitchState = "idle";
  onState: (state: PitchState) => void = () => {};

  private semitones = 0;
  private context: AudioContext | null = null;
  private shifter: AudioWorkletNode | null = null;
  private dry: GainNode | null = null;
  private wet: GainNode | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private starting: Promise<void> | null = null;
  private message = 0;

  constructor(
    readonly video: HTMLVideoElement,
    private workletUrl: string,
  ) {}

  set(semitones: number) {
    this.semitones = semitones;
    if (this.source) return this.apply();
    if (semitones !== 0) this.starting ??= this.start();
  }

  private setState(state: PitchState) {
    this.state = state;
    this.onState(state);
  }

  private async start() {
    try {
      const context = (this.context = new AudioContext({ latencyHint: "playback" }));
      // Taking over the sound while the context is asleep would mute the video, so wait.
      if (context.state !== "running") await this.untilRunning(context);

      await context.audioWorklet.addModule(this.workletUrl);
      const shifter = new AudioWorkletNode(context, PROCESSOR, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("The pitch shifter did not start")), 8000);
        shifter.port.onmessage = (event) => {
          if (event.data?.[0] !== "ready") return;
          clearTimeout(timer);
          resolve();
        };
        shifter.onprocessorerror = () => reject(new Error("The pitch shifter stopped"));
      });

      this.shifter = shifter;
      this.dry = new GainNode(context, { gain: 1 });
      this.wet = new GainNode(context, { gain: 0 });
      // Throws when another extension already controls this video's sound.
      this.source = context.createMediaElementSource(this.video);
      this.source.connect(this.dry).connect(context.destination);
      this.source.connect(shifter).connect(this.wet).connect(context.destination);
      shifter.onprocessorerror = () => {
        this.dry!.gain.value = 1;
        this.wet!.gain.value = 0;
        this.setState("failed");
      };
      // Chrome can pause the context, for example after the Mac sleeps.
      this.video.addEventListener("play", () => void context.resume());
      this.setState("on");
      this.apply();
    } catch (error) {
      console.warn("[Loopkeeper] Could not change the key:", error);
      if (!this.source) void this.context?.close().catch(() => {});
      this.setState("failed");
    }
  }

  private untilRunning(context: AudioContext): Promise<void> {
    this.setState("waiting");
    return new Promise((resolve) => {
      const wake = () => void context.resume();
      const done = () => {
        if (context.state !== "running") return;
        for (const type of ["pointerdown", "keydown"]) document.removeEventListener(type, wake, true);
        context.removeEventListener("statechange", done);
        resolve();
      };
      for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, wake, true);
      context.addEventListener("statechange", done);
      wake();
    });
  }

  private apply() {
    if (!this.context || !this.shifter || !this.dry || !this.wet || this.state === "failed") return;
    const shifted = this.semitones !== 0;
    if (shifted) this.shifter.port.postMessage([this.message++, "schedule", { active: true, semitones: this.semitones }]);
    else this.shifter.port.postMessage([this.message++, "schedule", { active: false }]);
    const now = this.context.currentTime;
    this.dry.gain.setTargetAtTime(shifted ? 0 : 1, now, FADE);
    this.wet.gain.setTargetAtTime(shifted ? 1 : 0, now, FADE);
  }
}
