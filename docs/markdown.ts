// The Comark plugins that @vite-hub/docs parses every page with, on the server: for the page route, search, and drafts.
import { join } from "node:path";
import { renderHtmlFromDocument } from "@comark/html";
import { defineComarkPlugin, type ElementNode } from "comark";
import security from "comark/plugins/security";
import { components as vueComponents } from "comark-ui/vue";
import type { DocsParserOptions } from "@vite-hub/docs/server";
import { playable, playLink } from "./play-link.ts";
import { browserPlugins, components as html } from "./plugins.ts";
import { studioPlugin } from "./studio.ts";
import bundle from "../packages/bundle/src/index.ts";
import { walk } from "../shared/nodes.ts";

// @vite-hub/docs draws the blocks that have only an HTML renderer (annotate, diff, quiz, and comments) after every
// plugin, in a `comark-html` node that its `ComarkHtml` shows. The studio's blocks are parsed apart from the page and
// timed as HTML in the studio plugin, so the studio draws them here first.
// The Vue components are named in PascalCase, `Tabs` for `tabs`.
const name = (tag: string) => tag.replaceAll("-", "").toLowerCase();
// Reserve the renderer's internal node before the studio and page plugins generate their own.
const sourceBlocks = defineComarkPlugin(() => ({
  name: "docs-source-blocks",
  post(state) {
    walk(state.tree.nodes, ([tag]) => {
      if (name(tag) === "comarkhtml") return "";
    });
  },
}));
const vue = new Set(Object.keys(vueComponents).map(name));
// comark-links' `span` only fixes how the HTML renderer writes `aria-hidden`, which Vue writes right.
const htmlOnly = Object.keys(html).filter((tag) => tag !== "span" && !vue.has(name(tag)));
const studioHtml = defineComarkPlugin(() => ({
  name: "docs-studio-html",
  async post(state) {
    const blocks: [ElementNode, ElementNode][] = [];
    walk(state.tree.nodes, (node) => {
      if (!htmlOnly.includes(node[0])) return;
      const drawn: ElementNode = ["comark-html", { block: node[0] }];
      blocks.push([node, drawn]);
      return drawn;
    });
    for (const [node, drawn] of blocks)
      drawn[1].rendered = await renderHtmlFromDocument({ nodes: [node] }, { components: html });
  },
}));

// The bundle examples measure two made-up builds of comark-bundle's test fixtures, found from the working directory as
// the images are. The playground and the Worker have no disk, so a `::bundle` there reports it reads nothing.
const builds = join(process.cwd(), "../packages/bundle/test/fixtures/vite");

// The pages measure `:time` from one moment, in English and UTC, so their examples read the same wherever the site is built.
const timeNow = { now: "2026-11-04T12:00:00Z", timeZone: "UTC", locale: "en" };
// The docs shell styles prose. Scoped preset styles are lost when zoom copies a block into its dialog.
const blocks = () =>
  browserPlugins({ "comark-time": timeNow }, { typeset: false }).map((plugin) =>
    plugin.name === "comark-bundle" ? bundle({ root: builds }) : plugin,
  );

// `#51` in the landing's studio links to this repository's issues.
const studio = studioPlugin(() => [
  ...browserPlugins(
    { "comark-time": timeNow, "comark-github": { references: { repo: "onmax/comark-ui" } } },
    { typeset: false },
  ),
  sourceBlocks(),
  security(),
  studioHtml(),
]);

export default {
  plugins: [...blocks(), sourceBlocks(), security(), studio],
  // An example opens in the playground with its Markdown; a Doctor rule's `::correct` and `::incorrect` don't.
  examples: {
    play: (source, tag) => (tag === "example" && playable(source) ? playLink(source) : undefined),
  },
} satisfies DocsParserOptions;
