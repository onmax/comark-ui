Two code blocks with the same path would be one place in the tree, so the browser keeps the first and drops the other.

::incorrect
````md
::files
```ts [src/pond.ts]
export const pond = 14;
```

```ts [src/pond.ts]
export const ducks = 14;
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

```ts [src/ducks.ts]
export const ducks = 14;
```
::
````
::
