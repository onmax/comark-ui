# Weekly calendar

Write an event for each item. Use local dates, omit the time when undecided and leave free days empty. Add `from` and `to` to cover empty weeks. Set `lang="es"` for Spanish. Give every linked event and every poll its own stable id.

```md
::calendar{tz="Europe/Madrid"}
:::event{#proof at="2026-12-17T17:23" title="Review the first proof" status="Pending"}
#summary
Proof

#default
Check the margins.

#footer
::::poll{#approve-proof}
Ready to print?

- [ ] Yes
- [ ] Revise
::::
:::
:::event{at="2026-12-18" title="New colours" status="Idea"}
Try a lighter blue.
:::
::
```

Only `#summary` becomes plain text. Put images, links and interactive blocks in the body or `#footer`. Status is a label, and the calendar never schedules anything.

## Register

The HTML preset includes `comark-calendar`. Pass `calendar: false` to disable it.
