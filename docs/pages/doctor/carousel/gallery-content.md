A `::gallery` draws one cell per image. Text, lists, and other blocks in it have no cell, so they are dropped. Caption an image with its title or with the line under it.

::incorrect
```md
::gallery
The pond, in three photos.

![Ducks on the pond](https://example.com/ducks.jpg)
::
```
::

::correct
```md
::gallery
![Ducks on the pond](https://example.com/ducks.jpg)
The pond, **in the morning**.
::
```
::
