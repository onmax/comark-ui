---
title: Carousel
description: A carousel of any Markdown content, and a captioned grid of images, written in Markdown.
keywords: slider, slideshow, slides, gallery, image grid, photo grid, captions, swiper, walkthrough, scroll snap
tagline: A row of slides that scroll and snap, holding images, code, or any other block, and a wrapping grid of captioned images.
group: Page behavior
icon: gallery-horizontal-end
blurb: Slides of any content
---

::examples
:::example{label="Images"}
```md
::carousel{title="Filters"}
![Filter toolbar wrapping](/before.png)

![Filter toolbar on one row](/after.png)

![Office correlations dashboard](/dashboard.png)
::
```
:::

:::example{label="Titled slides"}
````md
::carousel{title="Setup"}
:::slide{title="Install"}
```sh
pnpm add comark @comark/html comark-carousel
```
:::

:::slide{title="Register"}
Pass the plugin and its `components` to the renderer.
:::

:::slide{title="Write"}
> Each `:::slide` is one slide, however many blocks it holds.
:::
::
````
:::

:::example{label="Two columns"}
```md
::carousel{columns=2}
![Before](/before.png)

![After](/after.png)
::
```
:::

:::example{label="Gallery"}
```md
::gallery{columns=3}
![Filter toolbar wrapping onto two rows](/before.png "Before: the toolbar wraps")

![Filter toolbar on one row](/after.png)
**After:** one row at any width.

![Office correlations dashboard](/dashboard.png)
**Dashboard.** Pigeons, by [moon phase](/charts).
::
```
:::
::

## Features

- Every block inside `::carousel` is a slide, and a `:::slide` holds several blocks.
- Slides scroll and snap with no script, with a scrollbar to reach the others.
- The script swaps the scrollbar for arrows, a slide counter, and arrow keys.
- A click zooms a slide, and the zoomed view pages through the others.
- Screen readers hear each slide's position, such as "2 of 3".
- `::gallery` is the other block: a wrapping grid of images, each a captioned `<figure>` whose image opens in the same zoomed view.

## Usage

Put blocks inside `::carousel`. Each one is a slide.

::example
```md
::carousel
![Filter toolbar wrapping](/before.png)

![Filter toolbar on one row](/after.png)
::
```
::

### Title

Use the `title` prop to name the carousel for screen readers. It's also the heading of a zoomed slide with no title or image of its own.

::example
```md
::carousel{title="Filters"}
![Filter toolbar wrapping](/before.png)

![Filter toolbar on one row](/after.png)
::
```
::

> [!NOTE]
> Each slide takes `title` and `zoom` while parsing. Bind them to the document or its frontmatter, not to render-time data.

### Columns

Use the `columns` prop to show 2 or 3 slides at once on a wide page. The counter then names every slide in view, such as `2–3 / 5`. A narrow page shows one slide at a time, with the edge of the next one peeking in.

::example
```md
::carousel{columns=2}
![Before](/before.png)

![After](/after.png)
::
```
::

> [!NOTE]
> `columns` takes 1, 2, or 3. Any other value adds an issue.

### Zoom

Use the `zoom` prop to turn zoom off. Slides then don't zoom on a click and aren't tab stops.

```md
::carousel{zoom=false}
![Filter toolbar wrapping](/before.png)

![Filter toolbar on one row](/after.png)
::
```

### Slides

Use `:::slide` to put several blocks in one slide. Use its `title` prop to set the slide's heading when it's zoomed.

::example
````md
::carousel{title="Setup"}
:::slide{title="Install"}
```sh
pnpm add comark @comark/html comark-carousel
```
:::

:::slide{title="Register"}
Pass the plugin and its `components` to the renderer.
:::
::
````
::

> [!NOTE]
> Once a carousel has a `:::slide`, only its slides count, and the plugin drops and reports anything else. A `:::slide` outside a carousel renders as plain content.

## Gallery

Use `::gallery` when the images belong side by side and the reader should see them all at once, such as a dozen photos with a line each. Use a carousel for a sequence the reader pages through, and one image after another when each needs the full width.

::example
```md
::gallery{columns=3}
![Filter toolbar wrapping onto two rows](/before.png "Before: the toolbar wraps")

![Filter toolbar on one row](/after.png)
**After:** one row at any width.

![Office correlations dashboard](/dashboard.png)
**Dashboard.** Pigeons, by [moon phase](/charts).
::
```
::

Every image is one cell, a `<figure>`, whether the images sit in separate paragraphs or on consecutive lines of one. The cells share one shape, `4 / 3`, and each image is cropped to it. The zoomed view shows the whole image with its caption as the title, and pages through the gallery's images.

### Captions

A cell's caption is the image's title, or the inline content on the lines after the image in the same paragraph, with its bold, links, and code kept. Lines after the image join into one caption.

When an image has both, the line is the caption and the title stays on the image as its tooltip.

> [!NOTE]
> Put nothing else in a `::gallery`. Text, lists, and other blocks have no cell, so the plugin drops them and adds an issue. Text on the same line as an image is dropped too: put the caption on the line under it.

### Gallery columns

`columns` sets how many columns a wide gallery shows, from 2 to 6, and 3 by default. The grid fits the columns to its own width, not the window's, so a narrow container drops columns until each cell is at least `9rem` wide. Any other value adds an issue and falls back to 3.

```md
::gallery{columns=2}
![Before](/before.png)

![After](/after.png)
::
```

## Examples

### Zoom a slide

The zoomed view shows the other slides in a strip at the bottom. Paging there moves the carousel too, so closing it lands on the slide you were viewing. Zoom comes from [comark-zoom](/zoom), which the package installs.

For annotated screenshots in a carousel, see the [recipe](/recipes/carousel).

### Images in slides

An image alone in a slide or in its paragraph is centered, and so is a link around one. An image inside a sentence stays in the text.

```md
::carousel
![Office correlations dashboard](/dashboard.png)

The dashboard ![icon](/dashboard.png) sits in this sentence.
::
```

## Accessibility

The carousel follows the [WAI-ARIA carousel pattern](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/). It's a region that screen readers announce as a carousel, named by its `title`, or "Carousel" without one. Each slide is a group announced as a slide and named by its position, such as "2 of 3".

The counter is a polite live region, so screen readers read the new position after each page. With several columns it names every slide in view, such as `2–3 / 5`. The arrows are buttons named "Previous slide" and "Next slide". At either end an arrow is marked disabled but keeps its focus, so the keys keep working.

When the slides zoom, each slide is a tab stop. Enter or Space opens it in the zoomed view, and focus returns to the slide when the view closes.

When the reader prefers reduced motion, paging jumps instead of scrolling smoothly.

A gallery is a group named "Gallery". Each cell is a `figure` that screen readers read as its image's alt text and its caption. Each image is a tab stop: Enter or Space opens it in the zoomed view, whose arrow keys page through the gallery's images, and focus returns to the image when it closes. The grid has no motion of its own. It prints with its cells kept whole, and its colors follow the page's tokens in light and dark.

### Keyboard interactions

| Key | Description |
| --- | --- |
| `ArrowLeft`, `ArrowRight` | With focus anywhere in the carousel, including a link or a button in a slide, pages to the previous or next slide. On a right-to-left page they follow the reading direction. |
| `Home`, `End` | With focus anywhere in the carousel, goes to the first or last slide. |
| `Enter`, `Space` | On a slide, opens it in the zoomed view. On an arrow, pages. |
| `Tab`, `Shift+Tab` | Moves focus through the slides, when they zoom, and then the arrows. |
| `Escape` | Closes the zoomed view. |

The carousel leaves the arrow keys, `Home`, and `End` to the browser when all slides fit or when pressed with Alt, Ctrl, Meta, or Shift. It also leaves them to whatever has focus and uses them:

- A form field, a video or audio player, a `<summary>`, or editable text.
- A tab list, slider, radio group, list box, combo box, spin button, menu, menu bar, or tree.
- A wide code block or table in a slide that scrolls sideways.

In the zoomed view, the arrow keys page through the zoomed slides instead.

## API

### Props

Props can be inline or bound, such as `:columns="2"`.

#### Carousel

| Prop | Default | Description |
| --- | --- | --- |
| `title` | `"Carousel"` | The name screen readers read, and the heading of a zoomed slide that has no title or image of its own. Bind it to the document or its frontmatter, not to render-time data. |
| `columns` | `1` | How many slides show at once on a wide page: `1`, `2`, or `3`. A narrow page shows one, with the edge of the next. |
| `zoom` | `true` | `false` turns zoom off. Bind it to the document or its frontmatter, not to render-time data. |

#### Gallery

| Prop | Default | Description |
| --- | --- | --- |
| `columns` | `3` | How many columns a wide gallery shows: `2` to `6`. A narrow gallery shows fewer, so a cell never gets narrower than `--cc-min`. |

#### Slide

| Prop | Default | Description |
| --- | --- | --- |
| `title` | The carousel's `title`, unless the slide holds an image | The heading of the slide when it's zoomed. An image names its zoomed view by its alt text. |

### Options

comark-carousel takes no options. `carousel: false` in `comarkUi()` turns it off.

### Issues

The plugin adds each carousel's problems to `meta.issues`, as [Validation](/guide/validation) describes:

```txt
carousel 2 ("Setup") drops the paragraph "Pass the plugin" because it sits outside every :::slide; move it into a :::slide.
```

It reports:

- Content outside every `:::slide`.
- A carousel with no slides.
- `columns` that isn't 1, 2, or 3.
- A `:::slide` outside a carousel.
- A `:zoom` or `:title` that reads render-time data or a missing key.
- A prop it doesn't know.

A gallery adds its own:

- Content that isn't an image or its caption, which it drops.
- An image with no alt text.
- A gallery with no images.
- `columns` outside 2 to 6.

Each one has its own rule in [Doctor](/doctor).

### Package

comark-ui brings `comark-carousel` and registers it. To use it alone, install it and pass the renderer's `components`:

```sh
pnpm add comark @comark/html comark-carousel
```

```ts
import { createHtmlRenderer } from "@comark/html";
import carousel, { components } from "comark-carousel/html";

const render = createHtmlRenderer({ plugins: [carousel()], components });
```

`::gallery` comes from the same `components`. For Vue, React, or Svelte, import from `comark-carousel/vue`, `comark-carousel/react`, or `comark-carousel/svelte`. When you render on a server, import `comark-carousel/style.css` and `comark-zoom/style.css` with your own styles. [Renderers](/guide/renderers) covers the rest.

## Theme

The arrows, counter, and slide panels use the shared tokens in [Theming](/guide/theming), plus four variables for spacing and sizes. The rules sit in a `comark` CSS layer, so any plain rule of yours wins.

### Shared tokens

| Token | Used for |
| --- | --- |
| `--comark-background` | The arrows' faces |
| `--comark-foreground` | The arrows' icons, and the tint of the slide panels |
| `--comark-muted` | The counter |
| `--comark-border` | The arrows' borders |
| `--comark-accent` | Hovered arrows |
| `--comark-ring` | The focus ring on the arrows |
| `--comark-radius` | The slide panels' corners |

The zoomed view comes from comark-zoom and has a [theme](/zoom#theme) of its own.

### Variables

Set these on `.cc` or any ancestor, such as `:root`:

| Variable | Default | Used for |
| --- | --- | --- |
| `--cc-gap` | `1rem` | The space between slides |
| `--cc-surface` | `--comark-foreground` at 4% | The panel behind each slide |
| `--cc-padding` | `1rem` | The space inside each panel, halved on a narrow page |
| `--cc-peek` | `3rem` | How much narrower than the column each slide is on a narrow page, so the next one shows at the edge. The gap takes part of it; `0px` turns the peek off |
| `--cc-bleed` | `0px` | How far the slides run past the carousel's right edge (its end, in a right-to-left page), into the room beside the text. Negative values act like zero. The next slide shows there, while the counter and arrows stay under the column. Set it to the page's room, such as `var(--comark-wide-end)`, and the [side outline](/outline#beside-wide-blocks) keeps clear of the slides |
| `--cc-bleed-start` | `0px` | How far the slides run past the carousel's left edge (its start, in a right-to-left page), so they scroll out to the page's edge instead of stopping at the column. They still come to rest lined up with the column, and the slides before the page show in that room. A length: a percentage reads as zero. Negative values act like zero |
| `--cc-ratio` | `4 / 3` | The shape of a slide that is one image. The photo fills it, cropped to fit; zooming shows the whole photo |
| `--cc-button-size` | `2rem` | The arrows' width and height, at least `2.5rem` on touch screens |

Each slide sits on a soft panel as tall as the tallest one, so slides of different heights line up. A slide that is one image has no panel: the photo fills the slide at `--cc-ratio`, so photos of different shapes line up too. To drop the other panels, set `--cc-surface: transparent` and `--cc-padding: 0`.

A gallery adds two variables, set on `.cc-gallery` or any ancestor, and shares `--cc-gap`:

| Variable | Default | Used for |
| --- | --- | --- |
| `--cc-min` | `9rem` | The narrowest a cell gets before the gallery drops a column |
| `--cc-ratio` | `4 / 3` | The shape every cell's image is cropped to. The zoomed view shows the whole image |

### Classes and attributes

| Selector | Is |
| --- | --- |
| `.cc` | The carousel, with `data-carousel-columns` when it shows 2 or 3 at a time, and `data-carousel-fits` when every slide fits at once |
| `.cc-track` | The row that scrolls |
| `.cc-slide` | Each slide |
| `.cc-gallery` | The gallery, with `data-gallery-columns` set to its columns at full width |
| `.cc-cell` | Each gallery image: a `figure` with its `img` and, when there is a caption, its `figcaption` |
| `.cc-controls` | The row under the slides, shown once the script runs |
| `.cc-count` | The position, such as `1 / 3` |
| `.cc-step` | An arrow, with `aria-disabled="true"` at either end |
| `[data-carousel-ready]` | On `<html>` once the script runs. Without it, the track shows its scrollbar instead of arrows |

### Example

Wider gaps, no panels, and bigger arrows:

```css
:root {
  --cc-gap: 2rem;
  --cc-surface: transparent;
  --cc-padding: 0;
  --cc-button-size: 2.5rem;
}
```

To try it, paste it into Extra CSS in the [playground's Theme pane](/play#code=q1YqUbJSSk4syi8tTs3RzcxNTE8tVqoFAA).
