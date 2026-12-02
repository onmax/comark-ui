---
title: Pull request
description: A pull request's whole diff in Markdown, grouped by scope, in one block that starts closed.
keywords: pull request, code review, git diff, changed files, review guide, scopes, PR evidence
tagline: Every file a pull request changes, from its git diff, grouped by what each part does, folded until the reader opens it.
---

::examples
:::example{label="Grouped by scope"}
````md
::pull{title="Retry failed uploads" href="https://github.com/acme/app/pull/42" open}
:::scope{title="Retry"}
An upload that fails tries once more before it reports the error.
```diff
diff --git a/src/upload.ts b/src/upload.ts
--- a/src/upload.ts
+++ b/src/upload.ts
@@ -10,5 +10,6 @@ export async function upload(file: File) {
   const body = new FormData();
   body.append("file", file);
-  const response = await fetch(url, { method: "POST", body });
+  const response = await retry(() => fetch(url, { method: "POST", body }));
+  if (!response.ok) throw new Error(response.statusText);
   return response.json();
 }
diff --git a/src/retry.ts b/src/retry.ts
new file mode 100644
--- /dev/null
+++ b/src/retry.ts
@@ -0,0 +1,3 @@
+export async function retry<T>(run: () => Promise<T>) {
+  return run().catch(() => run());
+}
```
:::
::
````
:::

:::example{label="Closed"}
````md
::pull{title="Code changes"}
```diff
diff --git a/src/limits.ts b/src/limits.ts
--- a/src/limits.ts
+++ b/src/limits.ts
@@ -1,3 +1,3 @@
 // How many filters a view keeps.
-export const MAX_FILTERS = 3;
+export const MAX_FILTERS = 5;
 export const MAX_SORTS = 2;
```
::
````
:::
::

## Features

- Paste `git diff` output as it is: every file, hunk, rename, new and deleted file comes out of it.
- Each file is highlighted in its own language, with the words that changed between a removed and an added line a shade deeper, as in [Diff](/diff).
- The block starts closed, a one-line card with the title and the counts, so a long change doesn't push the rest of the page down.
- `:::scope` groups files by what they do together, each with a title and a line on why, the way a review guide reads.
- Lockfiles, builds, and minified files start closed and aren't highlighted.
- Every line carries its file and line numbers in `data-` attributes, so a host can pin a comment to it.

## Usage

Write `::pull` with a ` ```diff ` fence inside, holding the output of `git diff`.

::example
````md
::pull
```diff
diff --git a/src/limits.ts b/src/limits.ts
--- a/src/limits.ts
+++ b/src/limits.ts
@@ -1,2 +1,2 @@
-export const MAX_FILTERS = 3;
+export const MAX_FILTERS = 5;
 export const MAX_SORTS = 2;
```
::
````
::

> [!NOTE]
> For a pull request, take the diff against the branch it merges into: `git diff origin/main...HEAD`. Wrap the fence in four backticks when the diff itself holds a fence.

### Title

Use the `title` prop to name the change on the closed card. It reads "Code changes" without it.

### Link

Use the `href` prop to link the pull request. The link shows at the top when the block opens.

### Open

Use the `open` prop to start the block open, for a page where the code is the point.

### Scopes

Use `:::scope` to group the files that change together. Give each a `title`, write a line on what they do, and paste their part of the diff under it. The file list at the top keeps them in that order.

::example
````md
::pull{open}
:::scope{title="Limits"}
Views keep five filters instead of three.
```diff
diff --git a/src/limits.ts b/src/limits.ts
--- a/src/limits.ts
+++ b/src/limits.ts
@@ -1,2 +1,2 @@
-export const MAX_FILTERS = 3;
+export const MAX_FILTERS = 5;
 export const MAX_SORTS = 2;
```
:::
::
````
::

## Accessibility

The block is a native `<details>`, and so is each file, so a keyboard opens them with Enter or Space and a screen reader hears whether each is expanded. Each file's code scrolls in its own named region, a tab stop. The list of changed files links to each file.

### Keyboard interactions

| Key | Description |
| --- | --- |
| `Enter`, `Space` | Opens or closes the focused block or file. |
| `Tab` | Moves to the next file, link, or code region. |
| `ArrowLeft`, `ArrowRight` | Scrolls a focused code region sideways. |

## API

### Props

#### `::pull`

| Prop | Default | Description |
| --- | --- | --- |
| `title` | `Code changes` | The heading on the closed card. |
| `href` | — | The pull request's URL, an `http` or `https` link shown when the block opens. |
| `open` | `false` | Starts the block open. |

#### `:::scope`

| Prop | Default | Description |
| --- | --- | --- |
| `title` | — | What the scope's files do together. Required. |

### Issues

The plugin adds every problem to `meta.issues`, as [Validation](/guide/validation) describes:

- A `::pull` with no git diff inside.
- A code block inside a `::pull` that isn't a git diff.
- A `:::scope` with no title, or one outside a `::pull`.
- A prop `::pull` or `:::scope` doesn't read.

Each kind has its own rule in [Doctor](/doctor).

### Package

`comark-diff` draws it. [Diff](/diff#package) installs it alone; add Comark's `shiki` plugin, in any order, to highlight each file.

## Theme

The block and each file are framed like a [Diff](/diff#theme), with the same tokens and variables, set on `.cd-pull`.

### Classes and attributes

| Selector | Is |
| --- | --- |
| `details.cd-pull` | The block |
| `.cd-pull-head` | Its summary: the icon, the title, the file count, and the counts |
| `.cd-pull-link` | The pull request's link |
| `.cd-files` | The list of changed files |
| `.cd-scope` | A scope, with `.cd-scope-title` and `.cd-scope-summary` |
| `details.cd-pull-file` | A file, with its path in `data-path` |
| `.cd-pull-file-head` | A file's summary: its path, `.cd-status` for an added, deleted, or renamed file, and its counts |
| `tr.cd-hunk` | A hunk's `@@` line |
| `tr.cd-del`, `tr.cd-add`, `tr.cd-same` | A line, with its line numbers in `data-old` and `data-new` |
| `.cd-chevron` | The chevron a block or file turns |
