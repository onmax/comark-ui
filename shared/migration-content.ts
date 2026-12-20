export const ALERT = /^\[!(?:note|tip|important|warning|caution)\]/i;

export interface EscapeContext {
  /** Offset of an alert marker to leave alone. */
  alertAt: number;
  /** Inside a link's text, where `]` must stay balanced with an escaped `[`. */
  inLabel: boolean;
  /** Inside `~a~` being widened to `~~a~~`, where a literal `~` would close it early. */
  inStrike: boolean;
  /** Leave `:shortcode:` emoji as written. */
  emoji: boolean;
  /** Comark's syntax is off: only a `~` that would close a widened strikethrough needs escaping. */
  plain?: boolean;
}

/**
 * Offsets of characters Comark reads as syntax where Markdown reads text: `{` opens attributes, `[` a span, and `:`
 * before a letter a component (`:smile:`, `::note`). A backslash before ASCII punctuation is plain CommonMark.
 */
export function escapeOffsets(
  source: string,
  start: number,
  end: number,
  context: EscapeContext,
): number[] {
  const offsets: number[] = [];
  let open = 0;
  for (let offset = start; offset < end; offset++) {
    if (offset === context.alertAt) continue;
    const char = source[offset]!;
    if (context.plain && char !== "~") continue;
    // An odd run of backslashes already escapes this character; an even run is literal backslashes.
    let slashes = 0;
    while (source[offset - 1 - slashes] === "\\") slashes++;
    if (slashes % 2) continue;
    const before = source[offset - 1] ?? "\n";
    let escape = false;
    if (char === "{") escape = before !== "{" && source[offset + 1] !== "{";
    else if (char === "[") {
      // Comark reads `[` as a span even with no `]`: the span then runs to the end of the paragraph.
      escape = true;
      open++;
    } else if (char === "]") {
      escape = open > 0 || context.inLabel;
      if (open > 0) open--;
    } else if (char === ":") {
      escape = /[A-Za-z$]/.test(source[offset + 1] ?? "") && !/[A-Za-z0-9]/.test(before);
      // `::: info` at the start of a line: Comark reads a block component even with a space before the name.
      let run = offset;
      while (source[run - 1] === ":") run--;
      if (
        (run === start || source[run - 1] === "\n") &&
        /^:{2,}[ \t]+[A-Za-z$]/.test(source.slice(run, run + 80))
      )
        escape = true;
      // A shortcode's opening colon, or its closing one, when the project renders them as emoji.
      if (
        escape &&
        context.emoji &&
        (/^:[\w+-]+:/.test(source.slice(offset, end)) ||
          /:[\w+-]+$/.test(source.slice(start, offset)))
      )
        escape = false;
    } else if (char === "~") escape = context.inStrike;
    if (escape) offsets.push(offset);
  }
  return offsets;
}

/** Look up 1-based lines, indexing the document only if an edit or skipped block needs a line. */
export function lineLookup(source: string) {
  let starts: number[] | undefined;
  return (offset: number) => {
    if (!starts) {
      starts = [0];
      for (let index = source.indexOf("\n"); index !== -1; index = source.indexOf("\n", index + 1))
        starts.push(index + 1);
    }
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  };
}

/** A stable sort after reversing puts later edits first at the same offset, as applying them back to front would. */
export function orderEdits<E extends { offset: number }>(edits: readonly E[]): E[] {
  return edits.toReversed().sort((a, b) => a.offset - b.offset);
}
