// The RFC 5987 value: percent-encoded UTF-8, with the characters that
// encodeURIComponent leaves alone and the header syntax does not.
const encodeExtended = (name: string) =>
  encodeURIComponent(name).replace(
    /['()*]/gu,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );

/**
 * A `Content-Disposition` that always saves the file instead of showing it.
 * Browsers that read `filename*` get the real name; the rest get a plain ASCII
 * one, with anything that could end the quoted string or start an escape
 * replaced.
 */
export function attachmentDisposition(fileName: string) {
  const fallback = fileName.replace(/[^\x20-\x7e]|["\\%]/gu, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeExtended(fileName)}`;
}
