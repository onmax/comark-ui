With `columns`, an option that starts with an image is a picture card. Screen readers announce the option as its alt text and its caption, so a picture without alt text is announced as its caption alone, even when `{alt=""}` marks it as decoration: in a card the picture is the option. Describe what the picture shows, since that is what tells a reader who can't see it which card is which. Markdown's own `comark/missing-alt` reports an image with no brackets text too.

::incorrect
```md
::poll{#screenshots columns=2}
Which screenshot should we share?

- [ ] ![](/before.png){alt=""} Before
- [ ] ![The same page after the change](/after.png) After
::
```
::

::correct
```md
::poll{#screenshots columns=2}
Which screenshot should we share?

- [ ] ![The page before the change](/before.png) Before
- [ ] ![The same page after the change](/after.png) After
::
```
::
