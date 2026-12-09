A `::files` with no code block has nothing to browse, so the page gets an empty box.

::incorrect
````md
::files
::
````
::

::correct
````md
::files
```ts [src/pond.ts]
export const pond = 14;
```
::
````
::
