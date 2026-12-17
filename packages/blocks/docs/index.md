---
title: Markdown components
description: Define a component once for a CMS editor, an agent and the page that renders it.
keywords: cms, components, blocks, slots, props, editor, agent
tagline: A shared definition for the Markdown inside a component and the settings on its fence.
group: Authoring tools
icon: blocks
blurb: Define components for an editor and an agent
---

A writer selects **New** in an editor. An agent changes the same word in a file. Both edit this Markdown.

```text
::field-note{tone="quiet"}
## **New** routes

- [Walk](/walk)
- [Ride](/ride)
::
```

## Features

- One definition gives the editor its settings, an agent a pattern to follow and the page its rich slots.
- A missing heading can give the author a fix that names the block.
- The standalone package needs only Comark. Your app supplies the renderer, storage and publishing rules.

## Usage

Import `defineBlocks` from `comark-ui/blocks` or [install the standalone package](#package). Put the site's components in one map, keyed by their lowercase Markdown names, such as `field-note`.

```ts
import { parseMarkdown } from "comark";
import { defineBlocks } from "comark-ui/blocks";

const notes = defineBlocks({
  "field-note": {
    label: "Field note",
    description: "Start with a heading and list the routes.",
    props: { tone: { type: "string", default: "quiet", options: ["quiet", "bright"] } },
    template: "## **New** routes\n\n- [Walk](/walk)\n- [Ride](/ride)",
    content: { headline: { from: "heading", required: true } },
  },
});

const markdown = await notes.create("field-note");
const page = await parseMarkdown(markdown, { plugins: [notes.plugin] });
```

### Decide what goes in Markdown

Start with the text you want a writer to edit. If the writer can select a word and make it bold, keep it in the body. Map a heading to the title. Leave paragraphs, quotes and lists in the default slot unless the page needs to place them elsewhere.

A card can have a destination, such as `href: { type: "string", format: "url" }`. Put a link inside a sentence in the body as `[the map](/map)`. Its label and position travel with the sentence when someone edits it. For a collection, write a list or repeat a child component.

Use `options` for a closed choice. Use `format: "id"` for a single identifier made of letters, digits, underscores or hyphens. A URL can be HTTP, HTTPS or start with `/`, `./`, `../`, `#` or `?`. For a reference, use a colon on the name and `format: "reference"`. Write numbers and booleans as `:count="3"` and `:featured="false"`.

### Insert a block

Use `notes.componentInfo` for the [editor's components](/guide/editor#your-own-blocks). Send the same map to an agent as JSON. It includes the template, the content rules, the prop types, their defaults and the available choices. Functions stay in your app.

Use `await notes.create("field-note")` in your insert menu. This writes the defaults on the fence. For example, `":guide": { type: "string", format: "reference", default: "frontmatter.guides.0" }` inserts a reference to the first guide. Set the same defaults in your renderer for handwritten fences that omit a setting.

For a multiline template put each backtick on its own line. The catalog and insert menu remove common source indentation. Use a fenced code block for a template that contains only code. Blank lines separate paragraphs. Indent a nested list under the text of its parent item. Pass Markdown as the second argument to `create` to replace the template and keep the exact spacing.

### Render the page

Register the site's component as `field-note`. In Vue, render `<h2><slot name="headline" /></h2><slot />`. The heading keeps its emphasis and the default slot keeps the list. In Svelte, render the `headline` and `children` snippets.

Save the original Markdown with the [editor codec](/guide/editor). Use the plugin to derive slots when parsing the saved page. An existing `#headline` can supply the slot. If a heading and an explicit slot both supply it, the plugin keeps both in place and reports the conflict.

## Examples

### Repeat a component

```ts
const help = defineBlocks({
  faq: {
    label: "FAQ",
    description: "Add one faq-item per question.",
    children: { "faq-item": { required: true } },
    template: `
      :::faq-item{:expanded="true"}
      ### Can I cancel?

      Open [Settings](/settings).

      You keep access until renewal.
      :::
    `,
  },
  "faq-item": {
    label: "Question",
    description: "Start with a question heading. The rest is the answer.",
    props: { expanded: { type: "boolean", default: false } },
    content: { question: { from: "heading", required: true } },
  },
});
```

Use `::faq` and close it with `::`. Each child adds one colon at both ends. Render the parent's default slot for all the items. In each item, render the question slot and the default slot for the full answer.

### Turn a list into a route card

A writer can add a stop or change the distance in a list. A renderer can show the same data as a row of facts and put the quote beside a photo.

```text
::trail-card{href="/routes/marmot-ridge"}
## Marmot Ridge

- Distance
  - **8** km
- Climb
  - 320 m

> Look for marmots near the pass.
::
```

Read each label and its nested list from the original node. This example uses plain text for the labels. Keep the value's rich children to preserve the bold number.

```ts
import { textContent } from "comark/utils";
import { readBlock } from "comark-ui/blocks";

const trail = readBlock(node);
const facts = (trail.lists[0]?.items ?? []).flatMap((item) => {
  const label = item.children[0];
  const value = readBlock(item.node).lists[0]?.items[0];
  return label && value ? [{ label: textContent(label), value: value.children }] : [];
});
const note = trail.quotes[0]?.children;
```

Render each label as a `dt` and its value as a `dd`. The source still contains a list. For a component that needs just the list, map it to a slot and render that slot directly.

### Read a gallery

Call `readBlock(node)` on the original Comark element. A list of pictures gives you an ordered array of images. A link around a picture gives that image an `href`. Pictures in prose or in a nested component stay with their owner.

```ts
import { readBlock } from "comark-ui/blocks";

const gallery = readBlock(node);
const logos = gallery.images.map(({ src, alt, href }) => ({ src, alt, href }));
const cards = gallery.components("profile").map(({ node }) => readBlock(node));
```

### Check a list of links

Add a `setup` function to the definition for checks that depend on the site's content. The plugin runs it after the declared slots. It can call `issue`, `hasSlot` and `slot`. Use the lower-level `blocks({ "field-note": callback })` plugin for a map of callbacks alone.

```ts
const routes = defineBlocks({
  routes: {
    label: "Routes",
    description: "List one link per route.",
    setup({ links, issue }) {
      if (!links.length) issue("Add a link to a route.");
    },
  },
});
```

## API

### Options

| Option | Description |
| --- | --- |
| `label`, `description` | Menu label and one sentence on how to write the block. |
| `props` | A number, a boolean or a string with `options` or a `format`. Add a description and a typed default as needed. |
| `template` | Example Markdown inside a new block. |
| `children` | Allowed direct component names. Each can repeat. Set `required: true` for at least one. Omit this option to allow any nested component. |
| `content` | Each slot takes its contents `from` a direct `heading`, `list`, `quote` or `paragraph`. The first has `index: 0`. Set `required: true` to report a missing part. Only headings unwrap by default. Set `unwrap` to override this per slot. Pass `autoUnwrap: false` to the Comark parser to keep a lone paragraph available for mapping. |
| `slots` | Optional descriptions of named slots. |
| `setup` | A callback for extra checks and mappings. |

### Functions

`readBlock(node)` leaves the element intact. It returns `children`, `headings`, `paragraphs`, `quotes`, `lists` with `items`, standalone `links`, `images` and `components(name)`. Read a part's `text`, rich `children` or original `node`.

Use `componentDefaults(componentInfo[tag])` for the initial attributes of an editor node. For a settings panel, use `componentPropName(props, name, type)` to find the stored spelling, then `readComponentProp(props, key, type)` and `writeComponentProp(props, key, value)`. A leading colon on a string key keeps a reference. Pass `undefined` to remove the prop.

### Issues

Look at `page.meta.issues` for unknown props, invalid settings, unexpected children, missing parts, conflicting slots and messages from `setup`. The plugin preserves the data. A bad definition or default throws when you call `defineBlocks`. Each names the tag and its occurrence. Your app decides when to block publication. See [Doctor](/doctor) for document checks.

### Package

```sh
pnpm add comark comark-blocks
```

```ts
import { defineBlocks, readBlock } from "comark-blocks";
```
