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

### Insert a block

Use `notes.componentInfo` for the [editor's components](/guide/editor#your-own-blocks). Send the same map to an agent as JSON. It includes the template, the content rules, the prop types, their defaults and the available choices. Functions stay in your app.

Use `await notes.create("field-note")` in your insert menu. Pass Markdown as the second argument to replace the template. The fence gets the defaults, including bound strings such as `":guide": { type: "string", default: "frontmatter.guides.0" }`. For a multiline value or a value that contains both kinds of quotes, Comark writes a YAML props block. Nested blocks start and end with three colons inside this fence.

### Render the page

Register the site's component as `field-note`. In Vue, render `<h2><slot name="headline" /></h2><slot />`. The heading keeps its emphasis and the default slot keeps the list. In Svelte, render the `headline` and `children` snippets.

Save the original Markdown with the [editor codec](/guide/editor). Use the plugin to derive slots when parsing the saved page. An existing `#headline` can supply the slot. If a heading and an explicit slot both supply it, the plugin keeps both in place and reports the conflict.

## Examples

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
| `props` | Each prop has a `type` of `string`, `number`, `boolean` or `json`. Add a description, default or string options as needed. |
| `template` | Markdown inside a new block. |
| `content` | Each slot takes its contents `from` a direct `heading`, `list`, `quote` or `paragraph`. The first has `index: 0`. Set `required: true` to report a missing part. Use `autoUnwrap: false` when you need a lone paragraph to keep its wrapper. |
| `slots` | Optional descriptions of named slots. |
| `setup` | A callback for extra checks and mappings. |

### Functions

`readBlock(node)` leaves the element intact. It returns `children`, `headings`, `paragraphs`, `quotes`, `lists` with `items`, standalone `links`, `images` and `components(name)`. Read a part's `text`, rich `children` or original `node`.

Use `componentDefaults(componentInfo[tag])` for the initial attributes of an editor node. For a settings panel, use `componentPropName(props, name, type)` to find the stored spelling, then `readComponentProp(props, key, type)` and `writeComponentProp(props, key, value)`. A leading colon on a string key keeps a reference. Pass `undefined` to remove the prop.

### Issues

Look at `page.meta.issues` for missing required parts, conflicting slots and messages from `setup`. Each names the tag and its occurrence. Your app decides when to block publication. See [Doctor](/doctor) for document checks.

### Package

```sh
pnpm add comark comark-blocks
```

```ts
import { defineBlocks, readBlock } from "comark-blocks";
```
