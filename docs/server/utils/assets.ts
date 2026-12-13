import { acceptsMarkdown } from "@vite-hub/content/markdown";

type Assets = { fetch: (request: Request) => Promise<Response> };

/** The response with `Accept` in its `Vary`, next to the tokens it has. A new response, since the assets' headers are immutable. */
function varyOnAccept(response: Response): Response {
  const vary = response.headers.get("vary");
  if (vary?.split(",").some((token) => ["*", "accept"].includes(token.trim().toLowerCase())))
    return response;
  const headers = new Headers(response.headers);
  headers.set("vary", vary ? `${vary}, Accept` : "Accept");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * The prerendered file for a request, from the assets binding: a page, a file, or the page's Markdown copy for an agent
 * that asks for Markdown. A path with no file returns nothing, and Nitro goes on to its own routes.
 */
export async function fromAssets(request: Request, assets: Assets): Promise<Response | undefined> {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const url = new URL(request.url);
  const negotiated = !/\.\w+$/.test(url.pathname);
  if (negotiated && acceptsMarkdown(request.headers.get("accept"))) {
    url.pathname = url.pathname === "/" ? "/raw/index.md" : `/raw${url.pathname}.md`;
    const markdown = await assets.fetch(new Request(url, request));
    if (markdown.ok || markdown.status === 304) return varyOnAccept(markdown);
  }
  const asset = await assets.fetch(request);
  if (asset.status !== 404) return negotiated ? varyOnAccept(asset) : asset;
}
