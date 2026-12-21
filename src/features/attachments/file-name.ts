import { ATTACHMENT_NAME_MAX_LENGTH } from "./types";

// Control characters, which `attachments_file_name_plain` refuses, and the
// format and separator characters that let a name lie about itself: a
// right-to-left override turns "invoice-fdp.exe" into "invoice-exe.pdf".
const UNWANTED = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const PATH_SEPARATORS = /[\\/]/u;

/**
 * The name to show and to offer for download: what the client called the file,
 * without any folder it came from or any character that cannot be in a name,
 * cut to the column's length but keeping the extension. It is a label only; the
 * object is stored under a path of its own. A name that is nothing after that
 * becomes `attachment.<extension>`.
 */
export function cleanFileName(raw: string, extension: string) {
  const base = raw.split(PATH_SEPARATORS).pop() ?? "";
  const characters = Array.from(base.replace(UNWANTED, "").trim());
  if (characters.length === 0) {
    return `attachment.${extension}`;
  }
  if (characters.length <= ATTACHMENT_NAME_MAX_LENGTH) {
    return characters.join("");
  }
  const dot = characters.lastIndexOf(".");
  const suffix = dot > 0 ? characters.slice(dot) : [];
  const keep = ATTACHMENT_NAME_MAX_LENGTH - suffix.length;
  return `${characters.slice(0, keep).join("").trimEnd()}${suffix.join("")}`;
}
