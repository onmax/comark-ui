// Enough for a site's pages to share their downloads, without a server that runs for weeks keeping every one.
const LIMIT = 512;

/** Adds a download to its cache, dropping the oldest past the limit. One that fails is dropped, so it's tried again. */
export function keep<T>(
  cache: Map<string, Promise<T>>,
  key: string,
  download: Promise<T>,
  limit = LIMIT,
) {
  if (cache.size >= limit) cache.delete(cache.keys().next().value!);
  cache.set(key, download);
  download.catch(() => {
    if (cache.get(key) === download) cache.delete(key);
  });
}
