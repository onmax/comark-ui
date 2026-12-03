With `columns`, an option that starts with an image is a picture card. Screen readers announce the option as its alt text and its caption, so a picture without alt text is announced as its caption alone, even when `{alt=""}` marks it as decoration: in a card the picture is the option. Describe what the picture shows, since that is what tells a reader who can't see it which card is which. Markdown's own `comark/missing-alt` reports an image with no brackets text too.

::incorrect
```md
::poll{#album columns=2}
Which photos go in the album?

- [ ] ![](https://example.com/wat-arun.jpg){alt=""} Wat Arun
- [ ] ![A beach at dusk](https://example.com/railay.jpg) Railay
::
```
::

::correct
```md
::poll{#album columns=2}
Which photos go in the album?

- [ ] ![Two people in front of a temple by a river](https://example.com/wat-arun.jpg) Wat Arun
- [ ] ![A beach at dusk](https://example.com/railay.jpg) Railay
::
```
::
