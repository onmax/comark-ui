Only a `::pull` draws its scopes. A `:::scope` anywhere else renders nothing.

::incorrect
````md
::scope{title="Limits"}
Views keep five filters.
::
````
::

::correct
````md
::pull
:::scope{title="Limits"}
Views keep five filters.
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
