A `::pull` draws the files of the git diff inside it. With none, it's an empty card.

::incorrect
````md
::pull{title="Raise the filter limit"}
Views keep five filters.
::
````
::

::correct
````md
::pull{title="Raise the filter limit"}
```diff
diff --git a/src/limits.ts b/src/limits.ts
--- a/src/limits.ts
+++ b/src/limits.ts
@@ -1 +1 @@
-export const MAX_FILTERS = 3;
+export const MAX_FILTERS = 5;
```
::
````
::
