# comark-calendar

A weekly calendar for [Comark](https://comark.dev) HTML. Select a card to read its Markdown beside the week or below it on a phone. Without JavaScript every event stays readable.

```md
::calendar{tz="Europe/Madrid"}
:::event{at="2026-12-17T17:23" title="Proofs" status="Pending"}
Check the margins.
:::
::
```

```sh
pnpm add comark @comark/html comark-calendar
```

```ts
import { createHtmlRenderer } from "@comark/html";
import calendar, { components } from "comark-calendar/html";

const render = createHtmlRenderer({ plugins: [calendar()], components });
```

[Examples and API](https://comark-ui.onmax.me/calendar)
