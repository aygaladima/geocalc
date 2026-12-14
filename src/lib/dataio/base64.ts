// Base64 for carrying an original observation file inside a JSON package.
// The browser's btoa/atob are used, in chunks so a large file does not overflow
// the argument limit of String.fromCharCode.

/** Encode bytes as base64. Never throws for any byte value. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Decode base64 produced by bytesToBase64. Throws if the text is not base64. */
export function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text.trim());
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}
