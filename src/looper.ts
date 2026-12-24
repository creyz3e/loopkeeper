import type { Loop } from "./song";

/** Repeats one part of a video. Knows nothing about the page or the panel. */
export class Looper {
  repeats = 0;
  onRepeat: (repeats: number) => void = () => {};

  private loop: Loop | null = null;
  private gap = 0;
  private timer = 0;
  private resting = 0;
  private stopped = false;

  constructor(private video: HTMLVideoElement) {
    for (const type of ["timeupdate", "seeked", "play", "ratechange"]) video.addEventListener(type, this.check);
  }

  destroy() {
    this.stopped = true;
    this.set(null, 0);
    for (const type of ["timeupdate", "seeked", "play", "ratechange"]) this.video.removeEventListener(type, this.check);
  }

  set(loop: Loop | null, gap: number) {
    if (loop?.id !== this.loop?.id) {
      this.repeats = 0;
      this.cancelRest(true);
    }
    this.loop = loop;
    this.gap = gap;
    this.check();
  }

  /** Counts repeats from zero again. */
  restart() {
    this.repeats = 0;
  }

  /** timeupdate only fires about four times a second, so the last stretch runs on a timer. */
  private check = () => {
    clearTimeout(this.timer);
    const { video, loop } = this;
    if (!loop || this.stopped || this.resting || video.seeking) return;
    // A loop that reaches the very end would trigger YouTube's "up next".
    const end = Math.min(loop.end, video.duration - 0.15);
    const left = end - video.currentTime;
    if (left <= 0.012) return this.repeat();
    if (video.paused) return;
    const wait = (left / video.playbackRate) * 1000;
    if (wait < 400) this.timer = window.setTimeout(this.check, Math.max(4, wait - 4));
  };

  private repeat() {
    const { video, loop } = this;
    if (!loop) return;
    const wasPlaying = !video.paused;
    video.currentTime = loop.start;
    if (!wasPlaying) return;
    this.repeats++;
    this.onRepeat(this.repeats);
    if (this.gap > 0) {
      video.pause();
      this.resting = window.setTimeout(() => {
        this.resting = 0;
        if (!this.stopped) void video.play().catch(() => {});
      }, this.gap * 1000);
      // Pressing play during the rest skips it.
      video.addEventListener("play", this.skipRest, { once: true });
    }
  }

  private skipRest = () => this.cancelRest(false);

  private cancelRest(resume: boolean) {
    if (!this.resting) return;
    clearTimeout(this.resting);
    this.resting = 0;
    this.video.removeEventListener("play", this.skipRest);
    if (resume && !this.stopped) void this.video.play().catch(() => {});
  }
}
