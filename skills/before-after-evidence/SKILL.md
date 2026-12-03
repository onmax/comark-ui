---
name: before-after-evidence
description: Shows a visible change as two comparable screenshots, before and after, with marks measured from the source and checked in the rendered page, and a change in motion as a short recording. Use when a pull request, bug fix, or design change alters what people see or how it moves, or when someone asks for before/after screenshots, a recording, or visual evidence.
license: MIT
---

# Before/after evidence

A before/after is evidence when a reviewer can check every claim against the two images and nothing else. The reader can't repair a bad pair, so get three things right: two captures of the same view, marks on what changed, and notes in the words the screen shows.

This skill writes the document. Your host decides where it's published and who can open it.

## When the change is motion

An animation, a transition, a loading sequence, or feedback while dragging happens between frames, so record it. A still taken partway through a motion looks like a broken layout, and two of them can't show that anything moves. Follow [references/recording.md](references/recording.md) in place of steps 1 and 2, then write and check the document with steps 3 and 4, with the clip where the `::compare` goes.

- When the old behavior jumped straight to its end state, the after clip alone is the evidence, and the document's first sentence says what happened before.
- When the change retimes motion that already existed, such as its easing, its duration, or a stutter, record both sides with the same script.

## 1. Capture a comparable pair

Take the after capture from the branch or its preview, and the before capture from a deployment, or from a separate worktree at the base commit, that still behaves the old way. Do not use `git stash` to switch between them: worktrees of one repository share the stash, so another session can pop your changes. Capture both with the same viewport, zoom, theme, data, scroll position, and open menus, so the change is the only difference.

- Set up the state that shows the change before you capture: the long name that wrapped, the error that stayed hidden, the empty list.
- Clip both captures to one region around the change, the same rectangle on each side. A `::compare` gives each image under half the page width, where a full-page capture's text is too small to read.
- Pin anything that moves the layout between the two states, such as a vertically centered dialog that grows by one line, so the same element sits at the same place in both.

If you can't capture one side comparably, stop and say what blocked you. A description in place of a screenshot, or one side alone, isn't before/after evidence.

Done when both images exist, have the same size, and differ only where the change is.

## 2. Measure every mark

Marks take `x`, `y`, `w`, and `h` as percentages of the image. Measure them. An estimate drifts a few percent, which on a half-width image lands on the neighbouring button.

- **A page you captured:** read the element's box in the same browser, viewport, and state, minus the clip's offset. [references/measuring.md](references/measuring.md) has the snippet.
- **A still you didn't capture**, such as a frame from a screen recording, a design export, or an image attached to a bug report: there is no DOM to ask. Measure in image pixels and divide by the image's natural width and height. Confirm each box by cropping the image to it and looking at the crop, as the same reference shows.

Mark only what the eye could miss, at its own size: the field, the label, the button. That is usually one mark, in `green` on the after side. Mark the before, in `red`, only when its problem is an absence the eye can't find, such as a missing message. A change that fills the clip, or that the document's first sentence names, needs no mark.

Done when every mark has numbers you measured, and you can name the element or the pixel rectangle each came from.

## 3. Write the document

Start from [references/example.md](references/example.md) and keep its shape:

1. One sentence: what changed, and for whom.
2. One line of steps to reach the screen, so a reviewer can reproduce it.
3. The `::compare`, with no caption under the images. A note says what the image can't say by itself, such as why the change matters, in under ten words. Delete a note that quotes the screen's text, restates a number the screenshot shows, or repeats the first sentence. In a compare, write numbered notes: side notes need room beside each half-width image, and where they don't fit they stack under it with a letter on the screenshot.
4. A `::diff` of the line that caused it, only when the reader would otherwise ask.
5. Last, when the change is in a branch or pull request, its whole code as a `::pull`: paste the output of `git diff --src-prefix=a/ --dst-prefix=b/ --submodule=short origin/main...HEAD` into its ```` ```diff ```` fence, and pass the pull request's URL as `href`. Replace `main` if the pull request targets a different branch. It starts closed, so it costs the reader one line until they open it, and a host that takes comments can pin them to its lines. When the change has more than one intent, split the diff into `:::scope`s as [the block's page](https://comark-ui.onmax.me/diff/pull#scopes) says.

The reader looks at the images and skips the words around them, so every sentence you add has to earn its place. Put how the work went (checks, retries, CI) in your report to the user, not in the document. [references/blocks.md](references/blocks.md) has the syntax of each block.

Image `src` must be a URL the renderer can reach: a path next to the document, or an https URL your host gives you for the upload.

## 4. Check the render

1. Lint it, and fix until it reports no problems:

   ```sh
   version=$(npm view comark-linter version) &&
     vp dlx --package "comark-linter@$version" --package "comark-ui@$version" lint-comark evidence.md
   ```

   If the project already uses Comark UI, replace `$(npm view comark-linter version)` with its exact installed version. Without a version, `dlx` can reuse a release cached up to a day ago, which reports newer blocks as unknown components.

   These commands use the [global Vite+ CLI](https://viteplus.dev/guide/global-cli). Without it, `pnpm dlx` takes the same arguments.

2. Open the page where it will be read and take a screenshot of it. To check the screenshots alone, copy the whole `::compare` block, nested screenshots and annotations included, into `evidence-screenshots.md` beside `evidence.md`.

   Make comark-annotate a direct dependency of this workspace package. A transitive one isn't linked, and `@latest` can run a different release from the project's renderers. Match the version of the installed Comark UI packages: `pnpm add -D comark-annotate@<version>`, with `-w` at the workspace root. With no Comark UI packages installed, omit `@<version>`. Then run:

   ```sh
   vp exec comark-annotate render evidence-screenshots.md -o evidence-screenshots.html
   ```

   Without Vite+, use `pnpm exec` with the same arguments. Open `evidence-screenshots.html` and take a screenshot of it. This CLI renders annotate, carousel, and zoom only; check any `::diff`, `::pull`, or other blocks in the host's full Comark UI preview.

3. Check that each mark sits on its target and each note matches what its side shows. A clip should start by itself and loop in the page. Measure a mark that misses again from the source; a box moved by eye stays a guess.

Done when you've looked at the rendered page and every mark lands. Name any mark or block you couldn't check in your report.

## 5. Add a tour, when it helps

When the document has two or more marks or several compares, add a video tour of them under the compare: comark-annotate draws it from the marks you already measured, so it takes no new writing. Skip it for one small change. [references/tour.md](references/tour.md) has the commands and what to check.
