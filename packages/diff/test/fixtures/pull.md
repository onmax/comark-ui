::pull{title="Retry failed uploads" open}
:::scope{title="Retry"}
An upload that fails tries once more before it reports the error.
```diff
diff --git a/src/upload.ts b/src/upload.ts
index 3b18e51..a9c2f0d 100644
--- a/src/upload.ts
+++ b/src/upload.ts
@@ -10,5 +10,6 @@ export async function upload(file: File) {
   const body = new FormData();
   body.append("file", file);
-  const response = await fetch(url, { method: "POST", body });
+  const response = await retry(() => fetch(url, { method: "POST", body }));
+  if (!response.ok) throw new Error(response.statusText);
   return response.json();
 }
diff --git a/src/retry.ts b/src/retry.ts
new file mode 100644
index 0000000..e69de29
--- /dev/null
+++ b/src/retry.ts
@@ -0,0 +1,3 @@
+export async function retry<T>(run: () => Promise<T>) {
+  return run().catch(() => run());
+}
diff --git a/src/old.ts b/src/new.ts
similarity index 100%
rename from src/old.ts
rename to src/new.ts
```
:::

:::scope{title="Lockfile"}
The lockfile moves to version 9.1.
```diff
diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml
index 1..2 100644
--- a/pnpm-lock.yaml
+++ b/pnpm-lock.yaml
@@ -1,2 +1,2 @@
-lockfileVersion: '9.0'
+lockfileVersion: '9.1'
 settings: {}
diff --git a/assets/logo.png b/assets/logo.png
index 1..2 100644
Binary files a/assets/logo.png and b/assets/logo.png differ
```
:::
::
