const UNITS = ["B", "KB", "MB"] as const;
const STEP = 1024;
const TRAILING_ZERO = /\.0$/u;

/** "812 B", "1.2 KB", "3.4 MB": 1024-based, as the 4 MB limit is. */
export function formatFileSize(bytes: number) {
  let value = bytes;
  let unit = 0;
  while (value >= STEP && unit < UNITS.length - 1) {
    value /= STEP;
    unit += 1;
  }
  const text = unit === 0 ? String(value) : value.toFixed(1);
  return `${text.replace(TRAILING_ZERO, "")} ${UNITS[unit]}`;
}
