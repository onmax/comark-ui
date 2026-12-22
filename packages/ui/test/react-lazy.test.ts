// @vitest-environment happy-dom
import { MarkdownDocument } from "@comark/react";
import { parseMarkdown } from "comark";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import tabs from "../../tabs/src/index.ts";
import { components } from "../src/react-lazy.ts";

it("loads a block's package the first time a document renders it", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const show = (value: Awaited<ReturnType<typeof parseMarkdown>>) =>
    root.render(createElement(MarkdownDocument, { value, components }));
  try {
    show(await parseMarkdown("Plain document."));
    await vi.waitFor(() => expect(host.textContent).toContain("Plain document."));
    expect(host.querySelector(".ct")).toBeNull();
    show(
      await parseMarkdown(
        `::tabs
:::tabs-item{label="First"}
First body.
:::
:::tabs-item{label="Second"}
Second body.
:::
::`,
        { plugins: [tabs()] },
      ),
    );
    await vi.waitFor(() => {
      expect(host.querySelectorAll(".ct-panel")).toHaveLength(2);
      expect(host.querySelector('[aria-selected="true"]')?.textContent).toBe("First");
      // The first import of a block's source takes a few seconds to transform.
    }, 20_000);
  } finally {
    root.unmount();
    host.remove();
  }
});
