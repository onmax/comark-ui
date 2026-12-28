// How long a host that timed out is remembered, so a build waits for it once, not once per page or per file.
const HUNG = 30_000;
const HOSTS = 256;

// The signal's own timeout, or undici's and the system's, which fetch reports as `TypeError: fetch failed` with the
// code on its `cause`. Which one arrives first is a race, since undici's connect timeout is also 10 seconds.
const CODES = new Set(["UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "ETIMEDOUT"]);

export function timedOut(error: unknown, depth = 3): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "TimeoutError" || ("code" in error && CODES.has(String(error.code))))
    return true;
  return depth > 0 && timedOut(error.cause, depth - 1);
}

/** The origin of `url`, or `url` itself when it's relative, as a browser may fetch. */
export const originOf = (url: string) => (URL.canParse(url) ? new URL(url).origin : url);

const hung = new Map<string, { error: unknown; until: number }>();

/**
 * Runs a request to `url`, unless its origin timed out in the last 30 seconds: then it fails at once with that error.
 * An HTTP error or a dropped connection is quick, so it's never remembered.
 */
export async function unlessHung<T>(url: string, run: () => Promise<T>): Promise<T> {
  const origin = originOf(url);
  const last = hung.get(origin);
  if (last && last.until > Date.now()) throw last.error;
  hung.delete(origin);
  try {
    return await run();
  } catch (error) {
    if (timedOut(error)) {
      // A request that ran beside this one may have added it.
      hung.delete(origin);
      if (hung.size >= HOSTS) hung.delete(hung.keys().next().value!);
      hung.set(origin, { error, until: Date.now() + HUNG });
    }
    throw error;
  }
}
