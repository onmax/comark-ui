---
title: Figure
description: Image captions in Markdown, from the title, rendered as native figure and figcaption.
keywords: caption, figcaption, image caption, image title, alt text
tagline: An image with a caption under it, written as an image with a title.
group: Markdown syntax
icon: image
blurb: Image captions from the title
credits: 'After <a href="https://github.com/arve0/markdown-it-implicit-figures">markdown-it-implicit-figures</a>, which reads the caption from the title the same way.'
---

::examples
:::example{label="Caption"}
```md
![The dashboard with three charts of office metrics](/dashboard.png "Office correlations, week 42")
```
:::

:::example{label="In a list"}
```md
1. Open the filters.

   ![Filter toolbar wrapping onto two rows](/before.png "Before: the toolbar wraps")
2. Narrow the window.

   ![Filter toolbar on one row](/after.png "After: one row at any width")
```
:::
::

## Features

- An image alone in its paragraph with a title renders as `<figure>`, with the title in `<figcaption>`.
- The alt text still describes the image to screen readers, and the caption shows under it for everyone.
- A linked image keeps its link, and the caption sits outside it.
- With `lineCaptions`, the line under an image is its caption too.
- No classes, no styles, and no components, so it works in any renderer.

## Usage

Write the caption as the image's title, the quoted text after its URL. Keep the image alone in its paragraph.

::example
```md
![The dashboard with three charts of office metrics](/dashboard.png "Office correlations, week 42")
```
::

The image keeps its `src`, alt text, and any `{attributes}`, and loses only its `title` to the caption:

```html
<figure>
  <img src="/dashboard.png" alt="The dashboard with three charts of office metrics">
  <figcaption>Office correlations, week 42</figcaption>
</figure>
```

### Linked image

Use a link around a captioned image to keep it clickable, here to the full-size file. The caption sits under the image, outside the link.

::example
```md
[![The dashboard with three charts of office metrics](/dashboard.png "Office correlations, week 42")](/dashboard.png)
```
::

> [!NOTE]
> A title on the link instead of the image, `[![alt](src)](url "Title")`, stays the link's tooltip.

### Image in a sentence

Use an image with a title inside a sentence to keep the title as a tooltip. Only an image alone in its paragraph becomes a figure.

```md
The duck ![duck](/duck.png "Gerald") found the race condition.
```

### Line captions

Use the `lineCaptions` option to caption an image with the line under it, where the text would otherwise sit in the same `<p>`. It is off by default, since a page with comment anchors on its paragraphs must choose to turn a `<p>` into a `<figure>`.

```ts
figure({ lineCaptions: true });
```

```md
![Two people in front of a temple by a river](/a.jpg)
**18 Jul 2022.** Wat Arun, Bangkok.
```

```html
<figure>
  <img src="/a.jpg" alt="Two people in front of a temple by a river">
  <figcaption><strong>18 Jul 2022.</strong> Wat Arun, Bangkok.</figcaption>
</figure>
```

The caption keeps its bold, links, and code, and several lines join into one. The paragraph must be the image, or a linked image, and its caption lines only. Text before the image, a second image, or an image in the caption leaves it a paragraph.

When the image also has a title, the line is the caption and the title stays on the image as its tooltip. For figure numbering and `:ref` from [comark-xref](/xref), register `figure` before `xref`, as the comark-ui preset does. For a grid of images, write [`::gallery`](/carousel#gallery), which needs no option.

### Unwrap

Use the `unwrap` option to lift every image that stands alone in its paragraph out of the `<p>`, with a title or without. Comark's `autoUnwrap` only does that in list items and blockquotes.

```ts
figure({ unwrap: true });
```

## Examples

### What becomes a figure

An image with a title becomes a figure when it stands alone in its paragraph:

- at the top of the page
- in a list item
- in a blockquote
- in a definition
- in a `::component`, next to other blocks

The caption is plain text, as a title is.

### Inside a component

The plugin leaves alone a `::component` that holds only the image, and an inline `:component[![alt](src "Title")]` alone on its line. Add another block to the component, and its image becomes a figure.

### Alt text and captions

Screen readers read both, so don't repeat one in the other. Alt text says what the image shows, and the caption says why it's there:

```md
![Bar chart: deploys per day, highest on Tuesday](/deploys.png "Most deploys land on Tuesday, after the Monday freeze")
```

### Size block images apart

With `unwrap: true`, an image alone in its paragraph renders as a bare `<img>`, with no `<p>`. Size those apart from images in a sentence with `.prose > img`.

### Styling

Browsers indent a figure by 40px on each side. To set it flush with the text, with a small, muted caption:

```css
figure {
  margin: 1.5em 0;
}
figcaption {
  margin-top: 0.5em;
  font-size: 0.875em;
  color: #6b7280;
}
```

### With comark-zoom

With [comark-zoom](/zoom), a figure's image zooms like any other, in either plugin order.

## API

### Options

Pass options under `figure` in `comarkUi()`, or to `figure()` alone.

| Option | Default | Description |
| --- | --- | --- |
| `lineCaptions` | `false` | `true` makes a paragraph that is one image, or a linked image, then a line break and inline content a `<figure>` whose `<figcaption>` holds that content. |
| `unwrap` | `false` | `true` also lifts every image that stands alone in its paragraph out of the `<p>`, with a title or without. |

### Package

comark-ui installs and registers `comark-figure`. To use it alone, install it and register the plugin:

```sh
pnpm add comark @comark/html comark-figure
```

```ts
import { parseMarkdown } from "comark";
import figure from "comark-figure";

const document = await parseMarkdown(markdown, {
  plugins: [figure()],
});
```
