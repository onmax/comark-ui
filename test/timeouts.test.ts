import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { keep } from "../shared/cache.ts";
import { unlessHung } from "../shared/timeouts.ts";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const timeout = () => Promise.reject(new DOMException("Timed out", "TimeoutError"));
const answer = async () => "answer";

describe("unlessHung", () => {
  it("skips every URL of an origin that timed out for 30 seconds, and no other origin", async () => {
    const run = vi.fn(answer);
    await expect(unlessHung("https://a.example/1", timeout)).rejects.toThrow("Timed out");
    vi.advanceTimersByTime(29_999);
    // The skipped request fails with a timeout too, which must not start the 30 seconds over.
    await expect(unlessHung("https://a.example/2", run)).rejects.toThrow("Timed out");
    expect(run).not.toHaveBeenCalled();
    expect(await unlessHung("https://b.example/2", run)).toBe("answer");
    expect(await unlessHung("http://a.example/2", run)).toBe("answer");
    vi.advanceTimersByTime(1);
    expect(await unlessHung("https://a.example/2", run)).toBe("answer");
  });

  it.each(["HTTP 404", "HTTP 429", "HTTP 500", "fetch failed"])(
    "asks again at once after %s",
    async (message) => {
      const url = "https://errors.example/1";
      await expect(unlessHung(url, () => Promise.reject(new Error(message)))).rejects.toThrow();
      expect(await unlessHung(url, answer)).toBe("answer");
    },
  );

  it("takes a relative URL, which a browser can fetch", async () => {
    await expect(unlessHung("/icons/a", timeout)).rejects.toThrow("Timed out");
    expect(await unlessHung("/icons/b", answer)).toBe("answer");
  });
});

describe("keep", () => {
  it("drops the oldest download past 512, and one that failed", async () => {
    const cache = new Map<string, Promise<string>>();
    for (let i = 0; i < 513; i++) keep(cache, `${i}`, answer());
    expect(cache.size).toBe(512);
    expect(cache.has("0")).toBe(false);
    const failed = timeout();
    keep(cache, "failed", failed);
    await expect(failed).rejects.toThrow();
    expect(cache.has("failed")).toBe(false);
  });
});
