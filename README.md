<img src="static/icons/128.png" width="64" alt="">

# Loopkeeper: practice music with YouTube

A free, open source Chrome extension that adds practice tools under YouTube videos. Change the key, slow the song down and loop the hard part. Next time you open that song, everything is the way you left it.

### [Install from the Chrome Web Store](https://chromewebstore.google.com/detail/loopkeeper-change-key-slo/emiolciadmnhkcojbbpeclkajbhlokjb)

**[Website](https://loopkeeper-app.pages.dev)** · **[Help](https://loopkeeper-app.pages.dev/help)** · **[Privacy](https://loopkeeper-app.pages.dev/privacy)**

![The Loopkeeper bar under a video, with the key raised by two, the speed at 75 percent and three named loops](store/1-practice.png)

## What it does

| | |
|---|---|
| **Key** | Up or down by as much as 12 semitones, without changing the speed. Fine tuning for recordings that are slightly off. |
| **Speed** | From 25% to 200%, without changing the pitch. |
| **Loops** | Drag across the timeline to mark a part. Name it, adjust it by a tenth of a second, and add a pause between repeats. |
| **Speed trainer** | Starts a loop slowly and speeds up as you repeat. |
| **Saved songs** | Key, speed, loops and notes are kept for each song and listed in the popup. You can save them to a backup file. |

## Install

Works in Chrome, version 116 or later.

Most people should [add Loopkeeper from the Chrome Web Store](https://chromewebstore.google.com/detail/loopkeeper-change-key-slo/emiolciadmnhkcojbbpeclkajbhlokjb), which keeps it up to date. To work on the code:

1. Run `npm install` and `npm run build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the `dist` folder.

`npm test` runs the unit tests. `npm run test:e2e` runs the extension in Chrome on a copy of a YouTube page, and measures the key change by its frequency. `site/` is the website, and `node scripts/store.mjs` redraws the pictures.

## Privacy

Everything stays in your browser. There is no server, no account and no tracking. The extension runs only on www.youtube.com and asks for one permission, `storage`, to remember your songs.

## Known limits

- It works on regular YouTube videos, not on Shorts, live streams or YouTube Music.
- Only one extension can control a video's sound. Another pitch or volume extension can block the key change.

## Problems and ideas

[Open an issue](https://github.com/creyz3e/loopkeeper/issues), or add **crey_0** on Discord. For a problem, include a link to the video and what you clicked just before it happened.

## License

[GPL-3.0](LICENSE). You can use, change and share the code, but if you share a changed version, you have to share its code under the same license.

The key change uses [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/) (MIT). Loopkeeper is not affiliated with YouTube or Google.
