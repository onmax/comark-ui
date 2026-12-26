// Bundled by the packages with components: Vue, React, and Svelte call their `addStyles` when a component mounts.

/**
 * The last rule of a package's `style.css`: an unused font, named `~<name>~`, that `document.fonts` lists once the sheet
 * has loaded. A bundler's `link` has no `data-comark-<name>`, so this is how a page shows it carries the styles, and
 * unlike a computed style it can be read before the page's new elements have been styled. The scripts that check inline
 * their own copy of the test.
 */
export const styleMarker = (name: string): string =>
  `@layer comark{@font-face{font-family:"~${name}~";src:local("~");unicode-range:U+0}}`;

/**
 * Adds a package's styles to the page once, unless the page already carries them: as a `style` or a `link` with
 * `data-comark-<name>`, which is how the HTML renderer inlines them, or as the package's `style.css`, which ends with
 * `styleMarker(name)`. A sheet still loading doesn't count yet, so the styles are added as before. The marker is
 * checked first: with a linked sheet no `style` is ever added, and looking for one scans the whole page on every call.
 */
export function addStyles(name: string, css: string): void {
  const attribute = `data-comark-${name}`;
  if (
    [...(document.fonts ?? [])].some((face) => face.family.includes(`~${name}~`)) ||
    document.querySelector(`style[${attribute}],link[${attribute}]`)
  )
    return;
  const style = document.createElement("style");
  style.setAttribute(attribute, "");
  style.textContent = css;
  document.head.append(style);
}
