# comark-files

[![npm version](https://comark-ui.onmax.me/badge.svg?source=npm-version&package=comark-files&icon=npm)](https://npmx.dev/package/comark-files)
[![npm downloads](https://comark-ui.onmax.me/badge.svg?source=npm-downloads&package=comark-files&period=month&icon=npm)](https://npmx.dev/package/comark-files)
[![license](https://comark-ui.onmax.me/badge.svg?label=license&value=MIT)](https://npmx.dev/package/comark-files)
[![docs](https://comark-ui.onmax.me/badge.svg?label=docs&value=comark-ui.onmax.me)](https://comark-ui.onmax.me/files)

A folder of files as a browser, written in Markdown: the tree of the paths on the left, the selected file on the right. A Markdown file shows as prose with its source one click away; any other file is highlighted code. Laid out unboxed on the page like comark-diff's `::pull`, carrying `data-wide` to grow past the text column with a sticky tree and file head while the file flows at full height. A [Comark](https://comark.dev) plugin for HTML, Vue, React, and Svelte.

```sh
pnpm add comark comark-files
```

```ts
import { createHtmlRenderer } from "@comark/html";
import files, { components } from "comark-files/html";

const render = createHtmlRenderer({ plugins: [files()], components });
```

When using Shiki, put `files()` before `shiki()` so it can highlight the file sources and Markdown previews. If you also use code notes, put `codeNotes()` after `shiki()`.

Each fenced code block inside `::files` is a file, titled with its path in brackets after the language. An optional `#` and text after the path adds a short note beside the file's path when it needs one:

`````md
::files{title="Review skill" selected="skills/review/run.ts"}
````md [skills/review/SKILL.md] # the entry point
# Review

Read the **diff** first.
````

```ts [skills/review/run.ts]
export const run = () => 1;
```
::
`````

Without a script every file shows in turn and the tree's links jump to each; the script shows one file beside the tree. Markdown files keep `{name}` placeholders and `:word` as text, since a file is a document to read.

The plugin adds every problem to `meta.issues`: a code block with no path, anything but code blocks inside, two files with one path, a block with no files, a `selected` that is none of the files, and a prop the block doesn't read.

## Renderers

| Renderer | Import |
| --- | --- |
| `@comark/html` | `comark-files/html`: the script is inlined |
| `@comark/vue` | `comark-files/vue` |
| `@comark/react` | `comark-files/react` |
| `@comark/svelte` | `comark-files/svelte`, Svelte 5.20 or later |
