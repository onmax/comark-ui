# comark-figure

[![npm version](https://comark-ui.onmax.me/badge.svg?source=npm-version&package=comark-figure&icon=npm)](https://npmx.dev/package/comark-figure)
[![npm downloads](https://comark-ui.onmax.me/badge.svg?source=npm-downloads&package=comark-figure&period=month&icon=npm)](https://npmx.dev/package/comark-figure)
[![license](https://comark-ui.onmax.me/badge.svg?label=license&value=MIT)](https://npmx.dev/package/comark-figure)
[![docs](https://comark-ui.onmax.me/badge.svg?label=docs&value=comark-ui.onmax.me)](https://comark-ui.onmax.me/figure)

Image captions in [Comark](https://comark.dev): an image alone in its paragraph with a title, `![alt](src "Caption")`, becomes a native `<figure>` with the title as its `<figcaption>`. A parse plugin with no components and no styles, so it works in any renderer.

```sh
pnpm add comark comark-figure
```

```ts
import { parseMarkdown } from "comark";
import figure from "comark-figure";

const document = await parseMarkdown(markdown, {
  plugins: [figure()],
});
```

```md
![A rubber duck on a keyboard](/duck.png "The duck that found the race condition")
```

```html
<figure>
  <img src="/duck.png" alt="A rubber duck on a keyboard">
  <figcaption>The duck that found the race condition</figcaption>
</figure>
```

The caption comes from the title only, so the alt text stays on the image for screen readers. The image keeps its other attributes and loses its `title`. An image inside a sentence, or with no title, stays as it was. A linked image counts, and the link stays around the image.

Images in list items, blockquotes, and definitions become figures too. A `::component` that holds only the image is left alone.

With `lineCaptions: true`, the line under an image is its caption too, with its bold, links, and code kept. It is off by default, since it turns a `<p>` into a `<figure>`:

```md
![A rubber duck on a keyboard](/duck.png)
**On call.** Gerald, [Tuesday](/tuesday).
```

With both a title and a line, the line is the caption and the title stays on the image as its tooltip. For a grid of captioned images, use `::gallery` from [comark-carousel](https://comark-ui.onmax.me/carousel).

With [comark-zoom](https://comark-ui.onmax.me/zoom), the image inside a figure still zooms, in either plugin order.

## Options

| Option | |
| --- | --- |
| `lineCaptions` | Caption an image with the line under it. Default `false`. |
| `unwrap` | Lift every image that stands alone in its paragraph out of the `<p>`, with a title or without. Comark's `autoUnwrap` only does that in list items and blockquotes. Default `false`. |
