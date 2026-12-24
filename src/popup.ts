import { summary, type Song } from "./song";
import { allSongs, loadSettings, makeBackup, readBackup, removeSong, saveSettings, saveSong, saveSongs } from "./store";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let songs: Song[] = [];
let removed: Song | null = null;

function draw() {
  const query = $<HTMLInputElement>("search").value.trim().toLowerCase();
  const found = songs.filter((s) => `${s.title} ${s.channel}`.toLowerCase().includes(query));
  $("songs").replaceChildren(...found.map(row));
  $("search").hidden = songs.length < 6 && !query;
  $("empty").hidden = songs.length > 0;
  $("none").hidden = !songs.length || found.length > 0;
  $<HTMLButtonElement>("export").hidden = !songs.length;
  $("undo").hidden = !removed;
  if (removed) $("undo").firstElementChild!.textContent = `Removed ${removed.title || "the song"}.`;
}

function row(song: Song) {
  const li = document.createElement("li");
  const link = document.createElement("a");
  link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(song.id)}`;
  link.target = "_blank";
  const title = document.createElement("strong");
  title.textContent = song.title || "Untitled video";
  title.title = song.title;
  const info = document.createElement("span");
  info.textContent = summary(song);
  link.append(title, info);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "×";
  remove.title = "Remove";
  remove.setAttribute("aria-label", `Remove ${song.title}`);
  remove.addEventListener("click", async () => {
    removed = song;
    await removeSong(song.id);
    await refresh();
  });
  li.append(link, remove);
  return li;
}

async function refresh() {
  songs = await allSongs();
  draw();
}

function say(text: string) {
  $("status").hidden = false;
  $("status").textContent = text;
}

$("search").addEventListener("input", draw);
$("undo").querySelector("button")!.addEventListener("click", async () => {
  if (removed) await saveSong(removed);
  removed = null;
  await refresh();
});
for (const key of ["everywhere", "shortcuts"] as const) {
  $(key).addEventListener("change", () => void saveSettings({ [key]: $<HTMLInputElement>(key).checked }));
}
$("export").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([makeBackup(songs)], { type: "application/json" }));
  link.download = `loopkeeper-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  say(`Saved ${songs.length === 1 ? "1 song" : `${songs.length} songs`} to a file.`);
});
$("import").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", async () => {
  const input = $<HTMLInputElement>("file");
  const file = input.files?.[0];
  if (!file) return;
  try {
    const incoming = readBackup(await file.text());
    // Keep whichever copy of a song was changed last.
    const mine = new Map(songs.map((s) => [s.id, s]));
    const newer = incoming.filter((s) => s.updatedAt > (mine.get(s.id)?.updatedAt ?? -1));
    await saveSongs(newer);
    await refresh();
    say(newer.length ? `Loaded ${newer.length === 1 ? "1 song" : `${newer.length} songs`}.` : "You already have everything in that backup.");
  } catch {
    say("That file isn't a Loopkeeper backup.");
  }
  input.value = "";
});

void loadSettings().then((s) => {
  $<HTMLInputElement>("everywhere").checked = s.everywhere;
  $<HTMLInputElement>("shortcuts").checked = s.shortcuts;
});
void refresh();
