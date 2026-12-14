import { createDocsParser } from "@vite-hub/docs/server";
import { expect, it } from "vite-plus/test";
import { walk } from "../../shared/nodes.ts";
import config from "../markdown.ts";

it("keeps rendered quiz citations but strips author-supplied HTML props", async () => {
  const parse = createDocsParser(config);
  const { nodes } = await parse(`:comark-html{html="untrusted"}

::recall{#lesson}
When?

#answer
After every task :cite[1].
::

::sources
1. [Event loops](https://example.com)
::`);
  const blocks: unknown[] = [];
  walk(nodes, (node) => {
    if (node[0] === "comark-html") blocks.push(node[1].html);
  });
  expect(blocks).not.toContain("untrusted");
  expect(blocks).toContainEqual(expect.stringContaining('id="cso-1-cite-1"'));
});
