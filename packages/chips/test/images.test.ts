import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { renderHtmlFromDocument } from "@comark/html";
import { parseMarkdown } from "comark";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import chips, { components } from "../src/html.ts";
import { inline } from "../src/images.ts";

const DATA = "data:image/png;base64,iVBORw==";
const PNG = new Uint8Array([137, 80, 78, 71]);

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("unexpected download"))),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function render(url: string, cache: string | false = false) {
  const document = await parseMarkdown(`[Avatar](https://example.com){avatar="${url}"}`, {
    plugins: [chips({ cache })],
  });
  return { html: await renderHtmlFromDocument(document, { components }), meta: document.meta };
}

async function withFolder(run: (folder: string) => Promise<void>) {
  const parent = join(import.meta.dirname, "../node_modules/.cache");
  await mkdir(parent, { recursive: true });
  const folder = await mkdtemp(join(parent, "comark-chips-images-"));
  try {
    await run(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const image = () => new Response(PNG, { headers: { "content-type": "image/png" } });

/** A new module is a new build: nothing is left in memory. */
async function build() {
  vi.resetModules();
  const chip = await import("../src/html.ts");
  return async (url: string, cache: string) =>
    renderHtmlFromDocument(
      await parseMarkdown(`[Avatar](https://example.com){avatar="${url}"}`, {
        plugins: [chip.default({ cache })],
      }),
      { components: chip.components },
    );
}

async function contents(folder: string) {
  const names = await readdir(folder);
  return new Map(
    await Promise.all(
      names.map(async (name) => [name, await readFile(join(folder, name), "utf8")] as const),
    ),
  );
}

function stream(sizes: number[], headers: Record<string, string> = {}, status = 200) {
  let chunks = 0;
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const size = sizes[chunks];
        if (size === undefined) controller.close();
        else {
          chunks++;
          controller.enqueue(new Uint8Array(size).fill(42));
        }
      },
      cancel,
    },
    { highWaterMark: 0 },
  );
  const response = new Response(body, {
    status,
    headers: { "content-type": "image/png", ...headers },
  });
  return { response, cancel, chunks: () => chunks };
}

describe("chip downloads", () => {
  it.each([undefined, "4", "100000"])(
    "stops a chunked image above 100,000 bytes with Content-Length %s",
    async (length) => {
      const url = `https://images.example/oversized-${length}.png`;
      const image = stream(
        [60_000, 40_000, 1, 50_000],
        length === undefined ? {} : { "content-length": length },
      );
      vi.mocked(fetch).mockResolvedValue(image.response);
      const { html, meta } = await render(url);
      expect(html).toContain(`src="${url}"`);
      expect(meta.issues).toEqual([]);
      expect(image.chunks()).toBe(3);
      expect(image.cancel).toHaveBeenCalledOnce();
      expect(image.response.body?.locked).toBe(false);
    },
  );

  it.each([undefined, "100000"])(
    "inlines an image of exactly 100,000 bytes with Content-Length %s",
    async (length) => {
      const image = stream(
        [63_000, 37_000],
        length === undefined ? {} : { "content-length": length },
      );
      vi.mocked(fetch).mockResolvedValue(image.response);
      const { html, meta } = await render(`https://images.example/exact-${length}.png`);
      const encoded = /src="data:image\/png;base64,([^"]+)"/.exec(html)?.[1];
      expect(encoded).toBeDefined();
      expect(Buffer.from(encoded!, "base64")).toEqual(Buffer.alloc(100_000, 42));
      expect(meta.issues).toEqual([]);
      expect(image.chunks()).toBe(2);
      expect(image.cancel).not.toHaveBeenCalled();
      expect(image.response.body?.locked).toBe(false);
    },
  );

  it.each<Record<string, string>>([
    { "content-type": "text/html" },
    { "content-type": "" },
    { "content-length": "100001" },
  ])("rejects headers before reading the body: %o", async (headers) => {
    const url = `https://images.example/reject-${Object.values(headers)[0] || "missing"}.png`;
    const image = stream([100_001], headers);
    vi.mocked(fetch).mockResolvedValue(image.response);
    const { html, meta } = await render(url);
    expect(html).toContain(`src="${url}"`);
    expect(meta.issues).toEqual([]);
    expect(image.chunks()).toBe(0);
    expect(image.cancel).toHaveBeenCalledOnce();
  });

  it.each([404, 429])("preserves HTTP %s and cancels its body", async (status) => {
    const url = `https://images.example/status-${status}.png`;
    const image = stream([100_001], { "content-type": "text/html" }, status);
    image.cancel.mockRejectedValue(new Error("cancel failed"));
    vi.mocked(fetch).mockResolvedValue(image.response);
    const { html, meta } = await render(url);
    expect(meta.issues).toHaveLength(1);
    expect(meta.issues[0]).toContain(`HTTP ${status}`);
    expect(Object.values(meta.issueRules)).toEqual([
      `comark/chips/${status === 429 ? "rate-limited" : "missing-avatar"}`,
    ]);
    if (status === 429) expect(html).toContain(`src="${url}"`);
    else expect(html).not.toContain("<img");
    expect(image.chunks()).toBe(0);
    expect(image.cancel).toHaveBeenCalledOnce();
  });

  it.each(["oversized", "non-image", "missing"])(
    "settles and retries when %s body cancellation never settles",
    async (failure) => {
      const url = `https://images.example/pending-cancel-${failure}.png`;
      const image = stream(
        [100_001],
        failure === "non-image" ? { "content-type": "text/html" } : {},
        failure === "missing" ? 404 : 200,
      );
      image.cancel.mockImplementation(() => new Promise<void>(() => {}));
      vi.mocked(fetch)
        .mockResolvedValueOnce(image.response)
        .mockResolvedValueOnce(new Response(PNG, { headers: { "content-type": "image/png" } }));
      const { html, meta } = await render(url);
      if (failure === "missing") {
        expect(html).not.toContain("<img");
        expect(meta.issues[0]).toContain("HTTP 404");
      } else {
        expect(html).toContain(`src="${url}"`);
        expect(meta.issues).toEqual([]);
      }
      expect(image.cancel).toHaveBeenCalledOnce();
      expect(image.response.body?.locked).toBe(false);
      expect(image.chunks()).toBe(failure === "oversized" ? 1 : 0);
      expect((await render(url)).html).toContain(`src="${DATA}"`);
      expect(fetch).toHaveBeenCalledTimes(2);
    },
    1_000,
  );

  it("retries an oversized image on the next parse and shares the successful download", async () => {
    const url = "https://images.example/retry.png";
    const image = stream([100_001]);
    vi.mocked(fetch)
      .mockResolvedValueOnce(image.response)
      .mockResolvedValueOnce(new Response(PNG, { headers: { "content-type": "image/png" } }));
    expect((await render(url)).html).toContain(`src="${url}"`);
    expect((await render(url)).html).toContain(`src="${DATA}"`);
    expect((await render(url)).html).toContain(`src="${DATA}"`);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks a host that timed out once in 30 seconds, then again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    const url = "https://images.example/hung.png";
    vi.mocked(fetch)
      .mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError"))
      .mockResolvedValue(new Response(PNG, { headers: { "content-type": "image/png" } }));
    const other = "https://images.example/not-hung.png";
    expect((await render(url)).html).toContain(`src="${url}"`);
    expect((await render(url)).html).toContain(`src="${url}"`);
    expect((await render(other)).html).toContain(`src="${other}"`);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_001);
    expect((await render(url)).html).toContain(`src="${DATA}"`);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks one host for 12 images at a time, and the rest at once when it hangs", async () => {
    let running = 0;
    let most = 0;
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("hung.")) throw new DOMException("Timed out", "TimeoutError");
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running--;
      return image();
    });
    const urls = (host: string) => Array.from({ length: 50 }, (_, i) => `https://${host}/${i}.png`);
    const images = await inline([...urls("burst.example"), ...urls("hung.example")]);
    expect(most).toBe(12);
    expect(urls("burst.example").map((url) => images.get(url))).toEqual(
      Array.from({ length: 50 }, () => ({ src: DATA })),
    );
    expect(urls("hung.example").every((url) => "src" in images.get(url)!)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(50 + 12);
  });

  it("keeps a URL after a stream error and retries even when cancellation rejects", async () => {
    const url = "https://images.example/broken-stream.png";
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("connection closed"));
      },
    });
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(body, { headers: { "content-type": "image/png" } }))
      .mockResolvedValueOnce(new Response(PNG, { headers: { "content-type": "image/png" } }));
    const { html, meta } = await render(url);
    expect(html).toContain(`src="${url}"`);
    expect(meta.issues).toEqual([]);
    expect(body.locked).toBe(false);
    expect((await render(url)).html).toContain(`src="${DATA}"`);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each(["oversized", "non-image", "offline", "rate-limited", "missing"])(
    "preserves disk-cache fallback for a stale image when %s",
    async (failure) => {
      const parent = join(import.meta.dirname, "../node_modules/.cache");
      await mkdir(parent, { recursive: true });
      const cache = await mkdtemp(join(parent, "comark-chips-stream-"));
      const url = `https://images.example/stale-${failure}.png`;
      const stored = { [url]: { src: DATA, at: Date.now() - 8 * 24 * 60 * 60 * 1000 } };
      try {
        await writeFile(join(cache, "images.json"), JSON.stringify(stored));
        const image = stream(
          [100_001],
          failure === "non-image" ? { "content-type": "text/html" } : {},
          failure === "rate-limited" ? 429 : failure === "missing" ? 404 : 200,
        );
        if (failure === "offline") vi.mocked(fetch).mockRejectedValue(new Error("offline"));
        else vi.mocked(fetch).mockResolvedValue(image.response);
        const { html, meta } = await render(url, cache);
        if (failure === "missing") {
          expect(html).not.toContain("<img");
          expect(Object.values(meta.issueRules)).toEqual(["comark/chips/missing-avatar"]);
        } else {
          expect(html).toContain(`src="${DATA}"`);
          expect(meta.issues).toEqual([]);
        }
        expect(JSON.parse(await readFile(join(cache, "images.json"), "utf8"))).toEqual(stored);
        vi.mocked(fetch).mockResolvedValue(
          new Response(PNG, { headers: { "content-type": "image/png" } }),
        );
        expect((await render(url, cache)).html).toContain(`src="${DATA}"`);
        expect(fetch).toHaveBeenCalledTimes(2);
        await render(url, cache);
        expect(await (await build())(url, cache)).toContain(`src="${DATA}"`);
        expect(fetch).toHaveBeenCalledTimes(2);
      } finally {
        await rm(cache, { recursive: true, force: true });
      }
    },
  );
});

describe("chip cache folder", () => {
  const one = "https://images.example/one.png";
  const two = "https://images.example/two.png";

  it("writes only the new image when a page adds one", async () => {
    await withFolder(async (folder) => {
      vi.mocked(fetch).mockImplementation(async () => image());
      const page = await build();
      await page(one, folder);
      const before = await contents(folder);
      await page(two, folder);
      const after = await contents(folder);
      expect(after.size).toBe(before.size + 1);
      for (const [name, text] of before) expect(after.get(name)).toBe(text);
    });
  });

  it("keeps the images of two builds that share the folder", async () => {
    await withFolder(async (folder) => {
      vi.mocked(fetch).mockImplementation(async () => image());
      const first = await build();
      const second = await build();
      await first("https://images.example/shared.png", folder);
      await second("https://images.example/shared.png", folder);
      await first(one, folder);
      await second(two, folder);
      vi.mocked(fetch).mockClear();
      const next = await build();
      expect(await next(one, folder)).toContain(`src="${DATA}"`);
      expect(await next(two, folder)).toContain(`src="${DATA}"`);
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  it("uses a fresh image from the images.json that earlier versions wrote", async () => {
    await withFolder(async (folder) => {
      const stored = JSON.stringify({ [one]: { src: DATA, at: Date.now() } });
      await writeFile(join(folder, "images.json"), stored);
      expect(await (await build())(one, folder)).toContain(`src="${DATA}"`);
      expect(fetch).not.toHaveBeenCalled();
      expect(await contents(folder)).toEqual(new Map([["images.json", stored]]));
    });
  });

  it.each(["", '{"src":"data:image/png;ba', "null", "{}"])(
    "downloads an image again when its file holds %j",
    async (broken) => {
      await withFolder(async (folder) => {
        vi.mocked(fetch).mockImplementation(async () => image());
        await (
          await build()
        )(one, folder);
        for (const name of await readdir(folder)) await writeFile(join(folder, name), broken);
        await writeFile(join(folder, "images.json"), broken);
        expect(await (await build())(one, folder)).toContain(`src="${DATA}"`);
        expect(await (await build())(one, folder)).toContain(`src="${DATA}"`);
        expect(fetch).toHaveBeenCalledTimes(2);
      });
    },
  );

  it("still inlines images when the folder can't be written", async () => {
    await withFolder(async (folder) => {
      vi.mocked(fetch).mockImplementation(async () => image());
      const file = join(folder, "file");
      await writeFile(file, "");
      expect(await (await build())(one, join(file, "cache"))).toContain(`src="${DATA}"`);
      expect(await readdir(folder)).toEqual(["file"]);
    });
  });
});
