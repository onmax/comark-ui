`file` and `label` are text. A prop written without a value, or bound to a number or a list, has no text to show, so the diff leaves it out.

::incorrect
````md
::diff{label}
```ts [src/ducks.ts]
const meals = 1
```
```ts
const meals = 2
```
::
````
::

::correct
````md
::diff{label="Suggested change"}
```ts [src/ducks.ts]
const meals = 1
```
```ts
const meals = 2
```
::
````
::
