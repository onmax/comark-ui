`selected` is the path of the file to open first, spelled as its code block's title is. A path no file has leaves the first file open.

::incorrect
````md
::files{selected="src/duck.ts"}
```ts [src/pond.ts]
export const pond = 14;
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
::
````
::
