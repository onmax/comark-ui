// How long a download that timed out is remembered, so a host that hangs is waited for once, not once per page.
const HUNG = 30_000;

export const timedOut = (error: unknown) => error instanceof Error && error.name === "TimeoutError";

/** Drops `key` after `HUNG`, so the next page fails at once until then. */
export function lapse(cache: Map<string, unknown>, key: string) {
  const timer: unknown = setTimeout(() => cache.delete(key), HUNG);
  // A timer must not keep a finished build alive.
  if (timer instanceof Object && "unref" in timer && typeof timer.unref === "function")
    timer.unref();
}

/**
 * Drops the entry of a failed download, except for a timeout, which `lapse` keeps for a while. Any other failure is
 * quick, so the next parse tries again.
 */
export function forget(cache: Map<string, unknown>, key: string, error: unknown) {
  if (timedOut(error)) lapse(cache, key);
  else cache.delete(key);
}
