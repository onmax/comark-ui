import { describe, expect, it, vi } from "vite-plus/test";
import { fromAssets } from "../docs/server/utils/assets.ts";

const assets = (response: Response) => ({ fetch: vi.fn().mockResolvedValue(response) });

describe("prerendered files", () => {
  it("serves the file the assets have", async () => {
    const binding = assets(new Response("page"));
    const response = await fromAssets(new Request("https://comark-ui.onmax.me/zoom"), binding);
    expect(await response?.text()).toBe("page");
    expect(binding.fetch).toHaveBeenCalledTimes(1);
  });
  it("hands a path with no file to Nitro", async () => {
    const response = await fromAssets(
      new Request("https://comark-ui.onmax.me/api/auth/get-session"),
      assets(new Response("missing", { status: 404 })),
    );
    expect(response).toBeUndefined();
  });
  it("leaves writes to Nitro without asking the assets", async () => {
    const binding = assets(new Response("page"));
    const post = new Request("https://comark-ui.onmax.me/zoom", { method: "POST" });
    expect(await fromAssets(post, binding)).toBeUndefined();
    expect(binding.fetch).not.toHaveBeenCalled();
  });
  it("gives an agent that asks for Markdown the page's Markdown copy", async () => {
    const binding = {
      fetch: vi.fn(async (request: Request) => new Response(new URL(request.url).pathname)),
    };
    const ask = (path: string) =>
      fromAssets(
        new Request(`https://comark-ui.onmax.me${path}`, { headers: { accept: "text/markdown" } }),
        binding,
      );
    expect(await (await ask("/zoom"))?.text()).toBe("/raw/zoom.md");
    expect(await (await ask("/"))?.text()).toBe("/raw/index.md");
    expect(await (await ask("/before.png"))?.text()).toBe("/before.png");
  });
  it("falls back to the page when there is no Markdown copy", async () => {
    const binding = {
      fetch: vi.fn(async (request: Request) =>
        new URL(request.url).pathname.endsWith(".md")
          ? new Response("missing", { status: 404 })
          : new Response("html"),
      ),
    };
    const response = await fromAssets(
      new Request("https://comark-ui.onmax.me/zoom", { headers: { accept: "text/markdown" } }),
      binding,
    );
    expect(await response?.text()).toBe("html");
  });
  it("returns the Markdown 304 without fetching the HTML page", async () => {
    const etag = '"markdown"';
    const binding = {
      fetch: vi.fn(async (request: Request) =>
        new URL(request.url).pathname === "/raw/zoom.md" &&
        request.headers.get("if-none-match") === etag
          ? new Response(null, { status: 304, headers: { etag } })
          : new Response("html"),
      ),
    };
    const response = await fromAssets(
      new Request("https://comark-ui.onmax.me/zoom", {
        headers: { accept: "text/markdown", "if-none-match": etag },
      }),
      binding,
    );
    expect(response?.status).toBe(304);
    expect(response?.headers.get("etag")).toBe(etag);
    expect(response?.headers.get("vary")).toBe("Accept");
    expect(binding.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("negotiating Markdown", () => {
  const binding = () => ({
    fetch: vi.fn(async (request: Request) => new Response(new URL(request.url).pathname)),
  });
  const ask = async (accept: string | null, path = "/zoom", assets = binding()) =>
    fromAssets(
      new Request(
        `https://comark-ui.onmax.me${path}`,
        accept === null ? {} : { headers: { accept } },
      ),
      assets,
    );

  it.each([
    ["text/markdown;q=0", false],
    ["text/markdown;q=0.2, text/html", false],
    ["text/markdown, text/html;q=0.2", true],
    ["text/html, text/markdown", false],
    ["text/markdown, text/html", true],
    ["TEXT/MARKDOWN, text/html;q=0.2", true],
    ["*/*", false],
  ])("answers %s with Markdown: %s", async (accept, markdown) => {
    expect(await (await ask(accept))?.text()).toBe(markdown ? "/raw/zoom.md" : "/zoom");
  });

  it("varies a negotiated response on Accept, whatever the agent asked", async () => {
    for (const accept of ["text/markdown", "text/html", null]) {
      expect((await ask(accept))?.headers.get("vary")).toBe("Accept");
    }
    expect((await ask("text/markdown", "/before.png"))?.headers.get("vary")).toBeNull();
  });

  it("keeps the Vary tokens the assets sent and the headers of a response it can't change", async () => {
    const redirect = Response.redirect("https://comark-ui.onmax.me/other", 302);
    expect(() => redirect.headers.set("vary", "x")).toThrow();
    const response = await ask(null, "/zoom", { fetch: vi.fn().mockResolvedValue(redirect) });
    expect(response?.headers.get("location")).toBe("https://comark-ui.onmax.me/other");
    expect(response?.headers.get("vary")).toBe("Accept");

    const encoded = new Response("page", { headers: { vary: "Accept-Encoding" } });
    expect(
      (await ask(null, "/zoom", { fetch: vi.fn().mockResolvedValue(encoded) }))?.headers.get(
        "vary",
      ),
    ).toBe("Accept-Encoding, Accept");
    expect(encoded.headers.get("vary")).toBe("Accept-Encoding");

    const varied = new Response("page", { headers: { vary: "accept-encoding, ACCEPT" } });
    expect(await ask(null, "/zoom", { fetch: vi.fn().mockResolvedValue(varied) })).toBe(varied);
  });
});
