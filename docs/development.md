# Developing the package

[← All docs](README.md)

```sh
npm install
npm run dev        # the demo page (demo/index.html + demo/main.js), served from the source
                   # it opens in your system's theme, or ?theme=dark / ?theme=light
                   # ?live: a made-up market on 1-minute bars, ticking every second
npm test
npm run build      # dist/: ES module (with its chunks), UMD and type definitions; it fails if the
                   # drawing tools or indicator scripts end up in what every page downloads.
                   # After it, demo/index.html also opens from any static server (e.g. Live Server)
UPDATE_CATALOGUE=1 npx vitest run src/api/catalogue.test.ts   # after adding a drawing tool or built-in indicator
npm run test:browser   # builds, then runs the browser tests (test/browser) in Chromium: the chart, dispose
                       # leaving nothing behind, loading on first use, the demo, and frame rates
npm run load-times     # what a page downloads and how long it takes to show a chart, plain and with
                       # indicators and drawings, unthrottled and on a slow connection
npm run soak           # memory over 5 minutes of live updates (SOAK_MINUTES to change)
```

The source is in `src/`: `api/` (what a page calls), `surface/` (the canvas, scales and layers), `chart/` (chart types, themes, scales), `indicators/`, `drawings/` and `core/`. No file is over 1,000 lines; a part that grows past that becomes a folder with an `index.ts`.
