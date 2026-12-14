---
title: Files
description: A file browser written in Markdown, with the tree of paths beside the selected file.
keywords: files, file browser, file tree, code viewer, skill, folder, repository, markdown preview, source
tagline: A folder of files as a browser, with the tree on the left and the selected file on the right. Markdown shows as prose, with its source one click away.
group: Review blocks
icon: folder-tree
blurb: A file browser
credits: 'Layout from comark-diff''s <code>::pull</code>.'
---

::examples
:::example{label="Files"}
`````md
::files{title="Review skill"}
```md [skills/review/SKILL.md] # the entry point
---
name: review
description: Review a pull request for the pond.
---

# Review

Read the **diff** first, then the tests.

> Ask before you change a duck's name.
```

```ts [skills/review/run.ts]
export function run(diff: string) {
  return diff.split("\n").filter((line) => line.startsWith("+"));
}
```

```json [package.json]
{ "name": "pond-review", "type": "module" }
```
::
`````
:::

:::example{label="Selected"}
`````md
::files{selected="references/ducks.md"}
```md [SKILL.md]
# Ducks

See `references/ducks.md`.
```

```md [references/ducks.md]
## Ducks

14 ducks, each with a **name**.
```
::
`````
:::
::

## Features

- Each fenced code block inside `::files` is a file, titled with its path in brackets after the language. The tree is built from the paths, with a folder holding one folder shown as one row.
- A Markdown file shows as prose, parsed with the page's own plugins, with a switch to its source. Its front matter shows above the prose as a quiet block. Any other file is highlighted code.
- It lays out as comark-diff's `::pull` does: unboxed on the page, carrying `data-wide` so it grows past the text column when the page gives [wide blocks](/guide/typeset#wide-blocks) room. On desktop, the tree (`14rem`, or `16rem` from `56rem` wide) and the open file's head stay sticky while the file flows at full height; on a narrow screen, the tree sits above the file. Printed, every file shows in full.
- Without a script every file shows in turn, and the tree's links jump to each. The script shows one file at a time and keeps the tree's selection.

## Usage

Put a fenced code block for each file inside `::files`. Title each with its path in brackets after the language.

::example
````md
::files
```ts [src/pond.ts]
export const pond = 14;
```

```ts [src/ducks.ts]
export const ducks = 14;
```
::
````
::

A path may start with `./` or `/`, which is dropped. Every path must be its own.

### Markdown files

A file whose path ends in `.md` or `.markdown`, or whose language is `md`, shows as prose. Its source is one click away, under **Source**, and each is highlighted as any code block is.

Markdown inside the fence is plain text to the block around it. Write a fence of four backticks or more around a file that holds fences of its own, so the inner ones don't end it:

`````md
::files
````md [SKILL.md]
Run:

```sh
pnpm test
```
````
::
`````

A `{name}` placeholder or a `:word` in a file stays as written, instead of being read as an attribute or a component, because the file is a document to read, not one to run. Components of the file's own, such as `::files` in a file, aren't drawn either.

### Note

A `#` and text after a path is an optional note, shown beside the file's path in its head. Leave it out unless it adds what the tree and path don't say. Put it in the brackets or after them:

````md
```md [SKILL.md] # the entry point
```
````

### Selected

Use `selected` to open another file first. It takes a path as a code block's title has it. Without it, the first file opens.

### Title

Use `title` for a heading above the browser, with the number of files beside it.

## Accessibility

The tree is a navigation landmark named Files, and its links are the files. The one that is open has `aria-current="page"`, and each file is a section a link to its `id` reaches. The Preview and Source buttons say which is on with `aria-pressed`.

Without the script, every file reads in turn, and the tree's links jump to them.

### Keyboard interactions

| Key | Description |
| --- | --- |
| `Tab` | Moves focus through the tree's files, then the file's buttons and code. |
| `Enter` | Opens the focused file, or turns on the focused view. |

## For hosts

A page that shows the browser, such as a review tool, can open a file and follow which one the reader opens.

To open the file that holds an element, dispatch a bubbling `comark:reveal` event from it. The browser around it shows that file, or does nothing when the file is already shown or the element isn't in a browser:

```ts
const line = document.querySelector("#review-file-2 pre");
line?.dispatchEvent(new Event("comark:reveal", { bubbles: true }));
line?.scrollIntoView();
```

Each time the file shown changes, by a click in the tree, a link in the address, or a reveal, the browser dispatches `comark:select`. It bubbles, and its `detail` holds the file's `path` and its panel's `id`:

```ts
document.addEventListener("comark:select", (event) => {
  const { path, id } = (event as CustomEvent<{ path: string; id: string }>).detail;
  history.replaceState(null, "", `#${id}`);
  console.log(`Showing ${path}`);
});
```

Both need the script. Without it every file is already shown.

## API

### Props

| Prop | Default | Description |
| --- | --- | --- |
| `title` | — | Optional heading above the browser, with the file count beside it. |
| `selected` | the first file | The path of the file to open first. |

Each code block takes its path in brackets after its language, and a note after a `#`.

### Options

Pass options under `files` in `comarkUi()`, or to `files()` when you use it alone.

| Option | Default | Description |
| --- | --- | --- |
| `iconResolver` | — | Resolves each file's icon, from `createIcons()` in [comark-icon](/icon). Without it, every entry gets a plain glyph and nothing is fetched. `comarkUi()` passes the resolver built from the `icon` options. |
| `icons` | Iconify's vscode-icons | Icons by file name or extension, such as `{ ".vue": "logos:vue" }`, on top of the built-in ones. |

### Events

| Event | Detail | Description |
| --- | --- | --- |
| `comark:reveal` | — | Dispatch it, bubbling, from an element to open the file that holds it. |
| `comark:select` | `{ path, id }` | The file shown changed. It fires on the browser's `div` and bubbles up to the page. |

### Your own renderer

The parse plugin replaces the block with a `files` node. Its attributes are `uid` and `count`, and its children are a `header` with the title, and a `div` that holds a `nav` with the tree and a `div` with one `section` per file. A file's icon is a `files-icon` node with comark-icon's `image`, `ratio`, and `mask`.

### Issues

The plugin adds every problem to `meta.issues`, as [Validation](/guide/validation) describes:

- A code block with no path.
- Anything but code blocks inside the block, which doesn't render.
- Two files with the same path.
- A block with no files.
- A `selected` that is none of the files.
- A prop the block doesn't read.

Each one has its own rule in [Doctor](/doctor). Rendering never throws.

### Package

comark-ui brings `comark-files` and registers it. To use it alone, install it and pass the renderer's `components`:

```sh
pnpm add comark @comark/html comark-files
```

```ts
import { createHtmlRenderer } from "@comark/html";
import files, { components } from "comark-files/html";

const render = createHtmlRenderer({ plugins: [files()], components });
```

For Vue, React, or Svelte, import from `comark-files/vue`, `comark-files/react`, or `comark-files/svelte`. Svelte needs 5.20 or later. [Renderers](/guide/renderers) covers server rendering and using it with other plugins.

Put `files()` before `shiki()` so Shiki can highlight the file sources and Markdown previews. If you also use code notes, put `codeNotes()` after `shiki()`. When you render on a server, import `comark-files/style.css` with your own styles so the browser is styled before the components mount.

## Theme

The browser follows the shared tokens in [Theming](/guide/theming), as `::pull` does. The rules sit in a `comark` CSS layer, so any plain rule of yours wins.

### Shared tokens

| Token | Used for |
| --- | --- |
| `--comark-background` | The file head's base and the active view button's surface |
| `--comark-foreground` | The files' names, and the open view's label |
| `--comark-muted` | Folders, paths' directories, notes, and the other view's label |
| `--comark-border` | The file card's border and its head's rule |
| `--comark-accent` | File heads, the view switch's track, and the open file's row |
| `--comark-ring` | Focus rings |
| `--comark-radius` | The corners |
| `--comark-font` | The text |

### Variables

Set this on `.cfs` or any ancestor, such as `:root`:

| Variable | Default | Used for |
| --- | --- | --- |
| `--cfs-font` | the system monospace | Paths and the tree's names |

### Classes and attributes

| Selector | Is |
| --- | --- |
| `.cfs` | The block, a [wide block](/guide/typeset#wide-blocks) with `data-wide`, and `data-view` as `preview` or `source` once the script runs |
| `.cfs-title` | The heading bar |
| `.cfs-tree` | The tree, a `nav` |
| `.cfs-row` | Each folder and file in the tree, with `aria-current="page"` on the open file |
| `.cfs-panel` | Each file, with `data-inactive` while it's closed and `data-markdown` for a Markdown file |
| `.cfs-head` | A file's path and note |
| `.cfs-prose`, `.cfs-source` | A Markdown file's prose and its source |
| `[data-files-ready]` | On `<html>` once the script runs |
