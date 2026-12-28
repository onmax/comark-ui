/** The candidate nearest to `word`, when one is close enough to be a typo of it. */
export function closest(word: string, candidates: readonly string[]): string | undefined {
  if (candidates.includes(word)) return word;
  let best: string | undefined;
  let bestDistance = Math.max(1, Math.floor(word.length / 3)) + 1;
  const row = new Int32Array(word.length + 1);
  for (const candidate of candidates) {
    const distance = levenshtein(word, candidate, bestDistance - 1, row);
    if (distance < bestDistance) [best, bestDistance] = [candidate, distance];
    if (bestDistance === 1) break;
  }
  return best;
}

/**
 * The edit distance between `a` and `b`, or any number above `max` when it is more than `max`. Cells further than `max`
 * from the diagonal can't be on a path that short, so only that band is computed, in `row`, which holds `a.length + 1`.
 */
function levenshtein(a: string, b: string, max: number, row: Int32Array): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  for (let j = 0; j <= a.length; j++) row[j] = j;
  for (let i = 1; i <= b.length; i++) {
    const from = Math.max(1, i - max);
    const to = Math.min(a.length, i + max);
    const char = b.charCodeAt(i - 1);
    let diagonal = row[from - 1]!;
    let left = from === 1 ? i : max + 1;
    let least = left;
    row[from - 1] = left;
    for (let j = from; j <= to; j++) {
      const above = row[j]!;
      left = Math.min(left + 1, above + 1, diagonal + (a.charCodeAt(j - 1) === char ? 0 : 1));
      diagonal = above;
      row[j] = left;
      if (left < least) least = left;
    }
    if (least > max) return least;
  }
  return row[a.length]!;
}

const LISTED = 20;

/** The ids a fragment could link to, as a sentence that starts with `label`. */
export function listIds(ids: Iterable<string>, label: string, none: string): string {
  const list = [...ids].map((id) => `\`#${id}\``);
  if (!list.length) return none;
  const more = list.length > LISTED ? `, and ${list.length - LISTED} more` : "";
  return `${label}: ${list.slice(0, LISTED).join(", ")}${more}.`;
}

export function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
