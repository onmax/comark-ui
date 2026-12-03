Inside a `::pull`, every code block must be `git diff` output, with its `diff --git` or `---` and `+++` lines and its `@@` hunks. Any other block is dropped, and so is a line git doesn't print, such as a note pasted between a diff's files. For a change written as before and after, use a `::diff` outside the `::pull`.

If the diff contains a submodule summary, run the diff again with `--submodule=short` to get a patch `::pull` can draw.

::incorrect
````md
::pull
```diff
diff --git a/src/limits.ts b/src/limits.ts
--- a/src/limits.ts
+++ b/src/limits.ts
@@ -1 +1 @@
-export const MAX_FILTERS = 3;
+export const MAX_FILTERS = 5;
```

```ts
export const MAX_SORTS = 2;
```
::
````
::

::correct
````md
::pull
```diff
diff --git a/src/limits.ts b/src/limits.ts
--- a/src/limits.ts
+++ b/src/limits.ts
@@ -1 +1 @@
-export const MAX_FILTERS = 3;
+export const MAX_FILTERS = 5;
```
::

::diff
```ts [src/limits.ts]
export const MAX_SORTS = 1;
```
```ts
export const MAX_SORTS = 2;
```
::
````
::
