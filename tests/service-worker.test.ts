// The service worker decides what a visitor sees when the network fails and
// what they see after an update. These tests run the real file in a fake worker
// scope, so the behaviour is asserted rather than inferred from the source.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync("public/sw.js", "utf8");

function boot(options: { cached?: Map<string, Response>; cacheNames?: string[]; network?: () => Promise<Response> } = {}) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const store = options.cached ?? new Map<string, Response>();
  const names = options.cacheNames ?? [];
  const waited: Promise<unknown>[] = [];
  const puts: { cache: string; url: string; response: Response }[] = [];
  const deleted: string[] = [];
  const opened: string[] = [];

  const self = {
    location: { origin: "https://example.test" },
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      handlers[type] = handler;
    },
    clients: { claim: () => Promise.resolve() },
    skipWaiting: () => Promise.resolve(),
  };

  const caches = {
    open: async (name: string) => {
      opened.push(name);
      return {
        addAll: async () => undefined,
        put: async (req: Request | string, response: Response) => {
          puts.push({ cache: name, url: typeof req === "string" ? req : req.url, response });
        },
      };
    },
    // A browser resolves a relative URL against the worker's scope, and
    // ignoreSearch drops the query string; the fake does the same.
    match: async (req: Request | string, options?: { ignoreSearch?: boolean }) => {
      const url = new URL(typeof req === "string" ? req : req.url, "https://example.test/");
      if (options?.ignoreSearch) url.search = "";
      return store.get(url.href);
    },
    keys: async () => names,
    delete: async (name: string) => {
      deleted.push(name);
      return true;
    },
  };

  const fetchStub = options.network ?? (async () => new Response("fresh", { status: 200 }));

  // Run the worker in a function whose parameters stand in for the worker scope.
  const run = new Function("self", "caches", "fetch", "URL", source);
  run(self, caches, fetchStub, URL);

  return { handlers, store, waited, puts, deleted, opened, names };
}

function fetchEvent(url = "https://example.test/", method = "GET") {
  const state = { waited: 0, responded: null as Promise<Response> | null };
  const event = {
    request: { url, method },
    waitUntil: (promise: Promise<unknown>) => {
      state.waited += 1;
      // Keep the promise alive so an unhandled rejection would fail the test.
      void promise.catch(() => undefined);
    },
    respondWith: (promise: Promise<Response>) => {
      state.responded = promise;
    },
  };
  return { event, state };
}

describe("fetch handler", () => {
  it("calls waitUntil synchronously, before the handler returns", () => {
    const { handlers } = boot();
    const { event, state } = fetchEvent();
    handlers.fetch(event);
    // Nothing has been awaited here: the call must already have happened.
    expect(state.waited).toBe(1);
  });

  it("writes the fresh copy to the cache even when a cached page is returned", async () => {
    const cached = new Response("cached");
    const store = new Map([["https://example.test/", cached]]);
    // The network answer is held back, so the page must come from the cache
    // before the refresh has even started.
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const { handlers, puts } = boot({
      cached: store,
      network: async () => {
        await held;
        return new Response("fresh");
      },
    });

    const { event, state } = fetchEvent();
    handlers.fetch(event);
    expect(state.waited).toBe(1);
    const response = await state.responded!;
    expect(await response.text()).toBe("cached");

    release();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(puts).toHaveLength(1);
    expect(puts[0].cache).toMatch(/^geocalc-v\d+$/);
    expect(puts[0].url).toBe("https://example.test/");
    expect(await puts[0].response.text()).toBe("fresh");
  });

  it("answers from the network when nothing is cached, and still refreshes the cache", async () => {
    const { handlers, puts } = boot({ network: async () => new Response("from the network") });
    const { event, state } = fetchEvent();
    handlers.fetch(event);
    const response = await state.responded!;
    expect(await response.text()).toBe("from the network");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(puts).toHaveLength(1);
  });

  it("falls back to the cached page when the network fails and nothing is cached", async () => {
    const shell = new Response("the app shell");
    const store = new Map([["https://example.test/index.html", shell]]);
    const { handlers } = boot({
      cached: store,
      network: async () => {
        throw new TypeError("offline");
      },
    });
    const { event, state } = fetchEvent();
    handlers.fetch(event);
    const response = await state.responded!;
    expect(await response.text()).toBe("the app shell");
  });

  it("ignores a request that is not a same-origin GET", () => {
    const { handlers } = boot();
    const post = fetchEvent("https://example.test/", "POST");
    handlers.fetch(post.event);
    expect(post.state.responded).toBeNull();

    const other = fetchEvent("https://elsewhere.test/");
    handlers.fetch(other.event);
    expect(other.state.responded).toBeNull();
  });
});

describe("activate handler", () => {
  it("deletes only old caches whose names start with geocalc-", async () => {
    const { handlers, deleted } = boot({ cacheNames: ["geocalc-v1", "geocalc-v2", "geocalc-v3", "another-app-v1", "geocalc"] });
    const waited: Promise<unknown>[] = [];
    handlers.activate({ waitUntil: (p: Promise<unknown>) => waited.push(p) });
    await Promise.all(waited);
    // The current cache is geocalc-v2, so v1 and v3 are old; the other names are not ours.
    expect(deleted.sort()).toEqual(["geocalc-v1", "geocalc-v3"]);
  });

  it("leaves every cache alone when there is nothing of ours to remove", async () => {
    const { handlers, deleted } = boot({ cacheNames: ["geocalc-v2", "someone-else"] });
    const waited: Promise<unknown>[] = [];
    handlers.activate({ waitUntil: (p: Promise<unknown>) => waited.push(p) });
    await Promise.all(waited);
    expect(deleted).toEqual([]);
  });
});
