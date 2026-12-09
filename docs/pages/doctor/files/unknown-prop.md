`::files` reads `title` and `selected`. Every other prop is ignored, so a misspelled `selected` opens the first file, and a `default` doesn't change which file opens.

::incorrect
````md
::files{selcted="src/pond.ts"}
```ts [src/pond.ts]
export const pond = 14;
```

```ts [src/ducks.ts]
export const ducks = 14;
```
::
````
::

::correct
````md
::files{selected="src/pond.ts"}
```ts [src/pond.ts]
export const pond = 14;
```

```ts [src/ducks.ts]
export const ducks = 14;
```
::
````
::
