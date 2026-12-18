---
title: Markdown components
description: Turn a heading, a paragraph and a nested list into a trail card with comark-ui/blocks.
keywords: cms, components, blocks, slots, props, editor, agent
tagline: A Markdown component gives the headings, links and lists in your document a layout on the page.
group: Authoring tools
icon: blocks
blurb: Turn Markdown into a custom component
---

Here's the Markdown for one trail card in a hiking guide.

```text
::trail-card{variant="outline" href="/routes/marmot-ridge"}
## Marmot Ridge

Download [the map](/maps/marmot.pdf) before you lose signal.

- Distance
  - **8** km
- Climb
  - 320 m
::
```

On the page, Distance and Climb sit side by side with their values underneath. Click "the map" to open the PDF or anywhere else on the card to open the route.

## Features

- The editor gets a text field for the route URL and a menu of card styles.
- An agent can read the same settings and a sample card as JSON.
- If you forget the heading, the parser tells you which card needs a title.

## Usage

Use `defineBlocks` from `comark-ui/blocks` to describe the card, or [install the standalone package](#package).

### Decide what goes in Markdown

If you delete the sentence about downloading the map, the PDF link should go with it. The card should still open the route. That's why `[the map](/maps/marmot.pdf)` belongs in the paragraph and `href` goes on the opening fence.

I'd keep the distance in the list too. A numeric `distance` prop would make it awkward to bold just the **8** or add "each way" after the unit.

That leaves two props for the schema. The plugin can check that `href` is a URL and `variant` is one of the styles the card supports. Use the lowercase name from the fence as the key.

```ts [trails.ts]
import { defineBlocks } from "comark-ui/blocks";
import * as m from "markshape";

export const trails = defineBlocks({
  "trail-card": {
    label: "Trail card",
    description: "Start with the trail name, then list each stat with its value underneath.",
    template: `
      ## Marmot Ridge

      Download [the map](/maps/marmot.pdf) before you lose signal.

      - Distance
        - **8** km
      - Climb
        - 320 m
    `,
    schema: m.block("trail-card", {
      props: {
        href: m.optional(m.pipe(m.string(), m.url())),
        variant: m.optional(m.picklist(["plain", "outline"]), "plain"),
      },
      fragments: { headline: m.heading(), stats: m.optional(m.list()), body: m.richText() },
    }),
  },
});
```

### Insert a block

Call `await trails.create("trail-card")` in your insert menu. It wraps the `template` in a fence that starts with `::trail-card{variant="plain"}`. Only `variant` has a default, so the new card has no route URL yet.

Bind the Markdown string to `ComarkEditor` from `comark-ui/editor/vue`. Pass `trails.componentInfo` to the [editor](/guide/editor#your-own-blocks) so it knows which fields to show.

```vue
<ComarkEditor v-model="markdown" :components="trails.componentInfo" :plugins="[trails.plugin]" />
```

Pick `outline` and enter `/routes/marmot-ridge` in the settings panel. The [editor codec](/guide/editor) writes those settings on the fence. Save the resulting Markdown in your trail guide.

Give your agent the same file and `JSON.stringify(trails.componentInfo)`. It gets the template, content rules, prop types, defaults and choices. Functions stay in your app.

When a detour adds a kilometre, ask the agent to update the distance. Only one line changes.

```diff
 - Distance
-  - **8** km
+  - **9** km
```

### Render the page

Pass the saved Markdown to `@comark/vue`. The plugin uses the `content` rules to fill the slots in `TrailCard.vue`. The file still contains a heading and a list.

```vue [TrailPage.vue]
<script setup lang="ts">
import { Markdown } from "@comark/vue";
import { trails } from "./trails";
import TrailCard from "./TrailCard.vue";

defineProps<{ source: string }>();
</script>

<template>
  <Markdown :value="source" :plugins="[trails.plugin]" :components="{ 'trail-card': TrailCard }" />
</template>
```

The plugin puts the contents of the first heading in `headline`. You keep any emphasis and choose the heading level in the component. The `stats` slot gets the entire list. The sentence with the map link stays in the default slot.

```vue [TrailCard.vue]
<script setup lang="ts">
const { href, variant = "plain" } = defineProps<{ href?: string; variant?: string }>();
</script>

<template>
  <article class="trail" :class="{ outline: variant === 'outline' }">
    <h2>
      <a v-if="href" :href="href"><slot name="headline" /></a>
      <slot v-else name="headline" />
    </h2>
    <div class="directions"><slot /></div>
    <div class="stats"><slot name="stats" /></div>
  </article>
</template>

<style scoped>
.trail { position: relative; padding: 1rem; }
.outline { border: 1px solid; }
h2 a::after { content: ""; position: absolute; inset: 0; }
.directions :deep(a) { position: relative; z-index: 1; }
.stats :deep(ul) { list-style: none; padding: 0; margin: 0; }
.stats > :deep(ul) { display: flex; gap: 2rem; }
</style>
```

The title link stretches over the card. The map link sits above it so you can still click it. Add walking time as a third list item and it gets its own column.

In Svelte, render the `headline`, `children` and `stats` snippets in the same places.

## Examples

### Turn a list into a route card

The Vue example keeps the list intact. If your design calls for a `<dl>`, read the card before the plugin moves the list into the `stats` slot. Here `markdown` is the single card at the top of the page.

```ts
import { parseMarkdown } from "comark";
import { readBlock } from "comark-ui/blocks";

const { nodes } = await parseMarkdown(markdown);
const node = nodes[0];
if (!Array.isArray(node) || node[0] !== "trail-card") throw new Error("Expected a trail card");

const trail = readBlock(node);
const facts = (trail.lists[0]?.items ?? []).flatMap((item) => {
  const label = item.children[0];
  const value = readBlock(item.node).lists[0]?.items[0];
  return typeof label === "string" && value ? [{ label, value: value.children }] : [];
});
```

Render each `label` as plain text in a `<dt>` and the `value` nodes in a `<dd>`. Keeping the child nodes preserves the bold **8**. If you add a quote below the list, `trail.quotes[0]?.children` gives you the note to put beside a photo.

### Repeat a component

Use a list for trail stats. When each item needs its own setting, like a question that starts expanded, repeat a child component.

```ts
const FaqItem = m.block("faq-item", {
  props: { expanded: m.optional(m.boolean(), false) },
  fragments: { question: m.heading(), body: m.richText() },
});

const help = defineBlocks({
  faq: {
    label: "FAQ",
    description: "Add one faq-item per question.",
    schema: m.block("faq", {
      fragments: { items: m.pipe(m.array(FaqItem), m.minLength(1)) },
    }),
    template: `
      :::faq-item{:expanded="true"}
      ### Can I bring my dog?

      Dogs are welcome up to the pass.

      Keep them on a lead.
      :::
    `,
  },
  "faq-item": {
    label: "Question",
    description: "Start with a question heading. The rest is the answer.",
    schema: FaqItem,
  },
});
```

Wrap the questions in `::faq` and close it with `::`. Each child adds one colon at both ends. The parent's default slot holds all the items. Each item gets the heading in `question` and the full answer in its default slot.

### Read a gallery

For a gallery of trail photos, pass the original gallery element to `readBlock`. It reads pictures in list order and picks up the `href` of a link around a picture. It skips pictures inside sentences or nested components.

```ts
import { readBlock } from "comark-ui/blocks";

const gallery = readBlock(node);
const photos = gallery.images.map(({ src, alt, href }) => ({ src, alt, href }));
const cards = gallery.components("trail-card").map(({ node }) => readBlock(node));
```

### Check a list of links

On a route index, require at least one link. A check is an `m.check` on the block, and it sees what the schema read.

```ts
const hasLink = (nodes: m.Nodes): boolean =>
  nodes.some((node) => node.type === "link" || hasLink(node.children ?? []));

const routes = defineBlocks({
  routes: {
    label: "Routes",
    description: "List one link per route.",
    schema: m.pipe(
      m.block("routes", { fragments: { body: m.richText() } }),
      m.check<{ body: m.Nodes }>(({ body }) => hasLink(body), "Add a link to a route."),
    ),
  },
});
```

The plugin runs `setup` after the schema has filled its slots. Call `hasSlot` to check a slot or `slot` to fill one the schema cannot name, such as a slot filled from a nested component: `setup({ components, slot }) { const [map] = components("route-map"); if (map) slot("map", map, false); }`. Two fragments of one kind take the first and the second node, so `{ title: m.heading(), subtitle: m.heading() }` needs no `setup`. If you only need callbacks, use `blocks({ routes: callback })`, which can also report an `issue`.

## API

### Options

| Option | Description |
| --- | --- |
| `label`, `description` | Menu label and one sentence on how to write the block. |
| `props` | Per prop of the schema, a `description` for the editor and the `default` a new block starts with. Types and choices go in the schema. |
| `template` | Example Markdown inside a new block. |
| `schema` | A [markshape](https://github.com/words-with-agents/markshape) block with the same name as the key. Its `props` say what the fence takes. Its fragments say what the body holds, a block schema and `m.array` name the nested components, and `m.check` adds a check. A `heading`, `paragraph`, `list` or `quote` fragment fills the slot of its name. A schema with no `fragments` key takes any Markdown and `fragments: {}` takes none. Beside other fragments, add `m.richText()` to allow any other Markdown, or `m.richText({ blocks: [] })` to allow Markdown and no other nested component. Pass `autoUnwrap: false` to the Comark parser to keep a lone paragraph available for a slot. |
| `unwrap` | Per slot, `true` gives the content without its element and `false` keeps it. Only headings unwrap by default. |
| `slots` | Optional descriptions of named slots. |
| `setup` | A callback for slot mappings the schema cannot name. |

For a multiline `template`, put the opening and closing backticks on their own lines. The catalog and insert menu strip the common indentation. Leave a blank line between paragraphs and indent a nested list under the text of its parent item. If the template contains only code, use a fenced code block.

### Props

Declare each prop in the `props` of the schema. A prop is required unless you wrap it in `m.optional`. The second argument of `m.optional` is the value the block uses when the fence leaves the prop out, and a new block starts with it. Set the same value in your renderer.

A string prop needs a picklist, `m.url()` or `m.regex()`. Free text belongs in the body, so `defineBlocks` throws for a bare `m.string()`.

On the fence, prefix numbers, booleans and references with `:`.

| Prop | Example on the fence | In the schema |
| --- | --- | --- |
| Choice | `variant="outline"` | `variant: m.picklist(["plain", "outline"])` |
| URL | `href="/routes/marmot-ridge"` | `href: m.pipe(m.string(), m.url())` |
| Identifier | `icon="map-pin"` | `icon: m.pipe(m.string(), m.regex(/^[\w-]+$/, 'Use icon="walk" on the fence.'))` |
| Reference | `:guide="frontmatter.guides.0"` | `guide: m.bound()` |
| Number | `:count="3"` | `count: m.number()` |
| Boolean | `:featured="false"` | `featured: m.boolean()` |

A URL can use HTTP, HTTPS or `mailto:`, or be a path. A reference is a path into the page's data. Write `m.bound(m.string())` to also check the value it gives when the front matter has it. The data a page renders with is not known while parsing, so a path that names nothing yet is not reported.

The `props` option of the block describes these props and does not declare them. The editor shows the `description`. `create` writes the `default` on a new fence, which is how a reference gets its first path.

```ts
props: {
  variant: { description: "How the card is drawn." },
  guide: { default: "frontmatter.guides.0" },
},
```

`componentInfo` lists each prop with the type, choices and default read from the schema, and a reference under `:guide`.

### Functions

| Function | What it does |
| --- | --- |
| `trails.create("trail-card", body)` | Wraps `body` in a fence with the default props. An explicit body keeps its exact spacing. Omit it to use the template. |
| `readBlock(node)` | Reads the original element without changing it. Returns `children`, `headings`, `paragraphs`, `quotes`, `lists` with `items`, standalone `links`, `images` and `components(name)`. Use a part's `text`, rich `children` or original `node`. |
| `componentDefaults(componentInfo[tag])` | Gives you the initial attributes for an editor node. |
| `componentPropName(props, name, type)` | Finds the key as written in the document, including the colon on a reference. |
| `readComponentProp(props, key, type)` | Reads a typed value or the reference itself. With `"boolean"`, `"number"` or `"string"` the result has that type, or is `undefined` when the prop is not set. |
| `writeComponentProp(props, key, value)` | Returns the updated props. A leading colon on a string key keeps a reference. Pass `undefined` to remove a prop. |

### Issues

Check the saved Markdown before publishing.

```ts
import { parseMarkdown } from "comark";
import { trails } from "./trails";

const page = await parseMarkdown(markdown, { plugins: [trails.plugin] });
console.log(page.meta.issues);
```

Remove the heading from the second card and the parser tells you which one to fix.

```text
`::trail-card` 2: Add a heading for the `headline` slot.
```

The plugin keeps the original data when it reports a problem.

- Unknown props or invalid values.
- Unexpected or missing child components.
- Missing required slots or two sources for the same slot. You can write `#headline` in place of a heading. If you supply both, the plugin keeps both in place.
- Problems the schema reports, such as a check that fails or content that fits no fragment.

Coming from `content`, `children`, typed `props` or a `setup` check? Read the [migration guide](/blocks/migration).

Your app decides which issues block publication. See [Doctor](/doctor) for document checks. An invalid definition or default throws earlier, when you call `defineBlocks`.

### Package

The standalone package needs Comark and markshape, the one copy your schemas and the plugin share. Your app supplies the renderer and stores the Markdown.

```sh
pnpm add comark comark-blocks markshape
```

```ts
import { defineBlocks, readBlock } from "comark-blocks";
```
