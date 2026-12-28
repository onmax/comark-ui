/** A Markdown source split into lines, with fenced code and frontmatter blanked out, so scans and searches only see what Comark parses. */
export type Source = {
  lines: string[];
  /** Each line with code, frontmatter, and inline code spans replaced by spaces. Columns still match `lines`. */
  prose: string[];
  /** The 0-based index of the first line after the frontmatter. */
  body: number;
  /** The frontmatter, when there is one: the 0-based line its YAML starts on and the closing `---` line. */
  frontmatter?: { start: number; end: number };
};

export function read(markdown: string): Source {
  const lines = markdown.split(/\r\n?|\n/);
  const prose = [...lines];
  let body = 0;
  let frontmatter: Source["frontmatter"];
  // Comark's own rule: `---` at the start, closed by the next line that starts with `---`. The YAML
  // starts at the fifth character, even on the first line, and an empty one leaves the document alone.
  if (lines[0]?.startsWith("---")) {
    const end = lines.findIndex((line, index) => index > 0 && line.startsWith("---"));
    if (end > 0 && lines.slice(0, end).join("\n").slice(4)) {
      frontmatter = { start: lines[0].length > 3 ? 0 : 1, end };
      body = end + 1;
      for (let index = 0; index <= end; index++) prose[index] = "";
    }
  }
  let fence: { char: string; size: number } | undefined;
  for (let index = body; index < lines.length; index++) {
    const line = lines[index]!;
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (
        marker?.[0] === fence.char &&
        marker.length >= fence.size &&
        !line.trim().slice(marker.length)
      )
        fence = undefined;
      prose[index] = "";
    } else if (marker) {
      fence = { char: marker[0]!, size: marker.length };
      prose[index] = "";
    } else prose[index] = line.replace(/(`+)[^`]*?\1/g, (span) => " ".repeat(span.length));
  }
  return { lines, prose, body, frontmatter };
}

/**
 * Where `needle` appears in prose, 1-based, from the `nth` match on. A match must not run on into a
 * longer name. With `attribute`, it must also start a value: after `"`, `'`, `=`, `(`, or `<`.
 */
export function find(
  source: Source,
  needle: string,
  {
    nth = 0,
    from = 0,
    to = source.prose.length,
    attribute = false,
  }: { nth?: number; from?: number; to?: number; attribute?: boolean } = {},
): { line: number; column: number } | undefined {
  let seen = 0;
  for (let index = from; index < Math.min(to, source.prose.length); index++) {
    const line = source.prose[index]!;
    for (let at = line.indexOf(needle); at !== -1; at = line.indexOf(needle, at + 1)) {
      if (/[\w-]/.test(line[at + needle.length] ?? "") && /[\w-]$/.test(needle)) continue;
      if (attribute && !/["'=(<]/.test(line[at - 1] ?? "")) continue;
      if (seen++ === nth) return { line: index + 1, column: at + 1 };
    }
  }
  return undefined;
}

/**
 * Every occurrence of any source form, in document order, optionally matching what follows it. `lines` limits the
 * search to those 0-based lines, as `linesAfter` returns them.
 */
export function findAll(
  source: Source,
  needles: string[],
  {
    lines = source.prose.keys(),
    attribute = false,
    after,
  }: { lines?: Iterable<number>; attribute?: boolean; after?: RegExp } = {},
): { line: number; column: number }[] {
  // An HTML attribute is matched by one RegExp, built here once rather than for every line.
  const forms = needles.map((needle) => {
    const html = /^(\w+)=(["'])(.*)\2$/.exec(needle);
    const escaped = html?.[3]!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return {
      needle,
      pattern: html && new RegExp(`${html[1]}\\s*=\\s*(["'])${escaped}\\1`, "gi"),
      longer: needles.filter((other) => other !== needle && other.length > needle.length),
    };
  });
  const matches: { line: number; column: number }[] = [];
  for (const index of lines) {
    const line = source.prose[index]!;
    for (const { needle, pattern, longer } of forms) {
      if (pattern) {
        for (const match of line.matchAll(pattern)) {
          const at = match.index!;
          if (after && !after.test(line.slice(at + match[0].length))) continue;
          if (!attribute || /["'=(<]/.test(line[at - 1] ?? ""))
            matches.push({ line: index + 1, column: at + 1 });
        }
        continue;
      }
      for (let at = line.indexOf(needle); at !== -1; at = line.indexOf(needle, at + 1)) {
        if (after && !after.test(line.slice(at + needle.length))) continue;
        if (longer.some((other) => line.slice(at, at + other.length) === other)) continue;
        if (/[/\w-]/.test(line[at + needle.length] ?? "") && /[/\w-]$/.test(needle)) continue;
        if (attribute && !/["'=(<]/.test(line[at - 1] ?? "")) continue;
        matches.push({ line: index + 1, column: at + 1 });
      }
    }
  }
  matches.sort((a, b) => a.line - b.line || a.column - b.column);
  return matches.filter((match, index) => {
    const previous = matches[index - 1];
    return previous?.line !== match.line || previous.column !== match.column;
  });
}

/**
 * The 0-based lines where each value follows `opener`, bare or quoted, found in one pass over prose. Case is ignored
 * and a longer value can match too, so search the lines for the exact form.
 */
export function linesAfter(
  source: Source,
  opener: RegExp,
  values: Iterable<string>,
): (value: string) => number[] {
  const lines = new Map<string, number[]>();
  const lengths = new Set<number>();
  for (const value of values) {
    lines.set(value.toUpperCase(), []);
    lengths.add(value.length);
  }
  if (lines.size)
    for (const [index, line] of source.prose.entries())
      for (const match of line.matchAll(opener)) {
        const bare = match.index + match[0].length;
        let quote = bare;
        while (/\s/.test(line[quote] ?? "")) quote++;
        const starts = /["']/.test(line[quote] ?? "") ? [bare, quote + 1] : [bare];
        for (const start of starts)
          for (const length of lengths) {
            const at = lines.get(line.slice(start, start + length).toUpperCase());
            if (at && at.at(-1) !== index) at.push(index);
          }
      }
  return (value) => lines.get(value.toUpperCase()) ?? [];
}
