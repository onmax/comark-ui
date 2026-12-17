---
name: before-after-evidence
description: Use when a pull request needs evidence, someone asks for a before/after comparison or a preview tour, or a change to UI or motion needs screenshots or a recording.
license: MIT
---

# Before/after evidence

Choose the evidence a reviewer can check for each change.

- **Visible change.** Capture both states. Use `::before-after` for a compatible [live Drop preview](#live-drop-preview). Otherwise use `::compare`.
- **Motion.** [Record the interaction](references/recording.md). If it used to jump straight to the end, show the after clip and say what happened before. For a change in timing, easing or smoothness, record both states with the same script. Continue at step 3 with the clip in place of the images.
- **Code only.** Skip capture and measurement. Show the changed lines with `::diff` and the full PR with `::pull`.
- **Copy or documentation.** Use [suggestions and comments](references/blocks.md#comments) on the words in question, then check the document in step 4.

For Drop, first read the bundled `references/drop.md` when available. Otherwise look it up on the destination server. Fetch it at `/.well-known/skills/before-after-evidence/references/drop.md` or read `skill://before-after-evidence/references/drop.md` over MCP. Follow it for access, uploads, revisions and linking the PR. Other hosts supply their own publishing rules.

## 1. Capture a comparable pair

Take the after capture from the branch or its preview, and the before capture from a deployment, or from a separate worktree at the base commit, that still behaves the old way. Do not use `git stash` to switch between them: worktrees of one repository share the stash, so another session can pop your changes. Capture both with the same viewport, zoom, theme, data, scroll position, and open menus, so the change is the only difference.

- Set up the state that shows the change before you capture: the long name that wrapped, the error that stayed hidden, the empty list.
- Clip both captures to one region around the change, the same rectangle on each side. Include a shared landmark such as the section heading or row label. Check both images at 300 CSS pixels wide and adjust both crops together until the change is clear.
- Pin anything that moves the layout between the two states, such as a vertically centered dialog that grows by one line, so the same element sits at the same place in both.

If you can't capture one side comparably, stop and say what blocked you. A description in place of a screenshot, or one side alone, isn't before/after evidence.

Done when both images exist, have the same size, and differ only where the change is.

### Live Drop preview

Use a tour when Drop serves the publishing reference and the after page has an existing Drop site review with a tour-capable extension or `review.js`. Only use a preview trusted to see the before image and the step text. On a fresh visit, verify that a stable CSS selector matches exactly one visible target. Use `::compare` if any condition fails or the state needs setup.

Write one [top-level block](references/blocks.md#live-drop-preview) per change. Give both screenshots distinct page URLs in `href` and attach both captures as document `images` with relative `src` paths. Keep all after pages on one origin and leave their URL fragments empty. Give the most important steps the highest numeric `priority`, grouping ties by page in reading order. Name the difference in `title`.

Drop measures the live target and adds **Open preview tour** to the published comparison. Reviewers choose **Start Tour** on the preview. Use Drop's link as generated. Only screenshot marks need coordinates.

## 2. Measure every mark

Marks take `x`, `y`, `w`, and `h` as percentages of the image. Measure them. An estimate drifts a few percent, which on a half-width image lands on the neighbouring button.

- **A page you captured:** read the element's box in the same browser, viewport, and state, minus the clip's offset. [references/measuring.md](references/measuring.md) has the snippet.
- **A still you didn't capture**, such as a frame from a screen recording, a design export, or an image attached to a bug report: there is no DOM to ask. Measure in image pixels and divide by the image's natural width and height. Confirm each box by cropping the image to it and looking at the crop, as the same reference shows.

Mark only what the eye could miss, at its own size: the field, the label, the button. That is usually one mark, in `green` on the after side. Mark the before, in `red`, only when its problem is an absence the eye can't find, such as a missing message. A change that fills the clip, or that the document's first sentence names, needs no mark.

Done when every mark has numbers you measured, and you can name the element or the pixel rectangle each came from.

## 3. Write the document

Give each change a short heading when there are several. For a visual change, follow the [example](references/example.md) with the block you chose above.

1. Say what changed and for whom in one sentence.
2. One line of steps to reach the screen, so a reviewer can reproduce it.
3. The comparison or recording, without a caption. A note says what the image can't say by itself, such as why the change matters, in under ten words. Delete a note that quotes the screen's text, restates a number the screenshot shows, or repeats the first sentence. In a compare, write numbered notes: side notes need room beside each half-width image, and where they don't fit they stack under it with a letter on the screenshot.

### Code evidence

Copy a few real lines before and after into one `::diff` per file. Set `line` to the first line shown. Leave the first fence empty for a new file. When the same edit repeats, show it once and name the other files. Add a diff to visual evidence only when it explains the cause.

For a branch or pull request, include the full diff in a `::pull` only when the audience may see all its contents. Paste the output of `git diff --src-prefix=a/ --dst-prefix=b/ --submodule=short origin/main...HEAD` into its ```` ```diff ```` fence, and set `href` to the PR URL when available. Replace `main` if the pull request targets a different branch. It starts closed, so it costs the reader one line until they open it, and a host that takes comments can pin them to its lines. When the change has more than one intent, split the diff into `:::scope`s as [the block's page](https://comark-ui.onmax.me/diff/pull#scopes) says.

Keep checks, retries and CI in your report to the user. [references/blocks.md](references/blocks.md) has the syntax of each block.

Image `src` must be a URL the renderer can reach: a path next to the document, or an https URL your host gives you for the upload.

## 4. Check the evidence

Check each mark against the box you measured and each note against the words on its side of the comparison.

Hosts such as Drop run Comark lint on publish. Fix any problems they report and share the link after adding any tour. Open the document only if the user asks for a visual check.

For local files or hosts without lint, run Comark lint and fix every problem before handing it over.

```sh
version=$(npm view comark-linter version) &&
  vp dlx --package "comark-linter@$version" --package "comark-ui@$version" lint-comark evidence.md
```

If the project already uses Comark UI, replace `$(npm view comark-linter version)` with its exact installed version. Without a version, `dlx` can reuse a release cached up to a day ago, which reports newer blocks as unknown components.

These commands use the [global Vite+ CLI](https://viteplus.dev/guide/global-cli). Without it, `pnpm dlx` takes the same arguments.

## 5. Optional video for static comparisons

Skip this step for live tours and recordings. For several static comparisons or two or more marks, you can add a video under the comparison. `comark-annotate` draws it from the marks you already measured, so it takes no new writing. Skip it for one small change. [references/tour.md](references/tour.md) has the commands and what to check.
