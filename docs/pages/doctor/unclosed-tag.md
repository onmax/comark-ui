Comark reads `<` followed by a name as an HTML tag, in prose too. A tag that is never closed takes what follows it inside it, and the text before it can end up after it. Placeholders such as `<name>` and generic types such as `Promise<string>` are read as tags as well. A tag can close after a blank line, but a closer in a different list item, table cell, or component slot can't close it. Code spans and fences are skipped.

::incorrect
```md
Agents write $fetch and <a> instead of your stack's APIs.

Open https://example.com/<name>/settings.
```
::

::correct
```md
Agents write `$fetch` and `<a>` instead of your stack's APIs.

Open `https://example.com/<name>/settings`.
```
::
