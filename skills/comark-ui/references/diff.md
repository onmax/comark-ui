# Code changes

comark-diff draws a file's lines before and after as a suggested change, the way a pull request review shows one. Removed lines are red, added lines green, and the words that changed a shade deeper, under a header with the file and the count of lines added and removed. Use it to propose or explain an edit to one file.

## Syntax

````md
::diff{line=212 label="Suggested change"}
```ts [packages/zoom/src/client.ts]
function close() {
  dialog.close();
  history.back();
}
```
```ts
function close() {
  dialog.close();
  if (opened) history.back();
}
```
::
````

Inside go two fenced blocks, before then after, in the file's language, and nothing else. Leave the first block empty for a new file, or the second for a deleted one.

| Prop | What it does |
| --- | --- |
| `file` | The file's path. Defaults to the name on the first block, like `` ```ts [src/a.ts] ``; one of the two is required. |
| `line` | The file's line number of the first line in both blocks, a whole number from 1. Without it, the diff has no line numbers. |
| `label` | A heading before the file name, such as "Suggested change". |

A line a block highlights, like `` ```ts {2} ``, stays highlighted. `meta.issues` reports an unknown prop, content beside the blocks, a count of blocks other than two, a `diff` or `patch` block, a missing file name, two different file names or languages, a `line` that isn't a whole number from 1, a block over 200 lines, and a diff with no change.

## Keep it to the change

- Show one file per diff, with a few unchanged lines before and after the change. Split a change to two files into two diffs, and write explanations above or below the block.
- Copy both blocks from the file, and start them at the same line, since `line` numbers both from there. Take the number from the file; the plugin can't check it.
- For a change already written as a unified diff, such as `git diff` output, paste it into a `diff` fence outside `::diff`, as the [code reference](code.md) shows.

## Pull requests

`::pull` draws a pull request's whole diff, every file, in one block that starts closed: a card with the title and the counts until the reader opens it. Paste `git diff` output into a ```` ```diff ```` fence inside, as it is. Each file comes out highlighted in its language, lockfiles and builds start closed, and every line carries `data-path`, `data-old`, and `data-new`, so a host can pin a comment to it. With its script, each scope shows its tree beside one file at a time; without it, and in print, every file shows in turn.

`````md
::pull{title="Retry failed uploads" href="https://github.com/acme/app/pull/42"}
:::scope{title="Retry"}
An upload that fails tries once more before it reports the error.
````diff
diff --git a/src/upload.ts b/src/upload.ts
--- a/src/upload.ts
+++ b/src/upload.ts
@@ -10,3 +10,3 @@ export async function upload(file: File) {
   const body = new FormData();
-  const response = await fetch(url, { method: "POST", body });
+  const response = await retry(() => fetch(url, { method: "POST", body }));
````
:::
::
`````

| Prop | What it does |
| --- | --- |
| `title` | The heading on the closed card. "Code changes" without it. |
| `href` | The pull request's URL, linked when the block opens. |
| `open` | Starts the block open. |

- Take the diff against the branch it merges into, `git diff --src-prefix=a/ --dst-prefix=b/ --submodule=short origin/main...HEAD`, so it holds only the pull request's commits.
- Split it into `:::scope`s by intent, each with a `title`, a line on why its files change, and those files' part of the diff. [Scopes](https://comark-ui.onmax.me/diff/pull#scopes) on the block's page has the grouping rules.
- Wrap the fence in four backticks or more, longer than any fence the diff holds.
- `meta.issues` reports a `::pull` with no diff, a code block in it that isn't a git diff, a `:::scope` with no title or outside a `::pull`, and an unknown prop.

## Register

- In `comark-ui`: on, in `comark-ui/html` only.
- Alone: `pnpm add comark @comark/html comark-diff`, then `createHtmlRenderer({ plugins: [diff()], components })` with both from `comark-diff/html`. It renders only to HTML and takes no options. `::diff` needs no script; `::pull` inlines one, once per page, that shows one file of each scope at a time, and `scripts` from `comark-diff/html` holds it for a page's Content Security Policy. Add Comark's `shiki` plugin, in any order, to keep the code's highlighting.
