import { theme } from "comark-zoom/theme";

/**
 * A contents list in the style of shadcn/ui's "On this page": no box, its title a small label, its first-level links
 * in the text's color and the nested ones muted beside a guide line, on the shared `--comark-*` tokens. The rules sit
 * in the `comark` layer, so any unlayered rule of the host's wins.
 */
export const css = `@layer comark{${[
  theme(".cto"),
  ".cto{margin:1.5rem 0;color:var(--_comark-foreground);font:400 .875rem/1.25rem var(--_comark-font)}",
  ".cto-title{margin:0 0 .5rem;color:var(--_comark-foreground);font-size:.875rem;font-weight:500}",
  ".cto ul{display:grid;gap:.375rem;margin:0;padding:0;list-style:none}",
  ".cto ul ul{margin:.375rem 0 0 .25rem;padding-inline-start:.75rem;border-inline-start:1px solid var(--_comark-border)}",
  ".cto li{margin:0;padding:0}",
  ".cto a{color:inherit;text-decoration:none;text-underline-offset:4px;transition:color .15s}",
  ".cto a:hover{text-decoration:underline}",
  ".cto a:focus-visible{border-radius:calc(var(--_comark-radius)/4);outline:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--_comark-ring) 50%,transparent)}",
  ".cto ul ul a{color:var(--_comark-muted)}",
  ".cto ul ul a:hover{color:var(--_comark-foreground)}",
  // The side outline: fixed beside the text, shown only once its script finds it room (data-fits). It reaches the
  // bottom of the window, but only as far as its links need, so a short one doesn't take clicks below it. Only the list
  // scrolls, under the title, and it fades out at the bottom while more links sit below (data-more).
  ".cto-rail{position:fixed;top:var(--comark-rail-top,3.5rem);display:none;flex-direction:column;box-sizing:border-box;max-height:calc(100vh - var(--comark-rail-top,3.5rem));margin:0;font-size:.8125rem;line-height:1.25rem}",
  ".cto-rail[data-fits]{display:flex}",
  // Over a wide block it has no column beside (data-covered), it fades out and takes no clicks, unless the title or a
  // link has the keyboard's focus.
  ".cto-rail[data-covered]:not(:has(:is(.cto-title,a):focus-visible)){visibility:hidden;opacity:0;pointer-events:none}",
  "@media (prefers-reduced-motion:no-preference){.cto-rail{transition:opacity .15s,visibility .15s}}",
  ".cto-rail>ul{min-height:0;padding-bottom:1.5rem;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none}",
  ".cto-rail>ul[data-more]:not(:has(a:focus-visible)){mask-image:linear-gradient(#000 calc(100% - 3rem),transparent)}",
  // Its title is a button that folds the list away (data-folded), with a chevron that points down while the list shows.
  ".cto-rail>.cto-title{display:flex;align-items:center;gap:.375rem;width:fit-content;padding:0;border:0;background:none;font:inherit;font-size:.875rem;font-weight:500;text-align:start;cursor:pointer}",
  '.cto-rail>.cto-title::after{content:"";flex:none;width:.3125rem;height:.3125rem;border:solid var(--_comark-muted);border-width:0 1.5px 1.5px 0;transform:translateY(-.125rem) rotate(45deg)}',
  ".cto-rail>.cto-title:hover::after{border-color:var(--_comark-foreground)}",
  ".cto-rail>.cto-title:focus-visible{border-radius:calc(var(--_comark-radius)/4);outline:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--_comark-ring) 50%,transparent)}",
  ".cto-rail[data-folded]>.cto-title{margin-bottom:0}",
  ".cto-rail[data-folded]>.cto-title::after{transform:rotate(-45deg)}",
  ".cto-rail[data-folded]>ul{display:none}",
  ".cto-rail a{display:block;color:var(--_comark-muted);text-wrap:pretty}",
  ".cto-rail :is(a:hover,a[aria-current]){color:var(--_comark-foreground)}",
  ":root[data-comark-rail]{--comark-rail-width:264px}",
  "@media print{.cto{break-inside:avoid}.cto-rail{display:none!important}}",
].join("")}}`;
