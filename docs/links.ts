// Checks every internal link in the built docs the way the deployed site answers it: the dynamic badge endpoint or a
// prerendered file. A link with a trailing slash, which Cloudflare redirects, a link with no target, or one that names a
// heading that isn't there fails the build.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { excludedLinks } from "./link-excludes.ts";

const SITE = "https://comark-ui.onmax.me";

const root = new URL("./dist/public/", import.meta.url).pathname;
if (!existsSync(root)) throw new Error("Build the docs first: pnpm docs:generate.");

// Every file, read once, so a link is looked up here instead of on the disk.
const built = new Set(
  readdirSync(root, { recursive: true, withFileTypes: true }).flatMap((entry) =>
    entry.isFile() ? [join(entry.parentPath, entry.name)] : [],
  ),
);

const decode = (text: string) =>
  text.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#39;", "'");
const attribute = (names: string) => new RegExp(`\\s(?:${names})=(?:"([^"]*)"|'([^']*)')`, "g");
const HREF = attribute("href");
const HREF_OR_SRC = attribute("href|src");
const ID = attribute("id|name");
const attributes = (html: string, pattern: RegExp) =>
  [...html.matchAll(pattern)].map(([, a, b]) => decode(a ?? b ?? ""));
const LOADS_SRC = /^(audio|embed|iframe|img|input|script|source|track|video)$/i;
// An unhandled Comark component such as <include src="tour.md"> doesn't load its src in the browser.
// Read attributes from elements, and only treat src as a URL on HTML elements that load it.
// The pattern skips an element with neither, as most are: the spans of highlighted code.
const linksOf = (html: string) => {
  const links = new Set<string>();
  for (const [element, tag] of html.matchAll(/<([a-z][\w:-]*)\b[^>]*?\s(?:href|src)=[^>]*>/gi)) {
    for (const link of attributes(element, LOADS_SRC.test(tag!) ? HREF_OR_SRC : HREF))
      links.add(link);
  }
  return links;
};

const urlOf = (file: string) => {
  const path = `/${relative(root, file)}`;
  return path.endsWith("/index.html")
    ? path.slice(0, -"/index.html".length) || "/"
    : path.replace(/\.html$/, "");
};
const fileOf = (path: string) =>
  [path, `${path}.html`, `${path}/index.html`]
    .map((candidate) => join(root, candidate))
    .find((file) => built.has(file));

// The playground's preset column and the gallery's cells are pieces that the tool pages load, not pages.
const files = [...built].filter(
  (file) =>
    file.endsWith(".html") && !/^play\/(presets\.html$|gallery\/)/.test(relative(root, file)),
);
const pages = new Map<string, { links: Set<string>; ids: Set<string> }>();
const read = (file: string) => {
  let page = pages.get(file);
  if (!page) {
    const html = readFileSync(file, "utf8");
    page = { links: linksOf(html), ids: new Set(attributes(html, ID)) };
    pages.set(file, page);
  }
  return page;
};

const problems = new Set<string>();
// The canvas loads its cards after hydration, so their links never appear in index.html.
const canvas: string = JSON.parse(readFileSync(join(root, "canvas-cards.json"), "utf8"));
const cards = canvas.match(/<a class="demo-link"[^>]*>/g);
if (!cards) throw new Error("The landing canvas has no links.");
for (const path of linksOf(cards.join(""))) {
  if (!fileOf(path)?.endsWith(".html"))
    problems.add(`The canvas links to ${path}, which has no prerendered page.`);
}

// What is wrong with a link on `page`, worded to follow the page's name.
function problemOf(link: string, page: string) {
  const url = new URL(link, `${SITE}${page}`);
  if (url.origin !== SITE) return undefined;
  if (
    excludedLinks.some(
      (pattern) =>
        pattern.test(link) || pattern.test(url.pathname) || pattern.test(url.pathname + url.hash),
    )
  )
    return undefined;
  if (url.pathname.length > 1 && url.pathname.endsWith("/"))
    return `links to ${url.pathname}, which Cloudflare redirects to ${url.pathname.slice(0, -1)}. Drop the trailing slash.`;
  // Nitro serves this endpoint even when no badge image was downloaded at build time.
  if (url.pathname === "/badge.svg") return undefined;
  const target = fileOf(url.pathname);
  if (!target)
    return `links to ${url.pathname}, which has no page or file. Fix the link or add the page.`;
  // The playground reads its fragment as state, not as a heading.
  if (url.hash.length > 1 && target.endsWith(".html") && url.pathname !== "/play") {
    const id = decodeURIComponent(url.hash.slice(1));
    if (!read(target).ids.has(id))
      return `links to ${url.pathname}${url.hash}, but that page has no heading or element with the id "${id}". Fix the fragment.`;
  }
  return undefined;
}

// A link from the root means the same on every page, so the site's shared navigation is checked once.
const fromRoot = new Map<string, string | undefined>();
for (const file of files) {
  const page = urlOf(file);
  for (const link of read(file).links) {
    if (link.startsWith("/") && !fromRoot.has(link)) fromRoot.set(link, problemOf(link, page));
    const problem = link.startsWith("/") ? fromRoot.get(link) : problemOf(link, page);
    if (problem) problems.add(`${page} ${problem}`);
  }
}

if (problems.size) {
  console.error(`${problems.size} broken link${problems.size === 1 ? "" : "s"} in the docs:`);
  for (const problem of [...problems].toSorted()) console.error(`- ${problem}`);
  process.exit(1);
}
console.log(`Checked the links of ${files.length} pages.`);
