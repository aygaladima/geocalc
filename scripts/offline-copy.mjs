// Turns the built page into the single-file offline copy.
// The offline copy has no siblings, so a reference to the manifest (which sits
// next to the page in a normal deployment) would point at a file that is not
// there. Strip it; everything else is already inlined by vite-plugin-singlefile.

// Match the whole line the link sits on, including its own indentation and line
// break, but not the indentation of the line that follows.
const MANIFEST_LINK = /[ \t]*<link[^>]+rel=["']manifest["'][^>]*>[ \t]*\r?\n?/gi;

/** Removes every manifest link. Safe to call on a page that has none. */
export function stripManifestLink(html) {
  return html.replace(MANIFEST_LINK, "");
}
