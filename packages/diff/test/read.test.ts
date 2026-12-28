import { describe, expect, it } from "vite-plus/test";
import { lcs, MAX_CELLS, words } from "../src/read.ts";

// The steps as the full table of every pair of items gives them, which `lcs` finds without filling it.
function table(a: string[], b: string[]) {
  const size = a.map(() => b.map(() => 0));
  const at = (i: number, j: number) => size[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      size[i]![j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  const steps: ReturnType<typeof lcs> = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) steps.push(["same", i++, j++]);
    else if (j >= b.length || (i < a.length && at(i + 1, j) >= at(i, j + 1)))
      steps.push(["del", i++]);
    else steps.push(["add", j++]);
  }
  return steps;
}

describe("lcs", () => {
  it("picks the same steps as the full table for every pair of short lists", () => {
    const lists = [""];
    for (const list of lists)
      if (list.length < 5) lists.push(...["x", "y", "z"].map((letter) => list + letter));
    const wrong: string[] = [];
    for (const a of lists)
      for (const b of lists) {
        // `lcs` matches a shared ending first, where the table may break a tie another way.
        if (a && a.at(-1) === b.at(-1)) continue;
        const steps = lcs(a.split(""), b.split(""), { cells: MAX_CELLS });
        if (JSON.stringify(steps) !== JSON.stringify(table(a.split(""), b.split(""))))
          wrong.push(`${a} ${b}`);
      }
    expect(lists).toHaveLength(364);
    expect(wrong).toEqual([]);
  });

  it("spends little of the budget on small edits at both ends of a long list", () => {
    const a = Array.from({ length: 100_000 }, (_, i) => `line ${i}`);
    const b = a.with(0, "first").with(-1, "last");
    const budget = { cells: MAX_CELLS };
    expect(lcs(a, b, budget).filter(([kind]) => kind === "same")).toHaveLength(99_998);
    expect(budget.cells).toBeGreaterThan(MAX_CELLS - 200_000);
  });

  it("stops at the budget for lists that share too little, and keeps both whole", () => {
    const list = (item: (i: number) => string) => Array.from({ length: 10_000 }, (_, i) => item(i));
    const before = list((i) => `before ${i}`);
    for (const [a, b] of [
      [before, list((i) => `after ${i}`)],
      // Two lines in three are the same brace.
      [list((i) => (i % 3 ? "}" : `before ${i}`)), list((i) => (i % 3 ? "}" : `after ${i}`))],
      // Every line is in both, in the other order.
      [before, before.toReversed()],
    ] as const) {
      const budget = { cells: MAX_CELLS };
      const steps = lcs(["same", ...a, "same"], ["same", ...b, "same"], budget);
      expect(budget.cells).toBe(0);
      expect(steps).toEqual([
        ["same", 0, 0],
        ...a.map((_, i) => ["del", i + 1]),
        ...b.map((_, i) => ["add", i + 1]),
        ["same", 10_001, 10_001],
      ]);
    }
  });
});

describe("words", () => {
  it("cuts ASCII code into words, runs of spaces, single symbols, and references", () => {
    expect(words("")).toEqual([]);
    expect(words("  if (a_1 &&\tb)\r\n")).toEqual([
      "  ",
      "if",
      " ",
      "(",
      "a_1",
      " ",
      "&",
      "&",
      "\t",
      "b",
      ")",
      "\r\n",
    ]);
    expect(words("a&lt;b &#x3C;; &nope\0")).toEqual([
      "a",
      "&lt;",
      "b",
      " ",
      "&#x3C;",
      ";",
      " ",
      "&",
      "nope",
      "\0",
    ]);
  });

  it("cuts a line the same whether or not a character outside ASCII sends it to the segmenter", () => {
    const ascii = Array.from({ length: 128 }, (_, code) => String.fromCharCode(code));
    const lines = ascii.flatMap((one) => ascii.map((two) => `a ${one}${two}b`));
    lines.push('const url = `${base}/x?a=1&amp;b=${id ?? ""}`; // &#38; done');
    // The emoji is a piece of its own, so dropping it leaves the segmenter's pieces of the line.
    const wrong = lines.filter(
      (line) => JSON.stringify(words(line)) !== JSON.stringify(words(`${line}😀`).slice(0, -1)),
    );
    expect(wrong).toEqual([]);
  });

  it("keeps whole graphemes outside ASCII", () => {
    expect(words("né e\u0301t 👩‍👩‍👧!")).toEqual(["né", " ", "e\u0301t", " ", "👩‍👩‍👧", "!"]);
  });
});
