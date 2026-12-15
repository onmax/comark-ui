---
title: Calendar
description: A weekly calendar with Markdown details, images and polls in Comark HTML.
tagline: A week of event cards with the chosen event open alongside.
group: Docs blocks
icon: calendar-days
blurb: Weekly calendar and event details
---

::examples
:::example{label="Studio week"}
```md
::calendar{tz="Europe/Madrid"}
:::event{#prints at="2026-12-14T09:30" title="At the press" status="Published"}
::::post{author="North Studio" platform="x"}
The first proofs are ready. Which cover would you pick?
::::
:::
:::event{at="2026-12-14T16:17" title="New inks" status="Published"}
Four new colours for winter.
:::
:::event{at="2026-12-16T16:13" title="Colour guide" status="Scheduled"}
Share the ink recipes.
:::
:::event{at="2026-12-17T08:45" title="First sketch" status="Scheduled"}
Show the pencil sketch beside the print.
:::
:::event{at="2026-12-17T11:00" title="January palette" status="Pending"}
Pick the blue for the next run.
:::
:::event{at="2026-12-17T14:20" title="At the printer" status="Scheduled"}
::::post{author="North Studio" handle="northstudio" platform="x"}
The print proofs are ready.
::::
:::
:::event{at="2026-12-17T17:23" title="Winter atlas" status="Pending"}
::::post{author="North Studio" platform="x"}
A new print for the winter collection.

![A pond in winter](/pond.svg)
::::

#footer
::::poll{#winter-print}
Ready to print?

- [ ] Yes
- [ ] Revise
::::
:::
:::event{at="2026-12-17" title="Notebook" status="Idea"}
Try a smaller format.
:::
:::event{at="2026-12-18T12:40" title="Making of" status="Scheduled"}
Film the press in action.
:::
:::event{at="2026-12-19T16:13" title="Two covers" status="Pending"}
![Pond](/pond.svg)
![Fence](/pond-fence.svg)
:::
:::event{at="2026-12-20" title="Field notes" status="Idea"}
Pick a story from the trip.
:::
::
```
:::
::

## Features

- The week runs Monday to Sunday. Each day lists timed cards first, then events without a time.
- Select a card to read its Markdown. A poll keeps its selection while you look at another event.
- On a phone, choose a day to see its cards above the detail.
- Without JavaScript, the reader gets every detail in document order.

## Usage

Put each `:::event` inside a `::calendar`.

```md
::calendar
:::event{at="2026-12-17" title="Proofs"}
Check the margins.
:::
::
```

### Calendar

#### Range

Use the `from` and `to` props to include empty weeks. Navigation always covers all events.

```md
::calendar{from="2026-12-21" to="2027-01-03"}
::
```

#### Time zone and language

Use the `tz` prop to mark today in the author's time zone. Times stay as written. Use the `lang` prop for Spanish controls and dates.

```md
::calendar{tz="Europe/Madrid" lang="es"}
:::event{at="2026-12-17T14:20" title="At the printer" status="Scheduled"}
::::post{author="North Studio" handle="northstudio" platform="x"}
The print proofs are ready.
::::
:::
:::event{at="2026-12-17T17:23" title="Cartel" status="Por aprobar"}
Revisar el color.
:::
::
```

### Event

#### Date and status

Use the `at` prop for a date, with an optional 24-hour time. Use the `status` prop for a label. The calendar never changes it automatically.

```md
::calendar
:::event{at="2026-12-17T09:30" title="Ink" status="Scheduled"}
Order indigo.
:::
::
```

#### Title and anchor

Use the `title` prop for the heading and a unique id to link to the detail. For a shorter card, put the short text in `#summary` and the body in `#default`.

```md
::calendar
:::event{#covers at="2026-12-19" title="Choose the January covers"}
#summary
Two covers

#default
Check the paper samples.

#footer
Bring both to the studio.
:::
::
```

## Accessibility

A card announces its title, date, time and status. Activating a card keeps focus on it. The selected card has a pressed state and a darker border.

### Keyboard interactions

| Key | Description |
| --- | --- |
| Tab, Shift + Tab | Move between enabled controls, cards and the open event's content. |
| Enter, Space | Activate the focused button. |

## API

### Props

| Calendar prop | Default | Description |
| --- | --- | --- |
| `from`, `to` | First and last event | Inclusive dates, YYYY-MM-DD. Set both for an empty calendar. |
| `tz` | UTC | IANA time zone. |
| `lang` | en | English (`en`) or Spanish (`es`). |

| Event prop | Default | Description |
| --- | --- | --- |
| `at` | — | YYYY-MM-DD or YYYY-MM-DDTHH:mm. Required. |
| `title` | Summary text | Required without a summary. |
| `status` | — | Label for the card and legend. Published, Scheduled, Pending and Idea have distinct colours. |
| `id` | — | Unique anchor for a link to this event. |

### Slots

| Event slot | Content |
| --- | --- |
| `#summary` | Short card text. Formatting and links reduce to text. |
| `#default` | The detail, including images, links and other blocks. |
| `#footer` | Extra Markdown below the detail, such as a poll. |

### Events

Dispatch a bubbling `comark:reveal` from an element inside a hidden event to show it. Listen for `comark:select` on the calendar to reposition annotations.

### Issues

[Doctor](/doctor) reports invalid dates, zones, ranges, missing titles, duplicate event ids and content outside an event.

### Package

```sh
pnpm add comark @comark/html comark-calendar
```

```ts
import { createHtmlRenderer } from "@comark/html";
import calendar, { components } from "comark-calendar/html";

const render = createHtmlRenderer({ plugins: [calendar()], components });
```

## Theme

The calendar uses shared `--comark-*` colours. Set `--comark-wide-max` on `.ccal` to change the width limit in a typeset document.

```css
.ccal {
  --comark-wide-max: 96rem;
}
```
