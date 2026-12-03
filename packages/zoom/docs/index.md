---
title: Zoom
description: Zoom images and any block out of the page, like medium-zoom, written in Markdown.
keywords: lightbox, medium-zoom, image zoom, enlarge, fullscreen, gallery, popup, modal, magnify
tagline: A view that zooms an image or any block out of the page, and pages through a group of them.
group: Page behavior
icon: zoom-in
blurb: Zoom images and any block
credits: 'Modeled on <a href="https://github.com/francoischalifour/medium-zoom">medium-zoom</a>.'
---

::examples
:::example{label="Image"}
```md
![Office correlations dashboard](/dashboard.png)
```
:::

:::example{label="In a table"}
```md
| Term | Means | Where it shows |
| --- | --- | --- |
| Correlation | How two offices move together | ![Office correlations dashboard](/dashboard.png) |
| Filter | Narrows the dashboard to one team | ![Filter toolbar on one row](/after.png) |
```
:::

:::example{label="Any block"}
```md
::zoom{title="Deploy retry policy"}
| Attempt | Wait |
| --- | --- |
| 1 | 1 s |
| 2 | 4 s |
| 3 | Until the pigeons leave |
::
```
:::

:::example{label="Group"}
```md
::zoom{group="tour" title="Before"}
![Filter toolbar wrapping](/before.png)
::

::zoom{group="tour" title="After"}
![Filter toolbar on one row](/after.png)
::
```
:::
::

## Features

- Content images zoom with no markup.
- An image in a table cell is a small thumbnail that zooms, so a table holds a screenshot per row.
- `::zoom` zooms any block, such as a table, a code block, or a diagram.
- Items in one group page through one view, with a strip of thumbnails.
- An image never grows past its natural size, so it stays sharp.
- An item much taller than the screen fills the view's width and scrolls, instead of shrinking to fit. One only a little taller shrinks a little and shows whole.
- Parts drawn outside an item's box, such as a screenshot's notes in the margin, stay in view and centered with it.
- Escape, Back, or a click around the item closes the view.
- The zoomed copy travels from its place in the page and back on [comark-motion](/motion)'s springs. Under reduced motion, or without comark-motion, it opens and closes at once.

## Usage

Content images zoom on their own, titled by their `alt` text.

```md
![Office correlations dashboard](/dashboard.png)
```

### In a table

Put an image in a table cell to show it as a thumbnail. It keeps its ratio inside a box 4rem high and 8rem wide, loads only near the screen, and opens at the size of its file. A cell can hold several, and a table can hold a screenshot in every row.

::example
```md
| App term | Engine term | Means | Where it shows |
| --- | --- | --- | --- |
| Dashboard | `overview` | The first page, with one card per office | ![Office correlations dashboard](/dashboard.png){width=1440 height=860} |
| Filter bar | `query.filters` | Narrows every card to one team or week | ![Filter toolbar wrapping](/before.png){width=1280 height=500} ![Filter toolbar on one row](/after.png){width=1280 height=500} |
| Correlation | `pearson_r` | How closely two offices move together | ![Correlation card](/dashboard.png){width=1440 height=860} |
| Office | `site` | A place with its own headcount | ![Office list](/dashboard.png){width=1440 height=860} |
| Week | `iso_week` | Monday to Sunday, by ISO 8601 | ![Week picker](/after.png){width=1280 height=500} |
| Headcount | `fte` | Full-time equivalents, not people | ![Headcount card](/dashboard.png){width=1440 height=860} |
| Trend | `slope_4w` | The change over the last four weeks | ![Trend arrow](/dashboard.png){width=1440 height=860} |
| Outlier | `z_gt_3` | A week far from its mean | ![Outlier marker](/dashboard.png){width=1440 height=860} |
| Team | `group` | People who share a manager | ![Team filter](/before.png){width=1280 height=500} |
| Region | `geo` | Offices grouped by country | ![Region filter](/after.png){width=1280 height=500} |
| Export | `dump_csv` | Downloads the cards on screen | ![Export button](/dashboard.png){width=1440 height=860} |
| Share link | `permalink` | A URL that restores the filters | ![Share dialog](/dashboard.png){width=1440 height=860} |
```
::

> [!TIP]
> Give each image its `width` and `height`, the size of its file, so the row has its height before the image loads. Without them it shows whole inside a 3:2 box.

### Link to the page shown

Use the `link` attribute to name the page an image shows. The zoomed view links to it beside the title, and a click on the image still zooms.

::example
```md
![Office correlations dashboard](/dashboard.png){link="https://comark-ui.onmax.me/zoom"}
```
::

### Any block

Use `::zoom` to zoom any other block, or several blocks together.

::example
```md
::zoom
| Attempt | Wait |
| --- | --- |
| 1 | 1 s |
| 2 | 4 s |
| 3 | 16 s |
::
```
::

### Title

Use the `title` prop to set the heading of the zoomed view.

::example
```md
::zoom{title="Retry policy"}
| Attempt | Wait |
| --- | --- |
| 1 | 1 s |
| 2 | 4 s |
| 3 | 16 s |
::
```
::

### Group

Use the `group` prop to page through several items in one zoomed view, with the arrow keys or the thumbnails.

::example
```md
::zoom{group="tour" title="Before"}
![Filter toolbar wrapping](/before.png)
::

::zoom{group="tour" title="After"}
![Filter toolbar on one row](/after.png)
::
```
::

> [!NOTE]
> The group leaves out items that are hidden when the view opens, such as those in a closed tab.

### Larger image

Use the `data-zoom-src` attribute to load a larger file when the view opens. Until it loads, the view shows the page's image.

```md
![Office correlations dashboard](/dashboard.png){data-zoom-src="/dashboard@2x.png"}
```

### Turn zoom off

Use `zoom=false` to keep one image from zooming. Images inside links never zoom, and images inside a `::zoom`, a carousel slide, a `::gallery` cell, or a screenshot zoom with it. A `::carousel`, `::gallery`, or `::screenshot` counts only when comark-carousel or comark-annotate is registered, so a block of your own with that name keeps its images zoomable.

```md
![Company logo](/logo.png){zoom=false}
```

## Examples

### Caption beside the zoom

Use the `data-zoom-aside` attribute with a selector to show that element beside the zoomed item at its own size, so a caption stays readable. On a narrow screen it sits below.

```html
<figure>
  <img data-zoom data-zoom-aside="figcaption" src="pigeons.png" alt="Pigeons on the roof by week">
  <figcaption>Pigeons dip in week 3, when the falcon visited.</figcaption>
</figure>
```

The zoom looks in the item's innermost [`data-zoom-context`](#styles-from-ancestors), or else its parent, and takes the first match that neither holds the item nor sits in it. comark-annotate uses it for a screenshot's notes.

### Pins over the zoomed view

Listen for `comark-zoom:open` to draw your own pins or controls on the zoomed item. The event's `layer` covers the zoomed content exactly.

```ts
document.addEventListener("comark-zoom:open", (event) => {
  const pin = document.createElement("button");
  pin.textContent = "1";
  pin.style.cssText = "position:absolute;left:40%;top:20%";
  event.detail.layer.append(pin);
});
```

The layer scales with the copy, so a pin drawn in it grows too. To keep a pin at its size on screen, divide its size by `event.detail.scale`.

In an open or change listener, `event.detail.copyOf(element)` finds a page element's copy in the zoomed view, and `event.detail.originalOf(element)` goes back, so a pin can follow what it points at.

## Accessibility

Each item, a thumbnail included, is a tab stop that opens a native modal `<dialog>`, labelled by its title. The dialog sits in the top layer and the page behind it is inert, so focus stays in the dialog while it's open. Focus returns to the item on close. An item inside another one, such as a screenshot in a slide, zooms with it, so only the outer one is a tab stop.

### Keyboard interactions

| Key | Description |
| --- | --- |
| `Enter`, `Space` | Opens the focused item. |
| `Escape` | Closes the zoomed view. |
| `ArrowLeft`, `ArrowRight` | Moves to the previous or next item in a group. |
| `ArrowUp`, `ArrowDown` | Scrolls a tall item, then moves to the previous or next figure on the page, at its first item. A figure is a group or an item on its own. The page scrolls beneath, so closing lands on the figure shown. A slider keeps these keys while it has focus. |
| `Tab`, `Shift+Tab` | Moves focus between the dialog's buttons and thumbnails. The page behind can't take focus. |

## API

### Props

| Prop | Default | Description |
| --- | --- | --- |
| `title` | — | Heading of the zoomed view. |
| `group` | — | Items with the same group page through one zoomed view. |
| `#id`, `.class` | — | Go on the block, as on any other. |

### Image attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `zoom` | `true` | `false` keeps the image from zooming. |
| `link` | — | The page the image shows, linked from the zoomed view. Web addresses only. |
| `width`, `height` | — | The size of the file in pixels, so the image keeps its room before it loads. |
| `data-zoom` | — | Makes an image zoom when the `images` option is `false`. |
| `data-zoom-src` | — | A larger file to load when the view opens. |
| `data-zoom-caption` | — | Lets the zoom title wrap and, if needed, scroll in the header without scaling with the item. |
| `data-zoom-aside` | — | A selector for an element to show beside the zoomed item. |
| `data-zoom-width` | — | The width in pixels the zoomed copy is laid out at, for an item that is smaller on the page than it should open, such as a thumbnail of a block. Without it the copy keeps the item's width on the page. |
| `data-zoom-context` | — | A selector for ancestors whose styles the zoomed copy keeps. |

### Options

The options go under `zoom` in `comarkUi()`, or to `zoom()` when you use it alone. `zoom: false` in `comarkUi()` turns zoom off.

| Option | Default | Description |
| --- | --- | --- |
| `images` | `true` | `false` leaves images alone, so only `::zoom` blocks and images with `data-zoom` zoom. |
| `thumbnails` | `true` | `false` draws an image in a table cell at its own size, like any other image. Otherwise it's a thumbnail that zooms even when `images` is `false`. |
| `size` | Data URIs only | Gives images their `width` and `height` while parsing. `true` also fetches remote URLs with range requests, which follow redirects and can reach private networks, so use it only for trusted documents. An image with one side gets the other from its ratio. One with both sides, or a side like `50%`, stays as it is. `false` turns measuring off. |

### Events

Each event fires on the item.

| Event | Detail | Description |
| --- | --- | --- |
| `comark-zoom:open` | `ZoomDetail` | The view opened. |
| `comark-zoom:change` | `ZoomDetail` | The view moved to another item in its group. |
| `comark-zoom:close` | `{ item }` | The view closed. |

### Event detail

On the open and change events, `event.detail` is a `ZoomDetail` with these fields and methods:

| Field | Type | Description |
| --- | --- | --- |
| `dialog` | `HTMLDialogElement` | The zoom dialog, open as a modal. The page behind it is inert, so put your own controls inside it. |
| `header` | `HTMLElement` | The header for controls above the content. |
| `footer` | `HTMLElement` | The footer for controls below the content. |
| `layer` | `HTMLElement` | An overlay sized to the zoomed content for pins and outlines. |
| `content` | `HTMLElement` | The zoomed copy of the item. |
| `aside` | `HTMLElement \| null` | The column with a copy of the item's aside, or `null`. |
| `item` | `HTMLElement` | The original item on the page. |
| `index` | `number` | The zero-based position of the current item in `items`. |
| `items` | `HTMLElement[]` | The items in the current group. |
| `scale` | `number` | How much the zoomed copy and `layer` are scaled now. It changes when the window resizes or a larger image loads, so read it when you draw. |

| Method | Returns | Description |
| --- | --- | --- |
| `event.detail.copyOf(element)` | `Element \| null` | The zoomed copy of an element in the item or its aside. |
| `event.detail.originalOf(element)` | `Element \| null` | The original page element for a copy in the zoomed view. |

The lookups still work if a copied element moves elsewhere in the dialog, such as into the header. Both return `null` for anything the zoom doesn't show. The close event has only `event.detail.item`, the item that closed.

### Package

comark-ui brings `comark-zoom` and registers it. To use it alone, install it and pass the renderer's `components`:

```sh
pnpm add comark @comark/html comark-zoom
```

```ts
import { createHtmlRenderer } from "@comark/html";
import zoom, { components } from "comark-zoom/html";

const render = createHtmlRenderer({ plugins: [zoom()], components });
```

For Vue, React, or Svelte, import from `comark-zoom/vue`, `comark-zoom/react`, or `comark-zoom/svelte`. [Renderers](/guide/renderers) covers server rendering, pages without a renderer, and zoom with other plugins.

## Theme

The zoomed view uses the shared tokens in [Theming](/guide/theming), plus two variables for the backdrop. The rules sit in a `comark` CSS layer, so any plain rule of yours wins.

### Shared tokens

| Token | Used for |
| --- | --- |
| `--comark-background` | The backdrop |
| `--comark-foreground` | The header's text, the current thumbnail's border |
| `--comark-muted` | The counter |
| `--comark-border` | The thumbnails' borders |
| `--comark-accent` | Hovered close and arrow buttons |
| `--comark-ring` | Focus rings on items and buttons |
| `--comark-radius` | Image, button, and thumbnail corners |
| `--comark-font` | The header |

The tokens resolve on `.cz-dialog`, so set them there to theme only the zoomed view.

Content images use the shared radius, `0.625rem` by default. Set `--comark-radius: 0px` on an image for square corners, or on `:root` for square corners everywhere.

### Variables

The zoomed view sits at the end of `body`, so set these on `:root`, `body`, or `.cz-dialog`:

| Variable | Default | Used for |
| --- | --- | --- |
| `--cz-backdrop` | `--comark-background` at `--cz-backdrop-opacity` | The backdrop's color |
| `--cz-backdrop-opacity` | `96%` | How much of `--comark-background` the backdrop mixes in |

| `--comark-thumb-height` | `4rem` | The height of a thumbnail in a table cell |
| `--comark-thumb-width` | `8rem` | The most a thumbnail is wide; a wider image gets shorter |

Set the two thumbnail variables on the table or any ancestor, not on the dialog.

### Classes and attributes

| Selector | Is |
| --- | --- |
| `[data-zoom]` | An item on the page that zooms |
| `img[data-zoom-thumb]` | A thumbnail in a table cell |
| `.cz-link` | The link to the page an image shows, from its `link` |
| `.cz-dialog` | The zoomed view, with `data-aside` when it shows a caption beside the item |
| `.cz-backdrop` | The layer behind everything else |
| `.cz-header`, `.cz-title`, `.cz-count`, `.cz-place`, `.cz-close` | The top row: title, position in a group, position among the page's figures (hidden on touch screens), and the close button |
| `.cz-stage`, `.cz-item` | The area the item zooms into, and the zoomed copy |
| `.cz-prev`, `.cz-next` | The arrows of a group, both `.cz-nav` |
| `.cz-aside` | The caption beside the item, from `data-zoom-aside` |
| `.cz-strip`, `.cz-thumb` | The row of thumbnails, and each one, with `aria-current="true"` on the open one |

### Styles from ancestors

The zoomed copy leaves the page, so it loses rules that match through its ancestors, such as `.post img`. Name those ancestors with a selector in the `data-zoom-context` attribute, and the copy goes inside empty copies of each one that matches:

```html
<article class="post">
  <img data-zoom data-zoom-context=".post" src="pigeons.png" alt="Pigeons on the roof by week">
</article>
```

### Example

A dark backdrop that lets the page show through:

```css
:root {
  --cz-backdrop: rgb(0 0 0 / 0.8);
}

.cz-dialog {
  --comark-foreground: #fafafa;
  --comark-muted: #a1a1a1;
}
```

To try it, paste it into Extra CSS in the [playground's Theme pane](/play#code=q1YqUbJSqsrPz9XNzE1MT1WqBQA).
