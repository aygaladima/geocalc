// The single-file offline copy must not point at a file that is not beside it.
import { describe, expect, it } from "vitest";
import { stripManifestLink } from "../scripts/offline-copy.mjs";

describe("the offline copy", () => {
  it("drops the manifest link but keeps the icon and styles", () => {
    const html = [
      '<head>',
      '  <link rel="manifest" href="./manifest.webmanifest" />',
      '  <link rel="icon" href="data:image/svg+xml,%3Csvg%3E" />',
      '  <style>body{color:#111}</style>',
      "</head>",
    ].join("\n");
    const out = stripManifestLink(html);
    expect(out).not.toMatch(/manifest/i);
    expect(out).toContain('rel="icon"');
    expect(out).toContain("<style>");
    // The lines either side of the removed link stay separate.
    expect(out).toContain('<head>\n  <link rel="icon"');
  });

  it("leaves a page that has no manifest link unchanged", () => {
    const html = '<html><head><title>GeoCalc</title></head></html>';
    expect(stripManifestLink(html)).toBe(html);
  });
});
