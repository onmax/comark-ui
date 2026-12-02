`::pull` reads `title`, `href`, and `open`, and `:::scope` reads `title`. A misspelled prop is dropped without a word: here the card keeps its default title.

::incorrect
````md
::pull{label="Retry failed uploads"}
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

::correct
````md
::pull{title="Retry failed uploads"}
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
