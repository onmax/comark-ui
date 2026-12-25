// How long a download that timed out is remembered, so a host that hangs is waited for once, not once per page.
const HUNG = 30_000;

// The signal's own timeout, or undici's and the system's, which fetch reports as `TypeError: fetch failed` with the
// code on its `cause`. Which one arrives first is a race, since undici's connect timeout is also 10 seconds.
const CODES = new Set(["UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "ETIMEDOUT"]);

export function timedOut(error: unknown, depth = 3): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "TimeoutError" || ("code" in error && CODES.has(String(error.code))))
    return true;
  return depth > 0 && timedOut(error.cause, depth - 1);
}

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
