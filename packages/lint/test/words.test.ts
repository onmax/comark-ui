import { describe, expect, it } from "vite-plus/test";
import { closest } from "../src/words.ts";

describe("closest", () => {
  it("allows one edit per three characters, and at least one", () => {
    expect(closest("ab", ["b"])).toBe("b");
    expect(closest("ab", ["xy"])).toBeUndefined();
    expect(closest("", ["a"])).toBe("a");
    expect(closest("census", ["cxnsxs"])).toBe("cxnsxs");
    expect(closest("census", ["cxnxxs"])).toBeUndefined();
    expect(closest("census", ["cens"])).toBe("cens");
    expect(closest("census", ["cen"])).toBeUndefined();
  });

  it("keeps the first of equally near candidates, and prefers a nearer later one", () => {
    expect(closest("setup", ["setap", "setip"])).toBe("setap");
    expect(closest("census-count", ["census-cxxnt", "census-coxnt"])).toBe("census-coxnt");
    expect(closest("setup", ["setap", "setup"])).toBe("setup");
  });

  it("compares strings longer than 255 characters", () => {
    const word = "ab".repeat(300);
    const near = `x${word.slice(0, 400)}${word.slice(420)}`;
    const nearer = `${word.slice(0, 300)}yy${word.slice(302)}`;
    expect(closest(word, ["a", near, nearer])).toBe(nearer);
    expect(closest(word, ["z".repeat(600), near])).toBe(near);
    expect(closest(word, ["z".repeat(600)])).toBeUndefined();
  });
});
