import { createMarkdownParser, parseMarkdown } from "comark";
import { describe, expect, it } from "vite-plus/test";
import { plugins as reactPlugins } from "../src/react-plugins.ts";
import { plugins as sveltePlugins } from "../src/svelte-plugins.ts";
import { plugins as vuePlugins } from "../src/vue-plugins.ts";
import offline from "./fixtures/offline.ts";

const markdown = [
  "Intro.",
  "```ts showLineNumbers collapse={2-3}\nconst a = 1\nconst b = 2\nconst c = 3\nconst d = 4\n```",
  "After the fence.",
  "Closing words.",
].join("\n\n");

// Only a streaming parse records where each block starts, as `$`.
const shape = (nodes: unknown) =>
  JSON.parse(JSON.stringify(nodes, (key, value) => (key === "$" ? undefined : value)));

describe.each([
  ["vue", vuePlugins],
  ["react", reactPlugins],
  ["svelte", sveltePlugins],
] as const)("comark-ui/%s/plugins streaming", (_, plugins) => {
  it("ends a chunked parse with the AST of one parse, a fold inside a code fence included", async () => {
    const parse = createMarkdownParser({ plugins: plugins(offline) });
    let streamed = await parse("", { streaming: true });
    for (let end = 8; end < markdown.length + 8; end += 8)
      streamed = await parse(markdown.slice(0, end), { streaming: true });
    const whole = await parseMarkdown(markdown, { plugins: plugins(offline) });
    expect(JSON.stringify(streamed.nodes)).toContain('"ck-fold"');
    expect(shape(streamed.nodes)).toEqual(shape(whole.nodes));
  });
});
