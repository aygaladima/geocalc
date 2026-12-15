// The offline shell: what the manifest and service worker must promise, and
// what they must never do. These are static checks on the files that ship, so
// they run without a browser; the real-browser checks are listed in
// docs/OFFLINE_AND_PWA.md and remain outstanding.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

describe("manifest", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest")) as Record<string, unknown>;

  it("is relative, so it works under a base path such as /geocalc/", () => {
    expect(manifest.start_url).toBe("./");
    expect(manifest.scope).toBe("./");
    const icons = manifest.icons as { src: string; sizes: string; type: string }[];
    expect(icons.length).toBeGreaterThan(0);
    expect(icons[0].src).not.toMatch(/^\//);
    expect(icons[0].sizes).toBe("any");
  });

  it("declares standalone display and a theme", () => {
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});

describe("service worker", () => {
  const sw = read("public/sw.js");

  it("uses a versioned cache name and relative shell paths", () => {
    expect(sw).toMatch(/const CACHE = "geocalc-v\d+"/);
    expect(sw).toContain('"./"');
    expect(sw).toContain('"./index.html"');
    expect(sw).not.toMatch(/"\//);
  });

  it("removes only its own old caches and never touches stored data", () => {
    expect(sw).toContain('keys.filter((k) => k.startsWith("geocalc-") && k !== CACHE)');
    // The only deletion is of old cache names, never of the databases that
    // hold the user's projects.
    expect(sw).not.toMatch(/indexedDB|localStorage/);
    expect(sw.match(/caches\.delete\(/g)?.length).toBe(1);
  });

  it("answers a navigation from the cached page when the network fails", () => {
    expect(sw).toContain('caches.match("./index.html")');
    expect(sw).toContain("req.method !== \"GET\"");
  });

  it("is registered relative to the page, so it works under /geocalc/", () => {
    const main = read("src/main.tsx");
    expect(main).toContain('new URL("sw.js", location.href)');
    expect(main).not.toMatch(/register\("\/sw\.js"/);
  });

  it("hands the refresh to waitUntil before responding, not from a callback", () => {
    // waitUntil must be called while the event is still active. Calling it from
    // inside a later callback lets the browser stop the worker first, so the
    // fresh copy is never stored.
    const until = sw.indexOf("e.waitUntil(refresh)");
    const respond = sw.indexOf("e.respondWith(");
    expect(until).toBeGreaterThan(0);
    expect(respond).toBeGreaterThan(until);
    // install, activate and fetch are the only three places it is called, and
    // each calls it while its event is still active.
    expect(sw.match(/e\.waitUntil/g)?.length).toBe(3);
  });

  it("has a cache name newer than the first shell it shipped with", () => {
    // The shell changed in Phase 8. Keeping the old name would leave returning
    // visitors on the previous page.
    expect(sw).toContain('const CACHE = "geocalc-v2"');
  });
});

describe("the built page", () => {
  it("links the manifest and icon by relative path, once", () => {
    const index = read("index.html");
    expect(index).toMatch(/manifest\.webmanifest/);
    expect(index).not.toMatch(/href="\/manifest/);
    expect(index).not.toMatch(/src="\/assets\//);
    // The page owns the manifest link; main.tsx must not add a second one.
    expect(index.match(/rel="manifest"/g)?.length).toBe(1);
    expect(read("src/main.tsx")).not.toMatch(/rel = "manifest"/);
  });
});
