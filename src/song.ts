export interface Loop {
  id: string;
  name: string;
  start: number;
  end: number;
}

export interface Trainer {
  on: boolean;
  /** Speeds in percent. */
  from: number;
  to: number;
  step: number;
  /** Repeats before each step up. */
  every: number;
}

export interface Song {
  id: string;
  title: string;
  channel: string;
  duration: number;
  semitones: number;
  cents: number;
  /** Percent of the normal speed. */
  speed: number;
  loops: Loop[];
  activeLoop: string | null;
  /** Silence between repeats, in seconds. */
  gap: number;
  trainer: Trainer;
  notes: string;
  updatedAt: number;
}

export const MAX_SEMITONES = 12;
export const MIN_SPEED = 25;
export const MAX_SPEED = 200;
/** Shorter loops stutter more than they help. */
export const MIN_LOOP = 0.3;
export const GAPS = [0, 1, 2, 4];

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : fallback;
const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

/** Fits a loop inside the song and keeps it at least MIN_LOOP long. */
export function fitLoop(start: number, end: number, duration: number): { start: number; end: number } {
  let a = Math.min(start, end);
  let b = Math.max(start, end);
  a = clamp(a, 0, Math.max(0, duration - MIN_LOOP));
  b = clamp(b, a + MIN_LOOP, Math.max(a + MIN_LOOP, duration));
  return { start: round(a), end: round(b) };
}
const round = (n: number) => Math.round(n * 100) / 100;

/** Turns anything (old data, an imported file) into a complete, safe song. */
export function cleanSong(raw: unknown): Song {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const t = (r.trainer && typeof r.trainer === "object" ? r.trainer : {}) as Record<string, unknown>;
  const duration = num(r.duration, 0, 0, 1e6);
  const seen = new Set<string>();
  const loops: Loop[] = [];
  for (const item of Array.isArray(r.loops) ? r.loops.slice(0, 200) : []) {
    const l = (item ?? {}) as Record<string, unknown>;
    if (typeof l.start !== "number" || typeof l.end !== "number") continue;
    if (!Number.isFinite(l.start) || !Number.isFinite(l.end)) continue;
    const id = text(l.id, 40) || newId();
    if (seen.has(id)) continue;
    seen.add(id);
    loops.push({ id, name: text(l.name, 60) || "Loop", ...fitLoop(l.start, l.end, duration || 1e6) });
  }
  loops.sort((a, b) => a.start - b.start);
  const activeLoop = typeof r.activeLoop === "string" && seen.has(r.activeLoop) ? r.activeLoop : null;
  return {
    id: text(r.id, 20),
    title: text(r.title, 300),
    channel: text(r.channel, 200),
    duration,
    semitones: Math.round(num(r.semitones, 0, -MAX_SEMITONES, MAX_SEMITONES)),
    cents: Math.round(num(r.cents, 0, -50, 50)),
    speed: Math.round(num(r.speed, 100, MIN_SPEED, MAX_SPEED)),
    loops,
    activeLoop,
    gap: num(r.gap, 0, 0, 10),
    trainer: {
      on: t.on === true,
      from: Math.round(num(t.from, 60, MIN_SPEED, MAX_SPEED)),
      to: Math.round(num(t.to, 100, MIN_SPEED, MAX_SPEED)),
      step: Math.round(num(t.step, 5, 1, 50)),
      every: Math.round(num(t.every, 2, 1, 50)),
    },
    notes: text(r.notes, 5000),
    updatedAt: num(r.updatedAt, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

/** True when there is something worth remembering. */
export function isWorthSaving(song: Song): boolean {
  return (
    song.semitones !== 0 || song.cents !== 0 || song.speed !== 100 || song.loops.length > 0 || song.notes.trim() !== ""
  );
}

/** The speed for a given number of finished repeats. */
export function trainerSpeed(t: Trainer, repeats: number): number {
  const steps = Math.floor(repeats / t.every);
  return t.from <= t.to ? Math.min(t.to, t.from + steps * t.step) : Math.max(t.to, t.from - steps * t.step);
}

/** "Loop 1", "Loop 2"… skipping names already used. */
export function nextLoopName(loops: Loop[]): string {
  const names = new Set(loops.map((l) => l.name));
  for (let i = 1; ; i++) if (!names.has(`Loop ${i}`)) return `Loop ${i}`;
}

export const newId = () => Math.random().toString(36).slice(2, 10);

export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : "0");

/** One line that sums up a song's setup, for the song list. */
export function summary(song: Song): string {
  const parts: string[] = [];
  if (song.semitones || song.cents) {
    parts.push(`Key ${signed(song.semitones)}${song.cents ? ` ${signed(song.cents)}¢` : ""}`);
  }
  if (song.trainer.on) parts.push(`${song.trainer.from}% to ${song.trainer.to}%`);
  else if (song.speed !== 100) parts.push(`${song.speed}% speed`);
  if (song.loops.length) parts.push(song.loops.length === 1 ? "1 loop" : `${song.loops.length} loops`);
  if (!parts.length) parts.push("Notes");
  return parts.join(" · ");
}
