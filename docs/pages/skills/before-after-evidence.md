---
title: Before/after evidence
description: Show a change with screenshots, a live Drop tour, a recording or a code diff.
icon: git-compare
keywords: PR evidence, screenshots, screen recording, animation, visual review, visual diff, UI change
tagline: Your agent captures both states the same way, measures each mark from the page or the pixels, and checks the document with Comark lint.
---

::skill{name="before-after-evidence"}
::

## What it does

The skill shows a visible change in two screenshots. A pair has both sides or none. If it can't capture the old state the same way as the new one, it stops and tells you what blocked it.

When the change is motion, such as an animation or a transition, the skill records a few seconds of it instead, since a still caught partway through looks broken. A new animation gets the after clip alone, and the first sentence says what happened before.

On a trusted preview with Drop site review, the same pair can open a live tour. Choose **Open preview tour**, then **Start Tour**. Each step points to the changed element and shows its earlier state. If the element takes setup to reach, the skill keeps the comparison static. Several static comparisons can share a video walkthrough.

For a code change, the skill shows the relevant lines in a `::diff` and puts the full PR in a collapsed `::pull`. For copy edits it marks the words that changed.

## When to use it

Ask in your own words, such as "Add before and after screenshots of the invite dialog to the PR." Your agent loads the skill for PR evidence and preview tours. To be sure, say "Use the before-after-evidence skill."

Choose by what you want:

- Use this skill to show what changed in a PR.
- A review with several findings, one of them visible: [Review document](/skills/review-document), with this compare as that finding's evidence.
- How a screen or flow works, not what changed: [Visual explanation](/skills/visual-explanation).

## What your agent needs

- **A browser it can drive**, such as Playwright, to capture both states and read each mark's box from the page. With only a screen recording or a design export, it measures marks in pixels.
- **ffmpeg**, for a change in motion, to turn the recorded frames into an mp4, and for a video tour of the screenshots.
- **@napi-rs/canvas**, only for a video walkthrough, which comark-annotate draws with, with no browser.
- **Both states of the change**, as deployments or commits it can run, or comparable images from a recording or design export.

## It's working if

- The two images are the same size and differ only where the change is.
- Each mark sits on the field, label, or button that changed, red before and green after, and nothing unchanged is marked. A guessed box on a half-width image lands on the neighbouring button, so the agent measures every mark.
- Each note uses words visible on its side.
- The document is one sentence, one line of steps to reach the screen, and the compare. Test runs and retries go in the agent's report to you, not in the evidence.
- A clip starts and ends at rest, plays by itself in a loop, and shows the motion the first sentence describes.
- A live tour opens on the most important change and points to one visible element per step.
