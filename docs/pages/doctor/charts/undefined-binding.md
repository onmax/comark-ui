---
title: comark/charts/undefined-binding
description: Bind ::chart props to data that exists
navigation:
  title: undefined-binding
---
A prop written with a `:` reads its value from the frontmatter or the document's meta. When nothing is at that path, the prop is empty, so the chart loses its title or its unit.

::incorrect
````md
---
heading: Bread eaten per pond
---

::chart{:title="frontmatter.title"}
| pond | slices |
| --- | --: |
| north | 12 |
| south | 7 |
::
````
::

::correct
````md
---
heading: Bread eaten per pond
---

::chart{:title="frontmatter.heading"}
| pond | slices |
| --- | --: |
| north | 12 |
| south | 7 |
::
````
::
