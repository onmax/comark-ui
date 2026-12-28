import { keep } from "../../../shared/cache.ts";
import { originOf, unlessHung } from "../../../shared/timeouts.ts";

/** An image ready to draw, or the HTTP status of one that doesn't exist. */
export type Image = { src: string } | { status: number };

const LIMIT = 100_000;
// Avatars change, so a stored image is downloaded again after a week. Until then a build asks no one for it.
const FRESH = 7 * 24 * 60 * 60 * 1000;

class Missing extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

function base64(bytes: Uint8Array) {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    // A server error says nothing about whether the image exists, so it fails like a dropped connection.
    if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
    if (!response.ok) throw new Missing(response.status);
    const type = response.headers.get("content-type")?.split(";", 1)[0]?.trim() ?? "";
    if (!type.startsWith("image/") || Number(response.headers.get("content-length")) > LIMIT)
      throw new Error("not a small image");
    reader = response.body?.getReader();
    const bytes = new Uint8Array(LIMIT);
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      // Content-Length can be missing, compressed, or wrong; bound the bytes we actually receive.
      if (value.length > LIMIT - size) throw new Error("not a small image");
      bytes.set(value, size);
      size += value.length;
    }
    return `data:${type};base64,${base64(bytes.subarray(0, size))}`;
  } finally {
    // Cancellation can remain pending; it must not hold up the result or keep the reader locked.
    if (reader) {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    } else void response.body?.cancel().catch(() => {});
  }
}

// Each image by URL, kept across parses and instances, so a site that builds many pages downloads each once. A failed
// download isn't kept, so the next parse tries again.
const downloaded = new Map<string, Promise<string>>();

// Avatar and favicon hosts answer a burst with HTTP 429, so each gets a few requests at a time. The limit is per host,
// so one that hangs doesn't hold up the others.
const AT_ONCE = 12;
const lanes = new Map<string, { running: number; waiting: (() => void)[] }>();

async function inTurn<T>(url: string, run: () => Promise<T>): Promise<T> {
  const origin = originOf(url);
  const lane = lanes.get(origin) ?? { running: 0, waiting: [] };
  lanes.set(origin, lane);
  if (lane.running < AT_ONCE) lane.running++;
  else await new Promise<void>((resolve) => lane.waiting.push(resolve));
  try {
    return await run();
  } finally {
    // The next in line takes over this one's place, so `running` only drops when no one waits.
    const next = lane.waiting.shift();
    if (next) next();
    else if (!--lane.running) lanes.delete(origin);
  }
}

type Stored = { src: string; at: number };

// SAFETY: only this package writes the files these come from; anything else is dropped as a missing image.
const storedOf = (value: unknown) =>
  value instanceof Object && "src" in value && "at" in value ? (value as Stored) : undefined;

// The specifiers are variables so that bundlers for the browser leave them alone; there the import fails and parsing
// keeps only the cache in memory.
const FS = "node:fs";
const CRYPTO = "node:crypto";
type Node = [typeof import("node:fs"), typeof import("node:crypto")];
let node: Promise<Node | undefined> | undefined;
const loadNode = () =>
  // SAFETY: the specifiers are the literals above, so the modules are those whenever the imports succeed.
  (node ??= (
    Promise.all([import(/* @vite-ignore */ FS), import(/* @vite-ignore */ CRYPTO)]) as Promise<Node>
  ).catch(() => undefined));

function attempt<T>(run: () => T): T | undefined {
  try {
    return run();
  } catch {
    return undefined;
  }
}

// One file per image, so a new image writes itself and not the whole cache, and two builds that share the folder keep
// each other's. The calls are synchronous: each file is small, and a page with thousands of links opens one at a time.
function openFolder(folder: string, [fs, crypto]: Node) {
  const images = new Map<string, Stored | undefined>();
  const read = (file: string) => attempt((): unknown => JSON.parse(fs.readFileSync(file, "utf8")));
  const fileOf = (url: string) =>
    `${folder}/${crypto.createHash("sha256").update(url).digest("hex")}.json`;
  // Up to 0.19 the folder held every image in this one file. It's still read, since people commit the folder.
  let single: Map<string, unknown> | undefined;
  return {
    get(url: string) {
      if (!images.has(url))
        images.set(
          url,
          storedOf(read(fileOf(url))) ??
            storedOf(
              (single ??= new Map(Object.entries(read(`${folder}/images.json`) ?? {}))).get(url),
            ),
        );
      return images.get(url);
    },
    set(url: string, image: Stored) {
      images.set(url, image);
      const file = fileOf(url);
      // Renamed into place, so a build that stops halfway never leaves half an image.
      const temporary = `${file}.${crypto.randomUUID()}`;
      const stored = attempt(() => {
        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(temporary, JSON.stringify(image));
        fs.renameSync(temporary, file);
        return true;
      });
      if (!stored) attempt(() => fs.rmSync(temporary, { force: true }));
    },
  };
}

// Each cache folder, whose files are read once per process.
const folders = new Map<string, ReturnType<typeof openFolder>>();

async function folderAt(path: string) {
  const modules = await loadNode();
  if (!modules) return undefined;
  let folder = folders.get(path);
  if (!folder) folders.set(path, (folder = openFolder(path, modules)));
  return folder;
}

/**
 * Downloads each URL and inlines it as a data URI. A URL that answers with a client error (4xx) maps to its status. Any
 * other failure, such as no network, a server error, a browser's CORS rules, or a large image, keeps the URL, so the
 * reader's browser loads it instead. With a `cache` folder, images are stored there between builds, and one that can't be downloaded
 * again keeps its stored copy.
 */
export async function inline(
  urls: Iterable<string>,
  cache?: string | false,
): Promise<Map<string, Image>> {
  const unique = [...new Set(urls)];
  const folder = cache ? await folderAt(cache) : undefined;
  const now = Date.now();
  return new Map(
    await Promise.all(
      unique.map(async (url): Promise<[string, Image]> => {
        const kept = folder?.get(url);
        if (kept && now - kept.at < FRESH) return [url, { src: kept.src }];
        let pending = downloaded.get(url);
        if (!pending) {
          pending = inTurn(url, () => unlessHung(url, () => download(url)));
          keep(downloaded, url, pending);
        }
        try {
          const src = await pending;
          // Pages parsed at the same time share the download, and the first of them stores it.
          if (folder?.get(url) === kept) folder?.set(url, { src, at: now });
          return [url, { src }];
        } catch (error) {
          const status = error instanceof Missing ? error.status : undefined;
          if (kept && (status === undefined || status === 429)) return [url, { src: kept.src }];
          return [url, status === undefined ? { src: url } : { status }];
        }
      }),
    ),
  );
}
