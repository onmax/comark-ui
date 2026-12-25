import type { Page } from "@playwright/test";
import type { mermaidApp } from "../packages/ui/test/mermaid-app.ts";

/** What `test/fixtures/mermaid-app.ts` puts on the page's `window`. */
type Show = (target: HTMLElement, content: string, hydrating: boolean) => void;
export type App = {
  app: Record<"react" | "svelte", Show> & {
    recovered: string[];
    rendered: number;
    updateSvelte(content: string): void;
  };
};

/**
 * Opens a page that holds `html` and the browser build of the diagrams, served file by file. The page decides nothing
 * about Pele's file: a test can hold it back, drop it, and count how often the page asked for it.
 */
export async function openApp(
  page: Page,
  app: Awaited<ReturnType<typeof mermaidApp>>,
  html: string,
) {
  const control = {
    requests: 0,
    dropped: false,
    // Resolves when the test lets the file through.
    gate: Promise.resolve(),
    hold() {
      let open = () => {};
      control.gate = new Promise((resolve) => (open = resolve));
      return open;
    },
  };
  await page.route("http://app.test/**", async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (name === "") {
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><body style="width:46rem"><div id="root">${html}</div><script type="module" src="/app.js"></script></body></html>`,
      });
    }
    const code = app.files.get(name);
    if (code === undefined) return route.fulfill({ status: 404 });
    if (app.pele.has(name)) {
      control.requests += 1;
      await control.gate;
      if (control.dropped) return route.abort("connectionreset");
    }
    return route.fulfill({ contentType: "text/javascript", body: code });
  });
  await page.goto("http://app.test/");
  await page.waitForFunction(() => "app" in window);
  return control;
}
