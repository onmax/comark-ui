# Files

comark-files draws a folder of files as a browser: the tree of their paths on the left, the selected file on the right. Use it when a reader needs to see several whole files and how they sit together, such as a skill with its references, a config and the code it drives, or a project's starter files. For what a change did to a tree, use [file-tree](file-tree.md).

## Syntax

`````md
::files{title="Review skill" selected="skills/review/run.ts"}
````md [skills/review/SKILL.md] # the entry point
---
name: review
---

# Review

Read the **diff** first.
````

```ts [skills/review/run.ts]
export const run = () => 1;
```
::
`````

Each fenced code block inside `::files` is a file, titled with its path in brackets after the language.

| Written | What it does |
| --- | --- |
| `[path/to/file.ts]` after the language | The file's place in the tree. Required, and different for every file. A leading `./` or `/` is dropped. |
| `# note` after the path, in or after the brackets | Optional short note beside the file's path; leave it out unless it adds what the tree and path don't say. |
| `title` on `::files` | Optional heading above the browser, with the file count beside it; name what the reader is browsing. |
| `selected` on `::files` | The path of the file to open first. Without it, the first. |

## Rules

- A file whose path ends in `.md` or `.markdown`, or whose language is `md`, shows as prose, with its front matter above it and a Preview and Source switch. Any other file is highlighted code.
- Use a fence of four backticks or more around a file that has fences of its own.
- Put only code blocks inside. Text or any other block there doesn't render, and the plugin reports it.
- `{name}` and `:word` inside a Markdown file stay text, so a skill file can be shown as written.
- Write explanation outside the block.

## For hosts

- `.cfs` carries `data-wide` and sits unboxed on the page, flowing at full height with a sticky tree and file head on desktop, so it grows past the text column when the page sets `--comark-wide-start` and `--comark-wide-end`.
- Dispatch a bubbling `comark:reveal` event from any element in a file to show that file. It does nothing when the file is already shown.
- Each change of the file shown (a click in the tree, a link in the address, or a reveal) dispatches a bubbling `comark:select` on the browser, with `detail: { path, id }`.
- Both need the script.

## Register

- In `comark-ui`: on, under the key `files`. The preset passes its shared icon resolver, so each file gets its type's icon from Iconify's vscode-icons set. Without a resolver, every entry gets a plain glyph and nothing is fetched.
- Alone: `pnpm add comark @comark/html comark-files`, then `createHtmlRenderer({ plugins: [files()], components })` with both from `comark-files/html`. Register it after the plugins your Markdown files use, so each file's prose is parsed with them. Without its script every file shows in turn and the tree's links jump to each. `comark-files/vue`, `/react`, and `/svelte` render it too.
