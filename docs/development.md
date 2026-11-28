# Developing the package

[← All docs](README.md)

```sh
npm install
npm run dev        # the demo page (demo/index.html + demo/main.js), served from the source
                   # it opens in your system's theme, or ?theme=dark / ?theme=light
                   # ?live: a made-up market on 1-minute bars, ticking every second
npm test
npm run typecheck
npm run build      # dist/: ES module (with its chunks), the same minified in dist/browser, UMD and type
                   # definitions (dist/types for import, dist/types-cjs for require); it fails if the
                   # drawing tools or indicator scripts end up in what every page downloads, or if the
                   # core, a chunk or the UMD file is past its size budget (scripts/check-entry.mjs).
                   # After it, demo/index.html also opens from any static server (e.g. Live Server)
UPDATE_CATALOGUE=1 npx vitest run src/api/catalogue.test.ts   # after adding a drawing tool or built-in indicator
npm run test:browser   # builds, then runs the browser tests (test/browser) in Chromium: the chart, its API
                       # and events, dispose leaving nothing behind, loading on first use, the UMD and
                       # minified builds, the demo, frame rates, and the time a frame's painting takes
                       # (its middle and 95th-in-100 frame, against a budget per scenario)
npx playwright test frame-times   # only the frame times; each test reports what it measured
npx playwright test target-fps    # can it feed a display of 60, 120, 144 or 240 frames a second: the chart is
                                  # changed every frame in a browser not held to the display's rate
npm run load-times     # what a page downloads and how long it takes to show a chart, plain and with
                       # indicators and drawings, unthrottled and on a slow connection
npm run soak           # memory over 5 minutes of live updates (SOAK_MINUTES to change)
npm run test:browser:chrome   # the browser tests in the installed Chrome, with its window shown
npm run soak:chrome           # the soak in the installed Chrome, shown, with CPU profiling

# Switches for any of the browser runs:
#   HEADED=1        show the browser window
#   BROWSER=chrome  the installed Chrome instead of the bundled Chromium
#   CPU_PROFILE=1   sample the page's main thread (the frame-time tests and the soak): prints how busy
#                   it was and its dearest functions, and writes profiles/<name>.cpuprofile, which
#                   Chrome DevTools opens (Performance, Load profile). The indicator workers aren't sampled
```

`test/coverage.md` lists candl.live's own test cases that are about the chart, each with the package test that checks it (or why there is none) and its result on the last run.

Every push and pull request runs the type check, the unit tests, the build and the browser tests (`.github/workflows/ci.yml`); the frame-rate, frame-time and target-rate tests are left to a machine of your own.

The source is in `src/`: `api/` (what a page calls), `surface/` (the canvas, scales and layers), `chart/` (chart types, themes, scales), `indicators/`, `drawings/` and `core/`. No file is over 1,000 lines; a part that grows past that becomes a folder with an `index.ts`.
