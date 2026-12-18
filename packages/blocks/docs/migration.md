---
title: Move to markshape schemas
description: Replace the content, children and setup checks of defineBlocks with one markshape schema per block.
---

`defineBlocks` no longer has `content` or `children`, and `setup` no longer gets `issue`. One [markshape](https://github.com/words-with-agents/markshape) schema per block says what the body must hold. This is a breaking change.

Install markshape next to comark-blocks and import it where you define the blocks.

```ts
import * as m from "markshape";
```

The schema has the name of the block. `defineBlocks` throws when the two differ. `props`, `template`, `label`, `description` and `slots` stay as they are.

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
  fragments: { headline: m.heading(), stats: m.optional(m.list()), body: m.rest() },
}),
```

Add `m.rest()` to keep allowing any other Markdown. Without it, content that fits no fragment is reported.

## `unwrap`

`unwrap` moves out of the entry and becomes an option of the block, keyed by slot. A heading still unwraps by default.

```ts
// Before
content: { intro: { from: "paragraph", unwrap: true } },

// After
schema: m.block("group", { fragments: { intro: m.optional(m.paragraph()), body: m.rest() } }),
unwrap: { intro: true },
```

## `index`

A fragment takes the first node of its type that no earlier fragment took, so there is no index. Ask for the heading by depth when the levels differ.

```ts
// Before
content: { subtitle: { from: "heading", index: 1, required: true } },

// After
schema: m.block("guide", {
  fragments: { subtitle: m.heading(m.inline(), { depth: 3 }), body: m.rest() },
}),
```

When both headings have the same level, fill the slot in `setup`. This path does not report a missing heading.

```ts
setup({ headings, slot }) {
  if (headings[1]) slot("subtitle", headings[1]);
},
```

## `children`

`m.children` names a nested block that can repeat, and `m.minLength(1)` requires one. `m.child` takes exactly one. Any other nested component is still reported.

```ts
// Before
children: { "faq-item": { required: true } },

// After
schema: m.block("faq", {
  fragments: { items: m.pipe(m.children(FaqItem), m.minLength(1)) },
}),
```

`FaqItem` is the schema of the child. Give the same object to the child's own definition.

## Checks in `setup`

A check becomes an `m.custom` on the block. It returns `true` when the block is right, and its second argument is the sentence the author reads.

```ts
// Before
setup({ lists, issue }) {
  if (!lists.length) issue("Add a list of routes.");
},

// After
schema: m.pipe(
  m.block("routes", { fragments: { routes: m.optional(m.list()), body: m.rest() } }),
  m.custom<{ routes?: unknown[] }>(({ routes }) => !!routes?.length, "Add a list of routes."),
),
```

`setup` stays for slot mappings, with `slot` and `hasSlot`. The lower-level `blocks()` plugin is unchanged and still has `issue`.

## Issues

The rules and sentences for a missing slot, a missing child, an undeclared child, an unknown prop and an invalid prop are the same as before. New problems that only a schema finds, such as a paragraph that fits no fragment or a heading at the wrong level, come with markshape's sentence under `comark/plugin-issue`.

The catalog in `componentInfo` still lists `content` and `children` as plain data. They are now read from the schema.
