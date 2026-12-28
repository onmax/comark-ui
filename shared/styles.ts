// Bundled by the packages with components: Vue, React, and Svelte call their `addStyles` when a component mounts.

/**
 * The last rule of a package's `style.css`: an unused font, named `~<name>~`, that `document.fonts` lists once the sheet
 * has loaded. A bundler's `link` has no `data-comark-<name>`, so this is how a page shows it carries the styles, and
 * unlike a computed style it can be read before the page's new elements have been styled. The scripts that check inline
 * their own copy of the test.
 */
export const styleMarker = (name: string): string =>
  `@layer comark{@font-face{font-family:"~${name}~";src:local("~");unicode-range:U+0}}`;

/** What showed that a page carries a package's styles: their element, or the marker's font. */
const carriers = new WeakMap<Document, Map<string, Element | FontFace>>();

/**
 * Adds a package's styles to the page once, unless the page already carries them: as a `style` or a `link` with
 * `data-comark-<name>`, which is how the HTML renderer inlines them, or as the package's `style.css`, which ends with
 * `styleMarker(name)`. A sheet still loading doesn't count yet, so the styles are added as before. The marker is
 * checked first: with a linked sheet no `style` is ever added, and looking for one scans the whole page. Every mount
 * calls this, so what a call found is remembered, and the page is searched again only once that is gone.
 */
export function addStyles(name: string, css: string): void {
  let known = carriers.get(document);
  if (!known) carriers.set(document, (known = new Map()));
  const last = known.get(name);
  if (last && ("family" in last ? document.fonts.has(last) : last.isConnected)) return;
  const attribute = `data-comark-${name}`;
  const carrier =
    [...(document.fonts ?? [])].find((face) => face.family.includes(`~${name}~`)) ??
    document.querySelector(`style[${attribute}],link[${attribute}]`);
  if (carrier) {
    known.set(name, carrier);
    return;
  }
  const style = document.createElement("style");
  style.setAttribute(attribute, "");
  style.textContent = css;
  document.head.append(style);
  known.set(name, style);
}
