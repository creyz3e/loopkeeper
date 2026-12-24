# Loopkeeper

A Chrome extension for practicing music with YouTube: change the key, slow it down, loop the hard parts, and keep it all saved for each song.

- `npm install`, then `npm run build` makes the extension in `dist/`
- `npm test` runs the unit tests, `npm run test:e2e` runs it in Chrome on a copy of a YouTube page
- `node scripts/store.mjs` makes the store and website pictures
- `site/` is the website (Cloudflare Pages: no build command, output folder `site`)

The pitch shifter is [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/) (MIT).
