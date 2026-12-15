Write a local date in `at` and add a time only when you know it. Give the card a title or a `#summary`. If you link to an event, give it its own id.

::incorrect
```md
::calendar
:::event{at="Friday"}
Print the covers.
:::
::
```
::

::correct
```md
::calendar
:::event{at="2026-12-18" title="Covers"}
Print the covers.
:::
::
```
::
