import { Looper } from "./looper";
import { Panel, type Actions } from "./panel";
import { Pitch, type PitchState } from "./pitch";
import {
  MAX_SEMITONES, MAX_SPEED, MIN_SPEED, clamp, cleanSong, fitLoop, isWorthSaving, newId, nextLoopName,
  trainerSpeed, type Loop, type Song,
} from "./song";
import {
  changedSettings, changedSong, defaults, loadSettings, loadSong, removeSong, saveSettings, saveSong, type Settings,
} from "./store";

const player = () => document.querySelector<HTMLElement>("#movie_player");
const findVideo = () => document.querySelector<HTMLVideoElement>("#movie_player video.html5-main-video, #movie_player video");
const inAd = () => player()?.classList.contains("ad-showing") ?? false;
const videoId = () => (location.pathname === "/watch" ? new URLSearchParams(location.search).get("v") : null);
/** After an update, old copies of this script lose their connection to the extension. */
const alive = () => Boolean(chrome.runtime?.id);

class App {
  private settings: Settings = defaults;
  private song: Song | null = null;
  private video: HTMLVideoElement | null = null;
  private pitch: Pitch | null = null;
  private looper: Looper | null = null;
  private panel: Panel;
  private known = false;
  private markedStart: number | null = null;
  private saveTimer = 0;
  private lastSave = 0;
  private loading: string | null = null;
  private setSpeedAt = 0;
  /** The speed we last chose, or null once someone picks one in YouTube's own menu. */
  private ownSpeed: number | null = null;
  private wasAd = false;
  private lastDeleted: Loop | null = null;

  constructor() {
    this.panel = new Panel(this.actions);
  }

  async run() {
    this.settings = await loadSettings();
    document.addEventListener("yt-navigate-finish", () => void this.tick());
    document.addEventListener("keydown", this.onKey, true);
    addEventListener("pagehide", () => this.flush());
    chrome.storage.onChanged.addListener((changes) => void this.onStorage(changes));
    // YouTube rebuilds its page as you move around, so keep checking that we still fit it.
    const timer = setInterval(() => {
      if (!alive()) return this.shutDown(timer);
      void this.tick();
    }, 500);
    void this.tick();
  }

  private shutDown(timer: ReturnType<typeof setInterval>) {
    clearInterval(timer);
    document.removeEventListener("keydown", this.onKey, true);
    this.looper?.destroy();
    this.pitch?.set(0);
    this.panel.host.remove();
  }

  private async tick() {
    const id = videoId();
    const video = findVideo();
    if (!id || !video) return this.leave();
    if (video !== this.video) this.adopt(video);

    const ad = inAd();
    if (ad !== this.wasAd) {
      this.wasAd = ad;
      this.applyAll();
    }
    if (ad) return;
    if (this.song?.id !== id) {
      this.leave();
      return this.open(id, video);
    }
    // Right after an ad, the length can still be the ad's for a moment.
    if (Number.isFinite(video.duration) && Math.abs(video.duration - this.song.duration) > 0.5) {
      this.song.duration = video.duration;
      this.render();
    }

    this.fillInDetails();
    this.place();
  }

  private adopt(video: HTMLVideoElement) {
    this.looper?.destroy();
    this.video = video;
    this.pitch = new Pitch(video, chrome.runtime.getURL("pitch-worklet.js"));
    this.pitch.onState = (state) => this.onPitch(state);
    this.looper = new Looper(video);
    this.looper.onRepeat = (repeats) => {
      const song = this.song;
      if (song?.trainer.on) this.setVideoSpeed(trainerSpeed(song.trainer, repeats));
      this.render();
    };
    video.addEventListener("ratechange", this.onRate);
    video.addEventListener("timeupdate", () => this.panel.setTime(video.currentTime));
    video.addEventListener("seeked", () => this.panel.setTime(video.currentTime));
  }

  /** Switches to another video, keeping the one before it saved. */
  private async open(id: string, video: HTMLVideoElement) {
    if (this.loading === id) return;
    // The address changes before the video does, so wait for the new one to be ready.
    if (!Number.isFinite(video.duration) || video.duration <= 0 || video.readyState < 1) return;
    const loaded = document.querySelector("ytd-watch-flexy")?.getAttribute("video-id");
    if (loaded && loaded !== id) return;
    this.flush();
    this.loading = id;
    const saved = await loadSong(id);
    this.loading = null;
    if (videoId() !== id) return;
    this.known = Boolean(saved);
    // People who watch everything at 1.5x should keep their 1.5x. Only undo a speed we set ourselves.
    const now = Math.round(video.playbackRate * 100);
    this.song = saved ?? cleanSong({ id, duration: video.duration, speed: this.ownSpeed === now ? 100 : now });
    this.song.duration = video.duration;
    this.markedStart = null;
    this.lastDeleted = null;
    this.fillInDetails();
    this.applyAll();
    this.place();
    this.render();
  }

  private leave() {
    if (!this.song) return;
    this.flush();
    this.song = null;
    this.looper?.set(null, 0);
    this.pitch?.set(0);
    if (this.ownSpeed !== null) this.setVideoSpeed(100);
    this.panel.host.remove();
  }

  private fillInDetails() {
    const song = this.song;
    if (!song) return;
    const title = document.querySelector("ytd-watch-metadata h1")?.textContent?.trim();
    const channel = document.querySelector("ytd-watch-metadata ytd-channel-name a")?.textContent?.trim();
    if (title) song.title = title;
    if (channel) song.channel = channel;
  }

  private place() {
    const below = document.querySelector("#below");
    const wanted = this.settings.everywhere || this.known;
    if (!below || !wanted) return this.panel.host.remove();
    if (this.panel.host.parentElement !== below || below.firstElementChild !== this.panel.host) {
      below.prepend(this.panel.host);
      this.render();
    }
  }

  private applyAll() {
    const { song, video } = this;
    if (!song || !video) return;
    if (this.wasAd) {
      // Leave ads exactly as YouTube plays them.
      this.pitch?.set(0);
      this.looper?.set(null, 0);
      return;
    }
    this.applyKey();
    this.applyLoop();
    this.applySpeed();
  }

  private applyKey() {
    if (this.song) this.pitch?.set(this.song.semitones + this.song.cents / 100);
  }
  private applyLoop() {
    const song = this.song;
    if (song) this.looper?.set(song.loops.find((l) => l.id === song.activeLoop) ?? null, song.gap);
  }
  private applySpeed() {
    const song = this.song;
    if (!song) return;
    const training = song.trainer.on && song.activeLoop;
    this.setVideoSpeed(training ? trainerSpeed(song.trainer, this.looper?.repeats ?? 0) : song.speed);
  }

  private setVideoSpeed(percent: number) {
    if (!this.video || this.wasAd) return;
    const rate = percent / 100;
    if (Math.abs(this.video.playbackRate - rate) < 0.001) return;
    this.setSpeedAt = performance.now();
    this.ownSpeed = percent;
    this.video.preservesPitch = true;
    this.video.playbackRate = rate;
  }

  /** Someone used YouTube's own speed menu or keys: follow it, so the two never disagree. */
  private onRate = () => {
    const { song, video } = this;
    if (!song || !video || inAd() || this.wasAd) return;
    const percent = Math.round(video.playbackRate * 100);
    if (performance.now() - this.setSpeedAt < 250) return this.render();
    if (videoId() !== song.id || this.loading || (song.trainer.on && song.activeLoop)) return this.render();
    if (percent !== song.speed && percent >= MIN_SPEED && percent <= MAX_SPEED) {
      song.speed = percent;
      this.ownSpeed = null;
      // Watching something faster is no reason to add it to the song list.
      if (this.known) this.changed();
      else this.render();
    }
  };

  private onPitch(state: PitchState) {
    this.panel.setProblem(
      state === "failed"
        ? "The key can't be changed here. Another extension may be controlling this video's sound. Turn it off and reload the page."
        : state === "waiting"
          ? "Click anywhere on the page to turn on the key change."
          : "",
    );
  }

  /** Call after every change the person makes. */
  private changed() {
    this.render();
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flush(), 400);
  }

  private flush() {
    if (!this.saveTimer || !this.song || !alive()) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    const song = this.song;
    const worth = isWorthSaving(song);
    song.updatedAt = this.lastSave = Date.now();
    if (worth) void saveSong(song);
    else if (this.known) void removeSong(song.id);
    this.known = worth;
    this.render();
  }

  private async onStorage(changes: Record<string, unknown>) {
    if (changedSettings(changes)) {
      this.settings = await loadSettings();
      this.place();
      this.render();
    }
    const song = this.song;
    if (!song || !changedSong(changes, song.id) || this.saveTimer) return;
    const saved = await loadSong(song.id);
    if (saved?.updatedAt === this.lastSave) return;
    // Changed in another tab, imported, or removed from the song list.
    if (!saved && !this.known) return;
    this.known = Boolean(saved);
    this.song = saved ?? cleanSong({ ...song, semitones: 0, cents: 0, speed: 100, loops: [], notes: "", trainer: {}, updatedAt: 0 });
    this.lastSave = this.song.updatedAt;
    this.applyAll();
    this.place();
    this.render();
  }

  private render() {
    if (!this.song || !this.video) return;
    this.panel.render({
      song: this.song,
      speedNow: Math.round(this.video.playbackRate * 100),
      repeats: this.looper?.repeats ?? 0,
      markedStart: this.markedStart,
      saved: this.known,
      open: this.settings.open,
      canUndo: Boolean(this.lastDeleted),
      shortcuts: this.settings.shortcuts,
    });
    this.panel.setTime(this.video.currentTime);
  }

  private edit(change: (song: Song) => void, apply: "key" | "speed" | "loop" | "all" | "none" = "none") {
    if (!this.song) return;
    change(this.song);
    if (apply === "key" || apply === "all") this.applyKey();
    if (apply === "loop" || apply === "all") this.applyLoop();
    if (apply === "speed" || apply === "loop" || apply === "all") this.applySpeed();
    this.changed();
  }

  private addLoop(start: number, end: number) {
    this.edit((song) => {
      const loop: Loop = { id: newId(), name: nextLoopName(song.loops), ...fitLoop(start, end, song.duration) };
      song.loops.push(loop);
      song.loops.sort((a, b) => a.start - b.start);
      song.activeLoop = loop.id;
      this.markedStart = null;
      this.enterLoop(loop);
    }, "loop");
  }

  /** Jumps to the start of a loop unless the song is already inside it. */
  private enterLoop(loop: Loop) {
    if (!this.video) return;
    const t = this.video.currentTime;
    if (t < loop.start || t >= loop.end) this.video.currentTime = loop.start;
  }

  private actions: Actions = {
    toggleOpen: () => {
      this.settings = { ...this.settings, open: !this.settings.open };
      void saveSettings({ open: this.settings.open });
      this.render();
    },
    key: (step) => this.edit((s) => void (s.semitones = clamp(s.semitones + step, -MAX_SEMITONES, MAX_SEMITONES)), "key"),
    resetKey: () => this.edit((s) => void ((s.semitones = 0), (s.cents = 0)), "key"),
    cents: (cents) => this.edit((s) => void (s.cents = clamp(Math.round(cents), -50, 50)), "key"),
    speed: (percent) =>
      this.edit((s) => {
        s.speed = clamp(Math.round(percent), MIN_SPEED, MAX_SPEED);
        // Setting the speed by hand takes over from the speed trainer.
        s.trainer.on = false;
      }, "speed"),
    seek: (seconds) => {
      if (this.video) this.video.currentTime = seconds;
    },
    markStart: () => {
      const { video, song } = this;
      if (!video || !song) return;
      this.markedStart = video.currentTime;
      if (song.activeLoop) this.edit((s) => void (s.activeLoop = null), "loop");
      else this.render();
    },
    markEnd: () => {
      if (!this.video) return;
      // With no start marked, take the four seconds before now.
      const end = this.video.currentTime;
      this.addLoop(this.markedStart ?? Math.max(0, end - 4), end);
    },
    addLoop: (start, end) => this.addLoop(start, end),
    pickLoop: (id) =>
      this.edit((s) => {
        s.activeLoop = s.activeLoop === id ? null : id;
        const loop = s.loops.find((l) => l.id === s.activeLoop);
        this.markedStart = null;
        if (loop) this.enterLoop(loop);
      }, "loop"),
    toggleLoop: () => {
      const s = this.song;
      if (!s) return;
      const t = this.video?.currentTime ?? 0;
      const pick = s.activeLoop ?? s.loops.find((l) => t >= l.start && t < l.end)?.id ?? s.loops[0]?.id;
      if (pick) this.actions.pickLoop(pick);
    },
    moveLoop: (id, start, end) =>
      this.edit((s) => {
        const loop = s.loops.find((l) => l.id === id);
        if (loop) Object.assign(loop, fitLoop(start, end, s.duration));
      }, "loop"),
    renameLoop: (id, name) =>
      this.edit((s) => {
        const loop = s.loops.find((l) => l.id === id);
        if (loop) loop.name = name.trim().slice(0, 60) || nextLoopName(s.loops);
      }),
    deleteLoop: (id) =>
      this.edit((s) => {
        this.lastDeleted = s.loops.find((l) => l.id === id) ?? null;
        s.loops = s.loops.filter((l) => l.id !== id);
        if (s.activeLoop === id) s.activeLoop = null;
      }, "loop"),
    undoDelete: () => {
      const loop = this.lastDeleted;
      if (!loop) return;
      this.lastDeleted = null;
      this.edit((s) => {
        s.loops.push(loop);
        s.loops.sort((a, b) => a.start - b.start);
        s.activeLoop = loop.id;
      }, "loop");
    },
    forgetDeleted: () => {
      this.lastDeleted = null;
      this.render();
    },
    gap: (seconds) => this.edit((s) => void (s.gap = seconds), "loop"),
    trainer: (change) => {
      if (change.on) this.looper?.restart();
      this.edit((s) => void (s.trainer = cleanSong({ trainer: { ...s.trainer, ...change } }).trainer), "speed");
    },
    notes: (notes) => this.edit((s) => void (s.notes = notes.slice(0, 5000))),
  };

  private onKey = (event: KeyboardEvent) => {
    if (!this.settings.shortcuts || !this.song || !this.panel.host.isConnected || event.ctrlKey || event.metaKey) return;
    const target = event.composedPath()[0];
    if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    const a = this.actions;
    const arrow = event.code === "ArrowUp" ? 1 : event.code === "ArrowDown" ? -1 : 0;
    let run: (() => void) | undefined;
    if (event.altKey && arrow) {
      run = event.shiftKey ? () => a.speed((this.song?.speed ?? 100) + arrow * 5) : () => a.key(arrow);
    } else if (event.shiftKey && !event.altKey && !event.repeat) {
      run = { a: a.markStart, b: a.markEnd, l: a.toggleLoop }[event.key.toLowerCase()];
    }
    if (!run) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    run();
  };
}

void new App().run();
