`::files` builds its tree from code blocks, so any other text or block inside it is dropped. Move it out of the block, or put it in a file's fence.

::incorrect
````md
::files
The duck counts:

```ts [src/pond.ts]
export const pond = 14;
```
::
````
::

::correct
````md
The duck counts:

::files
```ts [src/pond.ts]
export const pond = 14;
```
::
````
::
