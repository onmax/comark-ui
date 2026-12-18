---
title: Move to markshape schemas
description: Replace the content, children, prop types and setup checks of defineBlocks with one markshape schema per block.
---

`defineBlocks` no longer has `content` or `children`, `props` no longer declares types, and `setup` no longer gets `issue`. One [markshape](https://github.com/words-with-agents/markshape) schema per block says what the fence and the body must hold. This is a breaking change.

Install markshape next to comark-blocks and import it where you define the blocks.

```ts
import * as m from "markshape";
```

The schema has the name of the block, because a nested block is found by that name. `defineBlocks` throws when the two differ. `template`, `label`, `description` and `slots` stay as they are.

## `props`

The type of a prop moves into the `props` of the schema. A prop is required unless you wrap it in `m.optional`, so wrap each one to keep the old behaviour. A `default` becomes the second argument of `m.optional`.

```ts
// Before
props: {
  tone: { type: "string", options: ["quiet", "bright"], default: "quiet" },
  count: { type: "number" },
  featured: { type: "boolean", default: false },
},

// After
schema: m.block("trail-card", {
  props: {
    tone: m.optional(m.picklist(["quiet", "bright"]), "quiet"),
    count: m.optional(m.number()),
    featured: m.optional(m.boolean(), false),
  },
  fragments: { body: m.richText() },
}),
```

A block with no `fragments` key takes any Markdown, as if it said `body: m.richText()`. Write `fragments: {}` for a block that must stay empty: any Markdown in it is then reported.

### `format: "url"`

```ts
// Before
href: { type: "string", format: "url" },

// After
href: m.optional(m.pipe(m.string(), m.url())),
```

`m.url()` also takes `mailto:` and a relative path such as `maps/ridge.pdf`.

### `format: "id"`

A regex replaces it. Its second argument is the sentence the author reads.

```ts
// Before
icon: { type: "string", format: "id" },

// After
icon: m.optional(m.pipe(m.string(), m.regex(/^[\w-]+$/, 'Use icon="walk" on the fence.'))),
```

### `format: "reference"`

`m.bound()` replaces it, and the key loses its colon. The first path of a new block stays in `props`, since a schema cannot hold a path.

```ts
// Before
props: {
  ":author": { type: "string", format: "reference", default: "frontmatter.author" },
},

// After
props: { author: { default: "frontmatter.author" } },
schema: m.block("trail-card", {
  props: { author: m.optional(m.bound()) },
  fragments: { body: m.richText() },
}),
```

`author="Ada"` is now an invalid prop with the fix `Use :author="frontmatter.author" on the fence.` It was reported as an unknown prop before.

### `description`

A schema has no description per prop, so it stays in `props`, next to the `default` of a new block.

```ts
// Before
props: { tone: { type: "string", options: ["quiet", "bright"], description: "How loud the card is." } },

// After
props: { tone: { description: "How loud the card is." } },
```

`defineBlocks` throws when `props` names a prop the schema does not have. `componentInfo` still lists every prop with its `type`, `options` and `default`, now read from the schema.

### What is checked differently

- `count="3"` and `featured="true"` are read as a number and a boolean. Before, both needed the colon.
- `id`, `class`, `style`, `data-*` and `aria-*` are never unknown props.
- A prop without `m.optional` must be on the fence.

## `content`

A fragment replaces each entry. A fragment is required unless you wrap it in `m.optional`. A `heading`, `paragraph`, `list` or `quote` fragment fills the slot of its name, as before.

```ts
// Before
content: {
  headline: { from: "heading", required: true },
  stats: { from: "list" },
},

// After
schema: m.block("trail-card", {
  fragments: { headline: m.heading(), stats: m.optional(m.list()), body: m.richText() },
}),
```

Add `m.richText()` to keep allowing any other Markdown. Without it, content that fits no fragment is reported.

## `unwrap`

`unwrap` moves out of the entry and becomes an option of the block, keyed by slot. A heading still unwraps by default.

```ts
// Before
content: { intro: { from: "paragraph", unwrap: true } },

// After
schema: m.block("group", { fragments: { intro: m.optional(m.paragraph()), body: m.richText() } }),
unwrap: { intro: true },
```

## `index`

A fragment takes the first node of its type that no earlier fragment took. Two heading fragments take the first and the second heading, so name the first one too.

```ts
// Before
content: { subtitle: { from: "heading", index: 1, required: true } },

// After
schema: m.block("guide", {
  fragments: { title: m.heading(), subtitle: m.heading(), body: m.richText() },
}),
unwrap: { title: false },
```

The first heading now has a slot of its own and leaves the default slot. Render `<slot name="title" />` where the heading was. `unwrap: { title: false }` keeps its `h2` element. A missing second heading is reported as a missing `subtitle` slot.

## `children`

`m.array` names a nested block that can repeat, and `m.minLength(1)` requires one. The child's schema as a fragment takes exactly one, and `m.optional` of it takes one or none. A schema without `m.richText()` reports any other nested component, as before. With `m.richText()` the block takes any nested component, so list the ones it may hold: `m.richText({ blocks: [] })` takes none and `m.richText({ blocks: ["tip"] })` takes `:::tip`.

```ts
// Before
children: { "faq-item": { required: true } },

// After
schema: m.block("faq", {
  fragments: { items: m.pipe(m.array(FaqItem), m.minLength(1)) },
}),
```

`FaqItem` is the schema of the child. Give the same object to the child's own definition.

## Checks in `setup`

A check becomes an `m.check` on the block. It returns `true` when the block is right, and its second argument is the sentence the author reads.

```ts
// Before
setup({ lists, issue }) {
  if (!lists.length) issue("Add a list of routes.");
},

// After
schema: m.pipe(
  m.block("routes", { fragments: { routes: m.optional(m.list()), body: m.richText() } }),
  m.check<{ routes?: unknown[] }>(({ routes }) => !!routes?.length, "Add a list of routes."),
),
```

To change the sentence of a missing heading, add `m.missing` to the fragment: `m.pipe(m.heading(), m.missing("Name the route in a heading."))`.

`setup` stays for slot mappings, with `slot` and `hasSlot`. The lower-level `blocks()` plugin is unchanged and still has `issue`.

## Issues

The rules and sentences for a missing slot, a missing child, an undeclared child, an unknown prop and an invalid prop are the same as before. New problems that only a schema finds, such as a paragraph that fits no fragment or a heading at the wrong level, come with markshape's sentence under `comark/plugin-issue`.

The catalog in `componentInfo` still lists `content` and `children` as plain data. They are now read from the schema.
