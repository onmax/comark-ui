`columns` sets how many columns a wide gallery shows: 2 to 6, and 3 when it is left out. Any other value is ignored.

::incorrect
```md
::gallery{columns=1}
![Ducks by the reeds](https://example.com/ducks.jpg)
::
```
::

::correct
```md
::gallery{columns=2}
![Ducks by the reeds](https://example.com/ducks.jpg)
::
```
::
