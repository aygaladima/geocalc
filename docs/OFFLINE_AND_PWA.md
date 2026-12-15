# Offline and PWA

GeoCalc is built as **one self-contained HTML file**. Every script, style and font is inside it, and every calculator runs in the browser. Nothing is fetched when a calculation is made.

## What is tested without a browser

| Check | How | What it does not show |
| --- | --- | --- |
| The manifest is relative, standalone and themed | `tests/pwa.test.ts` reads `public/manifest.webmanifest` | that a browser offers installation |
| The service worker uses a versioned cache and relative shell paths | `tests/pwa.test.ts` reads `public/sw.js` | that the worker registers, installs or answers a request |
| The worker deletes only its own old caches, never IndexedDB or local storage | `tests/pwa.test.ts` | that an update in a real browser keeps every project |
| A navigation falls back to the cached page when the network fails | `tests/pwa.test.ts` reads the fetch handler | that offline load actually works |
| The worker is registered relative to the page | `tests/pwa.test.ts` reads `src/main.tsx` | registration under a real `/geocalc/` deployment |
| The built page links the manifest by a relative path and has no absolute asset URLs | `tests/pwa.test.ts` reads `index.html` | the same check after a real build |
| A new worker taking control shows an update notice with a reload | `tests/update-notice.test.tsx` | the browser's update flow itself |
| Every control in a calculator has an accessible name, and the stylesheet keeps a focus ring and a 360 px layout | `tests/accessibility.test.tsx` | real screen-reader output, keyboard-only use, or contrast measured in a browser |

## How an update behaves

1. The service worker is registered only in a production build (`src/main.tsx`), from `sw.js` next to the page.
2. `sw.js` caches the app shell under a cache name that starts `geocalc-v`. When the shell changes, the cache name must change too, or browsers may keep the old page.
3. On activation the worker deletes every cache whose name is **not** its own current one. It never opens or deletes IndexedDB or local storage, so projects, saved inputs and workflow progress survive an update.
4. When a new worker takes control, `UpdateNotice` says that GeoCalc was updated and offers **Reload**. Until the user reloads, the old page keeps running; no data is lost either way.

## Base path

The manifest uses `start_url: "./"` and `scope: "./"`, the shell paths in `sw.js` are relative, and the worker is registered with `new URL("sw.js", location.href)`. The application therefore works at the domain root and under a base path such as `/geocalc/`.

To check a base-path build by hand:

```sh
npx vite build --base=/geocalc/ --outDir dist-geocalc
grep -o 'src="[^"]*"' dist-geocalc/index.html
```

The single-file build inlines its script and style, so the only external references should be relative (`./manifest.webmanifest`, `./icon.svg`) or data URIs. Checked on 2026-12-09 with `--base=/geocalc/`: the built page linked `./manifest.webmanifest`, used data URIs for the icon and contained no absolute `/geocalc/` path.

## Limits

- There is no push messaging, background sync or server. A backup package is the only way data leaves the browser.
- The offline bundle is the application shell. It does not include the user's projects; those live in IndexedDB and are exported by hand.
- No real-browser, offline, install or update test has been run in this environment. Those checks are listed as outstanding in the QA report.
