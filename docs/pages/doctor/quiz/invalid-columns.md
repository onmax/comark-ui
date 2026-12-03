`columns` lays a question's or poll's options out as a grid of cards, from 2 to 6 across. A bare `columns` means 3. Any other value is reported and the nearest valid number is used: a card narrower than a sixth of the block is too small to show a picture, and a single column is what the block already draws without `columns`.

::incorrect
```md
::poll{#screenshots columns=9}
Which screenshot should we share?

- [ ] ![The page before the change](/before.png) Before
- [ ] ![The same page after the change](/after.png) After
::
```
::

::correct
```md
::poll{#screenshots columns=3}
Which screenshot should we share?

- [ ] ![The page before the change](/before.png) Before
- [ ] ![The same page after the change](/after.png) After
::
```
::
