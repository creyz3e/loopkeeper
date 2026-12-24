import { cleanSong, type Song } from "./song";

const KEY = "song:";
const SETTINGS = "settings";

export interface Settings {
  /** Show the bar under every video, or only under songs that are already saved. */
  everywhere: boolean;
  open: boolean;
  shortcuts: boolean;
}
export const defaults: Settings = { everywhere: true, open: false, shortcuts: true };

export const loadSettings = async (): Promise<Settings> => {
  const got = await chrome.storage.local.get(SETTINGS);
  return { ...defaults, ...(got[SETTINGS] as Partial<Settings> | undefined) };
};
export const saveSettings = async (change: Partial<Settings>) =>
  chrome.storage.local.set({ [SETTINGS]: { ...(await loadSettings()), ...change } });

export const loadSong = async (id: string): Promise<Song | null> => {
  const got = await chrome.storage.local.get(KEY + id);
  return got[KEY + id] ? cleanSong(got[KEY + id]) : null;
};
export const saveSong = (song: Song) => chrome.storage.local.set({ [KEY + song.id]: song });
export const removeSong = (id: string) => chrome.storage.local.remove(KEY + id);

export const allSongs = async (): Promise<Song[]> => {
  const got = await chrome.storage.local.get(null);
  return Object.entries(got)
    .filter(([key]) => key.startsWith(KEY))
    .map(([, value]) => cleanSong(value))
    .sort((a, b) => b.updatedAt - a.updatedAt);
};

export const isVideoId = (id: string) => /^[\w-]{11}$/.test(id);

/** Reads a backup file. Throws when it isn't one. */
export function readBackup(json: string): Song[] {
  const data = JSON.parse(json) as { app?: unknown; songs?: unknown };
  if (data?.app !== "loopkeeper" || !Array.isArray(data.songs)) throw new Error("Not a Loopkeeper backup");
  return data.songs.map(cleanSong).filter((s) => isVideoId(s.id));
}
export const makeBackup = (songs: Song[]) => JSON.stringify({ app: "loopkeeper", version: 1, songs }, null, 2);
export const saveSongs = (songs: Song[]) =>
  chrome.storage.local.set(Object.fromEntries(songs.map((s) => [KEY + s.id, s])));
export const changedSong = (changes: Record<string, unknown>, id: string) => KEY + id in changes;
export const changedSettings = (changes: Record<string, unknown>) => SETTINGS in changes;
