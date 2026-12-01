Comark reads `<` followed by a name as an HTML tag, in prose too. A tag that is never closed takes what follows it inside it: the rest of its paragraph, list item, or heading, and for a block tag such as `<div>`, the rest of the document. The text before it can end up after it. Placeholders such as `<name>` and generic types such as `Promise<string>` are read as tags as well. Tags are matched across the whole document, so a `<details>` closed after a blank line passes. Code spans and fences are skipped.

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
