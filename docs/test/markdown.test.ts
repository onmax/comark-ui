import { readFileSync } from "node:fs";
import { createDocsParser } from "@vite-hub/docs/server";
import security from "comark/plugins/security";
import { expect, it } from "vite-plus/test";
import { walk } from "../../shared/nodes.ts";
import config from "../markdown.ts";

it("keeps permitted page images while enforcing the configured policy", async () => {
  const parse = createDocsParser({
    ...config,
    plugins: [
      ...config.plugins,
      security({ allowedImagePrefixes: ["https://allowed.test/", "data:"] }),
    ],
  });
  const { nodes } = await parse(`:icon{name="/icons/dot.svg"}

:icon{name="https://blocked.test/icon.svg"}

:badge[ready]{label="build" icon="package"}`);
  const icons: unknown[] = [];
  const badges: unknown[] = [];
  walk(nodes, ([tag, { image }]) => {
    if (tag === "icon") icons.push(image);
    if (tag === "badge") badges.push(image);
  });
  expect(icons).toContain("/icons/dot.svg");
  expect(icons).not.toContain("https://blocked.test/icon.svg");
  expect(badges).toContainEqual(expect.stringContaining("data:image/svg+xml,"));
});

it("keeps rendered quiz citations but strips author-supplied HTML props", async () => {
  const parse = createDocsParser(config);
  const { nodes } = await parse(`:comark-html{html="untrusted" rendered="untrusted"}

::recall{#lesson}
When?

#answer
After every task :cite[1].
::

::sources
1. [Event loops](https://example.com)
::`);
  const blocks: unknown[] = [];
  walk(nodes, ([tag, { html, rendered }]) => {
    if (tag !== "comark-html") return;
    expect(html).toBeUndefined();
    blocks.push(rendered);
  });
  expect(blocks).not.toContain("untrusted");
  expect(blocks).toContainEqual(expect.stringContaining('id="cso-1-cite-1"'));
});

// The studio parses and highlights both the draft and the correction while rendering the page.
it("keeps the timed annotations in the landing page demo", { timeout: 20_000 }, async () => {
  const parse = createDocsParser(config);
  const { nodes } = await parse(
    readFileSync(new URL("../pages/index.md", import.meta.url), "utf8"),
  );
  const blocks: unknown[] = [];
  walk(nodes, ([tag, { rendered }]) => {
    if (tag === "comark-html") blocks.push(rendered);
  });
  expect(blocks).toContainEqual(expect.stringMatching(/data-fixed data-at="\d+"/));
});
