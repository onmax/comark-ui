# comark-ui

[![npm version](https://comark-ui.onmax.me/badge.svg?source=npm-version&package=comark-ui&icon=npm)](https://npmx.dev/package/comark-ui)
[![npm downloads](https://comark-ui.onmax.me/badge.svg?source=npm-downloads&package=comark-ui&period=month&icon=npm)](https://npmx.dev/package/comark-ui)
[![license](https://comark-ui.onmax.me/badge.svg?label=license&value=MIT)](https://npmx.dev/package/comark-ui)
[![docs](https://comark-ui.onmax.me/badge.svg?label=docs&value=comark-ui.onmax.me)](https://comark-ui.onmax.me/getting-started)

Every [Comark](https://comark.dev) block from [comark-ui](https://comark-ui.onmax.me) in one install, registered in the order they need, with one icon resolver shared by `:icon`, cards, details, file trees, tabs, and code actions.

```sh
pnpm add comark @comark/html comark-ui
```

```ts
import { createHtmlRenderer } from "@comark/html";
import comarkUi from "comark-ui/html";

const render = createHtmlRenderer(comarkUi());
```

## Read a component's Markdown

Use [comark-blocks](https://comark-ui.onmax.me/blocks) to define the insert template, props and named slots together. Import `defineBlocks` from `comark-ui/blocks` or install `comark-blocks` on its own.

Keep settings on the fence. Write the text as Markdown so a person can select it in an editor and an agent can change the same line in the file.

Use `blocks` when you parse the page. Each callback sees one matching component. It can move the contents of a direct child into a named slot and leave the other children in order.

```ts
import { parseMarkdown } from "comark";
import { blocks } from "comark-ui/blocks";

const markdown = `::field-note{tone="quiet"}
## **New** routes

Read [the map](/map).

- [Walk](/walk)
- [Ride](/ride)

> Leave before *noon*.
::
`;

const notes = blocks({
  "field-note"({ headings, props, hasSlot, slot, issue }) {
    if (headings[0]) {
      if (props.headline) issue("Remove the headline prop and keep the Markdown heading.");
      slot("headline", headings[0]);
    } else if (!props.headline && !hasSlot("headline")) issue("Add a Markdown heading.");
  },
});

const page = await parseMarkdown(markdown, { plugins: [notes] });
```

In Vue, render `<h2><slot name="headline" /></h2><slot />`. In Svelte, take `headline` and `children` from `$props()` and render `<h2>{@render headline?.()}</h2>{@render children?.()}`. Both keep the bold word. An existing named slot stays in place. Check `page.meta.issues` for conflicts and missing headings. Save the original Markdown with the editor codec. The slots belong to the rendered page.

If you only need data, call `readBlock(node)` on a Comark element. It leaves the element intact. Both APIs give you `headings`, `paragraphs`, `quotes`, `lists` with `items`, and `links` with `href`. Each part has its original `node`, its rich `children`, and plain `text`. Only links that stand alone count. The example returns Walk and Ride and leaves the map link in its sentence. With `autoUnwrap` on, Comark can unwrap a lone paragraph. Use `autoUnwrap: false` when you need that paragraph's wrapper.

For custom editor fields, import `readComponentProp` and `writeComponentProp` from `comark-ui/editor/props`. A string field named `:speaker` edits the reference in `:speaker="frontmatter.authors.0"`. A field named `speaker` writes a literal. Pass `undefined` to remove the prop.

## Options

Every plugin is on but `include`. Pass `false` to turn one off, which drops its components too, or an object to pass it options:

```ts
comarkUi({
  zoom: false,
  code: { actions: [{ id: "run", label: "Run" }] },
  github: { references: { repo: "owner/name" } },
  include: { root: "content" },
});
```

A few options depend on where you parse and what your site already does:

| Option | By default | Change it when |
| --- | --- | --- |
| `include` | Off, because it reads files from disk. | You want to paste files into a document: pass `{ root }`. |
| `cast`, `table`, `tests` | On, but they read no files. | Their blocks name files: pass `{ root }` or `{ read }`. |
| `chips` | Downloads each favicon and avatar while parsing. | You parse in a browser, which may not download another site's images: pass `{ download: false }`. |
| `typeset` | Styles the text around the blocks (headings, paragraphs, lists, tables, code, and quotes) from shadcn/typeset, on the same tokens and scoped to the document. | Your site already styles Markdown: pass `false`. |

## Styles

Most blocks add their own styles. Three cases need a line from you:

- **Server rendering.** When Vue, React, or Svelte render on a server, import `comark-ui/style.css`, every block's styles in one file, so the page doesn't shift when the components mount.
- **Text outside a document**, such as an editor. Import `comark-ui/typeset.css` and add the `comark-typeset` class. See [Typeset](https://comark-ui.onmax.me/guide/typeset).
- **CriticMarkup.** comark-critic has no component for its styles, so put the exported `criticCss` in the page.

## What it returns

| Field | What it holds |
| --- | --- |
| `plugins` | The parse plugins, in the order they need. |
| `components` | The renderer for each block, keyed by name. |
| `tags` | Every element a parsed document can hold besides the components. With the components' names, it's the allowlist for Comark's `security` plugin. |
| `blocks` | The blocks the plugins replace while parsing, such as `::code-group`, which a linter needs beside the components' names. |

## Render a parsed document

If a server already parsed your document, import Vue's `components` directly. This keeps the chart parsers and the rest of the parse preset out of the renderer bundle:

```ts
import { components } from "comark-ui/vue";
```

The map includes every Vue renderer and the typeset styles. Use `comarkUi(options).components` when you need the map to follow plugin options.

A page that renders only some blocks can import the same map from `comark-ui/vue/lazy`. Each block's package then loads the first time a document renders that block, and Vue's server renderer waits for it, so a server render still arrives drawn:

```ts
import { components } from "comark-ui/vue/lazy";
```

React and Svelte have the same map at `comark-ui/react/lazy` and `comark-ui/svelte/lazy`. In React each block is its own Suspense boundary, so a server render arrives drawn from a renderer that waits for Suspense, such as `renderToPipeableStream` or `prerender`; `renderToString` leaves the blocks to the browser. Svelte's server render can't wait, so load the blocks a document uses before you render it, on the server and again before hydrating:

```ts
import { components, preload } from "comark-ui/svelte/lazy";

await preload(tree);
```

To parse on that page too, take the parse plugins from `comark-ui/vue/plugins`, `comark-ui/react/plugins`, or `comark-ui/svelte/plugins`. Each gives the plugins of `comarkUi(options).plugins` and imports no renderer, so the lazy map still loads each block on first use:

```ts
import { plugins } from "comark-ui/vue/plugins";

const tree = await parseMarkdown(markdown, { plugins: plugins(options) });
```

`comark-ui/html/plugins` is the same for `comark-ui/html`. It also exports `names(options)`, every component and block name a document may write, for a linter or another tool that parses without rendering.

## Renderers

| Renderer | Import |
| --- | --- |
| `@comark/html` | `comark-ui/html` |
| `@comark/vue` | `comark-ui/vue` |
| `@comark/react` | `comark-ui/react` |
| `@comark/svelte` | `comark-ui/svelte` |

Vue, React, and Svelte leave out annotate and diff, which render only to HTML.

## Code highlighting

The preset colors code only with a Shiki you pass as `shiki`. `comark-ui/shiki` builds one that loads each grammar the first time a fence uses it, on Shiki's JavaScript regex engine, so it runs on Workers and in browsers. Install `shiki` too:

```ts
import { createLazyHighlighter } from "comark-ui/shiki";

comarkUi({
  shiki: createLazyHighlighter({
    languages: { typescript: () => import("shiki/langs/typescript.mjs") },
    themes: {
      light: () => import("shiki/themes/github-light.mjs"),
      dark: () => import("shiki/themes/github-dark.mjs"),
    },
  }),
});
```

See [Code highlighting](https://comark-ui.onmax.me/getting-started#code-highlighting).

## Editor

[Editor docs](https://comark-ui.onmax.me/guide/editor) cover setup, the Vue, React, and Svelte bindings, file uploads, and collaborative rooms.

`comark-ui/editor` is a [Tiptap](https://tiptap.dev) editor for Comark Markdown, with no DOM and no framework, so a server can convert documents with it too. Install `@tiptap/core`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-list`, `@tiptap/extension-image`, and `@tiptap/extension-table`.

| Export | What it does |
| --- | --- |
| `ComarkKit` | The schema: StarterKit, task lists, inline images (drawn as players for video and audio), tables, footnotes, definition lists, CriticMarkup, and Comark's components, slots, and comments, each keeping the attributes it has no field for. |
| `fromMarkdown`, `toMarkdown` | Convert between Markdown and the editor's JSON with Comark's own parser and writer. Front matter stays beside the document. |
| `checkMarkdown(markdown, { plugins })` | Whether the editor can save the document without changing what readers see, judged with the plugins the page renders with. A document it can't keep opens read-only. |
| `Upload` | Uploads pasted and dropped files, and the files the `chooseFiles` command picks. Each shows a placeholder with its progress until `upload(file, progress)` returns its URL. |
| `CodeHighlight` | Colors code blocks with the Shiki and themes the preset's `shiki` option takes, as decorations, so the Markdown stays plain. |
| `createEditorCodec({ plugins })` | `{ extensions, split, join, fromMarkdown, toMarkdown, verify }` for a collaborative room, such as ViteHub Realtime's `editor` option. A room keeps the body as the editor's document and the frontmatter as its fields, so a text edit never overwrites the metadata. |

`comark-ui/editor/vue` binds the editor to a Markdown string with `useComarkEditor(markdown)` or `<ComarkEditor v-model="markdown" />`. `comark-ui/editor/react` (needs `@tiptap/react`) has `useComarkEditor(markdown, { onChange })` and `<ComarkEditor markdown onChange />`, and `comark-ui/editor/svelte` has `createComarkEditor(() => markdown)` and `<ComarkEditor bind:value />`. All three share one `bindEditor` core. Only Vue has `CodeLanguageSelect`, a language select on each code block. Run `pnpm playground` in this package to try it.

## Agents

The package ships the [comark-ui agent skill](https://github.com/onmax/comark-ui/tree/main/skills/comark-ui): a `SKILL.md` that says how to install the plugins, which block shows what, and how to check the result, and a reference for each package. Install it with `vp dlx skills add onmax/comark-ui`, link it from `node_modules` with `vp dlx skills experimental_sync` (experimental), or bundle it in your own app from `comark-ui/skills/comark-ui/`, which always matches the plugins it installed. `vp` comes with [Vite+](https://viteplus.dev/guide/global-cli); without it, `pnpm dlx` takes the same arguments.

## Linting

[comark-linter](https://comark-ui.onmax.me/lint) finds `comark-ui` when it's installed and checks documents with its plugins and components.

## License

MIT
