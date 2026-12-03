A scope groups files by what they do together, and its title is how the reader finds that out.

::incorrect
````md
::pull
:::scope
```diff
diff --git a/src/limits.ts b/src/limits.ts
--- a/src/limits.ts
+++ b/src/limits.ts
@@ -1 +1 @@
-export const MAX_FILTERS = 3;
+export const MAX_FILTERS = 5;
```
:::
::
````
::

::correct
````md
::pull
:::scope{title="Limits"}
```diff
diff --git a/src/limits.ts b/src/limits.ts
--- a/src/limits.ts
+++ b/src/limits.ts
@@ -1 +1 @@
-export const MAX_FILTERS = 3;
+export const MAX_FILTERS = 5;
```
:::
::
````
::
