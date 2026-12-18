// Bundled by the packages that read attribute values or print errors; it isn't a package of its own.

/**
 * A prop value as text. Comark writes strings, numbers, and booleans, so an object, array, function, or missing value
 * is no text. The `typeof` check, unlike `instanceof`, can't throw on a revoked proxy.
 */
export function scalar(value: unknown): string | undefined {
  switch (typeof value) {
    case "string":
      return value;
    case "number":
    case "boolean":
    case "bigint":
    case "symbol":
      return String(value);
    default:
      return undefined;
  }
}

/** A prop value as text, without its surrounding whitespace, or empty when it has none. */
export const text = (value: unknown): string => scalar(value)?.trim() ?? "";

/** A prop value as text exactly as written, or empty when it has none. */
export const rawText = (value: unknown): string => scalar(value) ?? "";

/** Keep an expression as written, without converting a number or a boolean into a string. */
export const isString = (value: unknown): value is string => typeof value === "string";
export const isScalar = (value: unknown): value is string | number | boolean =>
  isString(value) || typeof value === "number" || typeof value === "boolean";

/** Text as one line of at most 40 characters, for quoting what an author wrote in an issue. */
export const clip = (value: string): string => {
  const words = value.trim().replace(/\s+/g, " ");
  return words.length > 40 ? `${words.slice(0, 39)}…` : words;
};

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** FNV-1a, in base 36: short, and the same every time the same text is hashed, so ids derived from it are stable. */
export function hash(source: string): string {
  let value = 0x811c9dc5;
  for (let at = 0; at < source.length; at++)
    value = Math.imul(value ^ source.charCodeAt(at), 0x01000193);
  return (value >>> 0).toString(36);
}

export const indentOf = (line: string) => line.length - line.trimStart().length;

export function dedent(lines: string[]) {
  const indent = lines
    .filter((line) => line.trim())
    .reduce((least, line) => Math.min(least, indentOf(line)), Infinity);
  return Number.isFinite(indent) ? lines.map((line) => line.slice(indent)) : lines;
}
