# comark-carousel

[![npm version](https://comark-ui.onmax.me/badge.svg?source=npm-version&package=comark-carousel&icon=npm)](https://npmx.dev/package/comark-carousel)
[![npm downloads](https://comark-ui.onmax.me/badge.svg?source=npm-downloads&package=comark-carousel&period=month&icon=npm)](https://npmx.dev/package/comark-carousel)
[![license](https://comark-ui.onmax.me/badge.svg?label=license&value=MIT)](https://npmx.dev/package/comark-carousel)
[![docs](https://comark-ui.onmax.me/badge.svg?label=docs&value=comark-ui.onmax.me)](https://comark-ui.onmax.me/carousel)

A carousel of any Markdown content, and a captioned grid of images, written in Markdown. Slides scroll and snap without a script, with a scrollbar to reach the others; the script swaps it for arrows, a slide counter, and arrow keys that follow the reading direction, and zooms a slide with the others in a strip at the bottom. A [Comark](https://comark.dev) plugin for HTML, Vue, React, and Svelte.

```sh
pnpm add comark comark-carousel
```

```ts
import { createHtmlRenderer } from "@comark/html";
import carousel, { components } from "comark-carousel/html";

const render = createHtmlRenderer({ plugins: [carousel()], components });
```

Every block inside `::carousel` is a slide. Use `:::slide` when a slide holds several blocks:

```md
::carousel{title="Tour"}
![Dashboard](dashboard.png)

![Settings](settings.png)

```ts
const anyContent = true
```
::

::carousel
:::slide{title="Step one"}
Text and an image in one slide.

![Step one](one.png)
:::

:::slide
Step two.
:::
::
```

`columns=2` or `columns=3` shows several slides at once on wide pages, and the counter names every slide in view. Narrow pages show one at a time, with the edge of the next peeking in. Slides zoom with [`comark-zoom`](../zoom), which comes with it, and paging in the zoomed view moves the carousel too; `zoom=false` turns that off. A zoomed slide with no title or image of its own takes the carousel's `title` as its heading. A slide that is one picture with a caption under it zooms the picture alone, as a gallery cell does, headed by the slide's `title` or else the caption. Props can be inline or bound, such as `:columns="2"`; bind `zoom` and `title` only to the document or its front matter.

The plugin adds every problem to `meta.issues`, so a host can reject a document before publishing it: content outside every `:::slide` (it's dropped), a carousel with no slides, `columns` that isn't 1, 2, or 3, a `:::slide` outside a carousel (it renders as plain content), and a `:zoom` or `:title` that reads render-time data. Each issue names its block and says how to fix it.

## Gallery

`::gallery` is a wrapping grid of images, for photos the reader should see all at once:

```md
::gallery{columns=3}
![Two people in front of a temple by a river](a.jpg "18 Jul 2022. Wat Arun, Bangkok.")

![A selfie by a stove](b.jpg)
**3 Aug 2022.** Cooking class in Chiang Mai.

![A beach at dusk](c.jpg)
::
```

Every image is one cell, a `<figure>`, whether images come as separate paragraphs or on consecutive lines of one. A cell's caption is the image's title, or the inline content on the lines after the image (bold, links, and code kept); with both, the line is the caption and the title stays on the image as its tooltip. `columns` is 2 to 6, and 3 by default. A narrow container drops columns so a cell stays at least `9rem` wide, and each image is cropped to one shape, `--cc-ratio` (`4 / 3`). A click opens the image whole in the zoomed view, which pages through the gallery's images. Content that isn't an image or its caption, an image with no alt text, an empty gallery, and a bad `columns` go to `meta.issues`.

## Renderers

| Renderer | Import |
| --- | --- |
| `@comark/html` | `comark-carousel/html`: the scripts are inlined |
| `@comark/vue` | `comark-carousel/vue` |
| `@comark/react` | `comark-carousel/react` |
| `@comark/svelte` | `comark-carousel/svelte` |

Each entry exports the parse plugin as `default` and the renderer's `components`. 

The styles follow shadcn/ui: they read its CSS variables, such as `--background` and `--border`, when the page has them, and use its neutral theme otherwise. Set `--comark-background`, `--comark-foreground`, `--comark-muted`, `--comark-border`, `--comark-accent`, `--comark-ring`, `--comark-radius`, or `--comark-font` to theme zoom, carousel, and annotate at once; the rules sit in a `comark` CSS layer, so any plain rule of your own wins. See [Theming](https://comark-ui.onmax.me/guide/theming) for the Nuxt UI mapping. Set `--cc-gap`, `--cc-surface`, `--cc-padding`, `--cc-bleed`, `--cc-bleed-start`, and `--cc-button-size` for the space between slides, the panel behind each one, how far the slides run past the column's end and start, and the arrows; see the carousel's [Theming page](https://comark-ui.onmax.me/carousel#theme).
