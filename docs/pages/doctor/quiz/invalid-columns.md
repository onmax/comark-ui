`columns` lays a question's or poll's options out as a grid of cards, from 2 to 6 across. A bare `columns` means 3. Any other value is reported and the nearest valid number is used: a card narrower than a sixth of the block is too small to show a picture, and a single column is what the block already draws without `columns`.

::incorrect
```md
::poll{#album columns=9}
Which photos go in the album?

- [ ] ![A temple by a river](https://example.com/wat-arun.jpg) Wat Arun
- [ ] ![A beach at dusk](https://example.com/railay.jpg) Railay
::
```
::

::correct
```md
::poll{#album columns=3}
Which photos go in the album?

- [ ] ![A temple by a river](https://example.com/wat-arun.jpg) Wat Arun
- [ ] ![A beach at dusk](https://example.com/railay.jpg) Railay
::
```
::
