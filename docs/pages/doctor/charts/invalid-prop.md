---
title: comark/charts/invalid-prop
description: Give each ::chart prop a value it can read
navigation:
  title: invalid-prop
---
`title`, `unit` and the column props are text. A prop written without a value, or bound to a list or an object, has no text to show, so the chart leaves it out.

::incorrect
```md
::chart{title}
| pond | slices |
| --- | --: |
| north | 12 |
| south | 7 |
::
```
::

::correct
```md
::chart{title="Bread eaten per pond"}
| pond | slices |
| --- | --: |
| north | 12 |
| south | 7 |
::
```
::
