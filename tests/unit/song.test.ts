import { describe, expect, it } from "vitest";
import { cleanSong, fitLoop, isWorthSaving, nextLoopName, summary, trainerSpeed } from "../../src/song";
import { formatTime, parseTime } from "../../src/time";
import { makeBackup, readBackup } from "../../src/store";

describe("time", () => {
  it("formats", () => {
    expect(formatTime(83.42)).toBe("1:23.4");
    expect(formatTime(59.97)).toBe("1:00.0");
    expect(formatTime(3723, false)).toBe("1:02:03");
    expect(formatTime(5.9, false)).toBe("0:05");
  });
  it("reads what it writes, and rejects the rest", () => {
    for (const t of [0, 5.5, 83.4, 3723.1]) expect(parseTime(formatTime(t))).toBeCloseTo(t);
    expect(parseTime("83")).toBe(83);
    expect(parseTime("1:23,5")).toBeCloseTo(83.5);
    for (const bad of ["", "abc", "1:", ":5", "1:2:3:4", "-4", "1.5:00"]) expect(parseTime(bad)).toBeNull();
  });
});

describe("loops", () => {
  it("fits inside the song, in order, and never too short", () => {
    expect(fitLoop(20, 10, 60)).toEqual({ start: 10, end: 20 });
    expect(fitLoop(-5, 100, 60)).toEqual({ start: 0, end: 60 });
    const tiny = fitLoop(60, 60, 60);
    expect(tiny.end - tiny.start).toBeCloseTo(0.3);
    expect(tiny.end).toBeLessThanOrEqual(60);
  });
  it("names new loops without repeating a name", () => {
    expect(nextLoopName([])).toBe("Loop 1");
    expect(nextLoopName([{ id: "a", name: "Loop 1", start: 0, end: 1 }])).toBe("Loop 2");
  });
});

describe("speed trainer", () => {
  it("steps up after enough repeats and stops at the target", () => {
    const t = { on: true, from: 60, to: 75, step: 10, every: 2 };
    expect([0, 1, 2, 3, 4, 40].map((n) => trainerSpeed(t, n))).toEqual([60, 60, 70, 70, 75, 75]);
  });
  it("can go down too", () => expect(trainerSpeed({ on: true, from: 100, to: 80, step: 15, every: 1 }, 2)).toBe(80));
});

describe("saved songs", () => {
  it("repairs broken data", () => {
    const s = cleanSong({ id: "x", semitones: 99, speed: "fast", duration: 60, activeLoop: "gone", loops: [null, { start: 5 }, { id: "a", start: 9, end: 3 }, { id: "a", start: 1, end: 2 }], trainer: { every: 0 } });
    expect(s).toMatchObject({ semitones: 12, speed: 100, activeLoop: null, loops: [{ id: "a", name: "Loop", start: 3, end: 9 }] });
    expect(s.trainer.every).toBe(1);
    expect(cleanSong(null).loops).toEqual([]);
  });
  it("saves only songs with something to remember", () => {
    expect(isWorthSaving(cleanSong({}))).toBe(false);
    expect(isWorthSaving(cleanSong({ semitones: 1 }))).toBe(true);
    expect(isWorthSaving(cleanSong({ notes: "  " }))).toBe(false);
  });
  it("sums a song up", () => {
    expect(summary(cleanSong({ semitones: -2, speed: 75, duration: 9, loops: [{ start: 1, end: 2 }] }))).toBe("Key \u22122 · 75% speed · 1 loop");
  });
  it("round trips a backup and refuses other files", () => {
    const song = cleanSong({ id: "aaaaaaaaaaa", semitones: 2, title: "T" });
    expect(readBackup(makeBackup([song]))).toEqual([song]);
    expect(readBackup(makeBackup([cleanSong({ id: "../evil" })]))).toEqual([]);
    expect(() => readBackup("{}")).toThrow();
  });
});
