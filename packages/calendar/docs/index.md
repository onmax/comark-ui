---
title: Calendar
description: A weekly calendar with Markdown details, images and polls in Comark HTML.
tagline: A week of event cards with the chosen event open alongside.
group: Docs blocks
icon: calendar-days
blurb: Weekly calendar and event details
---

::examples
:::example{label="Launch week"}
```md
::calendar{tz="Europe/Madrid"}
:::event{at="2026-12-14T09:30" title="git-graph" status="Published"}
::::post{platform="x" author="Maxi" handle="_onmax" avatar="@onmax"}
Copy what git log --graph prints and paste it in your Markdown. No converting, my agent just pastes what it saw.
::::
:::
:::event{at="2026-12-14T16:10" title="Bundle" status="Published"}
Compare the two builds with `::bundle`.
:::
:::event{at="2026-12-15T10:00" title="Social cards" status="Scheduled"}
::::post{platform="x" author="Maxi" handle="_onmax" avatar="@onmax"}
This tweet fits in a Markdown file. The replies fit in the same file.
::::
:::
:::event{#this-tweet at="2026-12-16T09:30" title="Calendar" status="Pending"}
::::post{platform="x" author="Maxi" handle="_onmax" avatar="@onmax"}
I asked my agent to draft a few tweets for the week.

He gave me a Markdown table. I wanted to click on Wednesday and read the tweet.

So I added a calendar to Comark UI 🙈
::::

#footer
::::poll{#post-it}
Post it?

- [ ] Yes
- [ ] Rewrite it
::::
:::
:::event{at="2026-12-17T11:00" title="Files" status="Scheduled"}
Open `SKILL.md` beside the folder it came from.
:::
:::event{at="2026-12-17T16:20" title="Pull requests" status="Pending"}
Show the fix and its test together in one `::pull`.
:::
:::event{at="2026-12-18T12:40" title="Release" status="Scheduled"}
Link to the seven new blocks.
:::
:::event{at="2026-12-19" title="Cover image" status="Idea"}
Which screenshot makes the change easier to spot?

![Toolbar on two rows](/before.png)
![Toolbar on one row](/after.png)
:::
:::event{at="2026-12-19" title="Dev tools" status="Idea"}
Record the agent turning a failing test into a repro.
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
:::event{at="2026-12-17" title="Release notes"}
Check the links.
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
:::event{at="2026-12-17T14:20" title="Calendario" status="Programado"}
Enseñar la vista semanal.
:::
:::event{at="2026-12-17T17:23" title="Hilo sobre Files" status="Por aprobar"}
Revisar el texto.
:::
::
```

### Event

#### Date and status

Use the `at` prop for a date, with an optional 24-hour time. Use the `status` prop for a label. The calendar never changes it automatically.

```md
::calendar
:::event{at="2026-12-17T09:30" title="Demo" status="Scheduled"}
Record the new file browser.
:::
::
```

#### Title and anchor

Use the `title` prop for the heading and a unique id to link to the detail. For a shorter card, put the short text in `#summary` and the body in `#default`.

```md
::calendar
:::event{#screenshots at="2026-12-19" title="Choose the screenshots for the release notes"}
#summary
Screenshots

#default
Compare the desktop and phone layouts.

#footer
Include the Markdown source.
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
