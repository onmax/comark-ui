A calendar takes one `::event` per entry. Use an IANA time zone and write dates in ascending order. To show a week with no entries, give both dates.

::incorrect
```md
::calendar{from="2026-12-20" to="2026-12-14"}
::
```
::

::correct
```md
::calendar{from="2026-12-14" to="2026-12-20"}
::
```
::
