A code block inside `::files` with no title has no place in the tree, so the browser leaves it out. Put its path in brackets after the language.

::incorrect
````md
::files
```ts
export const pond = 14;
```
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
