# comark-blocks

Markdown is the source a writer and an agent can both edit. A component gives that text an interface. The editor saves the Markdown. The page derives rich slots from it.

**If a writer might select the words and make them bold, put them in the body.** A card's destination is a URL setting. Its title is a heading. A link inside a sentence is ordinary Markdown. For repeated content use a list or nested blocks. Keep settings small enough to validate.

```sh
pnpm add comark comark-blocks markshape
```

```ts
import { parseMarkdown } from "comark";
import { defineBlocks } from "comark-blocks";
import * as m from "markshape";

const page = defineBlocks({
  "trail-card": {
    label: "Trail card",
    description: "Start with a heading. Add directions and a list of stops.",
    template: `
      ## **Sunday** walk

      Bring [a map](/map).

      1. Station
         - Meet at the gate
      2. Hill
    `,
    schema: m.block("trail-card", {
      props: {
        href: m.optional(m.pipe(m.string(), m.url()), "/walk"),
        tone: m.optional(m.picklist(["quiet", "bright"]), "quiet"),
      },
      fragments: { title: m.heading(), stops: m.optional(m.list()), body: m.richText() },
    }),
  },
});

const markdown = await page.create("trail-card");
const doc = await parseMarkdown(markdown, { plugins: [page.plugin] });
```

Render the title inside a heading. Render the stops slot directly. It includes the complete ordered list. The paragraph stays in the default slot. Only headings unwrap by default. Set `unwrap: { stops: true }` to take another element's children. To read individual items use `readBlock(node).lists[0]?.items`.

Pass `page.componentInfo` to an editor or send it as JSON to an agent. Its `template` is a worked example. Blank lines separate paragraphs. Indent a continuation under the list item's text. The template drops source indentation when both backticks sit on their own lines. An explicit body passed to `create(tag, body)` keeps its whitespace.

## Repeat a component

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
      ### Can I cancel?

      Open [Settings](/settings).

      You keep access until renewal.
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

Use `::faq` and close it with `::`. Each child adds one colon at both ends. Render the parent's default slot for all the items. In each item, render the question slot and the default slot for the full answer.

## Choose a setting

Declare each prop in the schema: `m.boolean()`, `m.number()`, `m.picklist([…])`, or `m.string()` with `m.url()` or `m.regex()`. Wrap it in `m.optional` when the fence may leave it out, and give a second argument for the value the block uses then. Write `:expanded="true"` or `:count="3"`. For a binding, declare `author: m.bound()` and write `:author="frontmatter.author"`. Put free text and collections in the body.

The `props` option of a block only adds what a schema cannot say: a `description` for the editor and a `default` that a new block starts with.

Check `doc.meta.issues` before publishing. The plugin reports mistakes and keeps the original data. Your app controls storage, review and publication.

The same API ships in `comark-ui/blocks`. See [the guide](https://comark-ui.onmax.me/blocks) for images, repeated components and custom rules.

## Migrating

`content`, `children`, the types in `props` and checks in `setup` were replaced by a markshape `schema`. See the [migration guide](https://comark-ui.onmax.me/blocks/migration).
