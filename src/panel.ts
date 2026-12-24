import css from "./panel.css";
import { GAPS, MAX_SEMITONES, MAX_SPEED, MIN_LOOP, MIN_SPEED, clamp, signed, type Song, type Trainer } from "./song";
import { formatTime, parseTime } from "./time";

export interface Actions {
  toggleOpen(): void;
  key(step: number): void;
  resetKey(): void;
  cents(cents: number): void;
  speed(percent: number): void;
  seek(seconds: number): void;
  markStart(): void;
  markEnd(): void;
  addLoop(start: number, end: number): void;
  pickLoop(id: string): void;
  toggleLoop(): void;
  moveLoop(id: string, start: number, end: number): void;
  renameLoop(id: string, name: string): void;
  deleteLoop(id: string): void;
  undoDelete(): void;
  forgetDeleted(): void;
  gap(seconds: number): void;
  trainer(change: Partial<Trainer>): void;
  notes(notes: string): void;
}

export interface View {
  song: Song;
  speedNow: number;
  repeats: number;
  markedStart: number | null;
  saved: boolean;
  open: boolean;
  canUndo: boolean;
  shortcuts: boolean;
}

/** The repeat sign from sheet music. */
const REPEAT = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="9" r="2"/><circle cx="6" cy="15" r="2"/><rect x="11" y="4" width="1.8" height="16"/><rect x="15" y="4" width="4.5" height="16"/></svg>`;
const CHEVRON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const ALT = /Mac/.test(navigator.platform) ? "Option" : "Alt";

const TEMPLATE = `
<section class="bar" aria-label="Loopkeeper practice tools">
  <div class="top">
    <span class="logo" title="Loopkeeper">${REPEAT}</span>
    <div class="group" role="group" aria-label="Key">
      <span class="label">Key</span>
      <button class="step" data-do="key-down" aria-label="Lower the key by one semitone">\u2212</button>
      <button class="value" data-do="key-reset" data-id="key"></button>
      <button class="step" data-do="key-up" aria-label="Raise the key by one semitone">+</button>
    </div>
    <div class="group speed" role="group" aria-label="Speed">
      <span class="label">Speed</span>
      <button class="step" data-do="speed-down" aria-label="Slow down by 5 percent">\u2212</button>
      <button class="value" data-do="speed-reset" data-id="speed"></button>
      <button class="step" data-do="speed-up" aria-label="Speed up by 5 percent">+</button>
      <input type="range" data-id="speed-range" min="${MIN_SPEED}" max="150" step="5" aria-label="Speed in percent">
    </div>
    <button class="pill" data-do="toggle-loop" data-id="loop-toggle"></button>
    <button class="more" data-do="toggle-open" data-id="more"><span></span>${CHEVRON}</button>
  </div>
  <p class="problem" role="status" data-id="problem" hidden></p>
  <div class="body" data-id="body">
    <div class="track" data-id="track" role="group" aria-label="Loops on the song's timeline">
      <div class="loops" data-id="loops"></div>
      <div class="draft" data-id="draft" hidden></div>
      <div class="head" data-id="head"></div>
    </div>
    <div class="under"><span data-id="now"></span><span class="hint" data-id="hint"></span><span data-id="total"></span></div>
    <div class="row">
      <button class="pill" data-do="mark-start" data-id="mark-start">Start here</button>
      <button class="pill" data-do="mark-end">End here</button>
      <div class="chips" data-id="chips"></div>
    </div>
    <div class="undo" data-id="undo" role="status" hidden>Loop deleted <button data-do="undo">Undo</button></div>
    <div class="editor" data-id="editor" hidden>
      <div class="fields">
        <label class="grow">Name<input type="text" data-id="name" maxlength="60" autocomplete="off"></label>
        <div class="field"><span>Start</span><div class="nudge">
          <button data-do="start-back" aria-label="Start 0.1 seconds earlier">\u2212</button><input type="text" data-id="start" aria-label="Loop start" autocomplete="off"><button data-do="start-on" aria-label="Start 0.1 seconds later">+</button></div></div>
        <div class="field"><span>End</span><div class="nudge">
          <button data-do="end-back" aria-label="End 0.1 seconds earlier">\u2212</button><input type="text" data-id="end" aria-label="Loop end" autocomplete="off"><button data-do="end-on" aria-label="End 0.1 seconds later">+</button></div></div>
        <label>Pause between repeats<select data-id="gap">${GAPS.map((g) => `<option value="${g}">${g ? `${g} s` : "None"}</option>`).join("")}</select></label>
        <button class="plain" data-do="delete">Delete loop</button>
      </div>
      <div class="trainer">
        <label class="check"><input type="checkbox" data-id="trainer"> Speed up as I repeat</label>
        <div class="sentence" data-id="sentence">
          from <input type="number" data-id="t-from" min="${MIN_SPEED}" max="${MAX_SPEED}" step="5" aria-label="Starting speed in percent">% to
          <input type="number" data-id="t-to" min="${MIN_SPEED}" max="${MAX_SPEED}" step="5" aria-label="Final speed in percent">%, adding
          <input type="number" data-id="t-step" min="1" max="50" aria-label="Percent added each time">% every
          <input type="number" data-id="t-every" min="1" max="50" aria-label="Repeats before each step"> repeats
        </div>
      </div>
    </div>
    <details class="extra"><summary>Fine tuning, notes and shortcuts</summary>
      <div class="extras">
        <label>Fine tuning <span class="cents"><input type="range" data-id="cents" min="-50" max="50" step="1"><output data-id="cents-out"></output></span></label>
        <label>Notes for this song<textarea data-id="notes" rows="3" maxlength="5000" placeholder="Capo on 2, watch the bridge…"></textarea></label>
        <p class="keys" data-id="keys"><kbd>Shift A</kbd> start here <kbd>Shift B</kbd> end here <kbd>Shift L</kbd> loop on or off <kbd>${ALT} ↑ ↓</kbd> key <kbd>${ALT} Shift ↑ ↓</kbd> speed</p>
      </div>
    </details>
  </div>
</section>`;

export class Panel {
  readonly host = document.createElement("loopkeeper-panel");
  private root = this.host.attachShadow({ mode: "open" });
  private view: View | null = null;
  private dragging = false;
  private chipKey = "";
  private undoTimer = 0;

  constructor(private act: Actions) {
    const style = document.createElement("style");
    style.textContent = css;
    this.root.append(style, document.createRange().createContextualFragment(TEMPLATE));
    // Otherwise typing a loop name would also press YouTube's shortcut keys.
    for (const type of ["keydown", "keyup", "keypress"]) this.host.addEventListener(type, (e) => e.stopPropagation());
    this.root.addEventListener("click", (e) => this.click(e as MouseEvent));
    this.wireInputs();
    this.wireTrack();
  }

  private $<T extends HTMLElement>(id: string): T {
    return this.root.querySelector<T>(`[data-id="${id}"]`)!;
  }
  private get active() {
    const song = this.view?.song;
    return song?.loops.find((l) => l.id === song.activeLoop) ?? null;
  }

  private click(event: MouseEvent) {
    const button = (event.target as Element).closest<HTMLElement>("[data-do],[data-loop]");
    if (!button || !this.view) return;
    const { act, active } = this;
    const { song } = this.view;
    if (button.dataset.loop && button.classList.contains("chip")) return act.pickLoop(button.dataset.loop);
    const nudge = (start: number, end: number) => active && act.moveLoop(active.id, active.start + start, active.end + end);
    const doing: Record<string, () => void> = {
      "key-down": () => act.key(-1),
      "key-up": () => act.key(1),
      "key-reset": () => act.resetKey(),
      "speed-down": () => act.speed(song.speed - 5),
      "speed-up": () => act.speed(song.speed + 5),
      "speed-reset": () => act.speed(100),
      "toggle-loop": () => (song.loops.length ? act.toggleLoop() : this.view?.open || act.toggleOpen()),
      "toggle-open": () => act.toggleOpen(),
      "mark-start": () => act.markStart(),
      "mark-end": () => act.markEnd(),
      "start-back": () => nudge(-0.1, 0),
      "start-on": () => nudge(0.1, 0),
      "end-back": () => nudge(0, -0.1),
      "end-on": () => nudge(0, 0.1),
      delete: () => active && act.deleteLoop(active.id),
      undo: () => act.undoDelete(),
    };
    doing[button.dataset.do ?? ""]?.();
  }

  private wireInputs() {
    const { act } = this;
    this.$<HTMLInputElement>("speed-range").addEventListener("input", (e) => act.speed(+(e.target as HTMLInputElement).value));
    this.$<HTMLInputElement>("cents").addEventListener("input", (e) => act.cents(+(e.target as HTMLInputElement).value));
    this.$<HTMLTextAreaElement>("notes").addEventListener("input", (e) => act.notes((e.target as HTMLTextAreaElement).value));
    this.$<HTMLSelectElement>("gap").addEventListener("change", (e) => act.gap(+(e.target as HTMLSelectElement).value));
    this.$("name").addEventListener("change", () => this.active && act.renameLoop(this.active.id, this.$<HTMLInputElement>("name").value));
    for (const side of ["start", "end"] as const) {
      this.$(side).addEventListener("change", () => {
        const loop = this.active;
        const value = parseTime(this.$<HTMLInputElement>(side).value);
        if (loop && value !== null) act.moveLoop(loop.id, side === "start" ? value : loop.start, side === "end" ? value : loop.end);
        this.refresh(true);
      });
    }
    this.$<HTMLInputElement>("trainer").addEventListener("change", (e) => act.trainer({ on: (e.target as HTMLInputElement).checked }));
    for (const key of ["from", "to", "step", "every"] as const) {
      this.$(`t-${key}`).addEventListener("change", () => {
        const value = this.$<HTMLInputElement>(`t-${key}`).valueAsNumber;
        if (Number.isFinite(value)) act.trainer({ [key]: value });
        this.refresh(true);
      });
    }
    this.root.addEventListener("keydown", (e) => {
      const target = e.target as HTMLElement;
      if ((e as KeyboardEvent).key === "Enter" && target.matches("input[type=text],input[type=number]")) target.blur();
    });
  }

  /** Click to jump, drag to mark a new loop, drag an edge to adjust one. */
  private wireTrack() {
    const track = this.$("track");
    const draft = this.$("draft");
    track.addEventListener("pointerdown", (down) => {
      const song = this.view?.song;
      if (!song || down.button !== 0) return;
      down.preventDefault();
      const box = track.getBoundingClientRect();
      const at = (x: number) => clamp((x - box.left) / box.width, 0, 1) * song.duration;
      const edge = (down.target as Element).closest<HTMLElement>("[data-edge]");
      const loop = edge && song.loops.find((l) => l.id === edge.dataset.loop);
      const from = at(down.clientX);
      let to = from;
      let moved = false;
      this.dragging = true;
      track.setPointerCapture(down.pointerId);

      const range = (): [number, number] =>
        loop ? (edge.dataset.edge === "start" ? [Math.min(to, loop.end - MIN_LOOP), loop.end] : [loop.start, Math.max(to, loop.start + MIN_LOOP)]) : [Math.min(from, to), Math.max(from, to)];
      const move = (e: PointerEvent) => {
        to = at(e.clientX);
        moved ||= Math.abs(e.clientX - down.clientX) > 4;
        if (!moved) return;
        const [a, b] = range();
        draft.hidden = false;
        draft.style.left = `${(a / song.duration) * 100}%`;
        draft.style.width = `${((b - a) / song.duration) * 100}%`;
        this.$("hint").textContent = `${formatTime(a)} to ${formatTime(b)}`;
      };
      const finish = (e: PointerEvent) => {
        track.removeEventListener("pointermove", move);
        track.removeEventListener("pointerup", finish);
        track.removeEventListener("pointercancel", finish);
        this.dragging = false;
        draft.hidden = true;
        if (e.type === "pointerup") {
          const [a, b] = range();
          if (moved && loop) this.act.moveLoop(loop.id, a, b);
          else if (moved) this.act.addLoop(a, b);
          else if (!loop) this.act.seek(from);
        }
        this.refresh();
      };
      track.addEventListener("pointermove", move);
      track.addEventListener("pointerup", finish);
      track.addEventListener("pointercancel", finish);
    });
  }

  setProblem(text: string) {
    const el = this.$("problem");
    el.hidden = !text;
    el.textContent = text;
  }

  setTime(seconds: number) {
    const duration = this.view?.song.duration;
    if (!duration || !this.view?.open) return;
    this.$("head").style.left = `${clamp(seconds / duration, 0, 1) * 100}%`;
    this.$("now").textContent = formatTime(seconds, false);
  }

  render(view: View) {
    this.view = view;
    this.refresh();
  }

  private refresh(force = false) {
    const { view } = this;
    if (!view || (this.dragging && !force)) return;
    const { song } = view;
    const active = this.active;
    const training = song.trainer.on && active;

    this.root.querySelector(".bar")!.classList.toggle("open", view.open);
    const key = this.$("key");
    const pitch = signed(song.semitones);
    key.textContent = song.semitones === 0 && song.cents === 0 ? "Original" : song.semitones === 0 ? `${signed(song.cents)}¢` : pitch;
    key.classList.toggle("changed", song.semitones !== 0 || song.cents !== 0);
    key.title = "Back to the original key";
    key.setAttribute("aria-label", `Key: ${song.semitones === 0 ? "original" : `${pitch} semitones`}. Press to reset`);
    const speed = this.$("speed");
    speed.textContent = `${view.speedNow}%`;
    speed.classList.toggle("changed", view.speedNow !== 100);
    speed.title = "Back to normal speed";
    speed.setAttribute("aria-label", `Speed: ${view.speedNow} percent. Press to reset`);
    this.fill("speed-range", String(view.speedNow), true);

    const toggle = this.$("loop-toggle");
    toggle.classList.toggle("on", Boolean(active));
    toggle.setAttribute("aria-pressed", String(Boolean(active)));
    toggle.textContent = active ? `Looping ${active.name}${view.repeats ? ` ×${view.repeats}` : ""}` : song.loops.length ? "Loop" : "Add a loop";
    toggle.hidden = view.open && !active;
    const more = this.$("more");
    more.setAttribute("aria-expanded", String(view.open));
    more.firstElementChild!.textContent = view.open ? "Less" : "More";
    this.$("body").hidden = !view.open;
    if (!view.open) return;

    this.$("total").textContent = formatTime(song.duration, false);
    this.$("hint").textContent =
      view.markedStart !== null
        ? `Starts at ${formatTime(view.markedStart)}. Press "End here" when the part ends.`
        : song.loops.length
          ? ""
          : "Drag across the line to loop a part of the song";
    this.$("mark-start").classList.toggle("on", view.markedStart !== null);
    this.drawLoops(song);

    this.$("editor").hidden = !active;
    if (active) {
      this.fill("name", active.name);
      this.fill("start", formatTime(active.start), force);
      this.fill("end", formatTime(active.end), force);
      this.fill("gap", String(song.gap));
      this.$<HTMLInputElement>("trainer").checked = song.trainer.on;
      this.$("sentence").classList.toggle("off", !training);
      for (const k of ["from", "to", "step", "every"] as const) this.fill(`t-${k}`, String(song.trainer[k]), force);
    }
    this.fill("cents", String(song.cents), true);
    this.$("cents-out").textContent = song.cents ? `${signed(song.cents)} cents` : "Off";
    this.fill("notes", song.notes);
    this.$("keys").hidden = !view.shortcuts;

    const undo = this.$("undo");
    if (view.canUndo && undo.hidden) {
      clearTimeout(this.undoTimer);
      this.undoTimer = window.setTimeout(() => this.act.forgetDeleted(), 8000);
    }
    undo.hidden = !view.canUndo;
  }

  /** Never overwrites a field while someone is typing in it. */
  private fill(id: string, value: string, always = false) {
    const field = this.$<HTMLInputElement>(id);
    if ((always || this.root.activeElement !== field) && field.value !== value) field.value = value;
  }

  private drawLoops(song: Song) {
    const key = JSON.stringify([song.loops, song.activeLoop, song.duration]);
    if (key === this.chipKey) return;
    this.chipKey = key;
    const bars: HTMLElement[] = [];
    const chips: HTMLElement[] = [];
    for (const loop of song.loops) {
      const on = loop.id === song.activeLoop;
      const bar = document.createElement("div");
      bar.className = on ? "loop on" : "loop";
      bar.style.left = `${(loop.start / song.duration) * 100}%`;
      bar.style.width = `${((loop.end - loop.start) / song.duration) * 100}%`;
      if (on) {
        for (const side of ["start", "end"]) {
          const edge = document.createElement("i");
          edge.dataset.edge = side;
          edge.dataset.loop = loop.id;
          bar.append(edge);
        }
      }
      bars.push(bar);
      const chip = document.createElement("button");
      chip.className = on ? "chip on" : "chip";
      chip.dataset.loop = loop.id;
      chip.setAttribute("aria-pressed", String(on));
      chip.textContent = loop.name;
      chip.title = `${formatTime(loop.start)} to ${formatTime(loop.end)}`;
      chips.push(chip);
    }
    const focused = (this.root.activeElement as HTMLElement | null)?.dataset.loop;
    this.$("loops").replaceChildren(...bars);
    this.$("chips").replaceChildren(...chips);
    if (focused) chips.find((c) => c.dataset.loop === focused)?.focus();
  }
}
