import { theme } from "comark-zoom/theme";
import { browserCss } from "../../../shared/browser.ts";
import { scripted } from "../../../shared/scripted.ts";
import { shikiDark } from "../../../shared/shiki.ts";

// Lucide's file and folder (ISC), drawn as masks in the text's color for the entries that have no icon of their own.
const glyph = (paths: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`,
  )}")`;
const file = glyph(
  '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.7.7l3.6 3.6A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/>',
);
const folder = glyph(
  '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
);
const mono = "var(--cfs-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)";

/**
 * The file browser's styles, laid out as comark-diff's `::pull` is: unboxed on the page with a sticky tree on the left
 * and the selected file's card on the right, the tree above the file where the block is narrower than 42rem. They sit
 * on the shared `--comark-*` tokens, with `--cfs-font` for paths and code. The rules sit in the `comark` layer, so any
 * unlayered rule of the host's wins, except the one that makes a file's code fill its panel.
 */
export const css = `@layer comark{${[
  theme(".cfs"),
  // Only the block margins: `::files` carries `data-wide` and grows with typeset's inline margins, which sit in a
  // sublayer of `comark` and would lose to any inline margin set here. No `overflow:hidden` so the tree and file head
  // can stick while scrolling a long file.
  ".cfs{container-type:inline-size;margin-block:1.5rem;color:var(--_comark-foreground)}",
  ".cfs-title{display:flex;flex-wrap:wrap;gap:.25rem .5rem;align-items:baseline;margin:0 0 .625rem;font:500 .9375rem/1.5rem var(--_comark-font)}",
  ".cfs-heading{min-width:0;overflow-wrap:anywhere}",
  ".cfs-count{flex:none;color:var(--_comark-muted);font:400 .8125rem/1.25rem var(--_comark-font);font-variant-numeric:tabular-nums}",
  // The shared shell puts the tree in a column beside the file once the block has the room; narrower, it sits above the
  // file and scrolls. When the browser widens past 56rem, the tree widens to 16rem so longer file names fit cleanly.
  browserCss(".cfs", "14rem"),
  ".cfs-body{gap:.75rem}",
  ".cfs-tree{box-sizing:border-box;max-height:11rem;margin:0;padding:.375rem;overflow:auto;border:1px solid var(--_comark-border);border-radius:var(--_comark-radius);font:.8125rem/1.25rem var(--_comark-font);scrollbar-width:thin}",
  "@container (min-width:42rem){.cfs-body{gap:1.25rem}.cfs-tree{position:sticky;top:1rem;align-self:start;max-height:calc(100svh - 2rem);padding:0;border:0;border-radius:0}}",
  "@container (min-width:56rem){.cfs [data-browser]{grid-template-columns:minmax(0,16rem) minmax(0,1fr)}}",
  ".cfs-row{display:flex;gap:.375rem;align-items:center;padding:.1875rem .4375rem;border-radius:calc(var(--_comark-radius) - 2px);color:var(--_comark-muted);font-family:" +
    mono +
    ";font-size:.75rem;text-decoration:none}",
  "a.cfs-row{color:var(--_comark-foreground)}",
  ".cfs-row .ci{flex:none;font-size:.875rem}",
  ".cfs-glyph{flex:none;width:.875rem;height:.875rem;background:currentColor;color:var(--_comark-muted);mask:center/contain no-repeat}",
  `.cfs-glyph[data-kind=file]{mask-image:${file}}`,
  `.cfs-glyph[data-kind=folder]{mask-image:${folder}}`,
  ".cfs-tree .cfs-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
  ".cfs-tree .cfs-note{display:none}",
  // Each file is a card sitting on the page surface (no flat fill, so any page grain runs through it). Until the script
  // runs, or in print, every file shows in turn and the tree's links jump to each.
  ".cfs-main{display:flex;flex-direction:column;gap:1rem;min-width:0}",
  ".cfs-panel{min-width:0;border:1px solid var(--_comark-border);border-radius:var(--_comark-radius)}",
  ".cfs-head{display:flex;flex-wrap:wrap;gap:.25rem .625rem;align-items:center;padding:.5rem .875rem;border-bottom:1px solid var(--_comark-border);border-radius:calc(var(--_comark-radius) - 1px) calc(var(--_comark-radius) - 1px) 0 0;background:color-mix(in srgb,var(--_comark-accent) 50%,var(--_comark-background))}",
  "@container (min-width:42rem){.cfs-head{position:sticky;top:0;z-index:1}.cfs-prose [id]{scroll-margin-block-start:calc(var(--_cfs-head-height,0px) + var(--_ty-flow,1rem))}}",
  ".cfs-path{flex:1 1 14rem;min-width:0;font:.75rem/1.5rem " + mono + ";overflow-wrap:anywhere}",
  ".cfs-dir{color:var(--_comark-muted)}",
  ".cfs-head .cfs-name{font-weight:600}",
  ".cfs-head .cfs-note{flex:none;max-width:40%;color:var(--_comark-muted);font:400 .75rem/1.25rem var(--_comark-font)}",
  // Preview and Source are a pair of buttons; the one for the view on is the surface that rises.
  ".cfs-views{display:none;flex:none;gap:2px;padding:2px;border-radius:calc(var(--_comark-radius) - 2px);background:color-mix(in srgb,var(--_comark-accent) 80%,transparent);box-shadow:inset 0 0 0 1px var(--_comark-border)}",
  ".cfs-view{padding:.0625rem .5rem;border:0;border-radius:calc(var(--_comark-radius) - 4px);background:none;color:var(--_comark-muted);font:500 .75rem/1.25rem var(--_comark-font);cursor:pointer;touch-action:manipulation}",
  ".cfs-view:hover{color:var(--_comark-foreground)}",
  ".cfs-view:focus-visible{outline:2px solid var(--_comark-ring);outline-offset:-2px}",
  ".cfs-view[aria-pressed=true]{background:var(--_comark-background);color:var(--_comark-foreground);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--_comark-border),var(--_comark-foreground) 8%)}",
  "@media (pointer:coarse){.cfs-view{padding-block:.25rem}}",
  ".cfs-prose{padding:1.25rem 1.5rem;overflow-wrap:anywhere}",
  ".cfs-prose>:first-child{margin-top:0}",
  ".cfs-prose>:last-child{margin-bottom:0}",
  ".cfs-front{margin:1.25rem 1.5rem 0;padding:.5rem .75rem;border:1px solid var(--_comark-border);border-radius:calc(var(--_comark-radius) / 2);background:color-mix(in srgb,var(--_comark-accent) 40%,transparent);color:var(--_comark-muted);font:.75rem/1.25rem " +
    mono +
    ";overflow-wrap:anywhere}",
  "@container (min-width:56rem){.cfs-prose{padding:1.5rem 2rem}.cfs-front{margin:1.5rem 2rem 0}}",
  ".cfs-front>div{white-space:pre-wrap}",
  ".cfs-panel[data-markdown] .cfs-source,.cfs[data-view=source] .cfs-panel[data-markdown] :is(.cfs-prose,.cfs-front){display:none}",
  ".cfs[data-view=source] .cfs-panel[data-markdown] .cfs-source{display:block}",
  ".cfs-source{min-width:0;overflow-x:auto;border-radius:0 0 calc(var(--_comark-radius) - 1px) calc(var(--_comark-radius) - 1px)}",
  ".cfs-panel[data-markdown] .cfs-source pre{white-space:pre-wrap;overflow-wrap:anywhere}",
  scripted("data-files-ready", ".cfs", ["& .cfs-views{display:flex}"]),
  // Printed, every file shows in full and nothing sticks.
  "@media print{:root .cfs [data-browser]>*>[data-panel][data-inactive]{display:block}.cfs-tree,.cfs-head{position:static;max-height:none}}",
  shikiDark,
].join("")}}${
  // The host styles its code blocks with plain rules, which beat any layered one. comark-code wraps each block in `.ck`.
  ".cfs-source>pre,.cfs-source>.ck>pre{margin:0;border:0;border-radius:0}"
}`;
